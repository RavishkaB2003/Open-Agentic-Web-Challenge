# ADR-001 — Hybrid Static CDN Multi-Origin Topology, Multi-Entry Vite Rollup Build, Verified Proxy Hops & 3-Host Loopback Separation

- Status: ACCEPTED
- Date: 2026-12-08
- Owners: Platform Architect, Frontend Lead, Platform SRE
- Requirement/control IDs: `SYS-001`, `SYS-002`, `SYS-004`, `SYS-005`, `SYS-006`, `NFR-001`, `NFR-002`, `NFR-010`, `NFR-011`, `SEC-006`, `SEC-007`, `SEC-010`, `SEC-011`, `SEC-012`, `OPS-004`, `OPS-005`, `OPS-008`, `CTRL-08`, `CTRL-17`, `CTRL-21`, `CTRL-24`, `CTRL-26`
- Supersedes: None

## Context

Cognizant Worldwide Agentic Web MVP Profile 0.3 (`worldwide-agentic-web-mvp-0.3`) mandates that agent networks execute inside the visitor's browser tab from static HTTPS-hosted artifacts (`agent-manifest.json`, `<network>.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy*.json`, `/runtime/*`, and `/bridge/*`), while CareBasket also requires ACID inventory holds, zero-key SSE LLM streaming, and federal API caching. Adversarial Stage 1 and Stage 2 reviews identified six critical deployment and build hazards:
1. Dynamic backend cold starts (`> 10s`) break `check_partner.mjs` and peer discovery;
2. Placing multiple local origins on `127.0.0.1` leaks `runtime/byok.js` host-scoped cookies across ports, while OpenRouter OAuth requires `localhost`;
3. Naive CDN wildcard headers (`/*` enforcing `frame-ancestors 'none'` or default `COOP: same-origin` / `Helmet` defaults) block `/bridge/action-bridge.html` hidden iframes and sever `window.opener` on `write-window.js` popups, while `http://[::1]:*` is syntactically invalid in W3C CSP Level 3;
4. Placing `site-actions.js` or `bridge/*.js` in Vite `public/` causes browser bare-specifier `TypeError` crashes on `@carebasket/*` imports and isolates `write-window.js` from Vite-hashed CSS, while standard SPA fallbacks mask missing JSON artifacts with `200 text/html`;
5. Mixing 1-hop direct API ingress with 2-hop `CivicRx /mcp` edge rewrites behind a single `TRUST_PROXY_HOPS` integer collapses `/mcp` rate-limit buckets or enables `X-Forwarded-For` IP spoofing; and
6. Stateful SSE ring buffers and 60-second expiry sweepers require coherent active-process ownership on MVP.

## Decision drivers

- `0 ms` cold start and `<= 250 ms` p95 TTFB (`>= 99.9%` availability) for public Agentic Web artifacts (`SYS-020`, `NFR-002`).
- W3C-valid CSP Level 3 headers, non-overlapping CDN route headers, and preserved `window.opener` / hidden iframe bridge transport (`SYS-005`, `SYS-006`).
- Deterministic Rollup compilation of `@carebasket/*` workspace packages into exact unhashed runtime entrypoints while keeping `public/runtime/*` unmodified (`NFR-001`, `SEC-007`).
- Spoof-proof dual-mode proxy IP resolution across direct routes (`1` hop) and `CivicRx /mcp` edge proxy (`2` hops).
- Clean 4-layer OOP DIP backend separation (`Layer 1 -> Layer 2 -> Layer 2/3 Ports <- Layer 4`) with `RTO <= 15 minutes` rollback (`NFR-001`, `NFR-011`).

## Options considered

1. **Option A — Monolithic Express Server Serving All 3 Frontends + API + MCP:** Violates static-CDN cold-start guarantees, couples static artifact availability (`99.9%`) to backend restarts, and conflicts with `deployment.mode: "static"`.
2. **Option B — Pure Static Sites Only (No Backend):** Cannot safeguard publisher LLM keys (`publisher_funded: true`), enforce ACID OCC reservations or IP-scoped PIN lockouts, or stream live SSE updates.
3. **Option C (Selected) — Hybrid Multi-Origin Static Edge CDN (Non-Overlapping Security Headers + Multi-Entry Vite Rollup Build + Edge-Signed `/mcp` Proxy) + Single-Active-Replica 4-Layer OOP Node 22 Express API & MongoDB Atlas M0:** Satisfies all browser security, build, latency, and transactional consistency invariants cleanly.

