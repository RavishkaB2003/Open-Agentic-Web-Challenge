# CareBasket Manual QA & End-to-End Verification Guide

This runbook verifies every button, privacy boundary, live API flow, SSE update, and security control across all three CareBasket origins locally and in staging/production HTTPS environments.

## Guide Map

- **Part A — Local 3-Origin Setup & Readiness:** This document
- **Origin 1 — CareBasket (`http://localhost:5173`):** [ORIGIN_1_CAREBASKET_QA.md](./ORIGIN_1_CAREBASKET_QA.md)
- **Origin 2 — CivicRx (`http://127.0.0.1:5174`) & Origin 3 — GreenLeaf (`http://[::1]:5175`):** [ORIGIN_2_3_CIVICRX_GREENLEAF_QA.md](./ORIGIN_2_3_CIVICRX_GREENLEAF_QA.md)
- **Part B — Staging & Production HTTPS Verification:** [PROD_HTTPS_VERIFICATION.md](./PROD_HTTPS_VERIFICATION.md)

## 1. Prerequisites

1. **Node.js `22.x`** (`node -v` >= `22.12`) and **npm `10.x`**.
2. **MongoDB 7.0+ Replica Set** (required for ACID pickup-hold transactions):
   - **Recommended:** Free **MongoDB Atlas M0** cluster (already a replica set). Add your IP to Atlas Network Access and copy the `mongodb+srv://...` URI.
   - **Local Docker alternative:** Start a single-node replica set (`mongod --replSet rs0`) and run `rs.initiate()`.
3. **LLM API Keys (Server-side only — never exposed to browsers):**
   - Primary: `OTARI_API_KEY` (and `LLM_PRIMARY_BASE_URL` / `LLM_PRIMARY_MODEL`)
   - Backup: `BACKUP_LLM_API_KEY` (e.g., OpenRouter)
   - *Single-provider tip:* If testing with OpenRouter alone, set both `OTARI_API_KEY` and `BACKUP_LLM_API_KEY` to your OpenRouter key and set `LLM_PRIMARY_BASE_URL=https://openrouter.ai/api/v1` and `LLM_PRIMARY_MODEL=qwen/qwen3-8b:free` (or your chosen OpenRouter model).

## 2. Configure Local `.env` (Never Commit)

Copy `.env.example` to `.env` in the repository root, then generate strong random local secrets in PowerShell:

```powershell
Copy-Item .env.example .env
node -e "const c=require('crypto'); console.log('IP_HASH_PEPPER='+c.randomBytes(32).toString('hex')+'\nEDGE_PROXY_SECRET='+c.randomBytes(32).toString('hex')+'\nDEMO_PHARMACIST_TOKEN='+c.randomBytes(24).toString('hex'));"
```

Open `.env` and fill in:
- `MONGODB_URI` (your Atlas M0 or local replica-set URI) and `MONGODB_DB=carebasket`
- `OTARI_API_KEY`, `BACKUP_LLM_API_KEY`, and matching `LLM_PRIMARY_*` / `LLM_BACKUP_*` values
- The generated `IP_HASH_PEPPER`, `EDGE_PROXY_SECRET`, and `DEMO_PHARMACIST_TOKEN`
- Keep `NODE_ENV=development` and `PORT=4000` (defaults auto-derive `VITE_API_BASE_URL=http://127.0.0.1:4000` and `VITE_GREENLEAF_URL=http://[::1]:5175`).

Verify `.env` is gitignored before running anything:

```powershell
git status --ignored -s .env
```

## 3. Seed Database & Launch All 4 Processes

```powershell
npm install
npm run db:seed
npm run dev:full
```

Expected startup output:
- `db:seed` populates `44` NADAC drugs, `14` assistance programs, and `20` GreenLeaf inventory SKUs (idempotent — safe to re-run).
- `dev:full` launches:
  - Express 5 API on `http://127.0.0.1:4000`
  - Origin 1 CareBasket on `http://localhost:5173`
  - Origin 2 CivicRx Commons on `http://127.0.0.1:5174`
  - Origin 3 GreenLeaf Pharmacy on `http://[::1]:5175` (and Staff Board at `http://[::1]:5175/staff`)

## 4. API & Security Readiness Smoke Check

In a second terminal, confirm MongoDB connectivity and seeded catalog count:

```powershell
Invoke-RestMethod http://127.0.0.1:4000/api/health/ready
```

Expected JSON: `{ "status": "ready", "mongo": "up", "seededDrugs": 44 }` (HTTP `200`).
Confirm no backend secrets leak into frontend bundles or browser `window` globals (`DevTools -> Console` should show zero API keys, zero `Authorization` headers on `/api/llm/v1/chat/completions`, and zero uncaught errors).

## 5. Master Sign-Off Sheet

| Section | Guide | Result (Pass / Fail) | Tester & Date | Notes |
|---|---|---|---|---|
| Setup & `/api/health/ready` | Part A (above) | | | |
| Origin 1: CareBasket (`5173`) | [ORIGIN_1_CAREBASKET_QA.md](./ORIGIN_1_CAREBASKET_QA.md) | | | |
| Origin 2: CivicRx (`5174`) | [ORIGIN_2_3_CIVICRX_GREENLEAF_QA.md](./ORIGIN_2_3_CIVICRX_GREENLEAF_QA.md) | | | |
| Origin 3: GreenLeaf & `/staff` (`5175`) | [ORIGIN_2_3_CIVICRX_GREENLEAF_QA.md](./ORIGIN_2_3_CIVICRX_GREENLEAF_QA.md) | | | |
| Part B: Staging/Prod HTTPS | [PROD_HTTPS_VERIFICATION.md](./PROD_HTTPS_VERIFICATION.md) | | | |
