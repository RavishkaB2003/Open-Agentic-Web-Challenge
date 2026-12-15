// @ui-harness
import React, { useEffect, useState } from "react";
import { submitPickupHold } from "../api-adapter";
import { StatusBadge } from "../primitives";
import type { HarnessState } from "./CareBasketWorkspace";

export type GreenLeafModal = "none" | "confirm" | "receipt" | "stock-updated";

export function PickupHoldDialogs(props: {
  modal: GreenLeafModal; state?: HarnessState; offline?: boolean; simulateConflict?: boolean;
  onChangeModal: (next: GreenLeafModal) => void;
}) {
  const [pin, setPin] = useState("4829");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [claimCode, setClaimCode] = useState("GL-7K4M9P2X");
  useEffect(() => {
    if (props.modal === "none") return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") props.onChangeModal("none"); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [props.modal, props.onChangeModal]);
  if (props.modal === "none") return null;
  if (props.state === "permission-denied") {
    return (
      <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="Security Protection Notice">
        <div className="cb-modal cb-card-danger cb-stack" style={{ maxWidth: 460 }}>
          <div><StatusBadge tone="danger" label="Window Blocked for Your Safety" /></div>
          <h2 className="cb-h2">Open Directly in GreenLeaf Pharmacy</h2>
          <p style={{ margin: 0 }}>For your protection, pickup confirmation can only open in GreenLeaf Pharmacy&apos;s own window.</p>
          <div><button type="button" className="cb-btn cb-btn-secondary" onClick={() => props.onChangeModal("none")}>Close Window</button></div>
        </div>
      </div>
    );
  }
  if (props.state === "empty") {
    return (
      <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="No Medications Selected">
        <div className="cb-modal cb-stack" style={{ maxWidth: 460 }}>
          <h2 className="cb-h2">No Medications Selected</h2>
          <p className="cb-muted">No medications were included in this reservation request.</p>
          <div><button type="button" className="cb-btn cb-btn-secondary" onClick={() => props.onChangeModal("none")}>Close Window</button></div>
        </div>
      </div>
    );
  }

  async function handleConfirm() {
    if (submitting || pin.length !== 4) return;
    setSubmitting(true);
    const out = await submitPickupHold({ pin, attemptId: "attempt-gl-001", simulate: props.simulateConflict ? "409" : "ok" });
    setSubmitting(false);
    if (out.kind === "stock_updated") props.onChangeModal("stock-updated");
    else if (out.kind === "confirmed") { setClaimCode(out.code); props.onChangeModal("receipt"); }
  }

  if (props.modal === "receipt") {
    return (
      <div className="cb-scrim" role="dialog" aria-modal="true" aria-label="Pickup Hold Confirmed">
        <div className="cb-modal cb-stack" style={{ maxWidth: 480 }}>
          <div><StatusBadge tone="success" label="Hold Confirmed" /></div>
          <h2 className="cb-h2">Your Medications Are Reserved!</h2>
          <div className="cb-card cb-card-success cb-stack" style={{ padding: 16 }}>
            <span className="cb-muted">Your Private Pickup Code (show with your 4-digit PIN):</span>
            <strong className="cb-mono" style={{ fontSize: 26, color: "var(--cb-action-text)" }}>{claimCode}</strong>
          </div>
          <p className="cb-muted">Total at Pickup: $15.80 • Held for 24 hours • Pay at the GreenLeaf counter when you bring your prescription.</p>
          <div className="cb-inline">
            <button type="button" className="cb-btn cb-btn-primary" onClick={() => navigator.clipboard?.writeText(claimCode)}>Copy Pickup Code</button>
            <button type="button" className="cb-btn cb-btn-secondary" onClick={() => props.onChangeModal("none")}>Back to Storefront</button>
          </div>
        </div>
      </div>
    );
  }
  if (props.modal === "stock-updated") {
    return (
      <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="Shelf Stock Just Changed">
        <div className="cb-modal cb-card-danger cb-stack" style={{ maxWidth: 460 }}>
          <div><StatusBadge tone="danger" label="Inventory Updated" /></div>
          <h2 className="cb-h2">Shelf Stock Just Changed</h2>
          <p style={{ margin: 0 }}>Atorvastatin 20 mg availability was just updated ($7.60 price unchanged). Review your latest hold summary before confirming.</p>
          <div className="cb-inline">
            <button type="button" className="cb-btn cb-btn-primary" onClick={() => props.onChangeModal("confirm")}>Review Updated Hold</button>
            <button type="button" className="cb-btn cb-btn-ghost" onClick={() => props.onChangeModal("none")}>Cancel</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="cb-scrim" role="dialog" aria-modal="true" aria-label="Confirm Your Pickup Hold">
      <div className="cb-modal cb-stack" style={{ maxWidth: 480 }}>
        <div className="cb-card cb-card-privacy" style={{ padding: "10px 14px" }}>Direct on GreenLeaf Pharmacy — your 4-digit PIN stays private.</div>
        <h2 className="cb-h2">Confirm Your Pickup Hold</h2>
        <div className="cb-row" style={{ flexDirection: "column", alignItems: "flex-start" }}>
          <div>• Atorvastatin 20 mg (30 tablets) — $3.60 wholesale + $4.00 fee = $7.60<br />• Metformin ER 500 mg (60 tablets) — $4.20 wholesale + $4.00 fee = $8.20</div>
          <strong style={{ color: "var(--cb-action-text)" }}>Total at Pickup: $15.80 (Held for 24 Hours)</strong>
        </div>
        {props.offline && <p className="cb-muted" role="status">You are offline — reconnect to confirm your pickup hold.</p>}
        <label className="cb-stack" style={{ gap: 6 }}>
          <strong>Choose a 4-digit Pickup PIN (required at pharmacy counter)</strong>
          <div className="cb-inline">
            <input className="cb-input cb-mono" style={{ flex: 1 }} inputMode="numeric" maxLength={4} type={showPin ? "text" : "password"} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
            <button type="button" className="cb-btn cb-btn-secondary" onClick={() => setShowPin((v) => !v)}>{showPin ? "Hide PIN" : "Show PIN"}</button>
          </div>
        </label>
        <div className="cb-inline">
          <button type="button" className="cb-btn cb-btn-primary" style={{ flex: 1 }} disabled={submitting || props.state === "loading" || pin.length !== 4 || props.offline} onClick={handleConfirm}>
            {submitting || props.state === "loading" ? "Reserving your medications..." : "Confirm Pickup Hold"}
          </button>
          <button type="button" className="cb-btn cb-btn-ghost" onClick={() => props.onChangeModal("none")}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