## Decision

We adopt **Option C** with these invariant bindings:
1. **Three Independent Static CDN Origins + One Service Origin:**
   - Production: `https://carebasket.<domain>` (`CareBasket`), `https://civicrx.<domain>` (`CivicRx Commons`, routing `/mcp` via authenticated edge proxy to `services/api`), `https://greenleaf.<domain>` (`GreenLeaf Community Pharmacy`), and `https://api.carebasket.<domain>` (`services/api`).
   - Local 3-Host Cookie-Isolated Loopback: `CareBasket` binds to `http://localhost:5173` (preserving OpenRouter `localhost` OAuth compatibility), `CivicRx Commons` binds to `http://127.0.0.1:5174` (with Vite `/mcp` proxy to `127.0.0.1:8787`), `GreenLeaf` binds to `http://[::1]:5175`, and `services/api` binds to `http://127.0.0.1:8787`.
2. **Same-Origin `/mcp`, Self-Origin `allowed_peers` & Non-Redundant `civicrx_advisor` Tools:**
   - `civicrx_commons`'s `agent-manifest.json` explicitly lists `CivicRx`'s own origin (`["https://civicrx.<domain>"]` in prod; `["http://127.0.0.1:5174"]` locally) in `allowed_peers` (`peer_policy.mode: "closed"`), and its `.hocon` `tools` calls `<civicrx-origin>/mcp` so `CareBasket -> CivicRx -> /mcp` triggers strictly one Consent Card (`linking.md`), while `services/api/mcp` remains directly callable with `Access-Control-Allow-Origin: *`.
   - To eliminate tool-choice oscillation and minimize `CALL_BUDGET`, `civicrx_advisor` invokes strictly the 3 `/mcp` tools (`civicrx_lookup_equivalence`, `civicrx_nadac_quote`, `civicrx_match_subsidies`) plus 1 non-overlapping `website_get_civicrx_page_facts` read action (`site-actions.js` & `bridge/bridge-actions.js`, `callerOrigins: ["*"]`, `actions.agentTools: ["get_civicrx_page_facts"]`). All manifests enforce `linking.imports: []` (`SYS-002`).
3. **Multi-Entry Vite Rollup Build, Unhashed Bridge CSS & Non-SPA `404` Routing:**
   - `site.ts`, `site-actions.ts`, `bridge/bridge-actions.ts`, and `bridge/write-window.ts` are authored under `src/` and compiled via named Vite `build.rollupOptions.input` entries with `preserveEntrySignatures: "strict"`, `optimizeDeps.exclude` for `@carebasket/*`, and dynamic `new URL("./runtime/index.js", originUrl).href` loading (zero static `/runtime/*` imports in `packages/*`), emitting unhashed root/bridge files (`site.js`, `site-actions.js`, `bridge/bridge-actions.js`, `bridge/write-window.js`) alongside static `public/bridge/write-window.css` and `public/bridge/reserve-popup.html`. `public/runtime/*` stays copied verbatim (`trusted-types.js` imported once without `?v=`).
   - Production pipeline executes Stage A (`tsc -b` + `vite build` into `dist/`, copying `public/` static assets cleanly), Stage B (`build_network.mjs` directly against `dist/` to emit `.network.json`, `.well-known/nsdeploy*.json`, `agent-mcp.json`, and `bridge/action-bridge.html` — keeping `public/` clean while `dev-multi-origin.mjs` serves `.agentic-dev-cache/` in `vite dev`), and Stage C (`build_network.mjs --check` against `dist/`, bundle budget checks including `<= 15 KB` gzip on `bridge/bridge-actions.js`, and workspace-root `ui-boundary-guard.mjs --source --artifact`). CDN rules disable SPA fallback to `index.html` on `/agent-manifest.json`, `/*.network.json`, `/links.json`, `/agent-mcp.json`, `/.well-known/*`, `/bridge/*`, `/runtime/*`, `/site*.js`, `/assets/*`, and `/mcp` (returning real `404`).
