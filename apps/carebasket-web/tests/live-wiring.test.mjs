import assert from "node:assert/strict";
import test from "node:test";
import { WriteWindowLauncher } from "@carebasket/runtime-bridge";
import { careBasketStore } from "../src/store/carebasket.store.ts";
import { askSavingsHelper } from "../src/store/carebasket-chat.ts";
import { getHouseholdProfileView, redactDoctorNoteLocally, saveHouseholdProfileView } from "../src/store/carebasket-profile.ts";
import {
  evaluateLiveSubsidies,
  fetchCarePackSavings,
  getGreenLeafOriginUrl,
  launchGreenLeafWriteWindow,
  verifyLivePrivacyReceipt,
} from "../src/store/carebasket-live.ts";

const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111";
const BOARD_ID = "22222222-2222-4222-8222-222222222222";
const SAMPLE_DRUG = {
  rxcui: "861007", ndc11: "00093104801", displayName: "Metformin 500mg Tablet", activeIngredient: "metformin",
  brandExamples: ["Glucophage"], isBrand: false, orangeBookRating: "AB", genericGroupId: "GRP-METFORMIN-500",
  pricingUnit: "EA", nadacUnitPriceCents: 4, typicalRetailUnitPriceCents: 220, defaultQty: 30,
  nadacEffectiveDate: "2026-11-01", carePackIds: ["diabetes"], allergyClassTags: ["NONE"],
};
const SAMPLE_RECEIPT = {
  reservationCode: "GL-8492K7MP", maskedCode: "GL-****MP", boardEntryId: BOARD_ID, clientAttemptId: ATTEMPT_ID,
  pharmacyId: "greenleaf-001", status: "RESERVED", counterInitials: null,
  lineItems: [{ rxcui: "861007", displayName: "Metformin 500mg", quantity: 30, unitNadacCents: 4, dispensingFeeCents: 400, lineTotalCents: 520 }],
  lockedTotalCents: 520, version: 1, createdAt: "2026-12-25T10:00:00.000Z", expiresAt: "2026-12-26T10:00:00.000Z",
};

test("fetchCarePackSavings hydrates careBasketStore from live CivicRx DTOs", async () => {
  careBasketStore.getState().wipeAllLocalData();
  const res = await fetchCarePackSavings("diabetes", {
    apiBase: "http://localhost:4000",
    fetchImpl: async () => new Response(JSON.stringify({ items: [SAMPLE_DRUG], sourceMode: "SEEDED_FALLBACK" }), { status: 200 }),
  });
  assert.equal(res.offlineFallback, false);
  assert.equal(res.items[0].id, "861007");
  assert.equal(res.items[0].lowCents, 520);
  assert.deepEqual(careBasketStore.getState().basketItems, [{ rxcui: "861007", quantity: 30 }]);
});

test("evaluateLiveSubsidies sends only coarse fplBracket (zero raw income) and updates store", async () => {
  careBasketStore.getState().setSlyProfile({ householdIncomeUsd: 24000, householdSize: 2, insuranceTier: "MEDICARE_PART_D", allergies: ["PENICILLIN_BETA_LACTAM"] });
  let postedBody = "";
  const res = await evaluateLiveSubsidies({
    apiBase: "http://localhost:4000",
    fetchImpl: async (_url, init) => {
      postedBody = String(init?.body ?? "");
      return new Response(JSON.stringify({ matches: [{ programId: "prog-lis-extra-help" }] }), { status: 200 });
    },
  });
  assert.equal(res.offlineFallback, false);
  assert.equal(res.programs.length, 1);
  assert.ok(postedBody.includes("FPL_"));
  assert.ok(!postedBody.includes("24000") && !postedBody.includes("PENICILLIN"));
});

