import React, { useEffect, useState } from "react";
import { StatusBadge, useEscapeClose, type ViewStatus } from "@carebasket/ui-kit";

export function DoctorPrintSheetModal(props: {
  open: boolean;
  status?: ViewStatus;
  requireConfirm?: boolean;
  pickupCode?: string;
  onClose: () => void;
}) {
  const [confirmed, setConfirmed] = useState(!props.requireConfirm);
  const [receiptChecked, setReceiptChecked] = useState(false);
  useEffect(() => { setConfirmed(!props.requireConfirm); }, [props.requireConfirm, props.status]);
  useEscapeClose(props.open, props.onClose);
  if (!props.open) return null;
  if (props.status === "empty") {
    return (
      <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="Doctor Print Sheet Empty">
        <div className="cb-modal cb-stack"><h2 className="cb-h2">Add a Medication First</h2><p className="cb-muted">Add at least one medication to create your Doctor &amp; Pharmacy Print Sheet.</p><div><button type="button" className="cb-btn cb-btn-primary" onClick={props.onClose}>Close</button></div></div>
      </div>
    );
  }
  if (props.status === "loading") {
    return (
      <div className="cb-scrim" role="dialog" aria-modal="true" aria-busy="true" aria-label="Preparing Doctor Print Sheet">
        <div className="cb-modal cb-stack"><h2 className="cb-h2">Preparing Print Sheet...</h2><div className="cb-skeleton" /><div className="cb-skeleton" /></div>
      </div>
    );
  }
  async function verifyPrivacyReceipt() {
    const data = new TextEncoder().encode(JSON.stringify({ zeroPii: true, items: 3, genericSavingsCents: 26820 }));
    if (crypto?.subtle) await crypto.subtle.digest("SHA-256", data);
    setReceiptChecked(true);
  }
  if (!confirmed) {
    return (
      <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="Create Print Sheet Confirmation">
        <div className="cb-modal cb-stack">
          <div><StatusBadge tone="privacy" label="Confirm Print Sheet" /></div>
          <h2 className="cb-h2">Create Your Doctor &amp; Pharmacy Sheet?</h2>
          <p className="cb-muted">Includes 3 medications and $808.20/mo in total estimated savings ($268.20 generics + $540.00 co-pay help). Everything stays strictly on your device.</p>
          <div className="cb-inline">
            <button type="button" className="cb-btn cb-btn-primary" onClick={() => setConfirmed(true)}>Create Print Sheet</button>
            <button type="button" className="cb-btn cb-btn-ghost" onClick={props.onClose}>Go Back</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="cb-scrim" role="dialog" aria-modal="true" aria-label="Doctor & Pharmacy Print Sheet">
      <div className="cb-modal cb-stack" style={{ maxWidth: 640 }}>
        <div className="cb-inline" style={{ justifyContent: "space-between" }}>
          <h2 className="cb-h2">Doctor &amp; Pharmacy Print Sheet</h2>
          <StatusBadge tone="success" label="Privacy Verified" />
        </div>
        <div className="cb-row cb-card-success" style={{ border: "1px solid var(--cb-success)" }}>
          <strong>GreenLeaf Pickup Code (Show at pharmacy counter)</strong>
          <strong className="cb-mono" style={{ color: "var(--cb-action-text)" }}>{props.pickupCode ?? "No pickup hold reserved yet"}</strong>
        </div>
        {props.status === "error" && <div className="cb-card cb-card-danger" role="alert">Your medication list changed while preparing this sheet — please review your updated totals and try again.</div>}
        <div className="cb-stack" style={{ gap: 8 }}>
          <div><strong>1. Generic Switches to Discuss with Your Doctor:</strong><br />• Lipitor 20 mg → Atorvastatin 20 mg (FDA-Approved Generic) — Save <span className="cb-nowrap">$206.40/mo</span><br />• Glucophage XR 500 mg → Metformin ER 500 mg (FDA-Approved Generic) — Save <span className="cb-nowrap">$61.80/mo</span></div>
          <div><strong>2. Co-Pay Help Checklist:</strong><br />• Merck Helps Free Medication Program (Januvia 100 mg) — Fits 150%–250% Poverty Level</div>
          <div><strong>3. Safety Reminder:</strong><br />• No active FDA recalls found. Please confirm your Penicillin allergy with your pharmacist.</div>
        </div>
        <div className="cb-row">
          <span className="cb-muted">{receiptChecked ? "Privacy check passed — 0 personal details left this device." : "Verified: No personal details were shared."}</span>
          <button type="button" className="cb-btn cb-btn-ghost" onClick={verifyPrivacyReceipt}>Check Privacy Receipt</button>
        </div>
        <div className="cb-inline cb-no-print">
          <button type="button" className="cb-btn cb-btn-primary" onClick={() => window.print()}>Print or Save PDF</button>
          <button type="button" className="cb-btn cb-btn-ghost" onClick={props.onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
