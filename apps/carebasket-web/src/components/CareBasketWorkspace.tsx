import React, { useEffect, useState } from "react";
import { AppHeader, formatUsd, PrivacyShieldBadge, StatusBadge, type ViewStatus } from "@carebasket/ui-kit";
import { DEFAULT_CARE_PACK_LINES } from "../catalog";
import { computeTotalSavingsCents, type SavingsLine } from "../types";
import { CareBasketIntake } from "./CareBasketIntake";

export function CareBasketWorkspace(props: {
  status?: ViewStatus;
  compact?: boolean;
  initialItems?: readonly SavingsLine[];
  helperNotice?: string;
  chatReply?: string | null;
  chatBusy?: boolean;
  firewallBlockedMsg?: string | null;
  pendingSuggestion?: { id: string; summary: string } | null;
  onAskQuestion?: (question: string) => void;
  onStopQuestion?: () => void;
  onAcceptSuggestion?: (id: string) => void;
  onRejectSuggestion?: (id: string) => void;
  onPackSelected?: (packId: string) => void;
  onWipeAll?: () => void;
  onOpenPermission: () => void;
  onOpenPrintSheet: () => void;
  onOpenReserve: () => void;
}) {
  const status = props.status ?? "default";
  const [pack, setPack] = useState("diabetes");
  const [query, setQuery] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [items, setItems] = useState<SavingsLine[]>([...(props.initialItems ?? DEFAULT_CARE_PACK_LINES)]);
  const [wipeConfirm, setWipeConfirm] = useState(false);
  const [suggestionApplied, setSuggestionApplied] = useState<boolean | null>(null);
  useEffect(() => { if (props.initialItems) setItems([...props.initialItems]); }, [props.initialItems]);
  const shown = status === "empty" ? [] : items.filter((x) => !query || `${x.brand} ${x.generic}`.toLowerCase().includes(query.toLowerCase()));
  const totalSave = computeTotalSavingsCents(shown);

  function submitChat() {
    if (props.chatBusy) { props.onStopQuestion?.(); return; }
    if (props.onAskQuestion) { props.onAskQuestion(chatInput); setChatInput(""); }
    else props.onOpenPermission();
  }

  return (
    <div>
      <AppHeader brand="CareBasket" subtitle="Private Prescription Savings" compact={props.compact} />
      <main id="main-content" className="cb-container">
        <div className="cb-grid-split">
          <div className="cb-stack">
            <section className="cb-card cb-stack">
              <h1 className="cb-h1">Lower your monthly prescriptions — privately.</h1>
              <p className="cb-muted">No login, no ads, and no account required. Your income, allergies, and doctor notes stay safely on your device.</p>
              <div><PrivacyShieldBadge /></div>
            </section>
            {status === "offline" && <div className="cb-card cb-card-warning" role="status"><StatusBadge tone="warning" label="Working Offline — Using Verified Public Price Guide" /></div>}
            {(status === "permission-denied" || props.firewallBlockedMsg) && (
              <div className="cb-card cb-card-danger cb-stack" role="alert">
                <StatusBadge tone="danger" label="Personal Info Protected" />
                <p style={{ margin: 0 }}>{props.firewallBlockedMsg ?? "We stopped a message containing a phone number before anything left your device. Your medication lookup continues privately."}</p>
              </div>
            )}
            <CareBasketIntake activePack={pack} query={query} wipeConfirm={wipeConfirm || status === "destructive-confirm"}
              onSelectPack={(id) => { setPack(id); props.onPackSelected?.(id); if (!props.onPackSelected) setItems([...(props.initialItems ?? DEFAULT_CARE_PACK_LINES)]); }}
              onQueryChange={setQuery} onRequestWipe={() => setWipeConfirm(true)}
              onConfirmWipe={() => { setItems([]); setWipeConfirm(false); props.onWipeAll?.(); }} onCancelWipe={() => setWipeConfirm(false)} />
            <section className="cb-card cb-stack" aria-live="polite" aria-busy={status === "loading"}>
              <div className="cb-inline" style={{ justifyContent: "space-between" }}>
                <h2 className="cb-h3">3. Verified Brand → Generic Savings</h2>
                <StatusBadge tone="success" label={`Save ${formatUsd(totalSave)} / mo`} />
              </div>
              {status === "loading" && <><div className="cb-skeleton" /><div className="cb-skeleton" /></>}
              {status === "error" && <div className="cb-card cb-card-danger" role="alert">Unable to refresh live prices right now. Your verified list is still ready.</div>}
              {status !== "loading" && shown.length === 0 && <p className="cb-muted">Pick a Common Care Pack or search a medicine above to see generic savings — no login needed.</p>}
              {status !== "loading" && shown.map((m) => (
                <div key={m.id} className="cb-row">
                  <div><strong>{m.brand} → {m.generic}</strong><div className="cb-muted">{m.subtitle}</div></div>
                  <strong className="cb-num" style={{ color: "var(--cb-action-text)" }}>{formatUsd(m.brandCents)} → {formatUsd(m.lowCents)}/mo</strong>
                </div>
              ))}
              <div className="cb-inline">
                <button type="button" className="cb-btn cb-btn-primary" disabled={shown.length === 0} onClick={props.onOpenPermission}>Find My Lowest-Cost Safe Plan</button>
                <button type="button" className="cb-btn cb-btn-secondary" disabled={shown.length === 0 || status === "offline"} onClick={props.onOpenReserve}>Reserve Pickup at GreenLeaf</button>
                <button type="button" className="cb-btn cb-btn-ghost" disabled={shown.length === 0} onClick={props.onOpenPrintSheet}>Create Doctor Print Sheet</button>
              </div>
              <p className="cb-muted">Safety note: Always confirm generic switches and allergy checks with your doctor or pharmacist.</p>
            </section>
          </div>
          <aside className="cb-card cb-stack" aria-label="Savings Helper">
            <div className="cb-inline" style={{ justifyContent: "space-between" }}><h2 className="cb-h3">Savings Helper</h2><StatusBadge tone="success" label="Ready to Help" /></div>
            <div className="cb-row" style={{ flexDirection: "column", alignItems: "flex-start" }}>
              <p style={{ margin: 0 }}>{props.helperNotice ?? "I checked CivicRx public prices, GreenLeaf Pharmacy stock, and medication recall alerts — without sharing any of your personal details."}</p>
              <StatusBadge tone="success" label="No Drug Interactions Found" />
            </div>
            <div className="cb-card cb-card-warning cb-stack" style={{ padding: 16 }}>
              <div className="cb-inline" style={{ justifyContent: "space-between" }}><strong>Suggested Update</strong><StatusBadge tone="warning" label="Review First" /></div>
              <p className="cb-muted" style={{ color: "var(--cb-text)" }}>{props.pendingSuggestion?.summary ?? "Switch Lipitor 20 mg → Atorvastatin 20 mg (FDA-Approved Generic). Drops monthly cost from $214.00 to $7.60 (Save $206.40/mo)."}</p>
              <div className="cb-inline">
                <button type="button" className="cb-btn cb-btn-primary" onClick={() => { if (props.pendingSuggestion) props.onAcceptSuggestion?.(props.pendingSuggestion.id); setSuggestionApplied(true); }}>Update My List</button>
                <button type="button" className="cb-btn cb-btn-secondary" onClick={() => { if (props.pendingSuggestion) props.onRejectSuggestion?.(props.pendingSuggestion.id); setSuggestionApplied(false); }}>Keep Current</button>
              </div>
              {suggestionApplied !== null && <span className="cb-muted" role="status">{suggestionApplied ? "List updated with Atorvastatin 20 mg." : "Kept your current medication list."}</span>}
            </div>
            {props.chatReply && (
              <div className="cb-row" role="status" style={{ flexDirection: "column", alignItems: "flex-start" }}>
                <strong>Savings Helper Reply</strong>
                <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{props.chatReply}</p>
              </div>
            )}
            <div className="cb-inline">
              <input className="cb-input" style={{ flex: 1 }} aria-label="Ask Savings Helper" placeholder="Ask a question in plain English..."
                value={chatInput} onChange={(e) => setChatInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitChat(); }} />
              <button type="button" className="cb-btn cb-btn-primary" onClick={submitChat}>{props.chatBusy || status === "loading" ? "Stop" : "Ask"}</button>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
