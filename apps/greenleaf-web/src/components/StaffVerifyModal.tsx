import React, { useState } from "react";
import { StatusBadge, useEscapeClose, type ViewStatus } from "@carebasket/ui-kit";
import type { StaffTicket } from "../api";

export function StaffVerifyModal(props: {
  ticket: StaffTicket | null;
  status: ViewStatus;
  onSubmitLive?: (params: { fullCode: string; targetStatus: "COMPLETED" | "CANCELLED"; pin?: string; overrideCode?: string; expectedVersion: number }) => Promise<{ ok: boolean; message?: string }>;
  onComplete: (ticketId: string, nextStatus: "Completed" | "Cancelled") => void;
  onClose: () => void;
}) {
  const [fullCode, setFullCode] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideCode, setOverrideCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  useEscapeClose(props.ticket !== null, props.onClose);
  if (!props.ticket) return null;

  async function submit(nextStatus: "Completed" | "Cancelled") {
    if (submitting) return;
    if (props.status === "permission-denied") {
      setErrorMsg("Invalid manager override code — please check your code or use the customer's pickup code and PIN.");
      return;
    }
    if (props.status === "error") {
      setErrorMsg("Incorrect 4-digit PIN. Please check the PIN and try again.");
      return;
    }
    if (fullCode.trim().length < 6 || (!overrideCode.trim() && pin.trim().length !== 4)) {
      setErrorMsg("Enter the customer's full pickup code and either their 4-digit PIN or a manager override code.");
      return;
    }
    if (props.onSubmitLive) {
      setSubmitting(true);
      setErrorMsg(null);
      try {
        const res = await props.onSubmitLive({
          fullCode: fullCode.trim(),
          targetStatus: nextStatus === "Completed" ? "COMPLETED" : "CANCELLED",
          pin: pin.trim() || undefined,
          overrideCode: overrideCode.trim() || undefined,
          expectedVersion: props.ticket!.version,
        });
        if (!res.ok) { setErrorMsg(res.message ?? "Unable to update pickup status."); return; }
      } finally { setSubmitting(false); }
    }
    props.onComplete(props.ticket!.id, nextStatus);
    setErrorMsg(null); setFullCode(""); setPin(""); setOverrideCode("");
  }

  return (
    <div className="cb-scrim" role="dialog" aria-modal="true" aria-label="Complete or Cancel Pickup">
      <div className="cb-modal cb-stack" style={{ maxWidth: 500 }}>
        <div><StatusBadge tone="success" label={`Counter Check-In • Ticket ${props.ticket.maskedCode}`} /></div>
        <h2 className="cb-h2">Complete or Cancel Pickup</h2>
        <p className="cb-muted">Enter the customer&apos;s full pickup code and 4-digit PIN to complete checkout or return items to the shelf.</p>
        {errorMsg && <div className="cb-card cb-card-danger" role="alert">{errorMsg}</div>}
        <label className="cb-stack" style={{ gap: 6 }}><strong>Customer Pickup Code</strong>
          <input className="cb-input cb-mono" placeholder="GL-XXXXXXXX" value={fullCode} onChange={(e) => setFullCode(e.target.value.toUpperCase())} />
        </label>
        <label className="cb-stack" style={{ gap: 6 }}><strong>Customer 4-Digit PIN</strong>
          <div className="cb-inline">
            <input className="cb-input cb-mono" style={{ flex: 1 }} inputMode="numeric" maxLength={4} type={showPin ? "text" : "password"} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
            <button type="button" className="cb-btn cb-btn-secondary" onClick={() => setShowPin((v) => !v)}>{showPin ? "Hide PIN" : "Show PIN"}</button>
          </div>
        </label>
        <button type="button" className="cb-btn cb-btn-ghost" style={{ alignSelf: "flex-start" }} onClick={() => setOverrideOpen((v) => !v)}>
          Need help with a locked PIN? Enter Manager Override Code {overrideOpen ? "▴" : "▾"}
        </button>
        {overrideOpen && <input className="cb-input" type="password" aria-label="Manager Override Code" placeholder="Enter manager override code (never saved)" value={overrideCode} onChange={(e) => setOverrideCode(e.target.value)} />}
        <div className="cb-stack" style={{ gap: 8 }}>
          <button type="button" className="cb-btn cb-btn-primary" disabled={submitting} onClick={() => { void submit("Completed"); }}>Confirm Pickup Complete</button>
          <button type="button" className="cb-btn cb-btn-danger" disabled={submitting} onClick={() => { void submit("Cancelled"); }}>Cancel Hold &amp; Return Stock</button>
          <button type="button" className="cb-btn cb-btn-ghost" onClick={props.onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
