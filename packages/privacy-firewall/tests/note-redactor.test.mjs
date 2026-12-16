import test from "node:test";
import assert from "node:assert/strict";
import { redactClinicalNoteTransient } from "../src/clinical-note-redactor.ts";

const ALLOWLIST = [
  { rxcui: "617318", displayName: "Lipitor 20 MG Oral Tablet", matchTerms: ["Lipitor", "Atorvastatin"] },
  { rxcui: "861007", displayName: "Metformin HCl 500 MG Oral Tablet", matchTerms: ["Metformin", "Glucophage"] },
];

test("UAC-003 / ISO-10 strips labeled headers, greetings, DOB, MRN, phone, email, address in <=50ms", () => {
  const note = [
    "Hi Evelyn Carter,",
    "Patient: Evelyn Carter | DOB: 04/12/1952 | MRN: MED-88219",
    "Address: 742 Evergreen Terrace Dr | Phone: (617) 555-0192 | Email: evelyn@care.org",
    "Continue Lipitor 20 mg DR and Metformin 500 mg ER daily.",
    "Sincerely, Dr. Priya Nair",
  ].join("\n");
  const res = redactClinicalNoteTransient(note, ALLOWLIST);
  assert.ok(res.durationMs <= 50, `redaction exceeded 50ms: ${res.durationMs}ms`);
  for (const leaked of ["Evelyn Carter", "04/12/1952", "MED-88219", "742 Evergreen Terrace Dr", "555-0192", "evelyn@care.org", "Priya Nair"]) {
    assert.ok(!res.redactedPreview.includes(leaked), `PII leaked in preview: ${leaked}`);
  }
  assert.ok(res.redactedPiiSpans.includes("Evelyn Carter"));
  assert.ok(res.redactedPiiSpans.includes("04/12/1952"));
  assert.ok(res.redactedPiiSpans.includes("MED-88219"));
  assert.deepEqual(res.matchedRxcuis, ["617318", "861007"]);
});

test("multiline headers, Last/First names, single salutations, and 2900+ dense spans stay <=50ms", () => {
  const multi = "PATIENT: Carter, Evelyn\nAddress: 742 Evergreen Terrace Dr Apt 4B\nMetformin 500 mg ER\nDear Evelyn,\nSigned: Dr. Priya Nair\nLipitor 20 mg DR";
  const r = redactClinicalNoteTransient(multi, ALLOWLIST);
  assert.deepEqual(r.matchedRxcuis, ["617318", "861007"]);
  assert.ok(!r.redactedPreview.includes("Carter") && !r.redactedPreview.includes("Evelyn") && !r.redactedPreview.includes("Priya") && !r.redactedPreview.includes("Evergreen"));
  const dense = Array.from({ length: 2900 }, (_, i) => `$${1000 + i}`).join(" ");
  const perf = redactClinicalNoteTransient(dense, ALLOWLIST);
  assert.ok(perf.durationMs <= 50, `dense redaction exceeded 50ms: ${perf.durationMs}ms`);
});
