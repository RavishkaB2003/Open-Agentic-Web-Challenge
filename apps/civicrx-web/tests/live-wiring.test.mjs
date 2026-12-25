import assert from "node:assert/strict";
import test from "node:test";
import { civicRxStore } from "../src/store/civicrx.store.ts";
import { evaluateCivicRxProgramsLive, fetchCivicRxCatalogLive, selectCivicRxEntry } from "../src/store/civicrx-live.ts";

const SAMPLE_DRUG = {
  rxcui: "861007", ndc11: "00093104801", displayName: "Metformin 500mg Tablet", activeIngredient: "metformin",
  brandExamples: ["Glucophage"], isBrand: false, orangeBookRating: "AB", genericGroupId: "GRP-METFORMIN-500",
  pricingUnit: "EA", nadacUnitPriceCents: 4, typicalRetailUnitPriceCents: 220, defaultQty: 30,
  nadacEffectiveDate: "2026-11-01", carePackIds: ["diabetes"], allergyClassTags: ["NONE"],
};

test("fetchCivicRxCatalogLive maps real DTOs and hydrates civicRxStore for agent page facts", async () => {
  const res = await fetchCivicRxCatalogLive({
    query: "metformin", apiBase: "http://localhost:4000",
    fetchImpl: async () => new Response(JSON.stringify({ items: [SAMPLE_DRUG], sourceMode: "CACHE_HIT" }), { status: 200 }),
  });
  assert.equal(res.offlineFallback, false);
  assert.equal(res.items[0].id, "861007");
  assert.equal(res.items[0].unitPrice, "$0.04 / ea");
  const facts = civicRxStore.getState().getPageFacts();
  assert.equal(facts.resultCount, 1);
  assert.deepEqual(facts.visibleRxcuis, ["861007"]);
  assert.equal(facts.sourceMode, "CACHE_HIT");
  selectCivicRxEntry("617318");
  assert.equal(civicRxStore.getState().selectedRxcui, "617318");
});

test("evaluateCivicRxProgramsLive maps plain-English filter to canonical FPL bracket and updates store", async () => {
  let body = "";
  const summaries = await evaluateCivicRxProgramsLive("Medicare Part D", {
    apiBase: "http://localhost:4000",
    fetchImpl: async (_url, init) => {
      body = String(init?.body ?? "");
      return new Response(JSON.stringify({
        matches: [{ programId: "prog-lis-1", programName: "Medicare Extra Help", sponsorName: "CMS", benefitSummary: "Caps generic copays at $4.90/mo" }],
      }), { status: 200 });
    },
  });
  assert.ok(body.includes("MEDICARE_PART_D"));
  assert.equal(summaries.length, 1);
  assert.equal(civicRxStore.getState().subsidyMatches.length, 1);
});
