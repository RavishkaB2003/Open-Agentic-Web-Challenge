export interface NormalizedLlmToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface NormalizedLlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content?: string | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: ReadonlyArray<NormalizedLlmToolCall>;
}

export interface NormalizedLlmRequest {
  model: string;
  messages: ReadonlyArray<NormalizedLlmMessage>;
  temperature?: number;
  maxTokens?: number;
  stream: boolean;
  tools?: ReadonlyArray<Record<string, unknown>>;
  toolChoice?: string | Record<string, unknown>;
}

export interface LlmStreamHandle {
  readonly statusCode: number;
  readonly bodyStream: AsyncIterable<Uint8Array>;
  close(): void;
}

export interface SseStreamWriter {
  commitHeaders(statusCode: number): void;
  writeChunk(text: string): void;
  end(): void;
  isCommitted(): boolean;
}

export interface ILlmProviderClient {
  readonly providerName: string;
  isCircuitOpen(now: Date): boolean;
  recordSuccess(): void;
  recordUpstreamFailure(now: Date): void;
  openCompletionStream(request: NormalizedLlmRequest, upstreamModel: string, signal: AbortSignal): Promise<LlmStreamHandle>;
}

export interface IRxNormClient {
  lookupRelatedConcepts(rxcui: string, signal?: AbortSignal): Promise<Record<string, unknown> | null>;
  lookupByDrugName(query: string, signal?: AbortSignal): Promise<Record<string, unknown> | null>;
}

export interface IOpenFdaClient {
  lookupLabelByRxcui(rxcui: string, signal?: AbortSignal): Promise<Record<string, unknown> | null>;
}
