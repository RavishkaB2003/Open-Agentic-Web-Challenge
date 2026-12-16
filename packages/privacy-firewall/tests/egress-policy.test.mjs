import test from "node:test";
import assert from "node:assert/strict";
import { evaluateEgressPayload } from "../src/egress-firewall-policy.ts";

test("SEC-001 returns actionable EGRESS_TOO_LONG message when payload exceeds 140 chars", () => {
  const longText = "Check prices for ".padEnd(155, "a");
  const res = evaluateEgressPayload(longText);
  assert.equal(res.allowed, false);
  assert.equal(res.code, "EGRESS_TOO_LONG");
  assert.match(res.message, /EGRESS_TOO_LONG \(155\/140 chars\)/);
});

test("ISO-14 key-aware RxCUI context permits matching rxcui while blocking income outside rxcui keys", () => {
  const sly = { householdIncomeUsd: 31407, allergies: ["Penicillin"], redactedPiiSpans: ["Evelyn Carter"] };
  assert.deepEqual(evaluateEgressPayload('{"rxcuis":["31407"],"fplBracket":"FPL_150_250"}', sly), { allowed: true });

  const dollarHit = evaluateEgressPayload("Check prices income $31407", sly);
  assert.equal(dollarHit.allowed, false);
  assert.equal(dollarHit.code, "EGRESS_FIREWALL_BLOCKED");

  const bareJsonHit = evaluateEgressPayload('{"income":31407,"rxcuis":["617310"]}', sly);
  assert.equal(bareJsonHit.allowed, false);
  assert.ok(bareJsonHit.reasons.includes("SLY_INCOME"));

  const formattedHit = evaluateEgressPayload("Annual income 31,407 for Lipitor", sly);
  assert.equal(formattedHit.allowed, false);

  const nonNumericUnderRxcui = evaluateEgressPayload('{"rxcuis":["$31407"]}', sly);
  assert.equal(nonNumericUnderRxcui.allowed, false);
});

test("ISO-01 blocks sly_data allergies, redacted spans, and deep JSON nesting", () => {
  const sly = { allergies: ["Penicillin"], redactedPiiSpans: ["Evelyn Carter"], catalogDrugTokens: ["Penicillin"] };
  assert.equal(evaluateEgressPayload("Check Penicillin 500mg price", sly).allowed, true);
  assert.equal(evaluateEgressPayload("Patient allergic to Penicillin", sly).allowed, false);
  assert.equal(evaluateEgressPayload("Lookup for Evelyn Carter", sly).allowed, false);

  let deep = '{"a":1}';
  for (let i = 0; i < 18; i += 1) deep = `{"x":${deep}}`;
  const deepRes = evaluateEgressPayload(deep, {}, { enforceLengthCap: false });
  assert.equal(deepRes.allowed, false);
  assert.ok(deepRes.reasons.includes("MAX_DEPTH_EXCEEDED"));
});
