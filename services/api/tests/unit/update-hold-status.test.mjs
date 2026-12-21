import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { IdempotencyLeaseCoordinator } from "../../src/application/services/civicrx/idempotency-lease-coordinator.ts";
import { HoldTransactionRunner } from "../../src/application/services/reservation/hold-transaction-runner.ts";
import { PinLockoutService } from "../../src/application/services/reservation/pin-lockout.service.ts";
import { ReservationExpirySweeper } from "../../src/application/services/reservation/reservation-expiry-sweeper.ts";
import { ReservationHoldService } from "../../src/application/services/reservation/reservation-hold.service.ts";
import { UpdateHoldStatusUseCase } from "../../src/application/services/reservation/update-hold-status.usecase.ts";
import { OccVersionConflictError, PinInvalidError, PinLockedOutError, ReservationExpiredError, TransactionConflictExhaustedError } from "../../src/domain/errors/domain-error.ts";
import { createInMemoryPharmacyRepos } from "../doubles/in-memory-pharmacy-repos.mjs";

test("UpdateHoldStatusUseCase enforces lazy expiry, PIN lockout + override UNLOCK, COMPLETED/CANCELLED stock transitions, and lease release", async () => {
  const now = new Date("2026-05-01T12:00:00Z");
  const clock = { now: () => now, nowMs: () => now.getTime() };
  const r = createInMemoryPharmacyRepos(now);
  const leaseCoordinator = new IdempotencyLeaseCoordinator({ idempotencyRepo: r.idempotencyRepo, idGenerator: r.idGenerator, clock });
  const txRunner = new HoldTransactionRunner({ txManager: r.txManager, inventoryRepo: r.inventoryRepo, reservationRepo: r.reservationRepo, leaseCoordinator, idGenerator: r.idGenerator });
  const holdSvc = new ReservationHoldService({ txRunner, leaseCoordinator, reservationRepo: r.reservationRepo, pinHasher: r.pinHasher, sseBroker: r.sseBroker, clock });
  const sweeper = new ReservationExpirySweeper({ txManager: r.txManager, reservationRepo: r.reservationRepo, inventoryRepo: r.inventoryRepo, sseBroker: r.sseBroker, clock });
  const pinLockoutService = new PinLockoutService({ reservationRepo: r.reservationRepo, pinHasher: r.pinHasher, clock });
  const uc = new UpdateHoldStatusUseCase({ txManager: r.txManager, inventoryRepo: r.inventoryRepo, reservationRepo: r.reservationRepo, leaseCoordinator, expirySweeper: sweeper, pinLockoutService, sseBroker: r.sseBroker, clock });

  const s0 = r.inv.get("861007");
  const initialAvail = s0.props.availableUnits;
  const { receipt: h1 } = await holdSvc.createHold(randomUUID(), { items: [{ rxcui: "861007", quantity: 30, expectedInventoryVersion: 1, quotedUnitNadacCents: s0.props.unitNadacCents.cents }], pin: "4821" }, now);
  const ip = "b".repeat(64);
  for (let i = 1; i <= 4; i += 1) {
    const k = randomUUID();
    await assert.rejects(() => uc.execute({ fullCode: h1.reservationCode, idempotencyKey: k, body: { targetStatus: "COMPLETED", verificationMode: "CUSTOMER_PIN", pin: "0000", expectedVersion: 1 }, callerIpHmac: ip, operatorVerified: false, now }), PinInvalidError);
    assert.equal(r.idem.has(`PATCH:/api/pharmacy/reservations/status:${k}`), false);
  }
  await assert.rejects(() => uc.execute({ fullCode: h1.reservationCode, idempotencyKey: randomUUID(), body: { targetStatus: "COMPLETED", verificationMode: "CUSTOMER_PIN", pin: "0000", expectedVersion: 1 }, callerIpHmac: ip, operatorVerified: false, now }), PinLockedOutError);

  const unlock = await uc.execute({ fullCode: h1.reservationCode, idempotencyKey: randomUUID(), body: { targetStatus: "UNLOCK", verificationMode: "PHARMACIST_OVERRIDE", expectedVersion: 1 }, callerIpHmac: ip, operatorVerified: true, now });
  assert.equal(unlock.entry.status, "RESERVED");

  const done = await uc.execute({ fullCode: h1.reservationCode, idempotencyKey: randomUUID(), body: { targetStatus: "COMPLETED", verificationMode: "CUSTOMER_PIN", pin: "4821", expectedVersion: 1 }, callerIpHmac: ip, operatorVerified: false, now });
  assert.equal(done.entry.status, "COMPLETED");
  assert.equal(r.inv.get("861007").props.availableUnits, initialAvail - 30);
  assert.equal(r.inv.get("861007").props.reservedUnits, 0);

  const s1 = r.inv.get("861007");
  const { receipt: h2 } = await holdSvc.createHold(randomUUID(), { items: [{ rxcui: "861007", quantity: 30, expectedInventoryVersion: s1.props.version, quotedUnitNadacCents: s1.props.unitNadacCents.cents }], pin: "9999" }, now);
  const cancel = await uc.execute({ fullCode: h2.reservationCode, idempotencyKey: randomUUID(), body: { targetStatus: "CANCELLED", verificationMode: "CUSTOMER_PIN", pin: "9999", expectedVersion: 1 }, callerIpHmac: ip, operatorVerified: false, now });
  assert.equal(cancel.entry.status, "CANCELLED");
  assert.equal(r.inv.get("861007").props.availableUnits, initialAvail - 30);

  const s2 = r.inv.get("861007");
  const { receipt: h3 } = await holdSvc.createHold(randomUUID(), { items: [{ rxcui: "861007", quantity: 30, expectedInventoryVersion: s2.props.version, quotedUnitNadacCents: s2.props.unitNadacCents.cents }], pin: "1111" }, now);
  const late = new Date(now.getTime() + 25 * 3_600_000);
  await assert.rejects(() => uc.execute({ fullCode: h3.reservationCode, idempotencyKey: randomUUID(), body: { targetStatus: "CANCELLED", verificationMode: "CUSTOMER_PIN", pin: "1111", expectedVersion: 1 }, callerIpHmac: ip, operatorVerified: false, now: late }), ReservationExpiredError);

  const { receipt: h4 } = await holdSvc.createHold(randomUUID(), { items: [{ rxcui: "861007", quantity: 30, expectedInventoryVersion: r.inv.get("861007").props.version, quotedUnitNadacCents: r.inv.get("861007").props.unitNadacCents.cents }], pin: "2222" }, now);
  const conflictUc = new UpdateHoldStatusUseCase({ txManager: { withTransaction: async () => { throw new TransactionConflictExhaustedError(); } }, inventoryRepo: r.inventoryRepo, reservationRepo: r.reservationRepo, leaseCoordinator, expirySweeper: sweeper, pinLockoutService, sseBroker: r.sseBroker, clock });
  await assert.rejects(() => conflictUc.execute({ fullCode: h4.reservationCode, idempotencyKey: randomUUID(), body: { targetStatus: "COMPLETED", verificationMode: "CUSTOMER_PIN", pin: "2222", expectedVersion: 1 }, callerIpHmac: ip, operatorVerified: false, now }), (e) => e instanceof OccVersionConflictError && Boolean(e.currentResource));
});
