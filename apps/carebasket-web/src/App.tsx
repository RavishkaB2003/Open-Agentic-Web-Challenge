import React, { useEffect, useState } from "react";
import { AccessibilityModeProvider, type ViewStatus } from "@carebasket/ui-kit";
import { GREENLEAF_ORIGIN_URL } from "./api";
import { CareBasketWorkspace } from "./components/CareBasketWorkspace";
import { DoctorPrintSheetModal } from "./components/DoctorPrintSheetModal";
import { HoldStatusPendingModal } from "./components/HoldStatusPendingModal";
import { PermissionPromptModal } from "./components/PermissionPromptModal";

export function App() {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);
  const [permOpen, setPermOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [pendingAttemptId, setPendingAttemptId] = useState<string | null>(null);

  useEffect(() => {
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  function launchGreenLeafReserve() {
    const attemptId = crypto?.randomUUID ? crypto.randomUUID() : `att-${Date.now()}`;
    const url = `${GREENLEAF_ORIGIN_URL}/reserve?attemptId=${encodeURIComponent(attemptId)}`;
    const popup = window.open(url, "greenleaf-pickup-hold", "width=540,height=720,noopener=false");
    if (!popup) setPendingAttemptId(attemptId);
  }

  const status: ViewStatus = offline ? "offline" : "default";
  return (
    <AccessibilityModeProvider initialOrigin="carebasket">
      <CareBasketWorkspace
        status={status}
        onOpenPermission={() => setPermOpen(true)}
        onOpenPrintSheet={() => setPrintOpen(true)}
        onOpenReserve={launchGreenLeafReserve}
      />
      <PermissionPromptModal open={permOpen} onClose={() => setPermOpen(false)} />
      <DoctorPrintSheetModal open={printOpen} status={status} requireConfirm onClose={() => setPrintOpen(false)} />
      <HoldStatusPendingModal
        open={pendingAttemptId !== null}
        attemptId={pendingAttemptId ?? undefined}
        offline={offline}
        onClose={() => setPendingAttemptId(null)}
      />
    </AccessibilityModeProvider>
  );
}
