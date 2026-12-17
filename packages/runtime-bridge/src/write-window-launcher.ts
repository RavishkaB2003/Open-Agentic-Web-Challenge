import { IdempotencyLookupResponseSchema, ReservationReceiptDtoSchema, type IdempotencyLookupResponse, type ReservationReceiptDto } from "@carebasket/contracts/pharmacy";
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
export interface WriteWindowLaunchParams { greenleafOrigin: string; items: ReadonlyArray<{ rxcui: string; quantity: 30 | 60 | 90 }>; pollClosedIntervalMs?: number; timeoutMs?: number; }
export type WriteWindowOutcome =
  | { status: "completed"; clientAttemptId: string; receipt: ReservationReceiptDto }
  | { status: "cancelled"; clientAttemptId: string }
  | { status: "popup_blocked"; clientAttemptId: string; retryUrl: string }
  | { status: "unknown"; clientAttemptId: string; reason: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class WriteWindowLauncher<TState extends WriteWindowStoreBridge = WriteWindowStoreBridge> {
  private readonly storeHandle: VanillaStoreHandle<TState>;
  private readonly host: WriteWindowHost;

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
      fetch: globalThis.fetch.bind(globalThis),
      randomUUID: () => globalThis.crypto.randomUUID(),
    };
  }

  private setAttempt(clientAttemptId: string | null, status: UnknownHoldAttemptState["status"]): void {
    this.storeHandle.setState?.((prev) => ({ ...prev, unknownOutcomeSlice: { clientAttemptId, status, updatedAtIso: new Date().toISOString() } }));
  }

  launchSync(params: WriteWindowLaunchParams): Promise<WriteWindowOutcome> {
    const parsedOrigin = new URL(params.greenleafOrigin);
    if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") throw new Error("INVALID_GREENLEAF_ORIGIN");
    const expectedOrigin = parsedOrigin.origin;
    const popupUrl = new URL("/bridge/reserve-popup.html", expectedOrigin).href;
    const clientAttemptId = (this.host.randomUUID ?? (() => globalThis.crypto.randomUUID()))();
    this.setAttempt(clientAttemptId, "launching");

    const popup = this.host.openWindow(popupUrl, "carebasket_greenleaf_reserve", "popup=yes,width=520,height=720");
    if (!popup) {
      this.setAttempt(clientAttemptId, "popup_blocked");
      return Promise.resolve({ status: "popup_blocked", clientAttemptId, retryUrl: popupUrl });
    }

    return new Promise<WriteWindowOutcome>((resolve) => {
      let settled = false;
      let initSent = false;
      const finish = (outcome: WriteWindowOutcome) => {
        if (settled) return;
        settled = true;
        clearInterval(closeTimer);
        clearTimeout(timeoutTimer);
        unsub();
        this.setAttempt(clientAttemptId, outcome.status === "completed" ? "completed" : outcome.status);
        resolve(outcome);
      };
      const unsub = this.host.addMessageListener((ev) => {
        if (ev.origin !== expectedOrigin || ev.source !== popup) return;
        const data = ev.data && typeof ev.data === "object" ? (ev.data as Record<string, unknown>) : null;
        if (!data) return;
        if (data.type === "BRIDGE_READY" && !initSent) { initSent = true; popup.postMessage({ type: "BRIDGE_INIT", clientAttemptId, items: params.items }, expectedOrigin); return; }
        if (data.clientAttemptId !== clientAttemptId) return;
        if (data.type === "BRIDGE_CANCELLED") { finish({ status: "cancelled", clientAttemptId }); return; }
        if (data.type === "BRIDGE_COMPLETE") {
          const parsed = ReservationReceiptDtoSchema.safeParse(data.receipt);
          finish(parsed.success ? { status: "completed", clientAttemptId, receipt: parsed.data } : { status: "unknown", clientAttemptId, reason: "INVALID_RECEIPT" });
        }
      });
      const closeTimer = setInterval(() => { if (popup.closed) finish({ status: "unknown", clientAttemptId, reason: "POPUP_CLOSED" }); }, params.pollClosedIntervalMs ?? 250);
      const timeoutTimer = setTimeout(() => finish({ status: "unknown", clientAttemptId, reason: "BRIDGE_TIMEOUT" }), params.timeoutMs ?? 120_000);
    });
  }

  async pollIdempotencyStatus(apiBaseUrl: string, clientAttemptId: string): Promise<IdempotencyLookupResponse> {
    if (!UUID_RE.test(clientAttemptId)) throw new Error("INVALID_CLIENT_ATTEMPT_ID");
    const base = new URL(apiBaseUrl);
    if (base.protocol !== "http:" && base.protocol !== "https:") throw new Error("INVALID_API_BASE_URL");
    const url = new URL(`/api/pharmacy/reservations/by-idempotency/${encodeURIComponent(clientAttemptId)}`, base).href;
    const fetchImpl = this.host.fetch ?? globalThis.fetch.bind(globalThis);
    const res = await fetchImpl(url, { method: "GET", headers: { accept: "application/json" } });
    if (res.status !== 200 && res.status !== 202) throw new Error(`IDEMPOTENCY_POLL_HTTP_${res.status}`);
    return IdempotencyLookupResponseSchema.parse(await res.json());
  }
}
