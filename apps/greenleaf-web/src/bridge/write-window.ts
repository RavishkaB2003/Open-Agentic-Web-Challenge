import { UuidV4Schema } from "@carebasket/contracts/common";
import { QuoteRequestSchema } from "@carebasket/contracts/pharmacy";
import { WriteWindowClient } from "./write-window-client.ts";
import { WriteWindowView, type DomDocumentLike, type DomElementLike } from "./write-window-view.ts";
import {
  ALLOWED_WRITE_CALLER_ORIGINS,
  assertTopLevelContext,
  isAllowedCallerOrigin,
  resolveAllowedWriteCallerOrigins,
  WriteWindowController,
  type TopLevelWindowLike,
  type WriteWindowSessionOutcome,
} from "./write-window-controller.ts";

export { ALLOWED_WRITE_CALLER_ORIGINS, assertTopLevelContext, isAllowedCallerOrigin, resolveAllowedWriteCallerOrigins, WriteWindowController };

function resolveDefaultApiBase(fallbackOrigin: string): string {
  const envUrl = typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.VITE_API_BASE_URL === "string"
    ? import.meta.env.VITE_API_BASE_URL.trim().replace(/\/+$/, "") : "";
  return envUrl || fallbackOrigin;
}

export const WriteWindow = {
  async start(args: unknown, context: { callerOrigin: string; apiBaseUrl?: string; win?: TopLevelWindowLike; doc?: DomDocumentLike; root?: DomElementLike; allowlist?: ReadonlyArray<string>; fetch?: typeof globalThis.fetch }): Promise<WriteWindowSessionOutcome> {
    const win = context.win ?? (typeof window !== "undefined" ? (window as unknown as TopLevelWindowLike) : null);
    if (!win || !assertTopLevelContext(win) || !isAllowedCallerOrigin(context.callerOrigin, context.allowlist)) {
      return { ok: false, errorCode: "ORIGIN_DENIED", message: "GreenLeaf WriteWindow requires top-level context and an allowed CareBasket caller origin." };
    }
    const parsedArgs = QuoteRequestSchema.safeParse(args);
    if (!parsedArgs.success) return { ok: false, errorCode: "INVALID_ARGS", message: "Invalid basket items for GreenLeaf hold." };
    const doc = context.doc ?? (typeof document !== "undefined" ? (document as unknown as DomDocumentLike) : null);
    const root = context.root ?? (typeof document !== "undefined" ? (document.getElementById("write-window-root") as unknown as DomElementLike | null) : null);
    if (!doc || !root) return { ok: false, errorCode: "INVALID_ARGS", message: "Missing #write-window-root mount." };
    const clientAttemptId = globalThis.crypto.randomUUID();
    const client = new WriteWindowClient({ apiBaseUrl: context.apiBaseUrl ?? resolveDefaultApiBase(win.location.origin), fetch: context.fetch });
    return new Promise<WriteWindowSessionOutcome>((resolve) => {
      const ctrl = new WriteWindowController({ client, clientAttemptId, viewFactory: (cb) => new WriteWindowView(doc, root, cb), onFinish: resolve });
      void ctrl.loadQuote(parsedArgs.data.items);
    });
  },
};

export function bootReservePopup(opts: { win?: TopLevelWindowLike; doc?: DomDocumentLike; root?: DomElementLike; allowlist?: ReadonlyArray<string>; apiBaseUrl?: string; fetch?: typeof globalThis.fetch } = {}): () => void {
  const win = opts.win ?? (window as unknown as TopLevelWindowLike);
  const doc = opts.doc ?? (document as unknown as DomDocumentLike);
  const root = opts.root ?? (document.getElementById("write-window-root") as unknown as DomElementLike);
  const allowlist = opts.allowlist ?? ALLOWED_WRITE_CALLER_ORIGINS;
  if (!assertTopLevelContext(win)) {
    new WriteWindowView(doc, root, { onConfirm: () => undefined, onCancel: () => undefined, onCheckStatus: () => undefined, onDone: () => undefined })
      .renderError("Blocked Framed Context", "GreenLeaf pickup confirmation cannot run inside an iframe.");
    return () => undefined;
  }
  let initialized = false;
  const bootClient = new WriteWindowClient({ apiBaseUrl: opts.apiBaseUrl ?? resolveDefaultApiBase(win.location.origin), fetch: opts.fetch });
  const persistedAttempt = bootClient.getPersistedAttemptId();
  if (persistedAttempt && !win.opener) {
    new WriteWindowController({ client: bootClient, clientAttemptId: persistedAttempt, viewFactory: (cb) => new WriteWindowView(doc, root, cb), onClose: () => win.close?.(), onFinish: () => undefined }).resumeUnknownOutcome();
    return () => undefined;
  }
  const onMsg = (ev: { origin: string; source?: unknown; data: unknown }) => {
    if (initialized || !win.opener || ev.source !== win.opener || !isAllowedCallerOrigin(ev.origin, allowlist)) return;
    const d = ev.data && typeof ev.data === "object" ? (ev.data as Record<string, unknown>) : null;
    if (!d || d.type !== "BRIDGE_INIT") return;
    const attempt = UuidV4Schema.safeParse(d.clientAttemptId);
    const items = QuoteRequestSchema.safeParse({ items: d.items });
    if (!attempt.success || !items.success) return;
    initialized = true;
    const callerOrigin = ev.origin;
    const client = new WriteWindowClient({ apiBaseUrl: opts.apiBaseUrl ?? resolveDefaultApiBase(win.location.origin), fetch: opts.fetch });
    const ctrl = new WriteWindowController({
      client, clientAttemptId: attempt.data,
      viewFactory: (cb) => new WriteWindowView(doc, root, cb),
      onClose: () => win.close?.(),
      onFinish: (outcome) => {
        if (outcome.ok) win.opener?.postMessage({ type: "BRIDGE_COMPLETE", clientAttemptId: outcome.clientAttemptId, receipt: outcome.receipt }, callerOrigin);
        else if ("cancelled" in outcome && outcome.cancelled) { win.opener?.postMessage({ type: "BRIDGE_CANCELLED", clientAttemptId: outcome.clientAttemptId }, callerOrigin); win.close?.(); }
      },
    });
    void ctrl.loadQuote(items.data.items);
  };
  win.addEventListener("message", onMsg);
  for (const origin of allowlist) {
    try { win.opener?.postMessage({ type: "BRIDGE_READY" }, origin); } catch { /* ignore mismatched origin */ }
  }
  return () => win.removeEventListener?.("message", onMsg);
}

if (typeof window !== "undefined" && typeof document !== "undefined" && document.getElementById("write-window-root")) {
  bootReservePopup();
}
