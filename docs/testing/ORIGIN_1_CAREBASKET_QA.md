# Origin 1 Manual QA — CareBasket (`http://localhost:5173`)

Open `http://localhost:5173` in Chrome/Edge with **DevTools -> Network** open (`Preserve log` enabled). Keep **Application -> Storage** handy to verify zero PII persistence.

## 1. Care Packs & Live Medication Search

| # | Action | Expected Result |
|---|---|---|
| 1.1 | Verify initial load on `http://localhost:5173`. | Heading *"Lower your monthly prescriptions"* visible; default pack (`Diabetes & Heart`) loads live items from `/api/civicrx/drugs?carePackId=diabetes` with dynamic savings total; offline banner absent. |
| 1.2 | Click each of the 4 Care Pack buttons (`Diabetes & Heart`, `Blood Pressure`, `Cholesterol`, `Asthma & Allergy`). | Active border moves to clicked pack; medication list and monthly savings recalculate dynamically from live API data. |
| 1.3 | Type `Metformin` in **Search medicine**, then clear it. | Table filters live to matching medications; clearing restores full pack list. |

## 2. Ephemeral Doctor Note Redactor (`Paste Doctor Note`)

| # | Action | Expected Result |
|---|---|---|
| 2.1 | Click **Paste Doctor Note**, enter: `Patient: Evelyn Carter takes Lipitor 20mg daily. Call 555-234-5678 or mail evelyn@test.local`, and click **Find Medicines Privately**. | Status shows `Cleaned locally:` with `[removed privately]` replacing name, phone, and email while **preserving `Lipitor`** and matching `1` medicine. |
| 2.2 | Inspect **DevTools -> Network** and **Application -> Local/Session Storage**. | Zero network request sent during note redaction; `Evelyn Carter`, `555-234-5678`, and `evelyn@test.local` do **not** appear anywhere in `localStorage` or `sessionStorage`. |
| 2.3 | Click **Clear Note**. | Input closes and clears cleanly. |

## 3. Private Household Profile (`Edit Household & Allergies` & `Clear Saved Info`)

| # | Action | Expected Result |
|---|---|---|
| 3.1 | Check initial profile summary before saving. | Displays honest unset defaults: `Standard Pricing`, `Annual Income: Not set (enter to check assistance)`, `Allergies: None`. |
| 3.2 | Click **Edit Household & Allergies**, change income to `20000`, click **Cancel**, then re-open. | Draft resets to blank (abandoned edit is not retained). |
| 3.3 | Leave **Annual Income** blank, toggle **Sulfa**, click **Save Private Profile**. | `Allergies: Sulfa` saves while income stays `Not set` and badge stays `Standard Pricing` (not falsely `$0`). |
| 3.4 | Re-open editor, set **Household Size** `2`, **Annual Income** `20000`, **Coverage** `Medicare Part D`, **Allergies** `Sulfa` + `Penicillin`, click **Save Private Profile**. | Badge updates live to `Under 135% Poverty Level`; summary shows `$20,000 (never shared)` and `Sulfa, Penicillin`; **zero network call** occurs. |
| 3.5 | Click **Clear Saved Info** -> **Keep My Plan**. | Alert closes; saved household profile and allergies stay intact. |

## 4. Permission Modal & Subsidy Evaluation (`Find My Lowest-Cost Safe Plan`)

| # | Action | Expected Result |
|---|---|---|
| 4.1 | Click **Find My Lowest-Cost Safe Plan** -> **No Thanks**. | Modal closes; zero `/api/civicrx/subsidies/evaluate` request sent. |
| 4.2 | Click **Find My Lowest-Cost Safe Plan** again; inspect prompt text; click **Allow Once** (also verify **Always Allow**). | Prompt is plain English (`<= 140` chars). In **DevTools -> Network**, `POST /api/civicrx/subsidies/evaluate` contains ONLY coarse `fplBracket: "FPL_UNDER_135"` and `insuranceTier` — **zero** `20000`, `Sulfa`, or `Penicillin`. Matched assistance count appears in UI. |

## 5. Savings Helper Live SSE Chat & Client-Side PII Firewall (`Ask` / `Stop`)

| # | Action | Expected Result |
|---|---|---|
| 5.1 | Ask: `How do I apply for the Merck Patient Assistance Program for Januvia?` -> click **Ask**. | Allowed by firewall! Streams a live plain-English reply from `/api/llm/v1/chat/completions` with **zero `Authorization` header** in DevTools Network. |
| 5.2 | Submit another question and immediately click **Stop** while streaming. | Request aborts cleanly (`Stopped waiting for an answer.`); submitting a new question afterward is never overwritten by the aborted turn. |
| 5.3 | Test PII firewall blocks (verify **zero** `/api/llm/v1/chat/completions` network call for each):<br>• `My income is $20000 and phone 555-234-5678`<br>• `I have a Sulfa allergy, is this safe?`<br>• `I have a Penicillin allergy`<br>• `patient name: evelyn carter asking about Lipitor`<br>• `My household has 3 people, do we qualify?`<br>• `Compare prices for Evelyn Carter` (remembered from step 2.1!) | Every single prompt triggers the **Personal Info Protected** alert locally **before** `fetch` — zero outbound network request in DevTools. |

## 6. Doctor Print Sheet, Wipe, Accessibility & Mobile

| # | Action | Expected Result |
|---|---|---|
| 6.1 | Click **Create Doctor Print Sheet** -> **Create Print Sheet**. | Modal shows current active pack lines, dynamic monthly savings total, `Under 135% Poverty Level`, and `Sulfa, Penicillin` allergy reminder. |
| 6.2 | Click **Check Privacy Receipt**, then **Print or Save PDF**, then press `Escape`. | Shows *"Privacy check passed — 0 personal details left this device."* (SHA-256 JCS verified); print dialog opens; `Escape` closes modal cleanly. |
| 6.3 | Click **Clear Saved Info** -> **Clear Everything**. | Profile resets to `Not set` / `Standard Pricing` / `Allergies: None`; chat & doctor note clear immediately. |
| 6.4 | Toggle **Aa Large Text**, open **Settings -> Dark Mode**, and test `375px` mobile viewport + `Tab`/`Escape` navigation. | Base text scales up cleanly; dark mode meets AA contrast; `375px` has zero horizontal scrollbar; all modals trap/close cleanly with `Escape`. |
