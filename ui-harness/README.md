# CareBasket UI Harness (`ui-harness/`, Zone B)

Isolated, non-production interactive testbench for `MOD-008` (`SCR-001`..`SCR-007`). Imports promoted production components exclusively through public workspace exports (`@carebasket/ui-kit`, `@carebasket/carebasket-web/screens`, `@carebasket/civicrx-web/screens`, `@carebasket/greenleaf-web/screens`).

## Running Locally
- **Stub/Fake Mode (default):** `npm run dev:harness` → `http://127.0.0.1:4173`
- **Live Ephemeral Backend Mode (`real` HTTP):** `UI_HARNESS_API_BASE_URL=http://127.0.0.1:8787 npm run dev:harness`

## Dependency Fidelity
- `UI_HARNESS_API_BASE_URL` unset → `fake` deterministic adapter in `ui-harness/src/api-adapter.ts`.
- `UI_HARNESS_API_BASE_URL` set → `real` HTTP requests exercising `Idempotency-Key`, `If-Match`, `409`, `403`, `429`, and `202` recovery.
- Strictly isolated from `productionRoots` (`apps/`, `services/`, `packages/`) via `ui-boundary-guard`.
