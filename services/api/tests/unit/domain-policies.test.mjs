import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ClaimCode } from "../../src/domain/value-objects/claim-code.ts";
import { MoneyCents } from "../../src/domain/value-objects/money-cents.ts";
import { RxCui } from "../../src/domain/value-objects/rx-cui.ts";
import { DrugCatalogItem } from "../../src/domain/entities/drug-catalog-item.ts";
import { PharmacyInventoryStock } from "../../src/domain/entities/pharmacy-inventory-stock.ts";
import { BoundedSemaphore } from "../../src/domain/policies/bounded-semaphore.ts";
import { PinVerificationPolicy } from "../../src/domain/policies/pin-verification-policy.ts";

test("SLICE-M4-06 ClaimCode 40-bit Crockford Base32, RxCui sort/dedupe, MoneyCents, and allergy cross-reactivity", () => {
  const code = ClaimCode.mint(new Uint8Array([0xab, 0xcd, 0xef, 0x12, 0x34]));
  assert.match(code.fullCode, /^GL-[0-9A-HJKMNP-TV-Z]{8}$/);
  assert.equal(code.maskedCode, `GL-****${code.fullCode.slice(-2)}`);
  assert.deepEqual(RxCui.sortAndDeduplicateItems([{ rxcui: "861007" }, { rxcui: "197361" }]).map((i) => i.rxcui), ["197361", "861007"]);
  assert.throws(() => RxCui.sortAndDeduplicateItems([{ rxcui: "617310" }, { rxcui: "617310" }]), /Duplicate rxcui/);
  assert.throws(() => MoneyCents.of(12.5), /Int32/);

  const ceph = new DrugCatalogItem({
    rxcui: RxCui.parse("309114"), ndc11: "00093314701", displayName: "Cephalexin 500 MG", activeIngredient: "Cephalexin",
    brandExamples: ["Keflex"], strength: "500 MG", dosageForm: "Oral Capsule", isGeneric: true, orangeBookRating: "AB",
    equivalenceGroupId: "GRP-CEPHALEXIN-500MG", allergyClassTags: ["CEPHALOSPORIN_BETA_LACTAM"],
    unitNadacCents: MoneyCents.of(16), typicalRetailUnitPriceCents: MoneyCents.of(215), pricingUnit: "EA",
    defaultQty: 30, nadacEffectiveDate: "2026-11-20", carePackTags: [],
  });
  assert.deepEqual(ceph.matchesAllergyTags(["PENICILLIN_BETA_LACTAM"]), ["CEPHALOSPORIN_BETA_LACTAM"]);

  const stock = new PharmacyInventoryStock({
    pharmacyId: "greenleaf-001", rxcui: RxCui.parse("617310"), displayName: "Atorvastatin", strength: "20 MG",
    doseForm: "Oral Tablet", availableUnits: 60, reservedUnits: 0, unitNadacCents: MoneyCents.of(9),
    dispensingFeeCents: MoneyCents.of(400), version: 3, updatedAt: new Date("2026-01-01T00:00:00Z"),
  });
  assert.equal(stock.computeLineTotalCents(30).cents, 670);
  assert.throws(() => stock.assertHoldable(30, 2, 9), (e) => e.code === "OCC_VERSION_CONFLICT" && e.currentResource?.version === 3);
  assert.throws(() => stock.assertHoldable(30, 3, 10), (e) => e.code === "QUOTED_PRICE_MISMATCH");
  assert.throws(() => stock.assertHoldable(90, 3, 9), (e) => e.code === "INSUFFICIENT_STOCK");
});

test("SLICE-M4-06 PinVerificationPolicy 403 vs 429, BoundedSemaphore(4) contention, and BND-01 zero Layer 3 framework imports", async () => {
  const policy = new PinVerificationPolicy();
  const now = new Date("2026-12-08T12:00:00Z");
  assert.equal(policy.evaluatePostAttemptOutcome({ ipFailedAttempts: 4, ipLockedUntil: null, globalFailedAttempts: 4, globalLockedUntil: null }, now).statusCode, 403);
  assert.equal(policy.evaluatePostAttemptOutcome({ ipFailedAttempts: 5, ipLockedUntil: new Date(now.getTime() + 900_000), globalFailedAttempts: 5, globalLockedUntil: null }, now).statusCode, 429);

  const sem = new BoundedSemaphore(4);
  let maxSeen = 0;
  await Promise.all(Array.from({ length: 16 }, () => sem.runWithPermit(async () => {
    maxSeen = Math.max(maxSeen, sem.activeCount());
    await new Promise((r) => setTimeout(r, 8));
  })));
  assert.equal(maxSeen, 4);
  assert.equal(sem.activeCount(), 0);

  const domainRoot = path.resolve(import.meta.dirname, "../../src/domain");
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  for (const file of walk(domainRoot)) {
    const src = fs.readFileSync(file, "utf8");
    assert.ok(!/from\s+["'](?:express|mongodb|mongoose|node:|zod)|process\.env/.test(src), `BND-01 violation in ${file}`);
  }
});
