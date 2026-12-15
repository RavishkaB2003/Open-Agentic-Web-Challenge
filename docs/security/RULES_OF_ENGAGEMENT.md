---
schema_version: 1
document_status: DRAFT
authorization_status: LOCAL_ONLY_DRAFT
---

# Security Testing Rules of Engagement — CareBasket Federated Ecosystem

## Authorization

- **Owner:** Project Technical & Security Lead (`carebasket-agentic-web`)
- **Authorized testers:** Project builders and independent Security Evaluator (`AGENTS.md` §8)
- **Start/end:** Active local/ephemeral CI testing window through hackathon submission (`2026-12-13` to `2027-01-11`)
- **Environments:** Local loopback (`http://localhost:5173`, `http://127.0.0.1:5174`, `http://[::1]:5175`, `http://127.0.0.1:8787`) and ephemeral CI test containers ONLY.
- **Exact hosts/apps/accounts:** Local monorepo `apps/carebasket-web`, `apps/civicrx-web`, `apps/greenleaf-web`, `services/api`, and ephemeral local MongoDB replica set with synthetic Care Pack seed data.
- **Third-party exclusions:** **Strictly excluded** from active security/fuzz/load testing: live `https://ihnpop.github.io/rxguard-commons`, `https://api.otari.ai`, `https://openrouter.ai`, `https://rxnav.nlm.nih.gov`, `https://api.fda.gov`, and production MongoDB Atlas M0! Use deterministic local stub servers (`tests/doubles/`) for security, fuzz, and fault-injection tests.
- **Emergency contact:** Repository Technical Owner.

## Limits

- **Maximum requests per second:** Local/CI synthetic suites bounded to `<= 25 RPS` (well within Atlas M0 / ephemeral DB budgets).
- **Maximum concurrency:** `<= 10` concurrent simulated hold threads for OCC `409` race verification.
- **Allowed techniques:** Static analysis, dependency audit (`pnpm audit`), Zod/boundary fuzzing, CORS/CSP/COOP header verification (`verify-headers.mjs`), indirect prompt-injection & CRUSE XSS simulation against local mocks, PIN lockout & `Idempotency-Key` replay tests, and `check_partner.mjs` conformance checks.
- **Excluded techniques:** Production DDoS/load testing, testing against third-party origins (`RxGuard`, NIH, FDA, Otari), social engineering, real patient data ingestion, and unpinned external security tool downloads.
- **Allowed test data:** Synthetic 44-drug public benchmark catalog and fictional numeric test PINs (`0000`–`9999`) + synthetic test strings (never real patient records).
- **Evidence location and retention:** Redacted JSON/test logs under `artifacts/<run-id>/security/`, retained in CI artifacts per run.
- **Cleanup deadline:** Ephemeral test databases torn down automatically at end of each `verify:http-integration` / `verify:e2e` run.

Production, shared-tenant, identity-provider, payment-provider, destructive, denial-of-service, phishing/social-engineering, persistence, and data exfiltration testing are prohibited unless named explicitly.

Use synthetic accounts and data. Stop on unexpected sensitive data, service degradation, tenant crossover, or scope ambiguity. Redact credentials, tokens, cookies, PII, internal IDs, and secret-bearing URLs.

Approval:

- Authorization digest: pending-baseline-approval
- Approved by: pending
- Approved at: pending
