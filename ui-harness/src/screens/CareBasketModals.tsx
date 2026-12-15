// @ui-harness
import React, { useEffect, useState } from "react";
import { PERMISSION_PREVIEW_TEXT } from "../fixtures";
import { StatusBadge } from "../primitives";
import type { HarnessState } from "./CareBasketWorkspace";

function useEscapeClose(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
}

export function PermissionPromptModal(props: { open: boolean; onClose: (decision: string) => void }) {
  useEscapeClose(props.open, () => props.onClose("declined"));
  if (!props.open) return null;
  return (
    <div className="cb-scrim" role="dialog" aria-modal="true" aria-label="Site Permission Request">
      <div className="cb-modal cb-stack">
        <div><StatusBadge tone="privacy" label="Site Permission Request" /></div>
        <h2 className="cb-h2">Allow CareBasket to check CivicRx Commons?</h2>
        <p className="cb-muted">Only this exact message will be sent to CivicRx Commons (nothing hidden):</p>
        <div className="cb-row" style={{ fontWeight: 600 }}>{PERMISSION_PREVIEW_TEXT}</div>
        <div className="cb-inline">
          <StatusBadge tone="success" label="Exact Income Not Sent" />
          <StatusBadge tone="success" label="Allergies Not Sent" />
          <StatusBadge tone="success" label="Doctor Notes Not Sent" />
        </div>
        <div className="cb-inline">
          <button type="button" className="cb-btn cb-btn-primary" onClick={() => props.onClose("allow-once")}>Allow Once</button>
          <button type="button" className="cb-btn cb-btn-secondary" onClick={() => props.onClose("always-allow")}>Always Allow</button>
          <button type="button" className="cb-btn cb-btn-ghost" onClick={() => props.onClose("declined")}>No Thanks</button>
        </div>
      </div>
    </div>
  );
}

export function DoctorPrintSheetModal(props: { open: boolean; state?: HarnessState; requireConfirm?: boolean; onClose: () => void }) {
  const [confirmed, setConfirmed] = useState(!props.requireConfirm);
  const [receiptChecked, setReceiptChecked] = useState(false);
  useEffect(() => { setConfirmed(!props.requireConfirm); }, [props.requireConfirm, props.state]);
  useEscapeClose(props.open, props.onClose);
