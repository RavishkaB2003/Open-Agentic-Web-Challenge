# CareBasket UI Harness (`ui-harness/`, Zone B — Stage H)

Isolated, non-production interactive testbench for `MOD-008` (`SCR-001`..`SCR-007`) matching approved Figma run `RUN-UI-FIGMA-002` (`CHG-UI-002`).

## Running Locally
- **Stub/Fake Fixture Mode (default):** `npm --prefix ui-harness run dev` → `http://127.0.0.1:4173`
- **Live Ephemeral Backend Mode (`real` HTTP):** `UI_HARNESS_API_BASE_URL=http://127.0.0.1:8787 npm --prefix ui-harness run dev`

## Dependency Fidelity
- `UI_HARNESS_API_BASE_URL` unset → `fake`/`stub` deterministic adapters in `ui-harness/src/fixtures.ts` & `api-adapter.ts`.
- `UI_HARNESS_API_BASE_URL` set → `real` HTTP requests exercising `Idempotency-Key`, `If-Match`, `409`, `403`, `429`, and `202` recovery.
- Strictly isolated from `productionRoots` (`apps/`, `services/`, `packages/`) via `node .agents/scripts/ui-boundary-guard.mjs --source`.
