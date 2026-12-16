import test from "node:test";
import assert from "node:assert/strict";
import { formatCompactQuery, MAX_EGRESS_QUERY_CHARS } from "../src/compact-query-formatter.ts";

const SIX_MEDS = [
  { rxcui: "861007", ingredient: "Metformin", strength: "500mg", quantity: 60 },
  { rxcui: "617310", ingredient: "Atorvastatin", strength: "20mg", quantity: 30 },
  { rxcui: "314076", ingredient: "Lisinopril", strength: "10mg", quantity: 30 },
  { rxcui: "197361", ingredient: "Amlodipine", strength: "5mg", quantity: 30 },
  { rxcui: "892246", ingredient: "Levothyroxine", strength: "100mcg", quantity: 30 },
  { rxcui: "198051", ingredient: "Omeprazole", strength: "20mg DR", quantity: 30 },
];

test("OPP-S1-003 compact formatter keeps 6-drug RXGUARD, CIVICRX, and GREENLEAF queries <= 140 chars", () => {
  const rx = formatCompactQuery({ kind: "RXGUARD", items: SIX_MEDS });
  const cx = formatCompactQuery({ kind: "CIVICRX", items: SIX_MEDS, fplBracket: "FPL_150_250", insuranceTier: "COMMERCIAL_HIGH_DEDUCTIBLE" });
  const gl = formatCompactQuery({ kind: "GREENLEAF", items: SIX_MEDS });
  for (const q of [rx, cx, gl]) {
    assert.ok(q.length > 0 && q.length <= MAX_EGRESS_QUERY_CHARS, `query length ${q.length} > 140: ${q}`);
  }
  assert.match(gl, /^Stock\+price: 861007x60,/);
  assert.match(cx, /FPL_150_250/);
  assert.match(rx, /^Check safety:/);
});

test("compact formatter rejects empty or >6 medication lists", () => {
  assert.throws(() => formatCompactQuery({ kind: "GREENLEAF", items: [] }), RangeError);
  assert.throws(() => formatCompactQuery({ kind: "RXGUARD", items: [...SIX_MEDS, SIX_MEDS[0]] }), RangeError);
});
