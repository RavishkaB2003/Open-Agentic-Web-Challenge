import React, { useEffect, useState } from "react";
import { StatusBadge, useEscapeClose, type ViewStatus } from "@carebasket/ui-kit";
import { checkHoldStatusByIdempotency } from "../api";
import type { HoldRecoveryResult } from "../types";

export function HoldStatusPendingModal(props: {
  open: boolean;
  attemptId?: string;
  status?: ViewStatus;
  offline?: boolean;
  onCheckStatus?: (attemptId: string) => Promise<HoldRecoveryResult>;
  onClose: () => void;
}) {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [confirmDismiss, setConfirmDismiss] = useState(false);
  useEffect(() => {
    setConfirmDismiss(props.status === "destructive-confirm");
    if (props.status === "success") setStatusMsg("Good news — your pickup hold GL-7K4M9P2X is confirmed!");
    else if (props.status === "loading") setStatusMsg("Hold is still finishing at GreenLeaf Pharmacy — check again in 3 seconds.");
    else if (props.status === "error") setStatusMsg("Still unable to reach GreenLeaf Pharmacy. Your pending check stays saved in this tab.");
    else if (props.status === "permission-denied") setStatusMsg("Saved check link expired — please start a fresh pickup hold.");
    else setStatusMsg(null);
  }, [props.status]);
  useEscapeClose(props.open, props.onClose);
  if (!props.open || props.status === "empty") return null;

  async function handleCheck() {
    setChecking(true);
    try {
      const runner = props.onCheckStatus ?? checkHoldStatusByIdempotency;
      const res = await runner(props.attemptId ?? "pending-attempt");
      setStatusMsg(res.message);
    } catch {
      setStatusMsg("Still unable to reach GreenLeaf Pharmacy. Your pending check stays saved in this tab.");
    } finally {
      setChecking(false);
    }
  }
  const isOffline = props.offline || props.status === "offline";
  return (
    <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="Check Your GreenLeaf Pickup Hold">
      <div className="cb-modal cb-card-warning cb-stack">
        <div><StatusBadge tone={props.status === "success" ? "success" : "warning"} label={props.status === "success" ? "Hold Confirmed" : "Status Pending"} /></div>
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
              {checking || props.status === "loading" ? "Checking..." : "Check Hold Status"}
            </button>
            <button type="button" className="cb-btn cb-btn-secondary" onClick={() => setConfirmDismiss(true)}>Keep Shopping</button>
          </div>
        )}
      </div>
    </div>
  );
}
