---
schema_version: 1
document_status: APPROVED
project_id: carebasket-agentic-web
ui_design_path: FIGMA
baseline_digest: sha256:47b97d3ec662144f697b271ab1ea5dd5b1a01b4b9d2bcb5e2d44be69d180460a
approved_by: user-project-owner
approved_at: "2026-12-13T12:57:00Z"
---

# Design System — CareBasket Federated Prescription Savings Ecosystem

## Product and brand direction

- Pre-coding UI design path (`STITCH` | `FIGMA` | `DIRECT_HARNESS`): `FIGMA`
- Brand promise and emotional tone: Calm, transparent, zero-intimidation consumer healthcare and household-savings clarity. Every surface is designed first for non-tech-savvy patients and family caregivers (older adults, busy parents, uninsured workers)—eliminating developer jargon, account walls, and mandatory API-key setup while giving unmistakable visual proof of local privacy (`sly_data`) and real dollar savings.
- Three-origin cohesive brand trio (distinct origin personalities so cross-origin jumps are immediately legible to everyday users and hackathon evaluators):
  1. **CareBasket (Origin 1 — Patient & Caregiver Savings Desk):** Warm ivory clinical-trust canvas, deep slate typography, emerald savings highlights, and indigo local-privacy shields.
  2. **CivicRx Commons (Origin 2 — Public Generic Equivalence & Co-Pay Subsidy Authority):** Authoritative cool-alabaster public-reference utility with civic navy headers and teal verified-benchmark badges.
  3. **GreenLeaf Community Pharmacy (Origin 3 — Independent Local Pharmacy Storefront):** Welcoming sage-tinted neighborhood apothecary storefront with forest-green stock cards, transparent cost-plus formulas, and a calm real-time Pharmacist Pickup Board.
