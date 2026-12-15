# CareBasket — Federated Prescription Savings Ecosystem

A zero-login, zero-API-key, consumer-grade federated prescription savings ecosystem built for the **Cognizant Open Agentic Web Challenge** (`worldwide-agentic-web-mvp-0.3`).

## Overview

CareBasket connects three independent HTTPS origins plus an external community safety peer so patients and family caregivers can compare FDA-approved generic alternatives, check co-pay assistance programs, and reserve transparent cost-plus local pharmacy pickups without creating accounts, entering API keys, or sharing personal financial or health details across origins:

1. **CareBasket (`Origin 1` — Patient & Caregiver Savings Desk):** Guided Care Packs, medication autocomplete, ephemeral browser-only doctor-note PII redaction, on-device household/allergy vault (`sly_data`), Large-Type & Plain-English Caregiver mode (`Atkinson Hyperlegible`), friendly Savings Helper with un-truncated `<= 140`-character plain-English site permission prompts, and printable Doctor & Pharmacy Print Sheets.
2. **CivicRx Commons (`Origin 2` — Public Generic Price & Co-Pay Guide):** Open public generic equivalence and CMS NADAC benchmark authority backed by 44 NIH RxNorm-verified medications and 10 Medicare LIS / Manufacturer PAP assistance rules, exposed over public `/mcp` JSON-RPC 2.0 and open read bridge.
3. **GreenLeaf Community Pharmacy (`Origin 3` — Independent Local Pharmacy):** Transparent cost-plus generic pricing (`Wholesale Cost + $4.00 Flat Fee`), live optimistic-concurrency inventory, direct cross-origin pickup hold confirmation window with private 4-digit pickup PIN, and a separated Pharmacy Staff Counter live pickup queue (`SSE`).
4. **RxGuard Commons (External Community Peer):** Live third-party Agentic Web safety peer for drug interaction and FDA recall checks.

## Architecture & Engineering Documentation

- **Specifications:** [URS.md](docs/specifications/URS.md), [SYSRS.md](docs/specifications/SYSRS.md), [SRS.md](docs/specifications/SRS.md)
- **System & Security Architecture:** [SYSTEM.md](docs/architecture/SYSTEM.md), [TENANCY.md](docs/architecture/TENANCY.md), [ADRs](docs/architecture/adr/), [THREAT_MODEL.md](docs/security/THREAT_MODEL.md)
- **Database Design:** [DATABASE_DESIGN.md](docs/database/DATABASE_DESIGN.md), [DATA_MODEL.md](docs/architecture/DATA_MODEL.md)
- **Design System & Code Plan:** [DESIGN.md](DESIGN.md), [CODE_STRUCTURE_AND_CLASSES.md](docs/engineering/CODE_STRUCTURE_AND_CLASSES.md), [IMPLEMENTATION_PLAN_AND_SLICES.md](docs/engineering/IMPLEMENTATION_PLAN_AND_SLICES.md)

## Quick Start (Current Interactive UI Preview)

Prerequisites: **Node.js 22+** and **npm 10+**.

```bash
# Clone the repository
git clone https://github.com/RavishkaB2003/Open-Agentic-Web-Challenge.git
cd Open-Agentic-Web-Challenge

# Switch to the Stage H interactive UI harness branch (all 7 screens across Desktop/Tablet/Mobile)
git checkout feat/mod-008/ui-harness-stage-h
cd ui-harness
npm install
npm run dev
```

Open `http://127.0.0.1:4173/` to explore all CareBasket, CivicRx Commons, and GreenLeaf Pharmacy views across Desktop (`1440px`), Tablet (`768px`), Mobile (`375px`), Large Text, Dark Mode, and Reduced Motion states.

```bash
# Run typecheck, build, and contract tests
npm run build
npm test
```

## Tech Stack

- **Frontend:** React 19, Vite, TypeScript, Zustand, Lucide React (`Plus Jakarta Sans`, `Atkinson Hyperlegible`, `JetBrains Mono`)
- **Backend & Persistence:** Node.js 22, Express, MongoDB Atlas (`$jsonSchema` validators, OCC transactions, leased `Idempotency-Key`, SSE live pickup board)
- **Agentic Web Runtime:** Cognizant Open Agentic Web MVP Profile `0.3` (browser Neuro SAN runtime + publisher-funded zero-key LLM gateway)
