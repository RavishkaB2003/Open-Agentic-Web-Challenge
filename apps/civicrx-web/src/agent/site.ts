import { EngineBootAdapter, type CognizantEngineHandle, type CognizantRuntimeModule } from "@carebasket/runtime-bridge";
import "../store/civicrx.store.ts";

export const AssistantMount = {
  GREETING: "Welcome to CivicRx Commons. Ask for AB-rated generic equivalents, NADAC prices, or coarse FPL subsidies.",
  DIALOGS: { consentTitle: "Confirm CivicRx Query", cancelLabel: "Cancel" },
  review: (summary: string) => ({ title: "CivicRx Summary", summary }),
  reviewDetails: (rows: ReadonlyArray<{ label: string; value: string }>) => rows.map((r) => `${r.label}: ${r.value}`),
  consent: (req: { destinationOrigin: string; outboundPayload: string }) => ({ ...req, canApprove: req.outboundPayload.length <= 140 }),
  focusConsentCard: (root: { querySelector?: (sel: string) => { focus?: () => void } | null } | null) => { root?.querySelector?.('[data-consent-card="true"]')?.focus?.(); },
  keepFocusInChat: (root: { querySelector?: (sel: string) => { focus?: () => void } | null } | null) => { root?.querySelector?.('[data-chat-input="true"]')?.focus?.(); },
} as const;

export async function bootCivicRxSite(opts: { originUrl?: string; runtimeLoader?: (u: string) => Promise<CognizantRuntimeModule> } = {}): Promise<CognizantEngineHandle | null> {
  if (typeof window === "undefined" && !opts.runtimeLoader) return null;
  const originUrl = opts.originUrl ?? (typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:5174");
  return new EngineBootAdapter().boot({
    originUrl,
    frontAgentName: "civicrx_advisor",
    mountSelector: "#agent-app",
    settingsSlotSelector: '[data-ns-slot="settings"]',
    sandboxWorkerUrl: new URL("./runtime/sandbox-worker.js", originUrl).href,
    runtimeLoader: opts.runtimeLoader,
  });
}