- Content hierarchy:
  1. Immediate user action & dollar savings clarity (1-click Common Care Packs, medication search, and transparent monthly savings summary above the fold).
  2. Local privacy assurance (clear green/indigo shield confirming household income, allergies, and notes stay on the visitor's device).
  3. Friendly **Savings Helper** assistance & explicit plain-English visitor approval prompts (un-truncated `<= 140`-char plain-English Permission Prompt and Suggested Basket Update review card).
  4. Discreet secondary controls (optional AI key settings tucked inside a subtle `⚙` **Settings** icon button in the header `[data-ns-slot="settings"]`; zero developer jargon, architecture badges, enum codes, or testing/debug panels in live consumer UI per `OPS-006`).
- Reference sources and extracted principles:
  - [URS.md](docs/specifications/URS.md) (`URS-001`..`URS-018`, `UAC-001`..`UAC-018`)
  - [SRS.md](docs/specifications/SRS.md) (`FR-001`..`FR-024`, `NFR-006`, `NFR-007`, `OPS-006`)
  - [REUSABILITY_GUIDE.md](docs/engineering/REUSABILITY_GUIDE.md) (`@carebasket/ui-kit` semantic token bridge `--cb-*` and Cognizant `--ns-*` runtime tokens)
- Explicit anti-patterns:
  - No mandatory API-key gate or modal blocking first-time visitors (`URS-001`).
  - No developer/conformance debug consoles, raw JSON dumps, or spec-checker tabs inside the consumer UI (`OPS-006`).
  - No horizontal scrolling data tables on mobile (`375px`), in Large-Type mode (`>= 20px`), or at `200%` browser text zoom (`FR-005`).
  - No `dangerouslySetInnerHTML` rendering of agent/CRUSE content (`BND-04`), no third-party font/analytics scripts violating strict CSP (`SEC-007`), and no unmasked `GL-XXXXXXXX` claim codes on the public SSE board (`SEC-003`).
  - No color-only status indicators (every safety warning, stock status, and privacy state pairs color with an icon and explicit text label).

---

## 1. Layout (Mobile & Desktop)

- Supported viewport/device matrix:
  - **Mobile Portrait (`375px` baseline, `375x667` to `767px`):** Single-column stacked layout, `16px` horizontal page gutter, `12px` card gap, sticky bottom primary CTA bar where applicable, mandatory conversion of all multi-column price/inventory tables into stacked key-value cards via `StackedCardReflow`.
  - **Tablet (`768px` to `1279px`):** 8-column responsive grid, `24px` page gutter, `16px` gap; CareBasket renders a 2×2 Care Packs grid with generous single-column stacked savings cards and Savings Helper (zero horizontal scroll); CivicRx and GreenLeaf stack catalog/detail/queue cards cleanly.
  - **Desktop (`1280px` to `1440px+`):** 12-column centered container (`max-width: 1280px`), `32px` page gutter, `24px` column gap; CareBasket workspace uses `7 cols` primary guided workspace + `5 cols` friendly Savings Helper rail (`100%` stacked single column in `LARGE_PLAIN` mode or `>= 150%` zoom).
- Figma Auto-Layout frame constraints:
  - Mobile master artboards: `375px` width, vertical Auto-Layout (`Hug` height), `16px` left/right padding, `20px` vertical section spacing.
  - Tablet master artboards: `768px` width, top bar (`64px` height, `Fill` width), `24px` horizontal padding, `20px` section spacing.
  - Desktop master artboards: `1440px` width, top bar (`64px` height, `Fill` width), main container (`1280px` max-width centered), `24px` inter-card gap.
  - Cross-origin popup (`SCR-007` `write-window.js`): `480px` desktop confirmation window (fluid down to `360px`–`375px` on mobile), vertical Auto-Layout, `20px` padding, sticky footer action bar (`Confirm Pickup Hold` + `Cancel`), always shown in Figma inside full-viewport `1440px`/`768px`/`375px` screens (with standalone master components cataloged on `01 Components`).
- Safe-area behavior:
  - Respect `env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`, `env(safe-area-inset-left)`, and `env(safe-area-inset-right)` on sticky footers, modals, and mobile drawers.
- Navigation collapse rules:
  - Top header carries max 3 clean end-user controls: Brand Mark + warm plain-English subtitle (never `Origin 1/2/3`, `/mcp`, `OCC`, or `SSE`), 1-click **Aa Large Text** toggle pill, and a discreet **`⚙` Settings** icon button (`[data-ns-slot="settings"]`) that opens optional AI key configuration only if clicked. No hamburger drawer required on mobile—controls wrap cleanly into a compact 2-row header at `375px`.
- Dense tables/data visualization behavior:
  - Every price comparison table (`CareBasket`), AB-generic catalog (`CivicRx`), and inventory/board table (`GreenLeaf`) uses `StackedCardReflow` to switch automatically from semantic `<table>` to stacked `<article>` cards when viewport `< 768px`, `accessibilityMode === "LARGE_PLAIN"`, or effective text zoom `>= 150%`.
- Zoom, reflow and orientation behavior:
  - Zero horizontal overflow (`scrollWidth <= clientWidth`) at `375px` portrait and at `200%` WCAG 2.2 AA text zoom; supports portrait and landscape seamlessly.
- Layout, spacing, radius, elevation, and z-index tokens:

| Token | Value | Use |
|---|---|---|
| `--cb-space-1` .. `--cb-space-8` | `4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `32px`, `48px` | 4px base spatial grid |
| `--cb-container-max` | `1280px` | Desktop page container max width |
| `--cb-gutter-mobile` / `--cb-gutter-desktop` | `16px` / `32px` | Horizontal outer viewport margins |
| `--cb-radius-sm` / `--cb-radius-md` / `--cb-radius-lg` / `--cb-radius-pill` | `8px` / `12px` / `16px` / `9999px` | Inputs, cards, modals, status pills |
| `--cb-shadow-sm` / `--cb-shadow-md` / `--cb-shadow-modal` | `0 1px 2px rgba(15,23,42,0.06)` / `0 4px 12px rgba(15,23,42,0.08)` / `0 16px 40px rgba(15,23,42,0.18)` | Cards, elevated summaries, consent/diff dialogs |
| `--cb-z-base` / `--cb-z-sticky` / `--cb-z-drawer` / `--cb-z-modal` / `--cb-z-consent` | `1` / `20` / `40` / `60` / `80` | Deterministic stacking order (Consent Card always highest) |
| `--cb-hit-min` / `--cb-hit-large` | `44px` / `48px` | Minimum interactive touch targets (`48px` in `LARGE_PLAIN`) |

---

## 2. Color Palette (Semantic Tokens & WCAG 2.2 AA Contrast)

Every color is bound to a semantic CSS custom property mapped to `@carebasket/ui-kit` (`--cb-*`) and Cognizant's runtime theme variables (`--ns-primary`, `--ns-accent`). White text (`#FFFFFF`) sits on `--color-action`, `--ns-primary`, `--ns-accent`, `--color-danger`, and `--color-success`, so every filled surface maintains `>= 4.5:1` contrast.

### Core Shared Semantic Tokens (CareBasket Origin 1 Default)

| Token | Light | Dark | Contrast target | Use |
|---|---|---|---|---|
| `--color-bg` (`--cb-bg`) | `#FAF9F6` | `#0B1120` | N/A | Page canvas background |
| `--color-surface` (`--cb-surface`) | `#FFFFFF` | `#111827` | N/A | Primary cards, intake panels, tables |
| `--color-surface-subtle` (`--cb-surface-subtle`) | `#F1F5F9` | `#1E293B` | N/A | Secondary inset summaries, care-pack chips |
| `--color-text` (`--cb-text`) | `#0F172A` | `#F8FAFC` | `17.2:1` Light / `17.4:1` Dark (WCAG AAA) | Primary headings and body copy |
| `--color-muted` (`--cb-muted`) | `#475569` | `#CBD5E1` | `7.1:1` Light / `11.8:1` Dark (WCAG AAA) | Helper captions, secondary pricing metadata |
| `--color-border` (`--cb-border`) | `#CBD5E1` | `#334155` | `>= 3:1` on interactive controls (`#64748B` input borders) | Card boundaries and dividers |
| `--color-action` (`--cb-action`, `--ns-primary`) | `#047857` | `#059669` | `5.48:1` with `#FFFFFF` (WCAG AA) | Primary CTA (*Find My Lowest-Cost Plan*, savings badges) |
| `--color-action-hover` (`--cb-action-hover`) | `#065F46` | `#047857` | `7.68:1` with `#FFFFFF` (WCAG AAA) | Primary CTA hover/active state |
| `--color-privacy` (`--cb-privacy`, `--ns-accent`) | `#3730A3` | `#4338CA` | `9.21:1` with `#FFFFFF` (WCAG AAA) | Local `sly_data` Privacy Shield & Consent X-Ray accents |
| `--color-danger` (`--cb-danger`) | `#B91C1C` | `#DC2626` | `6.47:1` with `#FFFFFF` (WCAG AA) | Clinical allergy/interaction alerts, destructive cancel, firewall block |
| `--color-warning` (`--cb-warning`) | `#B45309` | `#D97706` | `5.02:1` with `#FFFFFF` (WCAG AA) | Offline fallback notices, `SEEDED_FALLBACK`, unknown-outcome recovery |
| `--color-success` (`--cb-success`) | `#047857` | `#059669` | `5.48:1` with `#FFFFFF` (WCAG AA) | Confirmed generic savings, Ready for Pickup, verified SHA-256 receipt |
| `--color-focus` (`--cb-focus-ring`) | `#1D4ED8` | `#60A5FA` | `>= 3:1` outer `3px` ring with `2px` offset | Keyboard `:focus-visible` indicator |

### Brand Origin Overrides (Origin 2 & Origin 3)

| Origin | `--color-bg` (Light) | `--color-action` / `--ns-primary` | `--ns-accent` | Contrast with `#FFFFFF` |
|---|---|---|---|---|
| **CivicRx Commons (Origin 2)** | `#F8FAFC` | `#1E3A8A` (Civic Navy) | `#0F766E` (Public Teal) | `10.35:1` / `5.44:1` (WCAG AA/AAA) |
| **GreenLeaf Pharmacy (Origin 3)** | `#F7FAF8` | `#166534` (Forest Apothecary) | `#0F766E` (Counter Teal) | `7.12:1` / `5.44:1` (WCAG AAA/AA) |

---

## 3. Typography

- Font families and licensed sources:
  - **Primary Sans (`--cb-font-sans`):** `Plus Jakarta Sans` (SIL Open Font License 1.1, self-hosted WOFF2 subset under `public/fonts/` — zero external Google Fonts CDN calls to uphold strict CSP!), fallback stack: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.
  - **Large-Type / Caregiver Sans (`--cb-font-accessible`):** `Atkinson Hyperlegible` (SIL Open Font License 1.1, self-hosted WOFF2 for `LARGE_PLAIN` mode, designed by Braille Institute to disambiguate `I/l/1` and `O/0` in dosages and `GL-XXXXXXXX` claim codes!), fallback: `var(--cb-font-sans)`.
  - **Monospace (`--cb-font-mono`):** `JetBrains Mono` (SIL OFL 1.1, self-hosted WOFF2) for `RxCUI`, `NDC-11`, `GL-****XX` / `GL-XXXXXXXX`, and SHA-256 digests, fallback: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`.
- Loading/fallback strategy:
  - `font-display: swap` on all self-hosted `@font-face` declarations; zero FOIT (Flash of Invisible Text); layout metric overrides prevent CLS `> 0.05`.
- Type scale, weight and line-height tokens:

| Token | Standard Mode (`STANDARD`) | Caregiver Mode (`LARGE_PLAIN`) | Weight | Line Height | Letter Spacing |
|---|---|---|---|---|---|
| `--cb-text-display` | `28px` (`1.75rem`) | `34px` (`2.125rem`) | `700` | `1.25` | `-0.02em` |
| `--cb-text-h2` | `22px` (`1.375rem`) | `26px` (`1.625rem`) | `700` | `1.3` | `-0.01em` |
| `--cb-text-h3` | `18px` (`1.125rem`) | `22px` (`1.375rem`) | `600` | `1.35` | `0em` |
| `--cb-text-body` | `16px` (`1rem`) | `20px` (`1.25rem`) | `400` | `1.55` / `1.65` | `0.01em` |
| `--cb-text-label` | `14px` (`0.875rem`) | `18px` (`1.125rem`) | `600` | `1.4` | `0.01em` |
| `--cb-text-caption` | `14px` (`0.875rem`) | `16px` (`1rem`) | `500` | `1.45` | `0.01em` |
| `--cb-text-mono` | `14px` (`0.875rem`) | `18px` (`1.125rem`) | `500` | `1.45` | `0.03em` |

- Minimum readable sizes: `14px` minimum for captions in Standard Mode; `>= 20px` body and `>= 16px` captions in `LARGE_PLAIN` mode (`URS-006`, `FR-005`).
- Tabular figures (`font-variant-numeric: tabular-nums`) mandatory on all currency prices (`\$12.50`), savings deltas, quantities, and stock counts.
- Localization and long-content behavior: All drug names (`displayName` up to `80` chars) and program titles wrap cleanly across 2–3 lines without ellipsis truncation that could hide dosage strength (`20 MG` vs `40 MG`!).

---

## 4. Style, Surface Treatment & Component Specifications

- Visual language: Crisp, breathable clinical consumer cards (`12px`–`16px` radius, `1px solid var(--cb-border)` hairline framing, generous whitespace, calm status pills with leading icons).
- Iconography & asset provenance: Strictly inline tree-shaken **Lucide React** icons (`MIT License`, zero external image hotlinks, zero unsanitized external SVG!). Custom brand marks (3 minimalist SVG emblems for *CareBasket*, *CivicRx Commons*, and *GreenLeaf Pharmacy*) authored in-repo under Apache-2.0/MIT and sanitized.
- Shared component state specifications (applied across all `@carebasket/ui-kit` components):
  - **Primary / Secondary / Destructive Buttons:** Variants (`primary`, `secondary`, `ghost`, `danger`), sizes (`md` `44px`, `lg` `48px` mandatory in `LARGE_PLAIN`). States: `default`, `hover` (darker shade), `focus-visible` (`3px` outer `--cb-focus-ring`), `active` (`scale(0.98)` disabled under reduced motion), `disabled` (`opacity: 0.55`, `cursor: not-allowed`, `aria-disabled="true"`), `loading` (inline spinner + `"Working..."` live label, prevents double submit).
  - **Medication Search & Care Pack Chips:** Keyboard `ArrowDown`/`ArrowUp`/`Enter`/`Escape` ARIA combobox (`role="combobox"`, `aria-expanded`, `aria-activedescendant`), empty-query prompt, `0`-results fallback hint, and disabled badge when basket reaches `maxItems: 6`.
  - **`PrivacyShieldBadge` & `HouseholdProfileDrawer`:** Persistent plain-English status indicator (`Stays on your device — nothing shared`), interactive sliders/radio pills displaying human-readable poverty level (`150%–250% Poverty Level`, never raw `FPL_150_250` enums), and 1-click **"Clear Saved Info"** destructive confirmation bar (`< 50 ms` purge).
  - **`ConsentCardModal` (Site Permission Prompt):** Always displays partner name, **full un-truncated `<= 140`-char plain-English outbound request** (no raw RxCUI/enum syntax), explicit green *"Not Sent"* summary chips (`Exact Income Not Sent`, `Allergies Not Sent`, `Doctor Notes Not Sent`), `Allow Once` (primary), `Always Allow` (secondary), `No Thanks` (ghost), and `Stop` if network hangs. Never steals focus while visitor is typing in an unrelated page form (`FR-008`).
  - **`WriteDiffReviewCard` (Suggested Basket Update):** Displays calm consumer card (`Suggested Update`), clear before/after price savings rows, explicit `Update My List` (`primary`) and `Keep Current` (`secondary`/`ghost`) buttons (`FR-006`).
  - **`PrintableActionPacketShell` (Doctor & Pharmacy Print Sheet):** Screen view + `@media print` monochrome high-contrast layout (`page-break-inside: avoid` per medication row), private `GL-XXXXXXXX` pickup code callout, calm `Privacy Verified` badge (`Verified: No personal details were shared with any outside site`), and compact **"Check Privacy Receipt"** link (recomputing Web Crypto SHA-256 without cluttering the consumer view with raw hex hashes by default) (`FR-009`).

---

## 5. Prototyping & Interactive Flows

- **Flow 1 — Zero-Friction Guided Savings Journey (`SCR-001` → `SCR-002` → `SCR-003`):**
  1. Visitor lands on `SCR-001` (zero login, zero API key prompt).
  2. Taps *Type 2 Diabetes Care Pack* (or searches/pastes note in `NoteRedactorPanel`) + optionally adjusts household sliders in `HouseholdProfileDrawer`.
  3. Immediate pre-AI deterministic `SavingsComparisonBoard` renders brand vs AB-generic NADAC savings + class allergy alerts (`< 100 ms`).
  4. Visitor clicks **"Find My Lowest-Cost Safe Plan"** → `SCR-002` Co-Pilot animates step progress, opens `ConsentCardModal` for `CivicRx Commons`, `GreenLeaf Pharmacy`, and optional `RxGuard Commons`, and queues any agent basket changes in `WriteDiffReviewCard`.
  5. Visitor clicks **"Create Doctor & Subsidy Action Sheet"** → local `onActionConfirm` dialog → opens `SCR-003` printable/phone-ready packet with verified SHA-256 badge.
- **Flow 2 — Cross-Origin Pickup Hold & Live Pharmacist Board (`SCR-001`/`SCR-002` → `SCR-007` → `SCR-006` / `SCR-004`):**
  1. Visitor clicks **"Reserve Generic Pickup at GreenLeaf"** (synchronous zero-`await` `window.open` user gesture or Cognizant `setActionWindowPrompt` *"Open"* button).
  2. Top-level Origin 3 popup (`SCR-007`) opens (`window.top === window`), displays locked line items + `$4.00/item` fee + total, takes visitor's 4-digit pickup PIN (`submitting` mutex prevents double-click), commits MongoDB OCC hold, and returns `GL-XXXXXXXX` receipt.
  3. Origin 3 Pharmacist Board (`SCR-006`) receives real-time SSE `reservation.created` event (`< 500 ms` local) showing masked `GL-****XX` card; pharmacist taps *"Mark Ready"* (`stage-ready`) or enters `(full code + PIN)` to complete pickup.
  4. If `SCR-007` drops after submit, `SCR-004` displays calm amber **Unknown-Outcome Recovery Card** with zero-retry *"Check Hold Status"* (`by-idempotency` lookup).
- **Flow 3 — Public Authority Explorer (`SCR-005`):**
  - Visitors or peer developers browse `CivicRx Commons`, inspect AB-rated equivalence groups, verify NADAC unit dates & `allergyClassTags`, and test LIS/PAP eligibility thresholds directly.

---

## 6. Motion & Animation

- Duration and easing tokens:
  - `--cb-motion-fast: 120ms` (hover, focus ring, chip selection)
  - `--cb-motion-base: 200ms` (modal/drawer fade + `8px` translateY entrance, diff card transitions)
  - `--cb-motion-slow: 300ms` (new SSE pickup card arrival highlight on `SCR-006`)
  - `--cb-ease-standard: cubic-bezier(0.2, 0, 0, 1)`
- Entry/exit/feedback patterns: Strictly `opacity` and `transform` animations only (zero layout-thrashing `width`/`height`/`top` animations).
- Performance limits: Target 60fps on mid-range mobile (`375px`), zero continuous background loops or parallax effects.
- Reduced-motion substitution:
  - `@media (prefers-reduced-motion: reduce)` sets `--cb-motion-fast: 0ms`, `--cb-motion-base: 0ms`, `--cb-motion-slow: 0ms`, disables all `transform` slides, and replaces spinner animations with static text status (`"Checking prices..."`) (`NFR-006`).
- Touch/non-hover alternative: Every hover-revealed tooltip or action has an explicit click/tap disclosure button (`>= 44px` / `48px`) and keyboard shortcut.

---

## Screen inventory

The authoritative inventory lives in [.agents/project/SCREEN_INVENTORY.md](.agents/project/SCREEN_INVENTORY.md) (`SCR-001` through `SCR-007`).

## Assets

| Asset | Creator / Provider | License | Storage | Integrity & Sanitization |
|---|---|---|---|---|
| `Plus Jakarta Sans` (WOFF2) | Tokotype | SIL OFL 1.1 | `packages/ui-kit/assets/fonts/` (self-hosted) | Bundled static binary; zero remote font requests |
| `Atkinson Hyperlegible` (WOFF2) | Braille Institute | SIL OFL 1.1 | `packages/ui-kit/assets/fonts/` (self-hosted) | Bundled static binary; activated in `LARGE_PLAIN` |
| `JetBrains Mono` (WOFF2) | JetBrains | SIL OFL 1.1 | `packages/ui-kit/assets/fonts/` (self-hosted) | Bundled static binary |
| Lucide Icons (`lucide-react`) | Lucide Contributors | ISC / MIT | npm pinned lockfile (tree-shaken JSX SVG) | No raw untrusted SVG injection; `aria-hidden="true"` |
| Brand Marks (CareBasket, CivicRx, GreenLeaf) | Project Team | Apache-2.0 | `packages/ui-kit/src/icons/` (React JSX SVG) | Static JSX only; zero inline `<script>` or external refs |

## Accessibility

- WCAG target: **WCAG 2.2 AA minimum** (AAA contrast `>= 7:1` on primary body ink and `LARGE_PLAIN` caregiver mode).
- Keyboard and focus policy: Full Tab/Shift-Tab navigation, roving focus in combobox/tabs, `Escape` closes non-mandatory drawers, focus trap inside `ConsentCardModal` & `WriteDiffReviewCard` with focus restored to trigger on close (never stealing focus from active page inputs per `FR-008`).
- Screen-reader semantics: Semantic landmarks (`<header>`, `<main>`, `<aside>`, `<nav>`), `aria-live="polite"` for savings recalculations & SSE pickup board updates, `aria-live="assertive"` for allergy/interaction warnings and `EGRESS_BLOCKED` alerts, explicit `<label htmlFor>` on every control.
- Contrast and non-color cues: Every status badge pairs color + Lucide icon + text label (e.g., `In Stock`, `Low Stock`, `Allergy Class Match`).
- Touch target policy: Minimum `44x44px` standard, `>= 48x48px` in `LARGE_PLAIN` mode.
- Reduced motion: Mandatory `prefers-reduced-motion: reduce` zero-animation fallback via `usePrefersReducedMotion`.
- Captions/transcripts: Not applicable (no embedded video/audio players in web UI; Devpost submission YouTube demo video will carry English captions).

## Approval

- UI baseline manifest: `artifacts/RUN-BASELINE-001/ui-baseline-manifest.json`
- SHA-256: `sha256:47b97d3ec662144f697b271ab1ea5dd5b1a01b4b9d2bcb5e2d44be69d180460a`
- Approved by: `user-project-owner` (`APR-UI-BASELINE-001`)
- Approved at: `2026-12-13T12:57:00Z`

Exact approval token:

`APPROVE_UI_BASELINE <project-id> <ui-baseline-digest>`
