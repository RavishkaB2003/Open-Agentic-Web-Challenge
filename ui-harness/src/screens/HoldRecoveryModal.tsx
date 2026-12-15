// @ui-harness
import React, { useState } from "react";
import { checkPendingHoldStatus } from "../api-adapter";
import { StatusBadge } from "../primitives";

export function HoldStatusPendingModal(props: { open: boolean; offline?: boolean; onClose: () => void }) {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  if (!props.open) return null;
  async function handleCheck() {
    setChecking(true);
    const res = await checkPendingHoldStatus("harness-attempt-001", "found");
    setStatusMsg(res.message);
    setChecking(false);
  }
  return (
    <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="Check Your GreenLeaf Pickup Hold">
      <div className="cb-modal cb-card-warning cb-stack">
        <div><StatusBadge tone="warning" label="Status Pending" /></div>
        <h2 className="cb-h2">Check Your GreenLeaf Pickup Hold</h2>
        <p style={{ margin: 0 }}>We didn&apos;t get final confirmation back from GreenLeaf Pharmacy. Don&apos;t worry — we haven&apos;t placed a second hold.</p>
        {statusMsg && <div className="cb-row" role="status"><strong>{statusMsg}</strong></div>}
        <div className="cb-inline">
          <button type="button" className="cb-btn cb-btn-primary" disabled={checking || props.offline} onClick={handleCheck}>
            {checking ? "Checking..." : "Check Hold Status"}
          </button>
          <button type="button" className="cb-btn cb-btn-secondary" onClick={props.onClose}>Keep Shopping</button>
        </div>
      </div>
    </div>
  );
}