test("launchGreenLeafWriteWindow uses /bridge/reserve-popup.html, exact IPv6 origin default, and syncs receipt", async () => {
  assert.equal(getGreenLeafOriginUrl(), "http://[::1]:5175");
  let openedUrl = "";
  const listeners = [];
  const popup = { closed: false, postMessage() {} };
  const launcher = new WriteWindowLauncher(careBasketStore, {
    openWindow: (u) => { openedUrl = u; return popup; },
    addMessageListener: (fn) => { listeners.push(fn); return () => undefined; },
    randomUUID: () => ATTEMPT_ID,
  });
  const outP = launchGreenLeafWriteWindow({ launcher });
  assert.equal(openedUrl, "http://[::1]:5175/bridge/reserve-popup.html");
  listeners[0]({ origin: "http://[::1]:5175", source: popup, data: { type: "BRIDGE_READY" } });
  listeners[0]({ origin: "http://[::1]:5175", source: popup, data: { type: "BRIDGE_COMPLETE", clientAttemptId: ATTEMPT_ID, receipt: SAMPLE_RECEIPT } });
  const outcome = await outP;
  assert.equal(outcome.status, "completed");
  assert.equal(careBasketStore.getState().privateReceipt?.reservationCode, "GL-8492K7MP");

  const receiptCheck = await verifyLivePrivacyReceipt();
  assert.equal(receiptCheck.verified, true);
  assert.equal(receiptCheck.digestPrefix.length, 12);
});

test("saveHouseholdProfileView updates private store and askSavingsHelper blocks PII before fetch then streams SSE", async () => {
  const saved = saveHouseholdProfileView({ householdSize: 3, annualIncomeUsd: 26000, coverageLabel: "Medicare Part D", allergies: ["Sulfa"] });
  assert.equal(saved.povertyLevelLabel, "Under 135% Poverty Level");
  assert.deepEqual(saved.allergies, ["Sulfa"]);

  let fetchCalled = false;
  const blocked = await askSavingsHelper("My income is $26000 and phone is 555-222-3333", {
    apiBase: "http://localhost:4000",
    fetchImpl: async () => { fetchCalled = true; return new Response("", { status: 200 }); },
  });
  assert.equal(blocked.ok, false);
  assert.equal("blockedByFirewall" in blocked && blocked.blockedByFirewall, true);
  assert.equal(fetchCalled, false);

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    start(ctrl) {
      ctrl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"Generic Atorvastatin "}}]}\n\n'));
      ctrl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"saves over 90%."}}]}\n\ndata: [DONE]\n\n'));
      ctrl.close();
    },
  });
  let streamed = "";
  const okRes = await askSavingsHelper("What is the generic for Lipitor 20 mg?", {
    apiBase: "http://localhost:4000",
    onDelta: (t) => { streamed = t; },
    fetchImpl: async () => new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } }),
  });
  assert.equal(okRes.ok, true);
  assert.equal(streamed, "Generic Atorvastatin saves over 90%.");

  // Saved allergy tags & doctor-note redacted names block chat egress; wipe clears all state
  saveHouseholdProfileView({ householdSize: 2, annualIncomeUsd: 26000, coverageLabel: "Uninsured / Cash", allergies: ["Penicillin", "Sulfa", "NSAID", "ACE Inhibitor", "Statin"] });
  for (const term of ["Penicillin", "Sulfa", "NSAID", "ACE Inhibitor", "Statin"]) {
    let leaked = false;
    const r = await askSavingsHelper(`I have a ${term} allergy, is this safe?`, {
      apiBase: "http://localhost:4000", fetchImpl: async () => { leaked = true; return new Response(""); },
    });
    assert.equal(r.ok, false);
    assert.equal(leaked, false, `Allergy ${term} leaked to fetch`);
  }
  redactDoctorNoteLocally("Patient Name: Evelyn Carter taking Lipitor 20mg");
  const spanHit = await askSavingsHelper("Compare prices for Evelyn Carter", { apiBase: "http://localhost:4000", fetchImpl: async () => new Response("") });
  assert.equal(spanHit.ok, false);

  const ac = new AbortController();
  ac.abort();
  const aborted = await askSavingsHelper("What is generic Lipitor?", {
    apiBase: "http://localhost:4000", signal: ac.signal,
    fetchImpl: async (_u, init) => { if (init?.signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" }); return new Response(""); },
  });
  assert.equal(aborted.ok, false);
  assert.equal("cancelled" in aborted && aborted.cancelled, true);

  careBasketStore.getState().wipeAllLocalData();
  const wiped = getHouseholdProfileView();
  assert.equal(wiped.hasSaved, false);
  assert.equal(wiped.annualIncomeUsd, null);
  assert.deepEqual(wiped.allergies, ["None"]);
});
