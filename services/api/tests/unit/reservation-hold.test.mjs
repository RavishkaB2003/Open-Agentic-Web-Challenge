import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PublicBoardEntryDtoSchema, ReservationReceiptDtoSchema } from "@carebasket/contracts/pharmacy";
import { IdempotencyLeaseCoordinator } from "../../src/application/services/civicrx/idempotency-lease-coordinator.ts";
import { HoldTransactionRunner } from "../../src/application/services/reservation/hold-transaction-runner.ts";
import { ReservationHoldService } from "../../src/application/services/reservation/reservation-hold.service.ts";
import { IdempotencyPayloadMismatchError, OccVersionConflictError } from "../../src/domain/errors/domain-error.ts";
import { createInMemoryPharmacyRepos } from "../doubles/in-memory-pharmacy-repos.mjs";

test("ReservationHoldService creates hold, replays idempotently, emits masked SSE post-commit, and releases lease on 409", async () => {
  const now = new Date("2026-05-01T12:00:00Z");
  const clock = { now: () => now, nowMs: () => now.getTime() };
  const r = createInMemoryPharmacyRepos(now);
  const leaseCoordinator = new IdempotencyLeaseCoordinator({ idempotencyRepo: r.idempotencyRepo, idGenerator: r.idGenerator, clock });
  const txRunner = new HoldTransactionRunner({ txManager: r.txManager, inventoryRepo: r.inventoryRepo, reservationRepo: r.reservationRepo, leaseCoordinator, idGenerator: r.idGenerator });
  const svc = new ReservationHoldService({ txRunner, leaseCoordinator, reservationRepo: r.reservationRepo, pinHasher: r.pinHasher, sseBroker: r.sseBroker, clock });

  const stock = r.inv.get("861007");
  const key = randomUUID();
  const payload = { items: [{ rxcui: "861007", quantity: 30, expectedInventoryVersion: 1, quotedUnitNadacCents: stock.props.unitNadacCents.cents }], pin: "4821", counterInitials: "AB" };
  const res1 = await svc.createHold(key, payload, now);
  assert.equal(res1.httpStatus, 201);
  assert.equal(res1.replayed, false);
  ReservationReceiptDtoSchema.parse(res1.receipt);
  assert.equal(r.events.length, 2);
  PublicBoardEntryDtoSchema.parse(r.events[0].payload.entry);
  assert.ok(!JSON.stringify(r.events).includes(res1.receipt.reservationCode));

  const res2 = await svc.createHold(key, payload, now);
  assert.equal(res2.replayed, true);
  assert.equal(res2.receipt.reservationCode, res1.receipt.reservationCode);
  assert.equal(r.events.length, 2);

  await assert.rejects(() => svc.createHold(key, { ...payload, counterInitials: "ZZ" }, now), IdempotencyPayloadMismatchError);

  const staleKey = randomUUID();
  await assert.rejects(() => svc.createHold(staleKey, payload, now), (err) => err instanceof OccVersionConflictError && err.currentResource?.version === 2);
  assert.equal(r.idem.has(`POST:/api/pharmacy/reservations:${staleKey}`), false);
});
