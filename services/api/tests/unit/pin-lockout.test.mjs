import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { IdempotencyLeaseCoordinator } from "../../src/application/services/civicrx/idempotency-lease-coordinator.ts";
import { HoldTransactionRunner } from "../../src/application/services/reservation/hold-transaction-runner.ts";
import { PinLockoutService } from "../../src/application/services/reservation/pin-lockout.service.ts";
import { ReservationHoldService } from "../../src/application/services/reservation/reservation-hold.service.ts";
import { PharmacistAuthMissingError, PinInvalidError, PinLockedOutError } from "../../src/domain/errors/domain-error.ts";
import { createInMemoryPharmacyRepos } from "../doubles/in-memory-pharmacy-repos.mjs";

test("PinLockoutService returns 403 for 1..4 failures, 429 on 5th per-IP failure, and unlocks via verified operator", async () => {
  const now = new Date("2026-05-01T12:00:00Z");
  const clock = { now: () => now, nowMs: () => now.getTime() };
  const r = createInMemoryPharmacyRepos(now);
  const leaseCoordinator = new IdempotencyLeaseCoordinator({ idempotencyRepo: r.idempotencyRepo, idGenerator: r.idGenerator, clock });
  const txRunner = new HoldTransactionRunner({ txManager: r.txManager, inventoryRepo: r.inventoryRepo, reservationRepo: r.reservationRepo, leaseCoordinator, idGenerator: r.idGenerator });
  const holdSvc = new ReservationHoldService({ txRunner, leaseCoordinator, reservationRepo: r.reservationRepo, pinHasher: r.pinHasher, sseBroker: r.sseBroker, clock });
  const pinSvc = new PinLockoutService({ reservationRepo: r.reservationRepo, pinHasher: r.pinHasher, clock });

  const stock = r.inv.get("861007");
  const { receipt } = await holdSvc.createHold(randomUUID(), { items: [{ rxcui: "861007", quantity: 30, expectedInventoryVersion: 1, quotedUnitNadacCents: stock.props.unitNadacCents.cents }], pin: "4821" }, now);
  const ip = "a".repeat(64);
  for (let i = 1; i <= 4; i += 1) {
    const agg = await r.reservationRepo.findByFullCode(receipt.reservationCode);
    await assert.rejects(() => pinSvc.verifyPinOrThrow(agg, "0000", ip, now), PinInvalidError);
  }
  const agg5 = await r.reservationRepo.findByFullCode(receipt.reservationCode);
  await assert.rejects(() => pinSvc.verifyPinOrThrow(agg5, "0000", ip, now), PinLockedOutError);

  const locked = await r.reservationRepo.findByFullCode(receipt.reservationCode);
  await assert.rejects(() => pinSvc.verifyPinOrThrow(locked, "4821", ip, now), PinLockedOutError);
  await assert.rejects(() => pinSvc.resetLockoutByOperator(locked, false, now), PharmacistAuthMissingError);
  await pinSvc.resetLockoutByOperator(locked, true, now);
  const unlocked = await r.reservationRepo.findByFullCode(receipt.reservationCode);
  await pinSvc.verifyPinOrThrow(unlocked, "4821", ip, now);
});
