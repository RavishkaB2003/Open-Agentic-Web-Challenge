import { evaluateEgressPayload, type EgressFirewallDecision, type SlyDataContext } from "@carebasket/privacy-firewall";
import { clonePlainEgressValue, decodeSafeUrlPart, validateHttpOrigin } from "./egress-payload-clone.ts";

export interface EngineConsentRequest { target: string; query?: string; payload?: unknown; alwaysAllowed?: boolean; }
export interface EngineConsentResult { allowed: boolean; blockedByFirewall?: boolean; reasonCode?: string; message?: string; }
export interface ConsentEngineLike { alwaysAllowed?: Set<string>; requestConsent: (req: EngineConsentRequest) => Promise<EngineConsentResult>; }
export interface BridgeIframeLike { contentWindow: { postMessage: (message: unknown, targetOrigin: string, transfer?: unknown[]) => void } | null; }
export type UiConsentPromptFn = (req: EngineConsentRequest) => Promise<boolean>;

async function readMcpBody(input: RequestInfo | URL, init?: RequestInit): Promise<string | null> {
  if (typeof init?.body === "string") return init.body;
  if (init?.body instanceof Uint8Array) return new TextDecoder().decode(init.body);
  if (init?.body instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(init.body));
  if (init?.body === undefined && input instanceof Request) return input.clone().text();
  return init?.body === undefined || init?.body === null ? "" : null;
}

export class TransportEgressInterceptor {
  private readonly getSlyData: () => SlyDataContext;
  private readonly selfOrigin: string;
  private readonly llmOrigins: Set<string>;
  private readonly onDecision?: (ev: { channel: string; target: string; decision: EgressFirewallDecision }) => void;
  private readonly host: { readonly fetch: typeof globalThis.fetch; setFetch: (fn: typeof globalThis.fetch) => void };

  constructor(opts: {
    getSlyData: () => SlyDataContext;
    selfOrigin?: string;
    llmApiOrigins?: ReadonlyArray<string>;
    onDecision?: (ev: { channel: string; target: string; decision: EgressFirewallDecision }) => void;
    host?: { readonly fetch: typeof globalThis.fetch; setFetch: (fn: typeof globalThis.fetch) => void };
  }) {
    this.getSlyData = opts.getSlyData;
    this.selfOrigin = opts.selfOrigin ? validateHttpOrigin(opts.selfOrigin) : "";
    this.llmOrigins = new Set((opts.llmApiOrigins ?? []).map((o) => validateHttpOrigin(o)));
    if (this.selfOrigin) this.llmOrigins.add(this.selfOrigin);
    this.onDecision = opts.onDecision;
    this.host = opts.host ?? { get fetch() { return globalThis.fetch.bind(globalThis); }, setFetch: (fn) => { globalThis.fetch = fn; } };
  }

  private inspectText(channel: string, target: string, text: string, enforceLengthCap: boolean): EgressFirewallDecision {
    const decision = evaluateEgressPayload(text, this.getSlyData(), { enforceLengthCap });
    this.onDecision?.({ channel, target, decision });
    return decision;
  }

  wrapEngineRequestConsent(engine: ConsentEngineLike, onUiConsent: UiConsentPromptFn): () => void {
    const orig = engine.requestConsent.bind(engine);
    engine.requestConsent = async (req: EngineConsentRequest): Promise<EngineConsentResult> => {
      const rawTargetQuery = req.target.includes("?") ? req.target.slice(req.target.indexOf("?")) : "";
      const targetQuery = decodeSafeUrlPart(rawTargetQuery.replace(/\+/g, " "));
      if (targetQuery === null) return { allowed: false, blockedByFirewall: true, reasonCode: "EGRESS_FIREWALL_BLOCKED", message: "Malformed target URL" };
      if (targetQuery.length > 1) {
        const d = this.inspectText("engine_consent", req.target, targetQuery, false);
        if (!d.allowed) return { allowed: false, blockedByFirewall: true, reasonCode: d.code, message: d.message };
      }
      if (req.query !== undefined) {
        if (typeof req.query !== "string") return { allowed: false, blockedByFirewall: true, reasonCode: "EGRESS_FIREWALL_BLOCKED", message: "Non-string query" };
        const d = this.inspectText("engine_consent", req.target, req.query, true);
        if (!d.allowed) return { allowed: false, blockedByFirewall: true, reasonCode: d.code, message: d.message };
      }
      let safePayload: unknown = req.payload;
      if (req.payload !== undefined && req.payload !== null) {
        const cloned = clonePlainEgressValue(req.payload);
        if (!cloned.ok) return { allowed: false, blockedByFirewall: true, reasonCode: "EGRESS_FIREWALL_BLOCKED", message: cloned.reason };
        const capPayload = req.query === undefined && typeof req.payload === "string";
        const d = this.inspectText("engine_consent", req.target, cloned.serialized, capPayload);
        if (!d.allowed) return { allowed: false, blockedByFirewall: true, reasonCode: d.code, message: d.message };
        safePayload = cloned.cloned;
      }
      if (!engine.alwaysAllowed?.has(req.target) && !(await onUiConsent(req))) {
        return { allowed: false, blockedByFirewall: false, reasonCode: "VISITOR_DECLINED_CONSENT", message: "Visitor declined" };
      }
      return orig(req.payload !== undefined ? { ...req, payload: safePayload } : req);
    };
    return () => { engine.requestConsent = orig; };
  }

