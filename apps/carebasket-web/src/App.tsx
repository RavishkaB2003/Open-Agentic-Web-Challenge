import React, { useEffect, useRef, useState } from "react";
import { AccessibilityModeProvider, useOnlineStatus, type ViewStatus } from "@carebasket/ui-kit";
import { bootCareBasketSite } from "./agent/site";
import { careBasketDiffGate } from "./agent/site-actions";
import { careBasketStore } from "./store/carebasket.store";
import { askSavingsHelper } from "./store/carebasket-chat";
import { disposeGreenLeafLauncher, evaluateLiveSubsidies, fetchCarePackSavings, launchGreenLeafWriteWindow } from "./store/carebasket-live";
import { CareBasketWorkspace } from "./components/CareBasketWorkspace";
import { DoctorPrintSheetModal } from "./components/DoctorPrintSheetModal";
import { HoldStatusPendingModal } from "./components/HoldStatusPendingModal";
import { PermissionPromptModal } from "./components/PermissionPromptModal";
import type { SavingsLine } from "./types";

export function App() {
  const offline = !useOnlineStatus();
  const [pack, setPack] = useState("diabetes");
  const [packReloadKey, setPackReloadKey] = useState(0);
  const [liveItems, setLiveItems] = useState<SavingsLine[] | undefined>(undefined);
  const [apiFallback, setApiFallback] = useState(false);
  const [permOpen, setPermOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [pickupCode, setPickupCode] = useState<string | undefined>(undefined);
  const [pendingAttemptId, setPendingAttemptId] = useState<string | null>(null);
  const [helperNote, setHelperNote] = useState<string | undefined>(undefined);
  const [chatReply, setChatReply] = useState<string | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [firewallMsg, setFirewallMsg] = useState<string | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const [pendingDiff, setPendingDiff] = useState(() => careBasketStore.getState().pendingDiffQueue[0] ?? null);

  useEffect(() => {
    mountedRef.current = true;
    const unsub = careBasketStore.subscribe((state) => {
      setPendingDiff(state.pendingDiffQueue[0] ?? null);
      if (state.privateReceipt?.reservationCode) setPickupCode(state.privateReceipt.reservationCode);
    });
    let destroyed = false;
    let engine: { destroy?: () => void } | null = null;
    bootCareBasketSite().then((h) => { if (destroyed) h?.destroy?.(); else engine = h; }).catch(() => undefined);
    return () => { mountedRef.current = false; destroyed = true; unsub(); chatAbortRef.current?.abort(); disposeGreenLeafLauncher(); engine?.destroy?.(); };
  }, []);

  useEffect(() => {
    let active = true;
    fetchCarePackSavings(pack).then((res) => {
      if (!active) return;
      setLiveItems(res.items);
      setApiFallback(res.offlineFallback);
    });
    return () => { active = false; };
  }, [pack, packReloadKey]);

  async function handlePermissionDecision(decision: string) {
    setPermOpen(false);
    if (decision === "declined") return;
    const res = await evaluateLiveSubsidies();
    setApiFallback(res.offlineFallback);
    if (res.programs.length > 0) setHelperNote(`Matched ${res.programs.length} assistance program(s) privately without sharing exact income.`);
  }

  async function launchGreenLeafReserve() {
    try {
      const outcome = await launchGreenLeafWriteWindow();
      if (outcome.status === "completed") { setPickupCode(outcome.receipt.reservationCode); setPrintOpen(true); }
      else if (outcome.status === "popup_blocked" || outcome.status === "unknown") setPendingAttemptId(outcome.clientAttemptId);
    } catch {
      setHelperNote("Unable to open GreenLeaf Pharmacy right now. Please check your popup settings and try again.");
    }
  }

  async function handleAskQuestion(question: string) {
    chatAbortRef.current?.abort();
    const ctrl = new AbortController();
    chatAbortRef.current = ctrl;
    setFirewallMsg(null);
    setChatBusy(true);
    setChatReply("Thinking...");
    const out = await askSavingsHelper(question, {
      signal: ctrl.signal,
      onDelta: (t) => { if (mountedRef.current && chatAbortRef.current === ctrl) setChatReply(t); },
    });
    if (!mountedRef.current || chatAbortRef.current !== ctrl) return;
    setChatBusy(false);
    if (out.ok) setChatReply(out.text);
    else if (out.blockedByFirewall) { setFirewallMsg(out.message); setChatReply(null); }
    else setChatReply(out.message);
  }

  const status: ViewStatus = offline || apiFallback ? "offline" : "default";
  return (
    <AccessibilityModeProvider initialOrigin="carebasket">
      <CareBasketWorkspace
        status={status}
        initialItems={liveItems}
        helperNotice={helperNote}
        chatReply={chatReply}
        chatBusy={chatBusy}
        firewallBlockedMsg={firewallMsg}
        onAskQuestion={(q) => { void handleAskQuestion(q); }}
        onStopQuestion={() => { chatAbortRef.current?.abort(); chatAbortRef.current = null; setChatBusy(false); setChatReply("Stopped waiting for an answer."); }}
        pendingSuggestion={pendingDiff ? { id: pendingDiff.diffId, summary: pendingDiff.summary } : null}
        onAcceptSuggestion={(id) => careBasketDiffGate.commit(id)}
        onRejectSuggestion={(id) => careBasketDiffGate.discard(id)}
        onPackSelected={(id) => { setPack(id); setPackReloadKey((k) => k + 1); }}
        onWipeAll={() => {
          chatAbortRef.current?.abort();
          chatAbortRef.current = null;
          setChatBusy(false);
          careBasketStore.getState().wipeAllLocalData();
          setPickupCode(undefined);
          setHelperNote(undefined);
          setChatReply(null);
          setFirewallMsg(null);
        }}
        onOpenPermission={() => setPermOpen(true)}
        onOpenPrintSheet={() => setPrintOpen(true)}
        onOpenReserve={() => { void launchGreenLeafReserve(); }}
      />
      <PermissionPromptModal open={permOpen} onClose={(d) => { void handlePermissionDecision(d); }} />
      <DoctorPrintSheetModal open={printOpen} status={status} requireConfirm items={liveItems} pickupCode={pickupCode} onClose={() => setPrintOpen(false)} />
      <HoldStatusPendingModal
        open={pendingAttemptId !== null}
        attemptId={pendingAttemptId ?? undefined}
        offline={offline}
        onClose={() => setPendingAttemptId(null)}
      />
    </AccessibilityModeProvider>
  );
}
