import type { IRxNormClient } from "../../application/ports/external-clients.ts";
import type { IClock } from "../../application/ports/runtime-ports.ts";
import { CircuitBreaker } from "./circuit-breaker.ts";

export class NihRxNormAdapter implements IRxNormClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly clock: IClock;
  readonly breaker: CircuitBreaker;

  constructor(opts: { baseUrl?: string; timeoutMs?: number; fetchImpl?: typeof globalThis.fetch; clock?: IClock; breaker?: CircuitBreaker } = {}) {
    this.baseUrl = (opts.baseUrl ?? "https://rxnav.nlm.nih.gov/REST").replace(/\/+$/, "");
    this.timeoutMs = opts.timeoutMs ?? 3_500;
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.clock = opts.clock ?? { now: () => new Date(), nowMs: () => Date.now() };
    this.breaker = opts.breaker ?? new CircuitBreaker({ failureThreshold: 5, openDurationMs: 30_000 });
  }

  private async fetchJson(url: string, signal?: AbortSignal): Promise<Record<string, unknown> | null> {
    const now = this.clock.now();
    if (this.breaker.isOpen(now)) return null;
    const timeoutSig = AbortSignal.timeout(this.timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeoutSig]) : timeoutSig;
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

  async lookupRelatedConcepts(rxcui: string, signal?: AbortSignal): Promise<Record<string, unknown> | null> {
    if (!/^[0-9]{2,12}$/.test(rxcui)) return null;
    return this.fetchJson(`${this.baseUrl}/rxcui/${encodeURIComponent(rxcui)}/allrelated.json`, signal);
  }

  async lookupByDrugName(query: string, signal?: AbortSignal): Promise<Record<string, unknown> | null> {
    const trimmed = query.trim();
    if (trimmed.length < 2 || trimmed.length > 80) return null;
    return this.fetchJson(`${this.baseUrl}/drugs.json?name=${encodeURIComponent(trimmed)}`, signal);
  }
}
