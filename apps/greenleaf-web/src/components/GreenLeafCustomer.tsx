import React, { useState } from "react";
import { AppHeader, formatUsd, StatusBadge, type ViewStatus } from "@carebasket/ui-kit";
import { GREENLEAF_SHELF, type HoldOutcome, type ShelfItem } from "../api";
import { PickupHoldDialogs, type GreenLeafModal } from "./PickupHoldDialogs";

export function GreenLeafCustomer(props: {
  status?: ViewStatus; compact?: boolean; initialModal?: GreenLeafModal;
  items?: readonly ShelfItem[]; attemptId?: string; initialClaimCode?: string;
  onSubmitHold?: (input: { itemId?: string; pin: string; attemptId: string }) => Promise<HoldOutcome>;
}) {
  const status = props.status ?? "default";
  const shelf = props.items ?? GREENLEAF_SHELF;
  const [modal, setModal] = useState<GreenLeafModal>(props.initialModal ?? "none");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const selectedItem = shelf.find((s) => s.id === selectedItemId) ?? shelf[0];
  const activeModal = status === "error" && modal === "confirm" ? "stock-updated" : modal;

  return (
    <div>
      <AppHeader brand="GreenLeaf Pharmacy" subtitle="Independent Neighborhood Pharmacy" compact={props.compact} />
      <main id="main-content" className="cb-container">
        <div className="cb-grid-split">
          <div className="cb-stack">
            <section className="cb-card cb-card-success cb-stack">
              <h1 className="cb-h2">Transparent Cost-Plus Pricing: Wholesale Cost + $4.00 Flat Fee</h1>
              <p className="cb-muted">Independent neighborhood pharmacy • No hidden middleman markups • Reserve your generic refill online and pay at pickup.</p>
            </section>
            <section className="cb-card cb-stack" aria-busy={status === "loading"}>
              <h2 className="cb-h3">In-Stock Generic Medications</h2>
              {status === "offline" && <div className="cb-card cb-card-warning" role="status"><StatusBadge tone="warning" label="Offline — Reconnect to Reserve Pickup" /></div>}
              {status === "error" && modal === "none" && <div className="cb-card cb-card-danger" role="alert">Unable to load live shelf counts right now. Please refresh in a moment.</div>}
              {status === "loading" && <><div className="cb-skeleton" /><div className="cb-skeleton" /></>}
              {status === "empty" && <p className="cb-muted">No medications currently listed on the shelf. Check back soon.</p>}
              {status !== "loading" && status !== "empty" && shelf.map((s) => (
                <div key={s.id} className="cb-row">
                  <div>
                    <strong>{s.name}</strong>
                    <div className="cb-muted">In Stock • {s.available} available • Wholesale {formatUsd(s.wholesaleCents)} + {formatUsd(s.feeCents)} fee</div>
                  </div>
                  <div className="cb-inline">
                    <strong className="cb-num" style={{ color: "var(--cb-action-text)" }}>{formatUsd(s.totalCents)}</strong>
                    <button type="button" className="cb-btn cb-btn-primary" disabled={status === "offline"} onClick={() => { setSelectedItemId(s.id); setModal("confirm"); }}>Reserve Pickup</button>
                  </div>
                </div>
              ))}
            </section>
          </div>
          <aside className="cb-card cb-stack" aria-label="How Pickup Holds Work">
            <div><StatusBadge tone="success" label="Free 24-Hour Shelf Hold" /></div>
            <h2 className="cb-h3">How Pickup Holds Work</h2>
            <p className="cb-muted">1. Reserve your generic medication online with no login or card required.<br /><br />2. Choose a private 4-digit Pickup PIN to protect your order.<br /><br />3. Show your pickup code, 4-digit PIN, and prescription at the GreenLeaf counter within 24 hours.</p>
          </aside>
        </div>
      </main>
      <PickupHoldDialogs modal={activeModal} status={status} offline={status === "offline"} selectedItem={selectedItem} attemptId={props.attemptId} initialClaimCode={props.initialClaimCode} onSubmitHold={props.onSubmitHold} onChangeModal={setModal} />
    </div>
  );
}
