import test from "node:test";
import assert from "node:assert/strict";
import { scanPiiPatterns } from "../src/pii-pattern-scanner.ts";

test("OPP-S1-003 pharmacology dosages and botanicals never false-positive as street addresses", () => {
  assert.deepEqual(scanPiiPatterns("Omeprazole 20 mg DR, Metformin 500 mg ER, Lipitor 20 mg XR"), []);
  assert.deepEqual(scanPiiPatterns("Check interactions with St John's Wort and Warfarin 5 mg"), []);
});

test("SEC-001 scanner catches SSN, MRN, DOB, phone, email, address, currency, and redacted spans", () => {
  const samples = [
    ["SSN", "Patient SSN 123-45-6789"],
    ["MRN", "MRN: AB-992014"],
    ["DOB", "DOB: 04/12/1952"],
    ["EMAIL", "Reach evelyn@care.org"],
    ["PHONE", "Call (617) 555-0192"],
    ["PHONE", "Compact (617)555-0192"],
    ["SSN", "Spaced 123 45 6789"],
    ["DOB", "Bare 04/12/1952"],
    ["STREET_ADDRESS", "Lives at 742 Evergreen Terrace Dr"],
    ["STREET_ADDRESS", "Lives at 123 St. John Street"],
    ["CURRENCY_AMOUNT", "Household makes $28,500 yearly"],
    ["CURRENCY_AMOUNT", "USD 28,500 annual"],
  ];
  for (const [expected, text] of samples) {
    const hits = scanPiiPatterns(text);
    assert.ok(hits.some((h) => h.category === expected), `expected ${expected} for "${text}"`);
  }
  assert.deepEqual(scanPiiPatterns("Take 500 mg per Dr. order"), []);
  const mrnHit = scanPiiPatterns("Medical Record Number: MED-88219");
  assert.equal(mrnHit.find((h) => h.category === "MRN")?.bareValue, "MED-88219");
  const spanHits = scanPiiPatterns("Ask about Evelyn\u200b  Carter refill", ["Evelyn Carter"]);
  assert.equal(spanHits[0]?.category, "REDACTED_SPAN");
});
