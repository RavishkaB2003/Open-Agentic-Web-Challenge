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
    if (props.state === "permission-denied") { setErrorMsg("Invalid manager override code â€” please check your code or use the customer's pickup code and PIN."); return; }
    if (props.state === "error") { setErrorMsg("Incorrect 4-digit PIN (2 attempts remaining before 15-minute counter lock)."); return; }
    if (!overrideCode && (fullCode.trim().length < 6 || pin.trim().length !== 4)) { setErrorMsg("Enter the customer's full pickup code and 4-digit PIN."); return; }
    if (verifyTicket) setTickets((prev) => prev.map((t) => (t.id === verifyTicket.id ? { ...t, status: nextStatus } : t)));
    setErrorMsg(null); setVerifyTicket(null); setFullCode(""); setPin(""); setOverrideCode("");
  }

  return (
    <div>
      <AppHeader brand="GreenLeaf Pharmacy" subtitle="Staff Counter â€” Live Pickup Queue" compact={props.compact} />
      <main id="main-content" className="cb-container">
        <div className="cb-grid-split">
          <section className="cb-card cb-stack" aria-live="polite">
            <div className="cb-inline" style={{ justifyContent: "space-between" }}>
