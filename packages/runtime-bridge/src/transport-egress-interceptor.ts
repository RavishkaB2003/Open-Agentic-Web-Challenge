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
  private readonly onDecision?: (ev: { channel: string; target: string; decision: EgressFirewallDecision }) => void;
  private readonly host: { readonly fetch: typeof globalThis.fetch; setFetch: (fn: typeof globalThis.fetch) => void };

  constructor(opts: {
    getSlyData: () => SlyDataContext;
    selfOrigin?: string;
    onDecision?: (ev: { channel: string; target: string; decision: EgressFirewallDecision }) => void;
    host?: { readonly fetch: typeof globalThis.fetch; setFetch: (fn: typeof globalThis.fetch) => void };
  }) {
    this.getSlyData = opts.getSlyData;
    this.selfOrigin = opts.selfOrigin ?? "";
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
      const targetQuery = decodeSafeUrlPart(req.target.includes("?") ? req.target.slice(req.target.indexOf("?")) : "");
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
        const d = this.inspectText("engine_consent", req.target, cloned.serialized, false);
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
    const wrapped: typeof globalThis.fetch = async (input, init) => {
      const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(rawUrl, this.selfOrigin || "http://localhost");
      const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
      if (parsed.pathname.startsWith("/api/llm/") || parsed.pathname.includes("/byok_router")) return origFetch(input, init);
      if (method === "POST" && /\/mcp$/i.test(parsed.pathname.replace(/\/+$/, ""))) {
        const body = await readMcpBody(input, init);
        if (body === null) throw new Error("FIREWALL_BLOCKED:UNINSPECTABLE_MCP_BODY");
        const decision = evaluateEgressPayload(body, this.getSlyData(), { enforceLengthCap: false });
        this.onDecision?.({ channel: "mcp_fetch", target: parsed.href, decision });
        if (!decision.allowed) throw new Error(`FIREWALL_BLOCKED:${decision.code}:${decision.message}`);
        return origFetch(input, init);
      }
      if (method !== "GET" || (this.selfOrigin && parsed.origin === new URL(this.selfOrigin).origin)) return origFetch(input, init);
      const ctrl = new AbortController();
      if (init?.signal?.aborted) ctrl.abort(init.signal.reason);
      else init?.signal?.addEventListener("abort", () => ctrl.abort(init.signal?.reason), { once: true });
      const timer = setTimeout(() => ctrl.abort(new Error("PEER_GET_TIMEOUT")), peerGetTimeoutMs);
      try { return await origFetch(input, { ...init, signal: ctrl.signal }); } finally { clearTimeout(timer); }
    };
    this.host.setFetch(wrapped);
    return () => { this.host.setFetch(origFetch); };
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
