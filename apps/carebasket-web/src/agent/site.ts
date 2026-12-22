import {
  EngineBootAdapter,
  TransportEgressInterceptor,
  type CognizantEngineHandle,
  type CognizantRuntimeModule,
  type UiConsentPromptFn,
} from "@carebasket/runtime-bridge";
import { careBasketStore, selectCareBasketSlyData } from "../store/carebasket.store.ts";

export const AssistantMount = {
  GREETING: "Hi! I am CareBasket Concierge. Ask me to find AB-rated generics, subsidies, or GreenLeaf cost-plus quotes.",
  DIALOGS: {
    consentTitle: "Review Outbound Request",
    consentSubtitle: "No raw income, allergies, or clinical notes are shared.",
    cancelLabel: "Cancel Waiting Turn",
  },
  review: (summary: string) => ({ title: "Review Proposed Basket Change", summary }),
  reviewDetails: (rows: ReadonlyArray<{ label: string; beforeValue: string; afterValue: string }>) => rows.map((r) => `${r.label}: ${r.beforeValue} -> ${r.afterValue}`),
  consent: (req: { destinationOrigin: string; outboundPayload: string }) => ({
    destinationOrigin: req.destinationOrigin,
    outboundPayload: req.outboundPayload,
    canApprove: req.outboundPayload.length <= 140,
  }),
  focusConsentCard: (root: { querySelector?: (sel: string) => { focus?: () => void } | null } | null) => {
    root?.querySelector?.('[data-consent-card="true"]')?.focus?.();
  },
  keepFocusInChat: (root: { querySelector?: (sel: string) => { focus?: () => void } | null } | null) => {
    root?.querySelector?.('[data-chat-input="true"]')?.focus?.();
  },
} as const;

export async function bootCareBasketSite(opts: {
  originUrl?: string;
  runtimeLoader?: (u: string) => Promise<CognizantRuntimeModule>;
  onConsentPrompt?: UiConsentPromptFn;
  peerGetTimeoutMs?: number;
} = {}): Promise<CognizantEngineHandle | null> {
  if (typeof window === "undefined" && !opts.runtimeLoader) return null;
  const originUrl = opts.originUrl ?? (typeof window !== "undefined" ? window.location.origin : "http://localhost:5173");
  const engine = await new EngineBootAdapter().boot({
    originUrl,
    frontAgentName: "carebasket_concierge",
    mountSelector: "#agent-app",
    settingsSlotSelector: '[data-ns-slot="settings"]',
    sandboxWorkerUrl: new URL("./runtime/sandbox-worker.js", originUrl).href,
    runtimeLoader: opts.runtimeLoader,
  });
  const rawOrigFetch = globalThis.fetch;
  let installedFetch: typeof globalThis.fetch | null = null;
  const interceptor = new TransportEgressInterceptor({
    selfOrigin: originUrl,
    getSlyData: () => selectCareBasketSlyData(careBasketStore.getState()),
    host: {
      get fetch() { return installedFetch ?? rawOrigFetch.bind(globalThis); },
      setFetch(fn) { installedFetch = fn; globalThis.fetch = fn; },
    },
  });
  const unwrapConsent = interceptor.wrapEngineRequestConsent(engine, opts.onConsentPrompt ?? (() => Promise.resolve(false)));
  const uninstallTransport = interceptor.installScopedTransportHooks(opts.peerGetTimeoutMs ?? 6000);
  const origDestroy = engine.destroy?.bind(engine);
  engine.destroy = () => {
    uninstallTransport();
    if (globalThis.fetch === installedFetch) globalThis.fetch = rawOrigFetch;
    installedFetch = null;
    unwrapConsent();
    origDestroy?.();
  };
  return engine;
}
