import { UuidV4Schema } from "@carebasket/contracts/common";
import { IdempotencyLookupResponseSchema, QuoteRequestSchema, ReservationReceiptDtoSchema, type IdempotencyLookupResponse, type ReservationReceiptDto } from "@carebasket/contracts/pharmacy";
import type { VanillaStoreHandle } from "./store-bridge-registry.ts";

export interface UnknownHoldAttemptState { clientAttemptId: string | null; status: "idle" | "launching" | "popup_blocked" | "unknown" | "completed" | "cancelled"; updatedAtIso: string; }
export interface WriteWindowStoreBridge { unknownOutcomeSlice?: UnknownHoldAttemptState; }
export interface WriteWindowPopupLike { closed: boolean; postMessage: (msg: unknown, targetOrigin: string) => void; close?: () => void; }
export interface WriteWindowHost {
  openWindow: (url: string, name: string, features: string) => WriteWindowPopupLike | null;
  addMessageListener: (fn: (ev: { origin: string; source?: unknown; data: unknown }) => void) => () => void;
  fetch?: typeof globalThis.fetch;
  randomUUID?: () => string;
}
export interface WriteWindowLaunchParams { greenleafOrigin: string; items: ReadonlyArray<{ rxcui: string; quantity: 30 | 60 | 90 }>; pollClosedIntervalMs?: number; timeoutMs?: number; signal?: AbortSignal; }
export type WriteWindowOutcome =
  | { status: "completed"; clientAttemptId: string; receipt: ReservationReceiptDto }
  | { status: "cancelled"; clientAttemptId: string }
  | { status: "popup_blocked"; clientAttemptId: string; retryUrl: string }
  | { status: "unknown"; clientAttemptId: string; reason: string };

function parseCleanBaseUrl(raw: string, errCode: string): URL {
  const u = new URL(raw);
  if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) throw new Error(errCode);
  return u;
}

export class WriteWindowLauncher<TState extends WriteWindowStoreBridge = WriteWindowStoreBridge> {
  private readonly storeHandle: VanillaStoreHandle<TState>;
  private readonly host: WriteWindowHost;
  private activeLaunchId = 0;
  private activeTeardown: ((reason: string) => void) | null = null;

  constructor(storeHandle: VanillaStoreHandle<TState>, host?: WriteWindowHost) {
    this.storeHandle = storeHandle;
    this.host = host ?? {
      openWindow: (u, n, f) => (typeof window !== "undefined" ? (window.open(u, n, f) as WriteWindowPopupLike | null) : null),
      addMessageListener: (fn) => {
        if (typeof window === "undefined") return () => undefined;
        const h = (e: MessageEvent) => fn({ origin: e.origin, source: e.source, data: e.data });
        window.addEventListener("message", h);
        return () => window.removeEventListener("message", h);
      },
      randomUUID: () => globalThis.crypto.randomUUID(),
    };
  }

  private setAttempt(clientAttemptId: string | null, status: UnknownHoldAttemptState["status"]): void {
    this.storeHandle.setState?.((prev) => ({ ...prev, unknownOutcomeSlice: { clientAttemptId, status, updatedAtIso: new Date().toISOString() } }));
  }

  dispose(): void {
    this.activeLaunchId += 1;
    this.activeTeardown?.("LAUNCHER_DISPOSED");
    this.activeTeardown = null;
  }

