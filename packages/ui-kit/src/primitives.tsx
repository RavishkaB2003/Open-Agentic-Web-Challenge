import React, { useState } from "react";
import { Settings, ShieldCheck } from "lucide-react";
import { useA11y, useEscapeClose } from "./accessibility-mode-provider";

export function StatusBadge(props: { tone: "success" | "privacy" | "warning" | "danger"; label: string }) {
  return <span className={`cb-badge cb-badge-${props.tone}`}><span aria-hidden="true">•</span>{props.label}</span>;
}

export function PrivacyShieldBadge() {
  return (
    <span className="cb-badge cb-badge-privacy" style={{ border: "1px solid var(--cb-privacy)", padding: "6px 14px" }}>
      <ShieldCheck size={16} aria-hidden="true" /> Stays on your device — nothing shared
    </span>
  );
}

export function AppHeader(props: { brand: string; subtitle: string; compact?: boolean }) {
  const { mode, setMode, theme, setTheme } = useA11y();
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEscapeClose(settingsOpen, () => setSettingsOpen(false));
  return (
    <>
      <a href="#main-content" className="cb-skip-link">Skip to main content</a>
      <header className="cb-header">
        <div className="cb-inline">
          <div aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 10, background: "var(--cb-action)" }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 19, lineHeight: 1.2 }}>{props.brand}</div>
            {!props.compact && <div className="cb-muted" style={{ fontSize: 13 }}>{props.subtitle}</div>}
          </div>
        </div>
        <div className="cb-inline">
          <button type="button" className={`cb-btn ${mode === "large" ? "cb-btn-primary" : "cb-btn-secondary"}`}
            aria-pressed={mode === "large"} onClick={() => setMode(mode === "large" ? "standard" : "large")}>
            {mode === "large" ? "Aa Large Text: ON" : "Aa Large Text"}
          </button>
          <button type="button" data-ns-slot="settings" className="cb-btn cb-btn-ghost cb-btn-icon"
            aria-label="Savings Helper Settings" onClick={() => setSettingsOpen(true)}>
            <Settings size={18} aria-hidden="true" />
          </button>
        </div>
      </header>
      {settingsOpen && (
        <div className="cb-scrim" role="dialog" aria-modal="true" aria-label="Savings Helper Settings">
          <div className="cb-modal cb-stack">
            <h2 className="cb-h2">Savings Helper Settings</h2>
            <p className="cb-muted">The built-in Savings Helper works automatically for free with no sign-in required. Advanced users can optionally connect their own AI provider.</p>
            <div className="cb-row"><strong>Default Savings Helper (Free — Active)</strong><span className="cb-muted">No account needed</span></div>
            <div className="cb-row">
              <strong>Appearance</strong>
              <button type="button" className="cb-btn cb-btn-secondary" aria-pressed={theme === "dark"}
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
                {theme === "dark" ? "Dark Mode: ON" : "Switch to Dark Mode"}
              </button>
            </div>
            <div className="cb-inline">
              <button type="button" className="cb-btn cb-btn-primary" onClick={() => setSettingsOpen(false)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
