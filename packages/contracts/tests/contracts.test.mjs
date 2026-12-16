import test from "node:test";
import assert from "node:assert/strict";
import {
  AllergyClassTagsListSchema,
  assertNoUnsafeObjectKeys,
  CreateReservationRequestSchema,
  findUnsafeObjectKey,
  PublicBoardEntryDtoSchema,
  QuoteRequestSchema,
  SEEDED_CATALOG_RXCUIS,
  SEEDED_INVENTORY_RXCUIS,
  SubsidyEvaluateRequestSchema,
  UpdateHoldStatusRequestSchema,
} from "../src/index.ts";

test("seeded RxCUI registries contain 44 unique catalog entries and 23 valid inventory subsets", () => {
  assert.equal(SEEDED_CATALOG_RXCUIS.length, 44);
  assert.equal(new Set(SEEDED_CATALOG_RXCUIS).size, 44);
  assert.equal(SEEDED_INVENTORY_RXCUIS.length, 23);
  assert.equal(new Set(SEEDED_INVENTORY_RXCUIS).size, 23);
  const catalogSet = new Set(SEEDED_CATALOG_RXCUIS);
  for (const rxcui of SEEDED_INVENTORY_RXCUIS) assert.ok(catalogSet.has(rxcui), `missing ${rxcui}`);
});

test("SEC-008 unsafe key guard rejects $, dot-keys, and prototype-pollution keys recursively", () => {
  assert.equal(findUnsafeObjectKey({ nested: [{ $ne: 1 }] }), "$ne");
  assert.equal(findUnsafeObjectKey({ "a.b": "x" }), "a.b");
  assert.equal(findUnsafeObjectKey(JSON.parse('{"__proto__":{"polluted":true}}')), "__proto__");
  assert.equal(findUnsafeObjectKey({ ok: { constructor: {} } }), "constructor");
  assert.throws(() => assertNoUnsafeObjectKeys({ $gt: "" }), /Unsafe object key/);
  assert.doesNotThrow(() => assertNoUnsafeObjectKeys({ rxcuis: ["617310"], fplBracket: "FPL_150_250" }));
});

test("ISO-09 / PRIV-003 SubsidyEvaluateRequest rejects raw income, unknown keys, and duplicate rxcuis", () => {
  const ok = SubsidyEvaluateRequestSchema.safeParse({
    rxcuis: ["617310", "861007"], fplBracket: "FPL_150_250", insuranceTier: "UNINSURED_CASH",
  });
  assert.equal(ok.success, true);
  assert.equal(SubsidyEvaluateRequestSchema.safeParse({
    rxcuis: ["617310"], fplBracket: "FPL_150_250", insuranceTier: "UNINSURED_CASH", household_income: 32000,
  }).success, false);
  assert.equal(SubsidyEvaluateRequestSchema.safeParse({
    rxcuis: ["617310", "617310"], fplBracket: "FPL_150_250", insuranceTier: "UNINSURED_CASH",
  }).success, false);
});

test("AllergyClassTagsListSchema enforces NONE exclusivity", () => {
  assert.equal(AllergyClassTagsListSchema.safeParse(["NONE"]).success, true);
  assert.equal(AllergyClassTagsListSchema.safeParse(["STATIN", "PENICILLIN_BETA_LACTAM"]).success, true);
  assert.equal(AllergyClassTagsListSchema.safeParse(["NONE", "STATIN"]).success, false);
});

test("Pharmacy request & public board schemas enforce unique rxcuis, 4-digit PIN, and masked-only board", () => {
  assert.equal(QuoteRequestSchema.safeParse({
    items: [{ rxcui: "617310", quantity: 30 }, { rxcui: "617310", quantity: 30 }],
  }).success, false);
  assert.equal(CreateReservationRequestSchema.safeParse({
    items: [{ rxcui: "617310", quantity: 30, expectedInventoryVersion: 1, quotedUnitNadacCents: 9 }],
    pin: "123",
  }).success, false);
  assert.equal(UpdateHoldStatusRequestSchema.safeParse({
    targetStatus: "COMPLETED", verificationMode: "CUSTOMER_PIN", expectedVersion: 1,
  }).success, false);
  assert.equal(UpdateHoldStatusRequestSchema.safeParse({
    targetStatus: "UNLOCK", verificationMode: "CUSTOMER_PIN", pin: "1234", expectedVersion: 1,
  }).success, false);
  assert.equal(PublicBoardEntryDtoSchema.safeParse({
    boardEntryId: "11111111-1111-4111-8111-111111111111", maskedCode: "GL-****2X",
    reservationCode: "GL-7K4M9P2X", status: "RESERVED", stagedBy: null, counterInitials: null,
    itemCount: 1, lockedTotalCents: 760, version: 1,
    createdAt: "2026-12-16T04:00:00Z", expiresAt: "2026-12-17T04:00:00Z",
  }).success, false);
});
