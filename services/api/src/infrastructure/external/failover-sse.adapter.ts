import type { ILlmProviderClient, LlmStreamHandle, NormalizedLlmRequest } from "../../application/ports/external-clients.ts";
import { CircuitBreaker } from "./circuit-breaker.ts";
import { openOpenAiSseStream, type FetchLike, type SseAdapterOptions } from "./otari-sse.adapter.ts";

export class FailoverSseAdapter implements ILlmProviderClient {
  readonly providerName = "backup_llm";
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
