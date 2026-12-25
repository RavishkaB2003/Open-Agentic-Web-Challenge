# Origins 2 & 3 Manual QA — CivicRx (`5174`) & GreenLeaf (`5175`)

Ensure `npm run dev:full` is running and `http://127.0.0.1:4000/api/health/ready` returns `seededDrugs: 44`.

## Part A — Origin 2: CivicRx Commons (`http://127.0.0.1:5174`)

| # | Action | Expected Result |
|---|---|---|
| 2.1 | Open `http://127.0.0.1:5174`. | Heading *"Public Generic Price"* loads live NADAC entries from `/api/civicrx/drugs`. |
| 2.2 | Type `atorvastatin` in Search, then type `zzznomatch`, then click **Clear Search**. | Matches filter live; empty search shows *"No matching medication found"* + **Clear Search** restores full list. |
| 2.3 | Click 2–3 different medication rows. | Right-hand **Selected Medication Details** panel updates drug name, monthly price, savings %, and closes any stale guide answer from the prior drug. |
| 2.4 | Click all 4 Co-Pay Assistance filters (`Under 135% Poverty Level`, `150%–250% Poverty Level`, `Medicare Part D`, `Uninsured / Cash`). | Each filter queries `/api/civicrx/subsidies/evaluate` and updates matching assistance summaries live. |
| 2.5 | Click **Ask CivicRx Guide**. | Calls `GET /api/civicrx/drugs/:rxcui/equivalence` (HTTP `200` in DevTools Network) and displays *"Found N therapeutically equivalent option(s)"* with prices. |
| 2.6 | In Guide input, enter `Is this generic FDA AB-rated?` -> click **Send**. | Streams live plain-English explanation from `/api/llm/v1/chat/completions` with zero API keys in browser headers. |
| 2.7 | In Guide input, enter `My SSN is 123-45-6789 and income is $28,500` -> click **Send**. | Blocked locally (**Personal Info Protected**) — **zero** `/api/llm/v1/chat/completions` network request in DevTools. |
| 2.8 | Run MCP smoke check in PowerShell:<br>`Invoke-RestMethod -Method Post -Uri http://127.0.0.1:4000/mcp -ContentType application/json -Body '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'` | HTTP `200` JSON-RPC 2.0 response listing CivicRx public catalog tools (`search_generic_equivalents`, `evaluate_subsidy_programs`, etc.). |

## Part B — Origin 3: GreenLeaf Storefront (`http://[::1]:5175`)

| # | Action | Expected Result |
|---|---|---|
| 3.1 | Open `http://[::1]:5175`. | *"Transparent Cost-Plus Pricing"* renders live inventory with wholesale + `$4.00` dispensing fee totals. |
| 3.2 | Click **Reserve Pickup** on an item (e.g., Atorvastatin 20 mg). | **Confirm Your Pickup Hold** modal shows that exact item's wholesale + fee = total; **Confirm Pickup Hold** stays disabled until 4 digits are entered. |
| 3.3 | Enter `4821`, toggle **Show PIN** / **Hide PIN**, click **Confirm Pickup Hold**. | PIN toggles `password`/`text`; API creates hold (`201`); **Pickup Hold Confirmed** displays real `GL-XXXXXXXX` code and exact dynamic `Total at Pickup`. |
| 3.4 | Click **Copy Pickup Code** -> **Back to Storefront**, then open another item's modal. | Claim code copies to clipboard; reopening modal starts with a clean empty PIN input (no stale PIN/total carryover). |

## Part C — Dual-Origin CareBasket -> GreenLeaf Popup & Staff Board (`/staff`)

Open **Window A:** `http://[::1]:5175/staff` (confirm green badge **Live Updates On**) and **Window B:** `http://localhost:5173`.

| # | Action | Expected Result |
|---|---|---|
| 3.5 | In **Window B** (CareBasket), click **Reserve Pickup at GreenLeaf**. | Opens dedicated popup at `http://[::1]:5175/bridge/reserve-popup.html` (never embedded in an iframe). |
| 3.6 | In popup, enter 4-digit PIN `4821` and initials `RB`, click **Confirm 24-Hour Hold**. | Popup shows full `GL-XXXXXXXX` claim code; **Window A (`/staff`)** shows `Ticket GL-****XX` (last 2 chars ONLY) via live SSE within `< 5s` — full code NEVER appears in `/staff` DOM or SSE payload. |
| 3.7 | Check **Window B** (CareBasket). | **Create Print Sheet Confirmation** opens automatically; clicking **Create Print Sheet** displays the full `GL-XXXXXXXX` claim code. |
| 3.8 | **Two-Tab OCC `409` Conflict Test:** Open `/staff` in a second tab (**Window C**). Click **Mark Ready for Pickup** on the ticket in Window A, then click **Mark Ready for Pickup** on the same stale ticket in Window C (if still visible before SSE refreshes, or via DevTools network replay with `version: 1`). | First update succeeds (`200`, badge becomes `Ready for Pickup`); stale `version: 1` update returns HTTP `409 Conflict` and refreshes board cleanly without data corruption. |
| 3.9 | Click **Complete Pickup** -> enter full `GL-XXXXXXXX` + **wrong PIN** `9999` -> submit 5 times. | Attempts 1–4 return wrong-PIN error (`403`); 5th failure triggers lockout (`429`). |
| 3.10 | On a fresh ticket (or via Manager Override with `DEMO_PHARMACIST_TOKEN` from `.env`), test **Complete Pickup** with valid PIN `4821`, and test **Cancel Hold & Return Stock** on another ticket. | Valid PIN completes pickup (`200`) and removes ticket from active queue; Cancel Hold returns inventory quantity and clears ticket via SSE. |
| 3.11 | **Network-Drop Recovery (`HoldStatusPendingModal`):** With popup blocked (or network throttled offline during hold), trigger CareBasket reserve. | CareBasket shows *"Check Hold Status"* modal with attempt ID so user can re-query without double-reserving (`Idempotency-Key` deduplication). |
| 3.12 | **Anti-Clickjacking (`ISO-05`):** Open DevTools Console on `http://localhost:5173` and inject an `<iframe src="http://[::1]:5175/bridge/reserve-popup.html">`. | Frame fails closed (`Blocked Framed Context` / `X-Frame-Options: DENY` + `frame-ancestors 'none'`). |
