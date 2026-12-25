import React, { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { StatusBadge } from "@carebasket/ui-kit";
import { CARE_PACKS } from "../catalog";
import { careBasketStore } from "../store/carebasket.store";
import {
  ALLERGY_OPTIONS,
  COVERAGE_OPTIONS,
  getHouseholdProfileView,
  redactDoctorNoteLocally,
  saveHouseholdProfileView,
  type HouseholdProfileView,
} from "../store/carebasket-profile";
import type { CarePackOption } from "../types";

export function CareBasketIntake(props: {
  packs?: readonly CarePackOption[];
  activePack: string;
  query: string;
  wipeConfirm: boolean;
  onSelectPack: (id: string) => void;
  onQueryChange: (q: string) => void;
  onProfileSaved?: (profile: HouseholdProfileView) => void;
  onRequestWipe: () => void;
  onConfirmWipe: () => void;
  onCancelWipe: () => void;
}) {
  const [noteOpen, setNoteOpen] = useState(false);
  const [rawNote, setRawNote] = useState("");
  const [noteResult, setNoteResult] = useState<{ redacted: string; foundMeds: string[]; blockedPii: boolean } | null>(null);
  const [profile, setProfile] = useState<HouseholdProfileView>(() => getHouseholdProfileView());
  const [editOpen, setEditOpen] = useState(false);
  const [draftSize, setDraftSize] = useState(String(profile.householdSize));
  const [draftIncome, setDraftIncome] = useState(profile.annualIncomeUsd !== null ? String(profile.annualIncomeUsd) : "");
  const [draftCoverage, setDraftCoverage] = useState(profile.coverageLabel);
  const [draftAllergies, setDraftAllergies] = useState<string[]>(profile.allergies);
  const packs = props.packs ?? CARE_PACKS;

  function syncDrafts(next: HouseholdProfileView) {
    setProfile(next);
    setDraftSize(String(next.householdSize));
    setDraftIncome(next.annualIncomeUsd !== null ? String(next.annualIncomeUsd) : "");
    setDraftCoverage(next.coverageLabel);
    setDraftAllergies(next.allergies);
  }
  useEffect(() => careBasketStore.subscribe(() => { syncDrafts(getHouseholdProfileView()); }), []);

  function toggleAllergy(label: string) {
    if (label === "None") { setDraftAllergies(["None"]); return; }
    setDraftAllergies((prev) => {
      const next = prev.filter((x) => x !== "None");
      return next.includes(label) ? (next.filter((x) => x !== label).length ? next.filter((x) => x !== label) : ["None"]) : [...next, label];
    });
  }
  function handleSaveProfile() {
    const parsedIncome = draftIncome.trim() === "" ? null : Number(draftIncome);
    const saved = saveHouseholdProfileView({ householdSize: Number(draftSize), annualIncomeUsd: parsedIncome, coverageLabel: draftCoverage, allergies: draftAllergies });
    setProfile(saved);
    setEditOpen(false);
    props.onProfileSaved?.(saved);
  }
  return (
    <div className="cb-stack">
      <section className="cb-card cb-stack" aria-label="Choose medications">
        <h2 className="cb-h3">1. Pick a Common Care Pack or Search Medications</h2>
        <div className="cb-pack-grid">
          {packs.map((p) => (
            <button key={p.id} type="button" className="cb-btn cb-btn-secondary"
              style={{ flexDirection: "column", alignItems: "flex-start", padding: 14, height: "auto", borderColor: props.activePack === p.id ? "var(--cb-action)" : undefined }}
              onClick={() => props.onSelectPack(p.id)}>
              <strong>{p.title}</strong>
              <span className="cb-muted" style={{ fontWeight: 400 }}>{p.meds} • Save <span className="cb-nowrap">{p.estSave}</span></span>
            </button>
          ))}
        </div>
        <div className="cb-inline">
          <div style={{ flex: 1, minWidth: 220, position: "relative" }}>
            <Search size={16} aria-hidden="true" style={{ position: "absolute", left: 12, top: 14, color: "var(--cb-muted)" }} />
            <input className="cb-input" style={{ paddingLeft: 36 }} aria-label="Search medicine"
              placeholder="Search medicine (e.g., Lipitor 20mg, Metformin 500mg)..." value={props.query} onChange={(e) => props.onQueryChange(e.target.value)} />
          </div>
          <button type="button" className="cb-btn cb-btn-secondary" onClick={() => setNoteOpen((v) => !v)}>Paste Doctor Note</button>
        </div>
        {noteOpen && (
          <div className="cb-stack" style={{ padding: 12, borderRadius: 12, background: "var(--cb-surface-subtle)" }}>
            <textarea className="cb-input" rows={2} aria-label="Paste doctor note privately" placeholder="Paste note here — phone numbers and emails are removed privately in your browser..." value={rawNote} onChange={(e) => setRawNote(e.target.value)} />
            <div className="cb-inline">
              <button type="button" className="cb-btn cb-btn-primary" onClick={() => setNoteResult(redactDoctorNoteLocally(rawNote))}>Find Medicines Privately</button>
              <button type="button" className="cb-btn cb-btn-ghost" onClick={() => { setRawNote(""); setNoteResult(null); setNoteOpen(false); }}>Clear Note</button>
            </div>
            {noteResult && <p className="cb-muted" role="status">Cleaned locally: {noteResult.redacted} ({noteResult.foundMeds.length} medicines matched)</p>}
          </div>
        )}
      </section>
      <section className="cb-card cb-card-privacy cb-stack" aria-label="Private household profile">
        <div className="cb-inline" style={{ justifyContent: "space-between" }}>
          <h2 className="cb-h3">2. Private Household Profile (Stays on Your Device)</h2>
          <StatusBadge tone="privacy" label={profile.povertyLevelLabel} />
        </div>
        <p style={{ margin: 0 }}>
          Household: {profile.householdSize} {profile.householdSize === 1 ? "person" : "people"} • Annual Income:{" "}
          {profile.annualIncomeUsd !== null ? `$${profile.annualIncomeUsd.toLocaleString()} (never shared)` : "Not set (enter to check assistance)"} • Coverage: {profile.coverageLabel} • Allergies: {profile.allergies.join(", ")}
        </p>
        {editOpen && (
          <div className="cb-stack" style={{ padding: 12, borderRadius: 12, background: "var(--cb-surface-subtle)" }}>
            <div className="cb-inline">
              <label style={{ flex: 1, minWidth: 130 }}><span className="cb-muted">Household Size</span><input className="cb-input" type="number" min={1} max={12} value={draftSize} onChange={(e) => setDraftSize(e.target.value)} /></label>
              <label style={{ flex: 1, minWidth: 160 }}><span className="cb-muted">Annual Income ($)</span><input className="cb-input" type="number" min={0} max={500000} step={500} placeholder="e.g. 32000" value={draftIncome} onChange={(e) => setDraftIncome(e.target.value)} /></label>
              <label style={{ flex: 1, minWidth: 180 }}><span className="cb-muted">Coverage</span>
                <select className="cb-input" value={draftCoverage} onChange={(e) => setDraftCoverage(e.target.value)}>
                  {COVERAGE_OPTIONS.map((c) => <option key={c.label} value={c.label}>{c.label}</option>)}
                </select>
              </label>
            </div>
            <div className="cb-inline" role="group" aria-label="Drug allergies">
              {ALLERGY_OPTIONS.map((a) => (
                <button key={a.label} type="button" className={`cb-btn ${draftAllergies.includes(a.label) ? "cb-btn-primary" : "cb-btn-secondary"}`} onClick={() => toggleAllergy(a.label)}>{a.label}</button>
              ))}
            </div>
            <div className="cb-inline">
              <button type="button" className="cb-btn cb-btn-primary" onClick={handleSaveProfile}>Save Private Profile</button>
              <button type="button" className="cb-btn cb-btn-ghost" onClick={() => { syncDrafts(profile); setEditOpen(false); }}>Cancel</button>
            </div>
          </div>
        )}
        {!props.wipeConfirm ? (
          <div className="cb-inline">
            <button type="button" className="cb-btn cb-btn-secondary" onClick={() => setEditOpen((v) => !v)}>Edit Household &amp; Allergies</button>
            <button type="button" className="cb-btn cb-btn-ghost" onClick={props.onRequestWipe}>Clear Saved Info</button>
          </div>
        ) : (
          <div className="cb-row" role="alert">
            <span>Clear all saved medications and household info from this browser?</span>
            <div className="cb-inline">
              <button type="button" className="cb-btn cb-btn-danger" onClick={() => { setEditOpen(false); setNoteOpen(false); setRawNote(""); setNoteResult(null); props.onConfirmWipe(); }}>Clear Everything</button>
              <button type="button" className="cb-btn cb-btn-secondary" onClick={props.onCancelWipe}>Keep My Plan</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