  installScopedTransportHooks(peerGetTimeoutMs = 6000): () => void {
    const origFetch = this.host.fetch;
    const baseOrigin = this.selfOrigin || "http://carebasket.invalid";
    const wrapped: typeof globalThis.fetch = async (input, init) => {
      const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(rawUrl, baseOrigin);
      const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
      const decodedPath = decodeSafeUrlPart(parsed.pathname);
      const decodedSearch = decodeSafeUrlPart(parsed.search.replace(/\+/g, " "));
      if (decodedPath === null || decodedSearch === null) throw new Error("FIREWALL_BLOCKED:MALFORMED_URL_ENCODING");
      const isSelf = parsed.origin === baseOrigin;

      if (/(?:^|\/)mcp(?:\/|$)/i.test(decodedPath)) {
        if (decodedSearch.length > 1) {
          const ds = this.inspectText("mcp_fetch", parsed.href, decodedSearch, false);
          if (!ds.allowed) throw new Error(`FIREWALL_BLOCKED:${ds.code}:${ds.message}`);
        }
        if (method !== "GET" && method !== "HEAD") {
          const body = await readMcpBody(input, init);
          if (body === null) throw new Error("FIREWALL_BLOCKED:UNINSPECTABLE_MCP_BODY");
          const db = this.inspectText("mcp_fetch", parsed.href, body, false);
          if (!db.allowed) throw new Error(`FIREWALL_BLOCKED:${db.code}:${db.message}`);
          return origFetch(input, init);
        }
      } else {
        const isAllowedLlm = (isSelf || this.llmOrigins.has(parsed.origin))
          && (decodedPath.startsWith("/api/llm/") || decodedPath === "/byok_router" || decodedPath.startsWith("/byok_router/"));
        if (isAllowedLlm) return origFetch(input, init);
        if (!isSelf && decodedSearch.length > 1) {
          const dq = this.inspectText("mcp_fetch", parsed.href, decodedSearch, false);
          if (!dq.allowed) throw new Error(`FIREWALL_BLOCKED:${dq.code}:${dq.message}`);
        }
      }
      if (method !== "GET" || isSelf) return origFetch(input, init);
      const ctrl = new AbortController();
      const callerSig = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      const onAbort = () => ctrl.abort(callerSig?.reason);
      if (callerSig?.aborted) onAbort();
      else callerSig?.addEventListener("abort", onAbort, { once: true });
      const timer = setTimeout(() => ctrl.abort(new Error("PEER_GET_TIMEOUT")), peerGetTimeoutMs);
      try { return await origFetch(input, { ...init, signal: ctrl.signal }); } finally {
        clearTimeout(timer);
        callerSig?.removeEventListener("abort", onAbort);
      }
    };
    this.host.setFetch(wrapped);
    let restored = false;
    return () => {
      if (restored) return;
      restored = true;
      if (this.host.fetch === wrapped) this.host.setFetch(origFetch);
    };
  }

  wrapBridgeIframePostMessage(iframe: BridgeIframeLike, expectedOrigin: string): () => void {
    const canonicalOrigin = validateHttpOrigin(expectedOrigin);
    const win = iframe.contentWindow;
    if (!win) return () => undefined;
    const origPost = win.postMessage.bind(win);
    win.postMessage = (message: unknown, targetOrigin: string, transfer?: unknown[]) => {
      if (targetOrigin !== canonicalOrigin) throw new Error("BRIDGE_ORIGIN_MISMATCH");
      if (Array.isArray(transfer) && transfer.length > 0) throw new Error("FIREWALL_BLOCKED:BRIDGE_TRANSFER_FORBIDDEN");
      const cloned = clonePlainEgressValue(message);
      if (!cloned.ok) throw new Error(`FIREWALL_BLOCKED:${cloned.reason}`);
      const d = this.inspectText("bridge_iframe", canonicalOrigin, cloned.serialized, false);
      if (!d.allowed) throw new Error(`FIREWALL_BLOCKED:${d.code}:${d.message}`);
      origPost(cloned.cloned, canonicalOrigin);
    };
    return () => { win.postMessage = origPost; };
  }
}
