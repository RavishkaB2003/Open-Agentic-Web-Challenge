import { EngineBootAdapter, type CognizantEngineHandle, type CognizantRuntimeModule } from "@carebasket/runtime-bridge";
import "../store/carebasket.store.ts";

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

export async function bootCareBasketSite(opts: { originUrl?: string; runtimeLoader?: (u: string) => Promise<CognizantRuntimeModule> } = {}): Promise<CognizantEngineHandle | null> {
  if (typeof window === "undefined" && !opts.runtimeLoader) return null;
  const originUrl = opts.originUrl ?? (typeof window !== "undefined" ? window.location.origin : "http://localhost:5173");
  const adapter = new EngineBootAdapter();
  return adapter.boot({
    originUrl,
    frontAgentName: "carebasket_concierge",
    mountSelector: "#agent-app",
    settingsSlotSelector: '[data-ns-slot="settings"]',
    sandboxWorkerUrl: new URL("./runtime/sandbox-worker.js", originUrl).href,
    runtimeLoader: opts.runtimeLoader,
  });
}
