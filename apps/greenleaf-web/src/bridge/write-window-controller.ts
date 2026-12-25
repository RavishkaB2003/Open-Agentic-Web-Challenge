import { UuidV4Schema } from "@carebasket/contracts/common";
import type { ReservationReceiptDto } from "@carebasket/contracts/pharmacy";
import { ALLOWED_WRITE_CALLER_ORIGINS, resolveAllowedWriteCallerOrigins } from "./allowed-origins.ts";
import type { QuoteSnapshot, WriteWindowClient } from "./write-window-client.ts";
import type { WriteWindowView, WriteWindowViewCallbacks } from "./write-window-view.ts";

export { ALLOWED_WRITE_CALLER_ORIGINS, resolveAllowedWriteCallerOrigins };
export interface TopLevelWindowLike {
  top: unknown; self: unknown; location: { origin: string };
  opener?: { postMessage: (msg: unknown, targetOrigin: string) => void } | null;
  close?: () => void;
  addEventListener: (type: string, fn: (ev: { origin: string; source?: unknown; data: unknown }) => void) => void;
  removeEventListener?: (type: string, fn: (ev: { origin: string; source?: unknown; data: unknown }) => void) => void;
}
export type WriteWindowSessionOutcome =
  | { ok: true; clientAttemptId: string; receipt: ReservationReceiptDto }
  | { ok: false; cancelled: true; clientAttemptId: string }
  | { ok: false; errorCode: "ORIGIN_DENIED" | "INVALID_ARGS" | "UNKNOWN_OUTCOME" | "QUOTE_FAILED"; message: string; clientAttemptId?: string };

export function assertTopLevelContext(win: Pick<TopLevelWindowLike, "top" | "self">): boolean { return win.top === win && win.self === win; }
export function isAllowedCallerOrigin(origin: string, allowlist: ReadonlyArray<string> = ALLOWED_WRITE_CALLER_ORIGINS): boolean {
  if (!origin || origin === "*") return false;
  try {
    const u = new URL(origin);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) return false;
    return allowlist.includes(u.origin);
  } catch { return false; }
}

export class WriteWindowController {
  private readonly client: WriteWindowClient;
  private readonly view: WriteWindowView;
  private readonly onFinish: (outcome: WriteWindowSessionOutcome) => void;
  private readonly onClose?: () => void;
  private readonly clientAttemptId: string;
  private quote: QuoteSnapshot | null = null;
  private submitting = false;
  private postSubmitAttempted = false;
  private finished = false;

  constructor(opts: { client: WriteWindowClient; viewFactory: (cb: WriteWindowViewCallbacks) => WriteWindowView; clientAttemptId: string; onFinish: (o: WriteWindowSessionOutcome) => void; onClose?: () => void }) {
    this.client = opts.client; this.clientAttemptId = UuidV4Schema.parse(opts.clientAttemptId); this.onFinish = opts.onFinish; this.onClose = opts.onClose;
    this.view = opts.viewFactory({
      onConfirm: (pin, initials) => { void this.handleConfirm(pin, initials); },
      onCancel: () => this.handleCancel(),
      onCheckStatus: () => { void this.handleCheckStatus(); },
      onDone: () => this.handleDone(),
    });
  }
  async loadQuote(items: ReadonlyArray<{ rxcui: string; quantity: 30 | 60 | 90 }>): Promise<void> {
    this.view.renderLoading();
    try { this.quote = await this.client.fetchQuote(items); this.view.renderQuoteForm(this.quote); }
    catch (err) {
      const message = err instanceof Error ? err.message : "Quote failed.";
      this.view.renderError("Unable to Load Quote", message);
      if (!this.finished) { this.finished = true; this.onFinish({ ok: false, errorCode: "QUOTE_FAILED", clientAttemptId: this.clientAttemptId, message }); }
    }
  }
  resumeUnknownOutcome(): void {
    this.postSubmitAttempted = true;
    this.view.renderUnknownOutcome(this.clientAttemptId, "Previous hold attempt needs verification. Check whether your hold completed.");
  }
  async handleConfirm(pin: string, initials: string | null): Promise<void> {
    if (this.submitting || this.finished || !this.quote) return;
    if (!/^\d{4}$/.test(pin)) { this.view.renderQuoteForm(this.quote, { error: "Enter a 4-digit numeric PIN." }); return; }
    if (initials !== null && !/^[A-Z]{2,3}$/.test(initials)) { this.view.renderQuoteForm(this.quote, { error: "Counter initials must be 2-3 uppercase letters." }); return; }
    this.submitting = true; this.postSubmitAttempted = true;
    this.view.renderQuoteForm(this.quote, { submitting: true });
    let result: Awaited<ReturnType<WriteWindowClient["submitReservation"]>>;
    try {
      result = await this.client.submitReservation({ clientAttemptId: this.clientAttemptId, quote: this.quote, pin, counterInitials: initials });
    } catch {
      this.view.renderUnknownOutcome(this.clientAttemptId, "Unexpected error after submit. Do not re-submit — check whether your hold completed.");
      return;
    } finally { this.submitting = false; }
    if (result.outcome === "confirmed") {
      this.finished = true; this.view.renderReceipt(result.receipt);
      this.onFinish({ ok: true, clientAttemptId: this.clientAttemptId, receipt: result.receipt });
      return;
    }
    if (result.outcome === "rejected") { this.postSubmitAttempted = false; this.view.renderQuoteForm(this.quote, { error: result.message }); return; }
    this.view.renderUnknownOutcome(this.clientAttemptId, "Network interrupted after submit. Do not re-submit — check whether your hold completed.");
  }
  handleCancel(): void {
    if (this.submitting || this.finished || this.postSubmitAttempted) return;
    this.finished = true; this.client.clearPersistedAttemptId();
    this.onFinish({ ok: false, cancelled: true, clientAttemptId: this.clientAttemptId });
  }
  async handleCheckStatus(): Promise<void> {
    if (this.submitting || this.finished) return;
    this.view.renderUnknownOutcome(this.clientAttemptId, "Checking GreenLeaf hold status...", true);
    try {
      const lookup = await this.client.pollHoldStatus(this.clientAttemptId);
      if ("pending" in lookup && lookup.pending) { this.view.renderUnknownOutcome(this.clientAttemptId, `Hold is still processing. Retry in ${lookup.retryAfterSeconds}s.`); return; }
      if ("found" in lookup && lookup.found) { this.finished = true; this.view.renderReceipt(lookup.receipt); this.onFinish({ ok: true, clientAttemptId: this.clientAttemptId, receipt: lookup.receipt }); return; }
      this.postSubmitAttempted = false;
      if (this.quote) this.view.renderQuoteForm(this.quote, { error: "No hold was created. You may confirm again safely." });
    } catch { this.view.renderUnknownOutcome(this.clientAttemptId, "Still unable to reach GreenLeaf. Try Check Hold Status again."); }
  }
  handleDone(): void {
    if (!this.finished) { this.finished = true; this.onFinish({ ok: false, errorCode: "UNKNOWN_OUTCOME", clientAttemptId: this.clientAttemptId, message: "Window closed with unverified hold outcome." }); }
    this.onClose?.();
  }
}