  launchSync(params: WriteWindowLaunchParams): Promise<WriteWindowOutcome> {
    const expectedOrigin = parseCleanBaseUrl(params.greenleafOrigin, "INVALID_GREENLEAF_ORIGIN").origin;
    const validatedItems = QuoteRequestSchema.parse({ items: params.items }).items.map(({ rxcui, quantity }) => ({ rxcui, quantity }));
    this.activeTeardown?.("SUPERSEDED_BY_NEW_LAUNCH");
    this.activeTeardown = null;
    const launchId = ++this.activeLaunchId;
    const popupUrl = new URL("/bridge/reserve-popup.html", expectedOrigin).href;
    const clientAttemptId = UuidV4Schema.parse((this.host.randomUUID ?? (() => globalThis.crypto.randomUUID()))());
    this.setAttempt(clientAttemptId, "launching");

    const popup = this.host.openWindow(popupUrl, "carebasket_greenleaf_reserve", "popup=yes,width=520,height=720");
    if (!popup) {
      this.setAttempt(clientAttemptId, "popup_blocked");
      return Promise.resolve({ status: "popup_blocked", clientAttemptId, retryUrl: popupUrl });
    }

    return new Promise<WriteWindowOutcome>((resolve) => {
      let settled = false;
      let initSent = false;
      let closeTimer: ReturnType<typeof setInterval> | undefined;
      let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
      let unsub: () => void = () => undefined;
      const onSignalAbort = () => finish({ status: "unknown", clientAttemptId, reason: "LAUNCH_ABORTED" });
      const finish = (outcome: WriteWindowOutcome) => {
        if (settled) return;
        settled = true;
        if (closeTimer !== undefined) clearInterval(closeTimer);
        if (timeoutTimer !== undefined) clearTimeout(timeoutTimer);
        params.signal?.removeEventListener("abort", onSignalAbort);
        unsub();
        if (this.activeLaunchId === launchId) {
          this.activeTeardown = null;
          this.setAttempt(clientAttemptId, outcome.status);
        }
        resolve(outcome);
      };
      this.activeTeardown = (reason) => finish({ status: "unknown", clientAttemptId, reason });
      unsub = this.host.addMessageListener((ev) => {
        if (ev.origin !== expectedOrigin || ev.source !== popup) return;
        const data = ev.data && typeof ev.data === "object" ? (ev.data as Record<string, unknown>) : null;
        if (!data) return;
        if (data.type === "BRIDGE_READY" && !initSent) {
          initSent = true;
          try { popup.postMessage({ type: "BRIDGE_INIT", clientAttemptId, items: validatedItems }, expectedOrigin); }
          catch { finish({ status: "unknown", clientAttemptId, reason: "POST_MESSAGE_FAILED" }); }
          return;
        }
        if (data.clientAttemptId !== clientAttemptId) return;
        if (data.type === "BRIDGE_CANCELLED") { finish({ status: "cancelled", clientAttemptId }); return; }
        if (data.type === "BRIDGE_COMPLETE") {
          const parsed = ReservationReceiptDtoSchema.safeParse(data.receipt);
          if (!parsed.success) { finish({ status: "unknown", clientAttemptId, reason: "INVALID_RECEIPT" }); return; }
          if (parsed.data.clientAttemptId !== clientAttemptId) { finish({ status: "unknown", clientAttemptId, reason: "RECEIPT_ATTEMPT_MISMATCH" }); return; }
          finish({ status: "completed", clientAttemptId, receipt: parsed.data });
        }
      });
      if (params.signal?.aborted) { onSignalAbort(); return; }
      params.signal?.addEventListener("abort", onSignalAbort, { once: true });
      closeTimer = setInterval(() => { if (popup.closed) finish({ status: "unknown", clientAttemptId, reason: "POPUP_CLOSED" }); }, params.pollClosedIntervalMs ?? 250);
      timeoutTimer = setTimeout(() => finish({ status: "unknown", clientAttemptId, reason: "BRIDGE_TIMEOUT" }), params.timeoutMs ?? 120_000);
    });
  }

  async pollIdempotencyStatus(apiBaseUrl: string, clientAttemptId: string): Promise<IdempotencyLookupResponse> {
    if (!UuidV4Schema.safeParse(clientAttemptId).success) throw new Error("INVALID_CLIENT_ATTEMPT_ID");
    const base = parseCleanBaseUrl(apiBaseUrl, "INVALID_API_BASE_URL");
    const url = new URL(`/api/pharmacy/reservations/by-idempotency/${encodeURIComponent(clientAttemptId)}`, base).href;
    const fetchImpl = this.host.fetch ?? ((...a: Parameters<typeof globalThis.fetch>) => globalThis.fetch(...a));
    const res = await fetchImpl(url, { method: "GET", headers: { accept: "application/json" } });
    if (res.status !== 200 && res.status !== 202) throw new Error(`IDEMPOTENCY_POLL_HTTP_${res.status}`);
    const parsed = IdempotencyLookupResponseSchema.parse(await res.json());
    if (res.status === 202 && !("pending" in parsed && parsed.pending === true)) throw new Error("IDEMPOTENCY_STATUS_MISMATCH");
    if (res.status === 200 && !("found" in parsed)) throw new Error("IDEMPOTENCY_STATUS_MISMATCH");
    if ("found" in parsed && parsed.found && parsed.receipt.clientAttemptId !== clientAttemptId) throw new Error("IDEMPOTENCY_RECEIPT_MISMATCH");
    return parsed;
  }
}
