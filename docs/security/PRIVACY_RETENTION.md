---
schema_version: 1
document_status: DRAFT
baseline_digest: null
---

# Privacy, Consent, Retention, and Deletion — CareBasket Federated Ecosystem

## Processing register

| Data/purpose | Lawful basis | Consent | Processor | Region | Retention | Deletion | Owner |
|---|---|---|---|---|---|---|---|
| Local medication basket, household sliders & allergy class tags (`SlyDataVault`) | User-directed local browser processing (zero server collection) | Direct interactive input; explicit *"Locked on this device"* notice | Visitor browser only (no server processor) | Visitor device | Tab session memory only | Instant `< 50 ms` via *"Wipe My Local Data"* or tab close | Privacy Lead |
| Ephemeral pasted clinical note redaction | User-directed local extraction | Direct paste action + best-effort redaction notice | Visitor browser (`NoteRedactorPanel` `useState`) | Visitor device | Milliseconds (cleared on submit/cancel/unmount) | Immediate RAM release | Privacy Lead |
| Outbound compact generic/RxCUI queries (`<= 140c`) to peer origins & publisher LLM | Explicit interactive consent / user-initiated request | Per-origin `ConsentCardModal` (`Allow Once` / `Always Allow` / `Decline`) guarded by JS Egress Firewall | Mozilla Otari (primary), OpenRouter/Gemini (failover), `CivicRx`, `GreenLeaf`, `RxGuard Commons` | US / Global HTTPS | Stateless at Express gateway (`0` prompt retention) | N/A (not stored on server) | Privacy Lead |
| Anonymous GreenLeaf pickup hold (`GL-XXXXXXXX` + `scrypt` PIN hash) | Necessary to fulfill user-confirmed shelf reservation (`write-window.js`) | Explicit in-window confirmation (`confirmsInWindow: true`) | `services/api` + MongoDB Atlas M0 | US-East | Active `24h` (`expiresAt`), auto-purged at `expiresAt + 72h` (`purgeAt` TTL) | Automatic MongoDB TTL purge + counter cancellation | Data Lead |
| Salted `ipHmac` rate-limit & PIN-lockout counters | Legitimate interest (abuse & DoS prevention) | Not applicable (security control, pseudonymous daily HMAC) | `services/api` + MongoDB Atlas M0 | US-East | `60s` in RAM / `48h` TTL in MongoDB (`rate_limit_buckets`) | Automatic TTL expiry | Security Lead |

## Privacy-by-Design Guarantees
- **Data Minimization & Collection Notice:** Zero patient accounts, names, emails, phone numbers, DOBs, SSNs, MRNs, or addresses are requested or accepted anywhere across all 3 origins (enforced by Zod `.strict()` and `EgressFirewallPolicy`).
- **Consent Proof & Withdrawal:** Every third-party contact displays exact destination host and full `<= 140`-character outbound payload. Visitors may click **Decline** (zero bytes sent), revoke *Always Allow* by reloading the page, or inspect/verify the RFC 8785 SHA-256 Privacy Ledger inside `SCR-003`.
- **DSAR / CCPA Access, Portability & Deletion:** Because zero server-side PII exists, access/portability is self-serve via the printable/JSON Doctor Action Packet (`SCR-003`), and erasure is instantaneous (`< 50 ms`) via *"Wipe My Local Data"* on `SCR-001` (clearing Zustand, `sessionStorage`, and any optional BYOK `localStorage` setup).
- **Backup Expiry Behavior:** 6-hourly `mongodump` snapshots contain zero patient PII/PHI and expire automatically after `7` days; no physical backup rewrite is required for patient erasure.
- **Analytics & AdTech Governance:** Zero third-party analytics, cookies, or ad pixels (`CTRL-15` & `CTRL-16` `NOT_APPLICABLE`).
- **Privacy Incident Escalation:** Any unexpected PII egress or logging defect triggers SEV-1 containment under `docs/operations/INCIDENT_RESPONSE.md`.
