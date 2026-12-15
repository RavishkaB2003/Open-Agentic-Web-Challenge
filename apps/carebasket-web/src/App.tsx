import React, { useState } from "react";
import { AccessibilityModeProvider, useOnlineStatus, type ViewStatus } from "@carebasket/ui-kit";
import { GREENLEAF_ORIGIN_URL } from "./api";
import { CareBasketWorkspace } from "./components/CareBasketWorkspace";
import { DoctorPrintSheetModal } from "./components/DoctorPrintSheetModal";
import { HoldStatusPendingModal } from "./components/HoldStatusPendingModal";
import { PermissionPromptModal } from "./components/PermissionPromptModal";

export function App() {
  const offline = !useOnlineStatus();
  const [permOpen, setPermOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [pendingAttemptId, setPendingAttemptId] = useState<string | null>(null);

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
