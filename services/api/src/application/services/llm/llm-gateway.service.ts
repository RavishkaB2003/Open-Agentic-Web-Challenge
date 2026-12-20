import { LlmChatCompletionRequestSchema, MAX_LLM_TOKENS, type LlmChatCompletionRequest } from "@carebasket/contracts/llm";
import type { ILlmProviderClient, LlmStreamHandle, NormalizedLlmRequest, SseStreamWriter } from "../../ports/external-clients.ts";
import type { IRateLimitRepository } from "../../ports/repositories.ts";
import type { IClock } from "../../ports/runtime-ports.ts";
import { LlmUpstreamsUnavailableError } from "../../../domain/errors/domain-error.ts";
import { ModelAliasTranslator } from "./model-alias-translator.ts";
import { SseLineFramer } from "./sse-line-framer.ts";

export interface GatewayStreamInput { request: LlmChatCompletionRequest; correlationId: string; callerIpHmac: string; }
export interface LlmGatewayDeps {
  primaryClient: ILlmProviderClient; backupClient: ILlmProviderClient;
  aliasTranslator: ModelAliasTranslator; lineFramer: SseLineFramer;
  rateLimitRepo: IRateLimitRepository; clock: IClock; preDeltaTimeoutMs?: number; totalStreamTimeoutMs?: number;
}
const estimateTokens = (req: NormalizedLlmRequest, outChars: number): number =>
  Math.max(1, Math.ceil((req.messages.reduce((s, m) => s + (m.content?.length ?? 0), 0) + outChars) / 4));

export class LlmGatewayService {
  private readonly deps: LlmGatewayDeps;
  private readonly preDeltaTimeoutMs: number;
  private readonly totalStreamTimeoutMs: number;
  llmPrimaryRequests = 0;
  llmFailoverRequests = 0;

  constructor(deps: LlmGatewayDeps) {
    this.deps = deps;
    this.preDeltaTimeoutMs = deps.preDeltaTimeoutMs ?? 4_000;
    this.totalStreamTimeoutMs = deps.totalStreamTimeoutMs ?? 45_000;
  }

  async streamChatCompletions(input: GatewayStreamInput, writer: SseStreamWriter, clientDisconnectSignal: AbortSignal): Promise<void> {
    const parsed = LlmChatCompletionRequestSchema.parse(input.request);
    const normalized: NormalizedLlmRequest = {
      model: parsed.model, messages: parsed.messages, temperature: parsed.temperature,
      maxTokens: Math.min(parsed.max_tokens ?? MAX_LLM_TOKENS, MAX_LLM_TOKENS),
      stream: true, tools: parsed.tools, toolChoice: parsed.tool_choice,
    };
    for (const [client, target] of [[this.deps.primaryClient, "primary"], [this.deps.backupClient, "backup"]] as const) {
      if (clientDisconnectSignal.aborted) return;
      if (client.isCircuitOpen(this.deps.clock.now())) continue;
      const upstreamModel = this.deps.aliasTranslator.translate(parsed.model, target);
      const tokens = await this.tryProvider(client, normalized, upstreamModel, input, writer, clientDisconnectSignal);
      if (tokens > 0) {
        if (target === "primary") this.llmPrimaryRequests += 1; else this.llmFailoverRequests += 1;
        await this.recordTokens(input.callerIpHmac, tokens);
        return;
      }
      if (clientDisconnectSignal.aborted || writer.isCommitted()) return;
    }
    throw new LlmUpstreamsUnavailableError();
  }

  private async emitInterrupted(input: GatewayStreamInput, writer: SseStreamWriter, req: NormalizedLlmRequest, outChars: number): Promise<void> {
    const evt = { error: { code: "LLM_STREAM_INTERRUPTED", message: "Upstream LLM stream interrupted", correlationId: input.correlationId } };
    writer.writeChunk(`data: ${JSON.stringify(evt)}\n\ndata: [DONE]\n\n`);
    writer.end();
    await this.recordTokens(input.callerIpHmac, estimateTokens(req, outChars));
  }

  private async tryProvider(
    client: ILlmProviderClient, req: NormalizedLlmRequest, upstreamModel: string,
    input: GatewayStreamInput, writer: SseStreamWriter, clientDisconnectSignal: AbortSignal
  ): Promise<number> {
    const timeoutCtrl = new AbortController();
    const attemptSignal = AbortSignal.any([clientDisconnectSignal, timeoutCtrl.signal]);
    let handle: LlmStreamHandle | null = null;
    let outChars = 0;
    const onClientAbort = (): void => { handle?.close(); };
    clientDisconnectSignal.addEventListener("abort", onClientAbort, { once: true });
    const preTimer = setTimeout(() => { timeoutCtrl.abort(); handle?.close(); }, this.preDeltaTimeoutMs);
    const totalTimer = setTimeout(() => { timeoutCtrl.abort(); handle?.close(); }, this.totalStreamTimeoutMs);
    try {
      handle = await client.openCompletionStream(req, upstreamModel, attemptSignal);
      for await (const line of this.deps.lineFramer.readLines(handle.bodyStream)) {
        if (clientDisconnectSignal.aborted || timeoutCtrl.signal.aborted) break;
        if (line.kind === "done") break;
        if (!writer.isCommitted()) {
          if (!this.deps.lineFramer.hasValidDelta(line.payload ?? line.rawData)) continue;
          clearTimeout(preTimer); client.recordSuccess(); writer.commitHeaders(200);
        }
        outChars += line.rawData.length;
        writer.writeChunk(`data: ${line.rawData}\n\n`);
      }
      if (clientDisconnectSignal.aborted) {
        if (writer.isCommitted()) { writer.end(); await this.recordTokens(input.callerIpHmac, estimateTokens(req, outChars)); }
        return 0;
      }
      if (timeoutCtrl.signal.aborted) {
        client.recordUpstreamFailure(this.deps.clock.now());
        if (writer.isCommitted()) await this.emitInterrupted(input, writer, req, outChars);
        return 0;
      }
      if (writer.isCommitted()) { writer.writeChunk("data: [DONE]\n\n"); writer.end(); return estimateTokens(req, outChars); }
      client.recordUpstreamFailure(this.deps.clock.now());
      return 0;
    } catch {
      if (clientDisconnectSignal.aborted) {
        if (writer.isCommitted()) { writer.end(); await this.recordTokens(input.callerIpHmac, estimateTokens(req, outChars)); }
        return 0;
      }
      client.recordUpstreamFailure(this.deps.clock.now());
      if (writer.isCommitted()) await this.emitInterrupted(input, writer, req, outChars);
      return 0;
    } finally { clearTimeout(preTimer); clearTimeout(totalTimer); clientDisconnectSignal.removeEventListener("abort", onClientAbort); handle?.close(); }
  }

  private async recordTokens(callerIpHmac: string, tokens: number): Promise<void> {
    const utcDay = this.deps.clock.now().toISOString().slice(0, 10);
    const windowStart = new Date(`${utcDay}T00:00:00.000Z`);
    const expiresAt = new Date(windowStart.getTime() + 48 * 3_600_000);
    await Promise.all([
      this.deps.rateLimitRepo.incrementLlmDailyTokens(`llm:global:${utcDay}`, tokens, windowStart, expiresAt),
      this.deps.rateLimitRepo.incrementLlmDailyTokens(`rl:llm_day:${utcDay}:${callerIpHmac}`, tokens, windowStart, expiresAt),
    ]).catch(() => {});
  }
}
