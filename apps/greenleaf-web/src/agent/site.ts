import { EngineBootAdapter, type CognizantEngineHandle, type CognizantRuntimeModule } from "@carebasket/runtime-bridge";
import "../store/greenleaf.store.ts";

export const AssistantMount = {
  GREETING: "Welcome to GreenLeaf Community Pharmacy. Ask about real-time stock, NADAC + $4.00 quotes, or active masked holds.",
  DIALOGS: { consentTitle: "Confirm GreenLeaf Request", cancelLabel: "Cancel" },
  review: (summary: string) => ({ title: "GreenLeaf Summary", summary }),
  reviewDetails: (rows: ReadonlyArray<{ label: string; value: string }>) => rows.map((r) => `${r.label}: ${r.value}`),
  consent: (req: { destinationOrigin: string; outboundPayload: string }) => ({ ...req, canApprove: req.outboundPayload.length <= 140 }),
  focusConsentCard: (root: { querySelector?: (sel: string) => { focus?: () => void } | null } | null) => { root?.querySelector?.('[data-consent-card="true"]')?.focus?.(); },
  keepFocusInChat: (root: { querySelector?: (sel: string) => { focus?: () => void } | null } | null) => { root?.querySelector?.('[data-chat-input="true"]')?.focus?.(); },
} as const;

export async function bootGreenLeafSite(opts: { originUrl?: string; runtimeLoader?: (u: string) => Promise<CognizantRuntimeModule> } = {}): Promise<CognizantEngineHandle | null> {
  if (typeof window === "undefined" && !opts.runtimeLoader) return null;
  const originUrl = opts.originUrl ?? (typeof window !== "undefined" ? window.location.origin : "http://[::1]:5175");
  return new EngineBootAdapter().boot({
    originUrl,
    frontAgentName: "greenleaf_pharmacist_desk",
    mountSelector: "#agent-app",
    settingsSlotSelector: '[data-ns-slot="settings"]',
    sandboxWorkerUrl: new URL("./runtime/sandbox-worker.js", originUrl).href,
    runtimeLoader: opts.runtimeLoader,
  });
}
