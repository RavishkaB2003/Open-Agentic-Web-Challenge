# Change Request Register

Do not edit an approved baseline directly. Add stable `CR-###` records.

## CR-### — Title

- Status: PROPOSED | APPROVED | REJECTED | DEFERRED | IMPLEMENTED | VERIFIED
- Baseline digest:
- Requested by/at:
- Business rationale:

### Requested change

### Impact

- Requirements/modules/screens/contracts/data/integrations:
- Security/privacy/compliance:
- Testing/migration/rollback/operations:
- Third-party licences/services:
- Recurring cost, fee and schedule:
- Support/handover:

### Options, assumptions and risks

### Acceptance criteria

### Approval

- Change digest:
- Client approver:
- Technical approver:
- Approved cost/schedule:
- Approved at:

Exact token: `APPROVE_CHANGE <change-id> <change-digest>`

---

## CR-001 — Upgrade Schema Validation Dependency from Zod 3.x to `zod@^4.6.7`

- Status: VERIFIED
- Baseline digest: `sha256:28e9eada8a07973f7d07a292e6c7710a53f4421e1e6b7f251aef4e26c2bb446c`
- Requested by/at: `user-project-owner` / `2026-12-16T05:20:00Z`
- Business rationale: Independent Code Evaluation of `MOD-001` (`artifacts/RUN-MOD-001/code-audit.json`, finding `FND-M1-005`) flagged `npm audit --omit=dev` failing with 1 High-severity vulnerability (`GHSA-mrhx-c7xc-m3w5`: Zod `<4.6.6` can exhaust memory while validating oversized constrained collections). Upgrading early while only `MOD-001` (`packages/contracts`) consumes `zod` eliminates supply-chain debt cleanly before `MOD-004`..`MOD-006` depend on it.

### Requested change

Update the approved stack baseline (`.agents/project/STACK.md`) and `MOD-001` (`@carebasket/contracts`) from `zod` `3.x` (`^3.24.2`, resolved `3.25.76`) to `zod` `4.x` (`^4.6.7`), adapting the Zod 4 strict/record/datetime helper calls inside `packages/contracts/src/` with zero wire-contract or runtime DTO breaking changes.

### Impact

- Requirements/modules/screens/contracts/data/integrations:
  - Requirements: `NFR-001`, `SEC-008`, `SEC-010`, `CTRL-27` (supply chain / `npm audit --prod`).
  - Modules: `MOD-001` (`packages/contracts/**`) updated and re-verified; downstream `MOD-004`..`MOD-006` inherit `zod@^4.6.7` cleanly; `MOD-008` UI packages/apps and `MOD-002` (zero runtime dependencies) unaffected.
  - Screens/UI: None (`0` visual, token, or UI baseline impact).
  - External wire contracts & data: Zero breaking wire-format changes (`ErrorEnvelope`, MCP `2025-03-26`, OpenAI SSE delta, Pharmacy OCC/SSE, CRUSE, RFC 8785 Receipt schemas retain identical JSON validation semantics; `verify:api-compat` proves parity).
- Security/privacy/compliance:
  - Resolves `GHSA-mrhx-c7xc-m3w5` (High) so `npm audit --omit=dev` exits `0` (`0` vulnerabilities).
  - Preserves pre-parse `withSafeKeys`, `SafeRecordSchema`, `SafeUnknownSchema`, fail-closed `maxDepth` guard, and `SEC-008` NoSQL/prototype-pollution defenses (`__proto__`, `constructor`, `prototype`, `$`, `.`).
- Testing/migration/rollback/operations:
  - Zero database migration or operational impact.
  - Full `MOD-001` re-verification required: `npm run typecheck` (`6/6`), `npm test` (`15/15`), `verify:api-compat` (`4/4`), `npm audit --omit=dev` (`0` vulnerabilities), `ui-boundary-guard --source --artifact`, `git-pr-guard --strict`, plus fresh independent Code and QA re-evaluation.
  - Rollback: Revert the `CR-001` commits on `feat/mod-001/shared-contracts` to restore `zod@^3.24.2` (`e4bc8fe`).
- Third-party licences/services: `zod` remains open-source MIT-licensed (`colinhacks/zod`); zero new vendors or data egress.
- Recurring cost, fee and schedule: `\$0/mo` recurring cost change; `\$0` fee impact; `< 30 minutes` implementation & re-verification schedule impact.
- Support/handover: Update `.agents/project/STACK.md`, `.agents/project/modules/MOD-001.md`, `packages/contracts/package.json`, `package-lock.json`, and `artifacts/RUN-MOD-001/` receipts.

### Options, assumptions and risks

1. **Option A (Recommended) — Upgrade to `zod@^4.6.7` now:** Eliminates `GHSA-mrhx-c7xc-m3w5` cleanly while only `packages/contracts/` uses Zod (`9` small files), giving `0` production audit vulnerabilities for `/production-gate`.
2. **Option B — Defer upgrade and record expiring risk acceptance:** Keep `zod@3.25.76`, document an expiring risk acceptance relying on `SEC-004` `64 KB` Express body ceiling and strict `.max()` array bounds, and revisit before production release.
3. **Option C — Decline change:** Keep `zod@3.25.76` with no risk acceptance (`verify:security` / `/production-gate` will block on `npm audit --prod`).
- Assumptions/Risks: Zod 4 changes 1-arg `z.record(val)` -> 2-arg `z.record(z.string(), val)`, `z.ZodTypeAny` -> `z.ZodType`, and `z.string().datetime()` -> `z.iso.datetime()`; mitigated by strict TypeScript compilation (`tsc --noEmit`), `contracts.test.mjs`, `compat.test.mjs`, and independent QA adversarial probes (`89/89`).

### Acceptance criteria

- `AC-CR-001-01`: `packages/contracts/package.json` pins `zod: "^4.6.7"` and `npm audit --omit=dev` exits `0` with `0` vulnerabilities.
- `AC-CR-001-02`: `npm run typecheck`, `npm test`, `npm --workspace=@carebasket/contracts run verify:compat`, `ui-boundary-guard --source --artifact`, and `git-pr-guard --strict` all exit `0`.
- `AC-CR-001-03`: Independent Code Evaluator and QA Evaluator re-verify `MOD-001` (`SEC-008` pre-parse `__proto__`/`$`/`.`/`>16`-depth rejection + all 9 subpath exports) and return `PASS`, closing `FND-M1-005`.

### Approval

- Change digest: `sha256:b2874e7aa622529fdf02b63e5a8a40a054e79218091dfa61a15334cf5710d128`
- Client approver: `user-project-owner`
- Technical approver: `user-project-owner`
- Approved cost/schedule: `\$0` / `< 30 min`
- Approved at: `2026-12-16T05:24:38Z`

Exact token: `APPROVE_CHANGE CR-001 sha256:b2874e7aa622529fdf02b63e5a8a40a054e79218091dfa61a15334cf5710d128`
