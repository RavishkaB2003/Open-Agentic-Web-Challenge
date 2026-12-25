# Part B — Staging & Production HTTPS Verification Runbook

Use this checklist before promoting CareBasket, CivicRx Commons, GreenLeaf Pharmacy, and the Express 5 API to staging or production HTTPS origins.

## 1. Parameterize Production HTTPS Origins

Set your exact production HTTPS origins in CI / deployment environment variables (never commit real secrets):

```powershell
$env:NODE_ENV="production"
$env:REQUIRE_HTTPS_ORIGINS="true"
$env:CAREBASKET_ORIGIN="https://carebasket.example.org"
$env:CIVICRX_ORIGIN="https://civicrx.example.org"
$env:GREENLEAF_ORIGIN="https://greenleaf.example.org"
$env:VITE_API_BASE_URL="https://api.example.org"
$env:VITE_GREENLEAF_URL="https://greenleaf.example.org"
```

## 2. Production Build & Loopback-Free Artifact Gate

Run the production build and strict HTTPS network manifest generator:

```powershell
npm run build
npm run build:networks:prod
```

Expected results:
1. `build:networks:prod` fails closed if any origin uses `http://` or loopback (`localhost`, `127.0.0.1`, `[::1]`).
2. Verify zero loopback origins survive inside built `dist/` manifests and bundles:

```powershell
Select-String -Path "apps/*/dist/agent-manifest.json","apps/*/dist/assets/*.js","apps/*/dist/bridge/*.js" -Pattern "localhost:517|127\.0\.0\.1:517|\[::1\]:517"
```

Expected output: **empty** (zero matches).

## 3. Security Header Matrix Verification (`ISO-12` & `SEC-011`)

Run automated header validation locally first:

```powershell
npm run verify:headers
npm run verify:agent-networks
```

Then probe your live staging/production HTTPS endpoints with `curl -sI` (or `Invoke-WebRequest -Method Head`):

| Endpoint | Required Headers |
|---|---|
| `https://carebasket.example.org/` | `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Embedder-Policy: require-corp`, `X-Frame-Options: DENY`, `Content-Security-Policy` (`frame-ancestors 'none'`), `Referrer-Policy: no-referrer`, `Strict-Transport-Security` |
| `https://civicrx.example.org/` | `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `Strict-Transport-Security` |
| `https://greenleaf.example.org/` & `/staff` | `Cross-Origin-Opener-Policy: same-origin`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `Strict-Transport-Security` |
| `https://greenleaf.example.org/bridge/reserve-popup.html` | `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer` |
| `https://*/runtime/sandbox-worker.js` | `Cross-Origin-Resource-Policy: same-origin`, `Content-Type: application/javascript` |
| `https://*/agent-manifest.json` | `Content-Type: application/json`, zero loopback URLs |

## 4. Live Cross-Origin HTTPS Smoke Checks

| # | Check | Expected Result |
|---|---|---|
| B.1 | `GET https://api.example.org/api/health/ready` | HTTP `200`, `mongo: "up"`, `seededDrugs >= 44`. |
| B.2 | CareBasket -> **Reserve Pickup at GreenLeaf** | Opens `https://greenleaf.example.org/bridge/reserve-popup.html`; `postMessage` succeeds ONLY for `https://carebasket.example.org` (exact origin allowlist). |
| B.3 | Attempt opening `reserve-popup.html` from an unapproved origin or inside an `<iframe>` | Rejected immediately (`Origin not allowlisted` / `Blocked Framed Context`). |
| B.4 | Run Savings Helper & CivicRx Guide over HTTPS | Streams live SSE replies; PII firewall blocks phone/SSN/income/allergies locally before `fetch`; zero `Authorization` headers or server secrets in browser DevTools. |
| B.5 | GreenLeaf `/staff` SSE stream behind HTTPS proxy/CDN | Confirm `X-Accel-Buffering: no` / chunked SSE delivery delivers `Ticket GL-****XX` updates in `< 5s` without proxy buffering delays. |

## 5. Production Manual Verification Sign-Off

| Gate | Verified URL / Commit | Result (Pass / Fail) | Reviewer & Date |
|---|---|---|---|
| `build:networks:prod` + zero loopback in `dist/` | | | |
| `ISO-12` + `SEC-011` live HTTPS headers | | | |
| Cross-origin HTTPS popup & SSE `< 5s` | | | |
| Zero client secrets / PII firewall live check | | | |
