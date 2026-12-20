import type { ILlmProviderClient, LlmStreamHandle, NormalizedLlmRequest } from "../../application/ports/external-clients.ts";
import { CircuitBreaker } from "./circuit-breaker.ts";

export type FetchLike = typeof fetch;
export interface SseAdapterOptions { baseUrl: string; apiKey: string; fetchImpl?: FetchLike; circuitBreaker?: CircuitBreaker; }

export class UpstreamLlmStatusError extends Error {
  readonly statusCode: number;
  readonly providerName: string;
  constructor(providerName: string, statusCode: number) {
    super(`Upstream LLM provider ${providerName} responded with HTTP ${statusCode}`);
    this.name = "UpstreamLlmStatusError";
    this.providerName = providerName;
    this.statusCode = statusCode;
  }
}

export async function openOpenAiSseStream(
  providerName: string,
  opts: { baseUrl: string; apiKey: string; fetchImpl: FetchLike },
  request: NormalizedLlmRequest,
  upstreamModel: string,
  signal: AbortSignal
): Promise<LlmStreamHandle> {
  const url = `${opts.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const payload: Record<string, unknown> = {
    model: upstreamModel, messages: request.messages, stream: true,
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
    ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
    ...(request.tools ? { tools: request.tools } : {}),
    ...(request.toolChoice !== undefined ? { tool_choice: request.toolChoice } : {}),
  };
  const res = await opts.fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream", Authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok || !res.body) {
    if (res.body) void res.body.cancel().catch(() => {});
    throw new UpstreamLlmStatusError(providerName, res.status || 502);
  }
  const reader = res.body.getReader();
  const bodyStream: AsyncIterable<Uint8Array> = {
    async *[Symbol.asyncIterator]() {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) yield value;
        }
      } finally { reader.releaseLock(); }
    },
  };
  return { statusCode: res.status, bodyStream, close: () => { void reader.cancel().catch(() => {}); } };
}

export class OtariSseAdapter implements ILlmProviderClient {
  readonly providerName = "otari";
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: FetchLike;
  private readonly breaker: CircuitBreaker;

  constructor(opts: SseAdapterOptions) {
    this.baseUrl = opts.baseUrl; this.apiKey = opts.apiKey;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.breaker = opts.circuitBreaker ?? new CircuitBreaker({ failureThreshold: 5, openDurationMs: 30_000 });
  }
  isCircuitOpen(now: Date): boolean { return this.breaker.isOpen(now); }
  recordSuccess(): void { this.breaker.recordSuccess(); }
  recordUpstreamFailure(now: Date): void { this.breaker.recordFailure(now); }
  openCompletionStream(request: NormalizedLlmRequest, upstreamModel: string, signal: AbortSignal): Promise<LlmStreamHandle> {
    return openOpenAiSseStream(this.providerName, { baseUrl: this.baseUrl, apiKey: this.apiKey, fetchImpl: this.fetchImpl }, request, upstreamModel, signal);
  }
}
