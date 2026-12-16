import test from "node:test";
import assert from "node:assert/strict";
import { FplBracketSchema, SignedPrivacyReceiptSchema } from "@carebasket/contracts";
import {
  canonicalizeJcs,
  computeFplBracket,
  sealPrivacyReceipt,
  verifyPrivacyReceipt,
} from "../src/index.ts";

test("RFC 8785 JCS sorts keys by UTF-16 code units, normalizes -0, sparse arrays, Date, and rejects NaN/Infinity", () => {
  assert.equal(canonicalizeJcs({ b: 1, a: -0, "\u00e9": 2, "\u20ac": 3, "\r": "x" }), '{"\\r":"x","a":0,"b":1,"é":2,"€":3}');
  // eslint-disable-next-line no-sparse-arrays
  assert.equal(canonicalizeJcs([1, , 3]), "[1,null,3]");
  assert.equal(canonicalizeJcs(new Date("2026-12-16T08:00:00.000Z")), '"2026-12-16T08:00:00.000Z"');
  assert.throws(() => canonicalizeJcs({ bad: Number.NaN }), RangeError);
  assert.throws(() => canonicalizeJcs({ bad: Number.POSITIVE_INFINITY }), RangeError);
});

test("PRIV-006 / UAC-015 sealPrivacyReceipt and verifyPrivacyReceipt match @carebasket/contracts schema", async () => {
  const receipt = await sealPrivacyReceipt(
    [{
      seq: 1,
      timestampIso: "2026-12-16T08:00:00Z",
      destinationOrigin: "https://civicrx.carebasket.org",
      actionOrPeerName: "civicrx_lookup_equivalence",
      outboundPayload: "Prices+help: 617318,861007 (FPL_150_250, UNINSURED_CASH)",
      withheldSlyDataFields: ["householdIncomeUsd", "allergies"],
      consentDecision: "ALLOW_ONCE",
    }],
    "2026-12-16T08:01:00Z"
  );
  assert.equal(SignedPrivacyReceiptSchema.safeParse(receipt).success, true);
  assert.equal(await verifyPrivacyReceipt(receipt), true);
  assert.equal(await verifyPrivacyReceipt({ ...receipt, sha256Digest: "0".repeat(64) }), false);
  assert.equal(await verifyPrivacyReceipt({ ...receipt, zeroPiiConfirmed: false }), false);
  assert.equal(await verifyPrivacyReceipt({ ...receipt, schemaVersion: 999 }), false);
  assert.equal(await verifyPrivacyReceipt({ ...receipt, extraField: "injected" }), false);
  assert.equal(await verifyPrivacyReceipt({ ...receipt, generatedAtIso: "2026-99-99T00:00:00Z" }), false);
  assert.equal(await verifyPrivacyReceipt(null), false);
  assert.equal(
    await verifyPrivacyReceipt({ ...receipt, ledgerEntries: [{ ...receipt.ledgerEntries[0], outboundPayload: "tampered" }] }),
    false
  );
  assert.equal(FplBracketSchema.safeParse(computeFplBracket(32_000, 2)).success, true);
});
