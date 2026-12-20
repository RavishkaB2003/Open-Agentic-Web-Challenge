import type { IOpenFdaClient } from "../../application/ports/external-clients.ts";
import type { IClock } from "../../application/ports/runtime-ports.ts";
import { CircuitBreaker } from "./circuit-breaker.ts";

export class OpenFdaAdapter implements IOpenFdaClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly clock: IClock;
  readonly breaker: CircuitBreaker;

  constructor(opts: { baseUrl?: string; timeoutMs?: number; fetchImpl?: typeof globalThis.fetch; clock?: IClock; breaker?: CircuitBreaker } = {}) {
    this.baseUrl = (opts.baseUrl ?? "https://api.fda.gov/drug/label.json").replace(/\/+$/, "");
    this.timeoutMs = opts.timeoutMs ?? 3_500;
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.clock = opts.clock ?? { now: () => new Date(), nowMs: () => Date.now() };
    this.breaker = opts.breaker ?? new CircuitBreaker({ failureThreshold: 5, openDurationMs: 30_000 });
  }

  async lookupLabelByRxcui(rxcui: string, signal?: AbortSignal): Promise<Record<string, unknown> | null> {
    if (!/^[0-9]{2,12}$/.test(rxcui)) return null;
    if (this.breaker.isOpen(this.clock.now())) return null;
    const timeoutSig = AbortSignal.timeout(this.timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeoutSig]) : timeoutSig;
    const url = `${this.baseUrl}?search=openfda.rxcui:%22${encodeURIComponent(rxcui)}%22&limit=1`;
    try {
      const res = await this.fetchImpl(url, { method: "GET", headers: { accept: "application/json" }, signal: combined });
      if (res.status === 429 || res.status >= 500) { void res.body?.cancel().catch(() => {}); this.breaker.recordFailure(this.clock.now()); return null; }
      if (!res.ok) { void res.body?.cancel().catch(() => {}); return null; }
      const json = (await res.json()) as unknown;
      this.breaker.recordSuccess();
      return json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
    } catch {
      if (!signal?.aborted) this.breaker.recordFailure(this.clock.now());
      return null;
    }
  }
}
