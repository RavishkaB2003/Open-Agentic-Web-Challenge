import React, { useEffect, useState } from "react";
import { formatUsd, useEscapeClose, type ViewStatus } from "@carebasket/ui-kit";
import { submitPickupHoldRequest, type HoldOutcome, type ShelfItem } from "../api";
import {
  PickupHoldBlockedNotice,
  PickupHoldEmptyNotice,
  PickupHoldReceiptDialog,
  StockUpdatedDialog,
} from "./PickupHoldReceipts";

export type GreenLeafModal = "none" | "confirm" | "receipt" | "stock-updated";

export function PickupHoldDialogs(props: {
  modal: GreenLeafModal; status?: ViewStatus; offline?: boolean; selectedItem?: ShelfItem; attemptId?: string; initialClaimCode?: string;
  onSubmitHold?: (input: { itemId?: string; pin: string; attemptId: string }) => Promise<HoldOutcome>;
  onChangeModal: (next: GreenLeafModal) => void;
}) {
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [claimCode, setClaimCode] = useState(props.initialClaimCode ?? "");
  const [lockedTotalCents, setLockedTotalCents] = useState<number | undefined>(undefined);
  const [submitNotice, setSubmitNotice] = useState<{ tone: "danger" | "warning"; message: string } | null>(null);
  useEffect(() => {
    if (props.modal === "confirm" || props.modal === "none") {
      setPin("");
      setShowPin(false);
      setSubmitNotice(null);
      if (props.modal === "confirm") setLockedTotalCents(undefined);
    }
  }, [props.modal, props.selectedItem?.id]);
  useEscapeClose(props.modal !== "none", () => props.onChangeModal("none"));
  if (props.modal === "none") return null;

  const isFramed = typeof window !== "undefined" && window.top !== window;
  if (isFramed || props.status === "permission-denied") {
    return <PickupHoldBlockedNotice onClose={() => props.onChangeModal("none")} />;
  }
  if (props.status === "empty") {
    return <PickupHoldEmptyNotice onClose={() => props.onChangeModal("none")} />;
  }
  if (props.modal === "receipt") {
    return <PickupHoldReceiptDialog claimCode={claimCode || "Pending confirmation"} totalCents={lockedTotalCents ?? props.selectedItem?.totalCents} onClose={() => props.onChangeModal("none")} />;
  }
  if (props.modal === "stock-updated") {
    return <StockUpdatedDialog onReview={() => props.onChangeModal("confirm")} onCancel={() => props.onChangeModal("none")} />;
  }

  async function handleConfirm() {
    if (submitting || pin.length !== 4) return;
    setSubmitting(true);
    setSubmitNotice(null);
    try {
      const runner = props.onSubmitHold ?? submitPickupHoldRequest;
      const attemptId = props.attemptId ?? (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `att-${Date.now()}`);
      const out = await runner({ itemId: props.selectedItem?.id, pin, attemptId });
      if (out.kind === "stock_updated") props.onChangeModal("stock-updated");
      else if (out.kind === "confirmed") { setClaimCode(out.code); setLockedTotalCents(out.totalCents); props.onChangeModal("receipt"); }
      else if (out.kind === "pending_202") setSubmitNotice({ tone: "warning", message: out.message });
      else setSubmitNotice({ tone: "danger", message: out.message });
    } catch {
      setSubmitNotice({ tone: "danger", message: "Unable to reach GreenLeaf Pharmacy. Check your connection and try again." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="cb-scrim" role="dialog" aria-modal="true" aria-label="Confirm Your Pickup Hold">
      <div className="cb-modal cb-stack" style={{ maxWidth: 480 }}>
        <div className="cb-card cb-card-privacy" style={{ padding: "10px 14px" }}>Direct on GreenLeaf Pharmacy — your 4-digit PIN stays private.</div>
        <h2 className="cb-h2">Confirm Your Pickup Hold</h2>
        <div className="cb-row" style={{ flexDirection: "column", alignItems: "flex-start" }}>
          {props.selectedItem ? (
            <>
              <div>• {props.selectedItem.name} — {formatUsd(props.selectedItem.wholesaleCents)} wholesale + {formatUsd(props.selectedItem.feeCents)} fee = {formatUsd(props.selectedItem.totalCents)}</div>
              <strong style={{ color: "var(--cb-action-text)" }}>Total at Pickup: {formatUsd(props.selectedItem.totalCents)} (Held for 24 Hours)</strong>
            </>
          ) : (
            <>
              <div>• Atorvastatin 20 mg (30 tablets) — $3.60 wholesale + $4.00 fee = $7.60<br />• Metformin ER 500 mg (60 tablets) — $4.20 wholesale + $4.00 fee = $8.20</div>
              <strong style={{ color: "var(--cb-action-text)" }}>Total at Pickup: $15.80 (Held for 24 Hours)</strong>
            </>
          )}
        </div>
        {props.offline && <p className="cb-muted" role="status">You are offline — reconnect to confirm your pickup hold.</p>}
        {submitNotice && (
          <div className={`cb-card ${submitNotice.tone === "warning" ? "cb-card-warning" : "cb-card-danger"}`} role="alert">
            {submitNotice.message}
          </div>
        )}
        <label className="cb-stack" style={{ gap: 6 }}><strong>Choose a 4-digit Pickup PIN (required at pharmacy counter)</strong>
          <div className="cb-inline">
            <input className="cb-input cb-mono" style={{ flex: 1 }} inputMode="numeric" maxLength={4} type={showPin ? "text" : "password"} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
            <button type="button" className="cb-btn cb-btn-secondary" onClick={() => setShowPin((v) => !v)}>{showPin ? "Hide PIN" : "Show PIN"}</button>
          </div>
        </label>
        <div className="cb-inline">
          <button type="button" className="cb-btn cb-btn-primary" style={{ flex: 1 }} disabled={submitting || props.status === "loading" || pin.length !== 4 || props.offline} onClick={handleConfirm}>
            {submitting || props.status === "loading" ? "Reserving your medications..." : "Confirm Pickup Hold"}
          </button>
          <button type="button" className="cb-btn cb-btn-ghost" onClick={() => props.onChangeModal("none")}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
