// @ui-harness
import React, { useEffect, useState } from "react";
import { AccessibilityModeProvider, useA11y, type OriginTheme, type ViewStatus } from "@carebasket/ui-kit";
import {
  CareBasketWorkspace,
  DoctorPrintSheetModal,
  HoldStatusPendingModal,
  PermissionPromptModal,
} from "@carebasket/carebasket-web/screens";
import { CivicRxScreen } from "@carebasket/civicrx-web/screens";
import { GreenLeafCustomer, GreenLeafStaff } from "@carebasket/greenleaf-web/screens";
import { checkPendingHoldStatus, DEPENDENCY_FIDELITY, submitPickupHold } from "./api-adapter";

type ScreenKey = "SCR-001" | "SCR-002" | "SCR-003" | "SCR-004" | "SCR-005" | "SCR-006-CUST" | "SCR-006-STAFF" | "SCR-007-CONF" | "SCR-007-RCPT";
type ViewportKey = "full" | "desktop" | "tablet" | "mobile";

const SCREEN_ORIGIN: Record<ScreenKey, OriginTheme> = {
  "SCR-001": "carebasket", "SCR-002": "carebasket", "SCR-003": "carebasket", "SCR-004": "carebasket",
  "SCR-005": "civicrx", "SCR-006-CUST": "greenleaf", "SCR-006-STAFF": "greenleaf", "SCR-007-CONF": "greenleaf", "SCR-007-RCPT": "greenleaf",
};

function HarnessInner() {
  const { mode, setMode, setOrigin, theme, setTheme, reducedMotion, setReducedMotion } = useA11y();
  const params = new URLSearchParams(window.location.search);
  const [screen, setScreen] = useState<ScreenKey>((params.get("screen") as ScreenKey) || "SCR-001");
  const [state, setState] = useState<ViewStatus>((params.get("state") as ViewStatus) || "default");
  const [viewport, setViewport] = useState<ViewportKey>((params.get("viewport") as ViewportKey) || "full");
  const [permOpen, setPermOpen] = useState(screen === "SCR-002");
  const [printOpen, setPrintOpen] = useState(screen === "SCR-003");
  const [recoveryOpen, setRecoveryOpen] = useState(screen === "SCR-004");

  useEffect(() => {
    setOrigin(SCREEN_ORIGIN[screen]);
    setPermOpen(screen === "SCR-002");
    setPrintOpen(screen === "SCR-003");
    setRecoveryOpen(screen === "SCR-004");
  }, [screen, setOrigin]);

  const vpWidth = viewport === "desktop" ? 1440 : viewport === "tablet" ? 768 : viewport === "mobile" ? 375 : undefined;
  const vpClass = viewport === "tablet" ? "cb-vp-tablet" : viewport === "mobile" ? "cb-vp-mobile" : "";

  return (
    <div>
      <nav className="cb-harness-bar cb-no-print" aria-label="UI Harness Controls">
        <strong>UI Harness (Zone B)</strong>
        <select aria-label="Select screen" value={screen} onChange={(e) => setScreen(e.target.value as ScreenKey)}>
          <option value="SCR-001">SCR-001 CareBasket Desk</option>
          <option value="SCR-002">SCR-002 Site Permission</option>
          <option value="SCR-003">SCR-003 Doctor Print Sheet</option>
          <option value="SCR-004">SCR-004 Hold Status Pending</option>
          <option value="SCR-005">SCR-005 CivicRx Commons</option>
          <option value="SCR-006-CUST">SCR-006 GreenLeaf Customer</option>
          <option value="SCR-006-STAFF">SCR-006 GreenLeaf Staff Counter</option>
          <option value="SCR-007-CONF">SCR-007 Pickup Hold Confirm</option>
          <option value="SCR-007-RCPT">SCR-007 Pickup Receipt</option>
        </select>
        <select aria-label="Select state" value={state} onChange={(e) => setState(e.target.value as ViewStatus)}>
          {["default", "empty", "loading", "error", "success", "permission-denied", "offline", "destructive-confirm"].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select aria-label="Select viewport" value={viewport} onChange={(e) => setViewport(e.target.value as ViewportKey)}>
          <option value="full">Full Width</option><option value="desktop">Desktop 1440px</option>
          <option value="tablet">Tablet 768px</option><option value="mobile">Mobile 375px</option>
        </select>
        <button type="button" aria-pressed={theme === "dark"} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "Dark" : "Light"}</button>
        <button type="button" aria-pressed={mode === "large"} onClick={() => setMode(mode === "large" ? "standard" : "large")}>{mode === "large" ? "Large Text: ON" : "Standard Text"}</button>
        <button type="button" aria-pressed={reducedMotion} onClick={() => setReducedMotion(!reducedMotion)}>{reducedMotion ? "Reduced Motion" : "Motion: Normal"}</button>
        <span style={{ marginLeft: "auto", opacity: 0.85 }}>Backend: <strong>{DEPENDENCY_FIDELITY}</strong></span>
      </nav>
      <div className={`cb-viewport-frame ${vpClass}`} style={{ width: vpWidth }}>
        {(screen === "SCR-001" || screen === "SCR-002" || screen === "SCR-003" || screen === "SCR-004") && (
          <>
            <CareBasketWorkspace status={state} compact={viewport === "mobile"}
              onOpenPermission={() => setPermOpen(true)} onOpenPrintSheet={() => setPrintOpen(true)} onOpenReserve={() => setScreen("SCR-007-CONF")} />
            <PermissionPromptModal open={permOpen} onClose={() => setPermOpen(false)} />
            <DoctorPrintSheetModal open={printOpen} status={state} requireConfirm={state === "destructive-confirm"} pickupCode="GL-7K4M9P2X" onClose={() => setPrintOpen(false)} />
            <HoldStatusPendingModal open={recoveryOpen} status={state} offline={state === "offline"}
              onCheckStatus={(id) => checkPendingHoldStatus(id, "found")} onClose={() => setRecoveryOpen(false)} />
          </>
        )}
        {screen === "SCR-005" && <CivicRxScreen status={state} compact={viewport === "mobile"} />}
        {screen === "SCR-006-CUST" && <GreenLeafCustomer key="cust" status={state} compact={viewport === "mobile"} initialModal="none"
          onSubmitHold={(i) => submitPickupHold({ ...i, simulate: state === "error" ? "409" : "ok" })} />}
        {screen === "SCR-006-STAFF" && <GreenLeafStaff key="staff" status={state} compact={viewport === "mobile"} initialVerifyOpen={state === "destructive-confirm" || state === "error" || state === "permission-denied"} />}
        {screen === "SCR-007-CONF" && <GreenLeafCustomer key="conf" status={state} compact={viewport === "mobile"} initialModal="confirm"
          onSubmitHold={(i) => submitPickupHold({ ...i, simulate: state === "error" ? "409" : "ok" })} />}
        {screen === "SCR-007-RCPT" && <GreenLeafCustomer key="rcpt" status={state} compact={viewport === "mobile"} initialModal="receipt" initialClaimCode="GL-7K4M9P2X" />}
      </div>
    </div>
  );
}

export function HarnessApp() {
  return <AccessibilityModeProvider><HarnessInner /></AccessibilityModeProvider>;
}
