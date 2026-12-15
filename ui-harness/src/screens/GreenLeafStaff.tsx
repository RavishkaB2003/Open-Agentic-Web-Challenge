// @ui-harness
import React, { useEffect, useState } from "react";
import { formatUsd, INITIAL_STAFF_TICKETS, type StaffTicket } from "../fixtures";
import { AppHeader, StatusBadge } from "../primitives";
import type { HarnessState } from "./CareBasketWorkspace";

export function GreenLeafStaff(props: { state: HarnessState; compact?: boolean; initialVerifyOpen?: boolean }) {
  const [tickets, setTickets] = useState<StaffTicket[]>(INITIAL_STAFF_TICKETS);
  const [verifyTicket, setVerifyTicket] = useState<StaffTicket | null>(props.initialVerifyOpen ? INITIAL_STAFF_TICKETS[1] : null);
  const [fullCode, setFullCode] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideCode, setOverrideCode] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  useEffect(() => {
    setVerifyTicket(props.initialVerifyOpen ? INITIAL_STAFF_TICKETS[1] : null);
    setErrorMsg(null);
  }, [props.initialVerifyOpen, props.state]);
  useEffect(() => {
    if (!verifyTicket) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") setVerifyTicket(null); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [verifyTicket]);

  const visible = props.state === "empty" ? [] : tickets;
  function stageReady(id: string) {
    setTickets((prev) => prev.map((t) => (t.id === id ? { ...t, status: "Ready for Pickup", note: "Bagged at Counter", version: t.version + 1 } : t)));
  }
  function submitCounterAction(nextStatus: "Completed" | "Cancelled") {
    if (props.state === "permission-denied") { setErrorMsg("Invalid manager override code — please check your code or use the customer's pickup code and PIN."); return; }
    if (props.state === "error") { setErrorMsg("Incorrect 4-digit PIN (2 attempts remaining before 15-minute counter lock)."); return; }
    if (!overrideCode && (fullCode.trim().length < 6 || pin.trim().length !== 4)) { setErrorMsg("Enter the customer's full pickup code and 4-digit PIN."); return; }
    if (verifyTicket) setTickets((prev) => prev.map((t) => (t.id === verifyTicket.id ? { ...t, status: nextStatus } : t)));
    setErrorMsg(null); setVerifyTicket(null); setFullCode(""); setPin(""); setOverrideCode("");
  }

  return (
    <div>
      <AppHeader brand="GreenLeaf Pharmacy" subtitle="Staff Counter — Live Pickup Queue" compact={props.compact} />
      <main id="main-content" className="cb-container">
        <div className="cb-grid-split">
          <section className="cb-card cb-stack" aria-live="polite">
            <div className="cb-inline" style={{ justifyContent: "space-between" }}>
              <h1 className="cb-h2">Live Pickup Queue</h1>
              <StatusBadge tone={props.state === "offline" ? "warning" : "success"} label={props.state === "offline" ? "Reconnecting..." : "Live Updates On"} />
            </div>
            <p className="cb-muted">Full customer pickup codes stay private on the customer&apos;s receipt until check-in at the counter.</p>
            {props.state === "loading" && <><div className="cb-skeleton" /><div className="cb-skeleton" /></>}
            {props.state !== "loading" && visible.length === 0 && <p className="cb-muted">No active pickup holds right now — holds placed from CareBasket or the storefront appear here live.</p>}
            {props.state !== "loading" && visible.map((t) => (
              <div key={t.id} className={`cb-card ${t.status === "Reserved" ? "cb-card-warning" : "cb-card-success"} cb-stack`} style={{ padding: 16 }}>
                <div className="cb-inline" style={{ justifyContent: "space-between" }}>
                  <strong className="cb-mono">Ticket {t.maskedCode}</strong>
                  <StatusBadge tone={t.status === "Reserved" ? "warning" : "success"} label={t.status} />
                </div>
                <div className="cb-muted">{t.itemCount} item(s) • Total at Pickup: {formatUsd(t.totalCents)} • {t.note}</div>
                <div className="cb-inline">
                  {t.status === "Reserved" && <button type="button" className="cb-btn cb-btn-primary" onClick={() => stageReady(t.id)}>Mark Ready for Pickup</button>}
                  <button type="button" className="cb-btn cb-btn-secondary" onClick={() => { setVerifyTicket(t); setErrorMsg(null); }}>
                    {t.status === "Ready for Pickup" ? "Complete Pickup" : "Verify Pickup / Cancel"}
                  </button>
                </div>
              </div>
            ))}
          </section>
          <aside className="cb-card cb-stack" aria-label="Counter Check-In Policy">
            <div><StatusBadge tone="success" label={`Counter Open • ${visible.length} Active Holds`} /></div>
            <h2 className="cb-h3">Counter Check-In Policy</h2>
            <p className="cb-muted">• Mark holds Ready for Pickup once bagged on the pickup shelf.<br />• Ask the customer for their full pickup code, 4-digit PIN, and valid prescription at checkout.<br />• Unclaimed holds automatically return to stock after 24 hours.</p>
          </aside>
        </div>
      </main>
      {verifyTicket && (
        <div className="cb-scrim" role="dialog" aria-modal="true" aria-label="Complete or Cancel Pickup">
          <div className="cb-modal cb-stack" style={{ maxWidth: 500 }}>
            <div><StatusBadge tone="success" label={`Counter Check-In • Ticket ${verifyTicket.maskedCode}`} /></div>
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
              <button type="button" className="cb-btn cb-btn-primary" onClick={() => submitCounterAction("Completed")}>Confirm Pickup Complete</button>
              <button type="button" className="cb-btn cb-btn-danger" onClick={() => submitCounterAction("Cancelled")}>Cancel Hold &amp; Return Stock</button>
              <button type="button" className="cb-btn cb-btn-ghost" onClick={() => setVerifyTicket(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
