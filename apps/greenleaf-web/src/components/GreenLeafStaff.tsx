import React, { useEffect, useState } from "react";
import { AppHeader, formatUsd, StatusBadge, type ViewStatus } from "@carebasket/ui-kit";
import { INITIAL_STAFF_TICKETS, type StaffTicket } from "../api";
import { StaffVerifyModal } from "./StaffVerifyModal";

export function GreenLeafStaff(props: {
  status?: ViewStatus; compact?: boolean; initialVerifyOpen?: boolean; initialTickets?: readonly StaffTicket[];
  onStageReadyLive?: (ticket: StaffTicket) => Promise<{ ok: boolean; ticket?: StaffTicket; message?: string }>;
  onUpdateStatusLive?: (params: { fullCode: string; targetStatus: "COMPLETED" | "CANCELLED"; pin?: string; overrideCode?: string; expectedVersion: number }) => Promise<{ ok: boolean; ticket?: StaffTicket; message?: string }>;
}) {
  const status = props.status ?? "default";
  const baseTickets = props.initialTickets ?? INITIAL_STAFF_TICKETS;
  const [tickets, setTickets] = useState<StaffTicket[]>([...baseTickets]);
  const [boardNotice, setBoardNotice] = useState<string | null>(null);
  const [verifyTicketId, setVerifyTicketId] = useState<string | null>(props.initialVerifyOpen ? baseTickets[1]?.id ?? null : null);
  useEffect(() => { if (props.initialTickets) setTickets([...props.initialTickets]); }, [props.initialTickets]);
  useEffect(() => {
    setVerifyTicketId(props.initialVerifyOpen ? baseTickets[1]?.id ?? null : null);
  }, [props.initialVerifyOpen, status]);
  const verifyTicket = verifyTicketId ? tickets.find((t) => t.id === verifyTicketId) ?? null : null;

  const visible = status === "empty" ? [] : tickets;
  async function stageReady(ticket: StaffTicket) {
    setBoardNotice(null);
    if (props.onStageReadyLive) {
      const res = await props.onStageReadyLive(ticket);
      if (!res.ok) { setBoardNotice(res.message ?? "Unable to update ticket."); return; }
      if (res.ticket) { setTickets((prev) => prev.map((t) => (t.id === ticket.id ? res.ticket! : t))); return; }
    }
    setTickets((prev) => prev.map((t) => (t.id === ticket.id ? { ...t, status: "Ready for Pickup", note: "Bagged at Counter", version: t.version + 1 } : t)));
  }
  function handleComplete(id: string, nextStatus: "Completed" | "Cancelled") {
    setTickets((prev) => prev.map((t) => (t.id === id ? { ...t, status: nextStatus } : t)));
    setVerifyTicketId(null);
  }

  return (
    <div>
      <AppHeader brand="GreenLeaf Pharmacy" subtitle="Staff Counter — Live Pickup Queue" compact={props.compact} />
      <main id="main-content" className="cb-container">
        <div className="cb-grid-split">
          <section className="cb-card cb-stack" aria-live="polite">
            <div className="cb-inline" style={{ justifyContent: "space-between" }}>
              <h1 className="cb-h2">Live Pickup Queue</h1>
              <StatusBadge tone={status === "offline" ? "warning" : "success"} label={status === "offline" ? "Reconnecting..." : "Live Updates On"} />
            </div>
            <p className="cb-muted">Full customer pickup codes stay private on the customer&apos;s receipt until check-in at the counter.</p>
            {boardNotice && <div className="cb-card cb-card-warning" role="alert">{boardNotice}</div>}
            {status === "loading" && <><div className="cb-skeleton" /><div className="cb-skeleton" /></>}
            {status !== "loading" && visible.length === 0 && <p className="cb-muted">No active pickup holds right now — holds placed from CareBasket or the storefront appear here live.</p>}
            {status !== "loading" && visible.map((t) => (
              <div key={t.id} className={`cb-card ${t.status === "Reserved" ? "cb-card-warning" : "cb-card-success"} cb-stack`} style={{ padding: 16 }}>
                <div className="cb-inline" style={{ justifyContent: "space-between" }}>
                  <strong className="cb-mono">Ticket {t.maskedCode}</strong>
                  <StatusBadge tone={t.status === "Reserved" ? "warning" : "success"} label={t.status} />
                </div>
                <div className="cb-muted">{t.itemCount} item(s) • Total at Pickup: {formatUsd(t.totalCents)} • {t.note}</div>
                <div className="cb-inline">
                  {t.status === "Reserved" && <button type="button" className="cb-btn cb-btn-primary" onClick={() => { void stageReady(t); }}>Mark Ready for Pickup</button>}
                  <button type="button" className="cb-btn cb-btn-secondary" onClick={() => setVerifyTicketId(t.id)}>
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
      <StaffVerifyModal key={verifyTicket?.id ?? "closed"} ticket={verifyTicket} status={status} onSubmitLive={props.onUpdateStatusLive} onComplete={handleComplete} onClose={() => setVerifyTicketId(null)} />
    </div>
  );
}
