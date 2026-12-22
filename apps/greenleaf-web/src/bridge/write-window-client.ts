import { UuidV4Schema } from "@carebasket/contracts/common";
import { CreateReservationRequestSchema, DISPENSING_FEE_CENTS, IdempotencyLookupResponseSchema, QuoteRequestSchema, ReservationReceiptDtoSchema, type IdempotencyLookupResponse, type ReservationReceiptDto } from "@carebasket/contracts/pharmacy";

export const ACTIVE_ATTEMPT_STORAGE_KEY = "gl_active_attempt_id" as const;
export interface QuoteLineSnapshot {
  rxcui: string; displayName: string; quantity: 30 | 60 | 90; unitNadacCents: number;
  dispensingFeeCents: typeof DISPENSING_FEE_CENTS; lineTotalCents: number; availableUnits: number; inStock: boolean; inventoryVersion: number;
}
export interface QuoteSnapshot { pharmacyId: string; quotedAt: string; totalCents: number; lines: QuoteLineSnapshot[]; }
export interface StorageLike { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void; removeItem: (k: string) => void; }
export type SubmitHoldResult =
  | { outcome: "confirmed"; receipt: ReservationReceiptDto }
  | { outcome: "rejected"; status: number; code: string; message: string }
  | { outcome: "unknown"; clientAttemptId: string; reason: string };

function parseCleanBaseUrl(raw: string): URL {
  const u = new URL(raw);
  if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) throw new Error("INVALID_API_BASE_URL");
  return u;
}

function isQuoteSnapshot(raw: unknown): raw is QuoteSnapshot {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  if (typeof o.pharmacyId !== "string" || typeof o.quotedAt !== "string" || typeof o.totalCents !== "number" || !Array.isArray(o.lines) || o.lines.length === 0) return false;
  return o.lines.every((l) => Boolean(l) && typeof l === "object" && typeof (l as QuoteLineSnapshot).rxcui === "string" && typeof (l as QuoteLineSnapshot).inventoryVersion === "number" && (l as QuoteLineSnapshot).dispensingFeeCents === DISPENSING_FEE_CENTS);
}

export class WriteWindowClient {
  private readonly baseUrl: URL;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly storage: StorageLike | null;

  constructor(opts: { apiBaseUrl: string; fetch?: typeof globalThis.fetch; storage?: StorageLike | null }) {
    this.baseUrl = parseCleanBaseUrl(opts.apiBaseUrl);
    this.fetchImpl = opts.fetch ?? ((...a: Parameters<typeof globalThis.fetch>) => globalThis.fetch(...a));
    this.storage = opts.storage !== undefined ? opts.storage : (typeof sessionStorage !== "undefined" ? sessionStorage : null);
  }
  getPersistedAttemptId(): string | null {
    try { const v = this.storage?.getItem(ACTIVE_ATTEMPT_STORAGE_KEY) ?? null; return v && UuidV4Schema.safeParse(v).success ? v : null; }
    catch { return null; }
  }
  clearPersistedAttemptId(): void { try { this.storage?.removeItem(ACTIVE_ATTEMPT_STORAGE_KEY); } catch { /* noop */ } }
  private persistAttemptId(id: string): void { try { this.storage?.setItem(ACTIVE_ATTEMPT_STORAGE_KEY, id); } catch { /* noop */ } }

  async fetchQuote(items: ReadonlyArray<{ rxcui: string; quantity: 30 | 60 | 90 }>): Promise<QuoteSnapshot> {
    const body = QuoteRequestSchema.parse({ items });
    const res = await this.fetchImpl(new URL("/api/pharmacy/quotes", this.baseUrl).href, {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`QUOTE_HTTP_${res.status}`);
    const data: unknown = await res.json();
    if (!isQuoteSnapshot(data)) throw new Error("INVALID_QUOTE_RESPONSE");
    return data;
  }

  async submitReservation(params: { clientAttemptId: string; quote: QuoteSnapshot; pin: string; counterInitials?: string | null }): Promise<SubmitHoldResult> {
    const attemptId = UuidV4Schema.parse(params.clientAttemptId);
    const payload = CreateReservationRequestSchema.parse({
      items: params.quote.lines.map((l) => ({ rxcui: l.rxcui, quantity: l.quantity, expectedInventoryVersion: l.inventoryVersion, quotedUnitNadacCents: l.unitNadacCents })),
      pin: params.pin, counterInitials: params.counterInitials ? params.counterInitials.toUpperCase() : null,
    });
    this.persistAttemptId(attemptId);
    let res: Response;
    try {
      res = await this.fetchImpl(new URL("/api/pharmacy/reservations", this.baseUrl).href, {
        method: "POST", headers: { "content-type": "application/json", accept: "application/json", "idempotency-key": attemptId }, body: JSON.stringify(payload),
      });
    } catch { return { outcome: "unknown", clientAttemptId: attemptId, reason: "NETWORK_DROPPED" }; }
    if (res.status === 200 || res.status === 201) {
      let body: unknown;
      try { body = await res.json(); } catch { return { outcome: "unknown", clientAttemptId: attemptId, reason: "RESPONSE_READ_FAILED" }; }
      const parsed = ReservationReceiptDtoSchema.safeParse(body);
      if (!parsed.success) return { outcome: "unknown", clientAttemptId: attemptId, reason: "INVALID_RECEIPT_BODY" };
      if (parsed.data.clientAttemptId !== attemptId) return { outcome: "unknown", clientAttemptId: attemptId, reason: "RECEIPT_ATTEMPT_MISMATCH" };
      this.clearPersistedAttemptId();
      return { outcome: "confirmed", receipt: parsed.data };
    }
    if (res.status >= 500 || res.status === 202) return { outcome: "unknown", clientAttemptId: attemptId, reason: `HTTP_${res.status}` };
    const errBody = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    if (errBody?.error?.code === "IDEMPOTENCY_IN_FLIGHT") return { outcome: "unknown", clientAttemptId: attemptId, reason: "IDEMPOTENCY_IN_FLIGHT" };
    this.clearPersistedAttemptId();
    return { outcome: "rejected", status: res.status, code: errBody?.error?.code ?? `HTTP_${res.status}`, message: errBody?.error?.message ?? "Hold request rejected." };
  }

  async pollHoldStatus(clientAttemptId: string): Promise<IdempotencyLookupResponse> {
    const attemptId = UuidV4Schema.parse(clientAttemptId);
    const res = await this.fetchImpl(new URL(`/api/pharmacy/reservations/by-idempotency/${encodeURIComponent(attemptId)}`, this.baseUrl).href, {
      method: "GET", headers: { accept: "application/json" },
    });
    if (res.status !== 200 && res.status !== 202) throw new Error(`POLL_HTTP_${res.status}`);
    const parsed = IdempotencyLookupResponseSchema.parse(await res.json());
    if ((res.status === 202 && !("pending" in parsed && parsed.pending)) || (res.status === 200 && !("found" in parsed))) throw new Error("POLL_STATUS_MISMATCH");
    if ("found" in parsed) { if (parsed.found && parsed.receipt.clientAttemptId !== attemptId) throw new Error("POLL_RECEIPT_MISMATCH"); this.clearPersistedAttemptId(); }
    return parsed;
  }
}
