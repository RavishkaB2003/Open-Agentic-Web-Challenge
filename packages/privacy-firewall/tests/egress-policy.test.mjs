import test from "node:test";
import assert from "node:assert/strict";
import { evaluateEgressPayload } from "../src/egress-firewall-policy.ts";
import { redactClinicalNoteTransient } from "../src/clinical-note-redactor.ts";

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

  assert.deepEqual(evaluateEgressPayload('{"fromRxcui":"31407","toGenericRxcui":"314076"}', sly), { allowed: true });
  assert.deepEqual(evaluateEgressPayload("Stock+price: 31407x30", sly), { allowed: true });
  assert.deepEqual(evaluateEgressPayload("Check safety: Metformin 500mg", { householdIncomeUsd: 500 }), { allowed: true });
  assert.equal(evaluateEgressPayload('{"income":28500.75}', { householdIncomeUsd: 28500.75 }).allowed, false);
  assert.equal(evaluateEgressPayload('{"a":"Evelyn Carter SSN 123-45-6789 $28,500","a":"ok"}', sly).allowed, false);
  assert.equal(evaluateEgressPayload('{"__proto__":{"rxcuis":["31407"]}}', sly).allowed, false);
  assert.equal(evaluateEgressPayload('{"rxcuis":["88219"]}', { redactedPiiSpans: ["88219"] }).allowed, false);
  assert.equal(evaluateEgressPayload("Income \uff13\uff11\uff14\uff10\uff17", sly).allowed, false);
  assert.equal(evaluateEgressPayload("Stock+price: 861007x30 income 31407", sly).allowed, false);
  assert.equal(evaluateEgressPayload("Prices+help: My income is 31,407", sly).allowed, false);
  assert.equal(evaluateEgressPayload('{"q":"123\\u002d45-6789"}', sly).allowed, false);
  assert.equal(evaluateEgressPayload('{"q":"\\u002428,500"}', sly).allowed, false);
  assert.equal(evaluateEgressPayload('{"q":"Allergic to \\u0050enicillin"}', sly).allowed, false);
  assert.equal(evaluateEgressPayload('{"rxcuis":["8\\u0038219"]}', { redactedPiiSpans: ["88219"] }).allowed, false);
  assert.equal(evaluateEgressPayload("Lookup Evelyn\u200bCarter and Penicil\u00ADlin rash", sly).allowed, false);
});

test("ISO-01 blocks sly_data allergies, redacted spans, and deep JSON nesting", () => {
  const sly = { allergies: ["NONE", "Penicillin", "Sulfa (sulfonamides)"], redactedPiiSpans: ["Evelyn Carter"], catalogDrugTokens: ["Penicillin"] };
  assert.equal(evaluateEgressPayload("Check none needed for Penicillin 500mg", sly).allowed, true);
  assert.equal(evaluateEgressPayload("Patient rash from Penicil\u200blin", sly).allowed, false);
  assert.equal(evaluateEgressPayload("Avoid sulfonamides due to swelling", sly).allowed, false);
  assert.equal(evaluateEgressPayload("Lookup for Evelyn  Carter", sly).allowed, false);

  let deep = '{"a":1}';
  for (let i = 0; i < 18; i += 1) deep = `{"x":${deep}}`;
  const deepRes = evaluateEgressPayload(deep, {}, { enforceLengthCap: false });
  assert.equal(deepRes.allowed, false);
  assert.ok(deepRes.reasons.includes("MAX_DEPTH_EXCEEDED"));
});

test("ISO-01 expands canonical allergy enum tags and blocks labeled patient names & household size", () => {
  const sly = { allergies: ["PENICILLIN_BETA_LACTAM", "SULFONAMIDE", "NSAID_SALICYLATE", "ACE_INHIBITOR", "STATIN"] };
  for (const prompt of [
    "I have a Penicillin allergy, what can I take?",
    "I am allergic to Sulfa drugs",
    "Can I avoid NSAID options?",
    "I had a reaction to an ACE Inhibitor",
    "I have a Statin allergy",
  ]) {
    const res = evaluateEgressPayload(prompt, sly, { enforceLengthCap: false });
    assert.equal(res.allowed, false, `Expected blocked: ${prompt}`);
    assert.ok(res.reasons.includes("SLY_ALLERGY"));
  }
  const nameRes = evaluateEgressPayload("Patient Name: Evelyn Carter asking about Lipitor", {}, { enforceLengthCap: false });
  assert.equal(nameRes.allowed, false);
  assert.ok(nameRes.reasons.includes("PATIENT_NAME"));
  assert.equal(evaluateEgressPayload("my name is evelyn carter asking about Lipitor", {}, { enforceLengthCap: false }).allowed, false);
  assert.equal(evaluateEgressPayload("patient name: evelyn carter", {}, { enforceLengthCap: false }).allowed, false);
  assert.equal(evaluateEgressPayload("How do I apply for the Merck Patient Assistance Program for Januvia?", {}, { enforceLengthCap: false }).allowed, true);
  assert.equal(evaluateEgressPayload("Does Eliquis have a Patient Copay Card?", {}, { enforceLengthCap: false }).allowed, true);
  const note = redactClinicalNoteTransient("Patient takes Lipitor 20mg daily for cholesterol.", [
    { rxcui: "617318", displayName: "Atorvastatin 20mg", matchTerms: ["lipitor", "atorvastatin"] },
  ]);
  assert.deepEqual(note.matchedRxcuis, ["617318"]);
  assert.ok(note.redactedPreview.includes("Lipitor"));
  const hhRes = evaluateEgressPayload("My household has 3 people, do we qualify?", {}, { enforceLengthCap: false });
  assert.equal(hhRes.allowed, false);
  assert.ok(hhRes.reasons.includes("HOUSEHOLD_SIZE"));
});