4. **Non-Overlapping Origin/Route Header Matrix & Valid CSP3:**
   - Main HTML pages (`/`, `/index.html` — never overlapping `/bridge/*`): `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-origin`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, HSTS (prod), and production CSP (`default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https:; frame-src 'self' https:; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; require-trusted-types-for 'script'; trusted-types agentify-website`). Local Vite dev uses `connect-src 'self' https: http:; frame-src 'self' https: http:;` (omitting invalid `http://[::1]:*`).
   - `/bridge/action-bridge.html` & `/bridge/*`: `Cross-Origin-Opener-Policy: unsafe-none`, `Cross-Origin-Resource-Policy: cross-origin`, zero `X-Frame-Options`, and an explicit complete replacement CSP **excluding `frame-ancestors`**.
   - `/runtime/sandbox-worker.js`: `Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'`, `Cross-Origin-Resource-Policy: cross-origin`.
   - Public agent artifacts (manifests, `.network.json`, `links.json`, `agent-mcp.json`, `/.well-known/nsdeploy*.json`): `Access-Control-Allow-Origin: *` and `Cross-Origin-Resource-Policy: cross-origin`.
   - `services/api` `Helmet`: `crossOriginOpenerPolicy: false`, `xFrameOptions: false`, `contentSecurityPolicy: false`, `crossOriginResourcePolicy: { policy: "cross-origin" }`.
5. **Dual-Mode Proxy Hop Resolution & Single-Active-Replica API Topology (`CTRL-17`):**
   - `services/api` enforces `app.set("trust proxy", env.TRUST_PROXY_HOPS)` (`1` for API ingress) on all direct routes (`/api/llm/*`, `/api/pharmacy/*`, `/api/civicrx/*`). The `CivicRx /mcp` edge proxy attaches `X-Forwarded-Client-Ip` (from edge socket IP, discarding client `X-Forwarded-For`) + `X-Edge-Proxy-Secret` (`EDGE_PROXY_SECRET`), which `services/api` verifies via `crypto.timingSafeEqual` on `/mcp` only.
   - `services/api` enforces 4-layer OOP Clean Architecture with strict Dependency Inversion (`Layer 2` depends only on `Layer 2/3 Port Interfaces`; `Layer 4` implements them via constructor DI). MVP runs `services/api` as **single active replica (`replicas: 1`)** so SSE and the `60s` sweeper remain coherent, while storing global daily LLM spend counters in MongoDB `rate_limit_buckets`. Horizontal scaling beyond 1 node (`CTRL-17`) is explicitly gated on MongoDB Change Streams (`watch()`) + distributed sweeper leasing.

## Security, privacy, reliability, cost, and portability consequences

- **Security & Privacy:** Eliminates cross-origin loopback cookie leakage, header-based `window.opener` isolation bugs, `/bridge/*` CSP framing traps, W3C CSP3 `[::1]` parse failures, and `X-Forwarded-For` spoofing across mixed-hop ingress.
- **Reliability:** Multi-entry Rollup compilation prevents runtime bare-specifier crashes and un-styled popups; single-active-replica MVP eliminates SSE/sweeper split-brain while preserving static CDN `99.9%` availability and `RTO <= 15m` rollback (`OPS-005`).
- **Cost & Portability:** Free/hobby static edge tiers + standard Node 22 / Express / MongoDB Atlas M0 remain vendor-portable (`CTRL-21`); `/mcp` edge proxy function runs identically on Cloudflare Workers or Vercel Edge Middleware.

## Validation and rollback/revisit trigger

- **Validation:** `build_network.mjs --check` against `dist/`, `check_partner.mjs`, `ui-boundary-guard.mjs`, Spec §6 checks `1`–`7`, HTTP header integration assertions (`COOP`, `CORP`, replacement `/bridge/*` CSP, valid CSP3 syntax, `/.well-known/nsdeploy*.json`, Worker CSP, `/mcp` edge secret + `ISO-13`), non-SPA `404` checks, and Vite single-Trusted-Types runtime smoke test.
- **Rollback / Revisit Trigger:** Promote previous immutable CDN deployment ID and API container image on readiness probe failure (`RTO <= 15m`). Revisit `replicas > 1` (`CTRL-17`) once traffic exceeds single-node limits (`> 50` concurrent visitors / `> 200` SSE sockets) by enabling MongoDB Change Streams + distributed sweeper lock.
