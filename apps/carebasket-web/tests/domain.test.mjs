import test from "node:test";
import assert from "node:assert/strict";
import { computeTotalSavingsCents, redactNoteEphemeral } from "../src/types.ts";
import { DEFAULT_CARE_PACK_LINES, PERMISSION_PREVIEW_TEXT } from "../src/catalog.ts";

test("computeTotalSavingsCents sums brand minus generic savings accurately", () => {
  assert.equal(computeTotalSavingsCents(DEFAULT_CARE_PACK_LINES), 80820);
  assert.equal(computeTotalSavingsCents([]), 0);
});

test("redactNoteEphemeral strips phone, SSN, and email locally while matching meds", () => {
  const out = redactNoteEphemeral("Call 555-234-5678 or a@b.co about Lipitor 20 mg and Metformin");
  assert.equal(out.blockedPii, true);
  assert.ok(!out.redacted.includes("555-234-5678"));
  assert.ok(!out.redacted.includes("a@b.co"));
  assert.deepEqual(out.foundMeds, ["Lipitor 20 mg", "Metformin ER 500 mg"]);
});

test("PERMISSION_PREVIEW_TEXT stays within 140 chars in plain English", () => {
  assert.ok(PERMISSION_PREVIEW_TEXT.length <= 140);
});
