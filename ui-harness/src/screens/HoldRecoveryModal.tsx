// @ui-harness
import React, { useEffect, useState } from "react";
import { checkPendingHoldStatus } from "../api-adapter";
import { StatusBadge } from "../primitives";
import type { HarnessState } from "./CareBasketWorkspace";

export function HoldStatusPendingModal(props: { open: boolean; state?: HarnessState; offline?: boolean; onClose: () => void }) {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [confirmDismiss, setConfirmDismiss] = useState(false);
  useEffect(() => {
    setConfirmDismiss(props.state === "destructive-confirm");
    if (props.state === "success") setStatusMsg("Good news — your pickup hold GL-7K4M9P2X is confirmed!");
    else if (props.state === "loading") setStatusMsg("Hold is still finishing at GreenLeaf Pharmacy — check again in 3 seconds.");
    else if (props.state === "error") setStatusMsg("Still unable to reach GreenLeaf Pharmacy. Your pending check stays saved in this tab.");
    else if (props.state === "permission-denied") setStatusMsg("Saved check link expired — please start a fresh pickup hold.");
    else setStatusMsg(null);
  }, [props.state]);
  useEffect(() => {
    if (!props.open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") props.onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [props.open, props.onClose]);
  if (!props.open || props.state === "empty") return null;

  async function handleCheck() {
    setChecking(true);
    const res = await checkPendingHoldStatus("harness-attempt-001", "found");
    setStatusMsg(res.message);
    setChecking(false);
  }
  const isOffline = props.offline || props.state === "offline";
  return (
    <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="Check Your GreenLeaf Pickup Hold">
      <div className="cb-modal cb-card-warning cb-stack">
        <div><StatusBadge tone={props.state === "success" ? "success" : "warning"} label={props.state === "success" ? "Hold Confirmed" : "Status Pending"} /></div>
        <h2 className="cb-h2">Check Your GreenLeaf Pickup Hold</h2>
        <p style={{ margin: 0 }}>We didn&apos;t get final confirmation back from GreenLeaf Pharmacy. Don&apos;t worry — we haven&apos;t placed a second hold.</p>
        {isOffline && <p className="cb-muted" role="status">Reconnect to the internet to check whether your pickup hold succeeded.</p>}
        {statusMsg && <div className="cb-row" role="status"><strong>{statusMsg}</strong></div>}
        {confirmDismiss ? (
          <div className="cb-row" role="alert">
            <span>Dismissing removes this pending check from your tab. Continue?</span>
            <div className="cb-inline">
              <button type="button" className="cb-btn cb-btn-danger" onClick={props.onClose}>Dismiss Check</button>
              <button type="button" className="cb-btn cb-btn-secondary" onClick={() => setConfirmDismiss(false)}>Keep Checking</button>
            </div>
          </div>
        ) : (
          <div className="cb-inline">
            <button type="button" className="cb-btn cb-btn-primary" disabled={checking || isOffline} onClick={handleCheck}>
              {checking || props.state === "loading" ? "Checking..." : "Check Hold Status"}
            </button>
            <button type="button" className="cb-btn cb-btn-secondary" onClick={() => setConfirmDismiss(true)}>Keep Shopping</button>
          </div>
        )}
      </div>
    </div>
  );
}
