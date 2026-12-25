import React from "react";
import { formatUsd, StatusBadge } from "@carebasket/ui-kit";

export function PickupHoldBlockedNotice(props: { onClose: () => void }) {
  return (
    <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="Security Protection Notice">
      <div className="cb-modal cb-card-danger cb-stack" style={{ maxWidth: 460 }}>
        <div><StatusBadge tone="danger" label="Window Blocked for Your Safety" /></div>
        <h2 className="cb-h2">Open Directly in GreenLeaf Pharmacy</h2>
        <p style={{ margin: 0 }}>For your protection, pickup confirmation can only open in GreenLeaf Pharmacy&apos;s own window.</p>
        <div><button type="button" className="cb-btn cb-btn-secondary" onClick={props.onClose}>Close Window</button></div>
      </div>
    </div>
  );
}

export function PickupHoldEmptyNotice(props: { onClose: () => void }) {
  return (
    <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="No Medications Selected">
      <div className="cb-modal cb-stack" style={{ maxWidth: 460 }}>
        <h2 className="cb-h2">No Medications Selected</h2>
        <p className="cb-muted">No medications were included in this reservation request.</p>
        <div><button type="button" className="cb-btn cb-btn-secondary" onClick={props.onClose}>Close Window</button></div>
      </div>
    </div>
  );
}

export function PickupHoldReceiptDialog(props: { claimCode: string; totalCents?: number; onClose: () => void }) {
  return (
    <div className="cb-scrim" role="dialog" aria-modal="true" aria-label="Pickup Hold Confirmed">
      <div className="cb-modal cb-stack" style={{ maxWidth: 480 }}>
        <div><StatusBadge tone="success" label="Hold Confirmed" /></div>
        <h2 className="cb-h2">Your Medications Are Reserved!</h2>
        <div className="cb-card cb-card-success cb-stack" style={{ padding: 16 }}>
          <span className="cb-muted">Your Private Pickup Code (show with your 4-digit PIN):</span>
          <strong className="cb-mono" style={{ fontSize: 26, color: "var(--cb-action-text)" }}>{props.claimCode}</strong>
        </div>
        <p className="cb-muted">Total at Pickup: {formatUsd(props.totalCents ?? 1580)} • Held for 24 hours • Pay at the GreenLeaf counter when you bring your prescription.</p>
        <div className="cb-inline">
          <button type="button" className="cb-btn cb-btn-primary" onClick={() => navigator.clipboard?.writeText(props.claimCode)}>Copy Pickup Code</button>
          <button type="button" className="cb-btn cb-btn-secondary" onClick={props.onClose}>Back to Storefront</button>
        </div>
      </div>
    </div>
  );
}

export function StockUpdatedDialog(props: { onReview: () => void; onCancel: () => void }) {
  return (
    <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="Shelf Stock Just Changed">
      <div className="cb-modal cb-card-danger cb-stack" style={{ maxWidth: 460 }}>
        <div><StatusBadge tone="danger" label="Inventory Updated" /></div>
        <h2 className="cb-h2">Shelf Stock Just Changed</h2>
        <p style={{ margin: 0 }}>Atorvastatin 20 mg availability was just updated ($7.60 price unchanged). Review your latest hold summary before confirming.</p>
        <div className="cb-inline">
          <button type="button" className="cb-btn cb-btn-primary" onClick={props.onReview}>Review Updated Hold</button>
          <button type="button" className="cb-btn cb-btn-ghost" onClick={props.onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
