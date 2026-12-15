// @ui-harness
import React, { useState } from "react";
import { Search } from "lucide-react";
import { CIVICRX_CATALOG } from "../fixtures";
import { AppHeader, StatusBadge } from "../primitives";
import type { HarnessState } from "./CareBasketWorkspace";

const FILTERS = ["150%–250% Poverty Level", "Under 135% Poverty Level", "Medicare Part D", "Uninsured / Cash"] as const;

export function CivicRxScreen(props: { state: HarnessState; compact?: boolean }) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(CIVICRX_CATALOG[0].id);
  const [activeFilter, setActiveFilter] = useState<string>(FILTERS[0]);
  const rows = props.state === "empty" ? [] : CIVICRX_CATALOG.filter((d) => !query || d.name.toLowerCase().includes(query.toLowerCase()));
  const selected = CIVICRX_CATALOG.find((d) => d.id === selectedId) ?? CIVICRX_CATALOG[0];

  return (
    <div>
      <AppHeader brand="CivicRx Commons" subtitle="Public Generic Price & Co-Pay Guide" compact={props.compact} />
      <main id="main-content" className="cb-container">
        <div className="cb-grid-split">
          <div className="cb-stack">
            {props.state === "offline" && (
              <section className="cb-card cb-card-warning cb-stack" role="status">
                <StatusBadge tone="warning" label="Using Verified Offline Price List" />
                <p style={{ margin: 0 }}>Live medication lookup is temporarily unavailable. You are viewing our latest verified public price list and assistance programs.</p>
              </section>
            )}
            <section className="cb-card cb-stack">
              <h1 className="cb-h1">Public Generic Price &amp; Co-Pay Guide</h1>
              <p className="cb-muted">Compare FDA-approved generic medications, public pharmacy cost benchmarks, and free co-pay assistance programs — no login needed.</p>
            </section>
            <section className="cb-card cb-stack" aria-busy={props.state === "loading"}>
              <div className="cb-inline">
                <div style={{ flex: 1, minWidth: 200, position: "relative" }}>
                  <Search size={16} aria-hidden="true" style={{ position: "absolute", left: 12, top: 14, color: "var(--cb-muted)" }} />
                  <input className="cb-input" style={{ paddingLeft: 36 }} aria-label="Search public price guide"
                    placeholder="Search by brand or generic medication name..." value={query} onChange={(e) => setQuery(e.target.value)} />
                </div>
                <StatusBadge tone="success" label="Verified Public Prices" />
              </div>
              {props.state === "loading" && <><div className="cb-skeleton" /><div className="cb-skeleton" /></>}
              {props.state === "error" && <div className="cb-card cb-card-danger" role="alert">Temporary price lookup error. Please retry.</div>}
              {props.state !== "loading" && rows.length === 0 && (
                <div className="cb-stack">
                  <p className="cb-muted">No matching medication found. Check spelling or try searching by generic active ingredient.</p>
                  <div><button type="button" className="cb-btn cb-btn-secondary" onClick={() => setQuery("")}>Clear Search</button></div>
                </div>
              )}
              {props.state !== "loading" && rows.map((d) => (
                <button key={d.id} type="button" className="cb-row" onClick={() => setSelectedId(d.id)}
                  style={{ width: "100%", textAlign: "left", border: d.id === selected.id ? "1px solid var(--cb-action)" : "1px solid transparent", cursor: "pointer" }}>
                  <div><strong>{d.name}</strong><div className="cb-muted">FDA-Approved Generic • Drug Class: {d.drugClass}</div></div>
                  <strong className="cb-num" style={{ color: "var(--cb-action-text)" }}>{d.unitPrice} ({d.monthly})</strong>
                </button>
              ))}
            </section>
            <section className="cb-card cb-stack">
              <h2 className="cb-h3">Find Co-Pay Assistance by Income Level &amp; Coverage</h2>
              <div className="cb-inline">
                {FILTERS.map((f) => (
                  <button key={f} type="button" className={`cb-btn ${activeFilter === f ? "cb-btn-primary" : "cb-btn-secondary"}`}
                    onClick={() => setActiveFilter(f)}>{f}</button>
                ))}
              </div>
              <p style={{ margin: 0 }}>• Medicare Extra Help (2026) — Caps generic co-pays at $4.90/mo or less for qualifying Part D members<br />• Merck Helps Patient Assistance (Januvia 100 mg) — $0.00/mo free medication for qualifying uninsured households</p>
            </section>
          </div>
          <aside className="cb-card cb-stack" style={{ borderColor: "var(--cb-action)" }} aria-label="Selected Medication Details">
            <div><StatusBadge tone="success" label="FDA-Approved Generic" /></div>
            <h2 className="cb-h2">{selected.name}</h2>
            <p className="cb-muted">Same active ingredient and strength as the brand medication. Estimated 30-day supply: {selected.monthly} (about {selected.savingsPct} less than brand) • Drug Class: {selected.drugClass} • Updated {selected.updated}.</p>
            <div><button type="button" className="cb-btn cb-btn-primary">Ask CivicRx Guide</button></div>
          </aside>
        </div>
      </main>
    </div>
  );
}
