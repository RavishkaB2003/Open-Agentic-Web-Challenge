import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { IdempotencyLeaseCoordinator } from "../../src/application/services/civicrx/idempotency-lease-coordinator.ts";
import { HoldTransactionRunner } from "../../src/application/services/reservation/hold-transaction-runner.ts";
import { ReservationExpirySweeper } from "../../src/application/services/reservation/reservation-expiry-sweeper.ts";
import { ReservationHoldService } from "../../src/application/services/reservation/reservation-hold.service.ts";
import { createInMemoryPharmacyRepos } from "../doubles/in-memory-pharmacy-repos.mjs";

test("ReservationExpirySweeper CAS-expires holds once, restores inventory, and emits masked SSE", async () => {
  let currentNow = new Date("2026-05-01T12:00:00Z");
  const clock = { now: () => currentNow, nowMs: () => currentNow.getTime() };
  const r = createInMemoryPharmacyRepos(currentNow);
  const leaseCoordinator = new IdempotencyLeaseCoordinator({ idempotencyRepo: r.idempotencyRepo, idGenerator: r.idGenerator, clock });
  const txRunner = new HoldTransactionRunner({ txManager: r.txManager, inventoryRepo: r.inventoryRepo, reservationRepo: r.reservationRepo, leaseCoordinator, idGenerator: r.idGenerator });
  const holdSvc = new ReservationHoldService({ txRunner, leaseCoordinator, reservationRepo: r.reservationRepo, pinHasher: r.pinHasher, sseBroker: r.sseBroker, clock });
  const sweeper = new ReservationExpirySweeper({ txManager: r.txManager, reservationRepo: r.reservationRepo, inventoryRepo: r.inventoryRepo, sseBroker: r.sseBroker, clock });

  const initialAvail = r.inv.get("861007").props.availableUnits;
  const { receipt } = await holdSvc.createHold(randomUUID(), { items: [{ rxcui: "861007", quantity: 30, expectedInventoryVersion: 1, quotedUnitNadacCents: r.inv.get("861007").props.unitNadacCents.cents }], pin: "1111" }, currentNow);
  assert.equal(r.inv.get("861007").props.availableUnits, initialAvail - 30);
  assert.equal(await sweeper.sweepOnce(50, currentNow), 0);

  currentNow = new Date(currentNow.getTime() + 24 * 3_600_000 + 1000);
  assert.equal(await sweeper.sweepOnce(50, currentNow), 1);
  assert.equal(await sweeper.sweepOnce(50, currentNow), 0);
  assert.equal(r.inv.get("861007").props.availableUnits, initialAvail);
  assert.equal(r.inv.get("861007").props.reservedUnits, 0);
  assert.equal(sweeper.expirySweepReleasedUnits, 30);
  const expiredEvt = r.events.find((e) => e.eventName === "reservation.updated");
  assert.equal(expiredEvt.payload.entry.status, "EXPIRED");
  assert.ok(!JSON.stringify(expiredEvt).includes(receipt.reservationCode));
});
