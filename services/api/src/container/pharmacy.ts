import { randomBytes, randomUUID } from "node:crypto";
import type { Db, MongoClient } from "mongodb";
import type { IIdGenerator, IPinHasher } from "../application/ports/runtime-ports.ts";
import { IdempotencyLeaseCoordinator } from "../application/services/civicrx/idempotency-lease-coordinator.ts";
import { PharmacyInventoryService } from "../application/services/civicrx/pharmacy-inventory.service.ts";
import { HoldTransactionRunner } from "../application/services/reservation/hold-transaction-runner.ts";
import { PinLockoutService } from "../application/services/reservation/pin-lockout.service.ts";
import { ReservationExpirySweeper } from "../application/services/reservation/reservation-expiry-sweeper.ts";
import { ReservationHoldService } from "../application/services/reservation/reservation-hold.service.ts";
import { ReservationQueryService } from "../application/services/reservation/reservation-query.service.ts";
import { StageBoardReadyUseCase } from "../application/services/reservation/stage-board-ready.usecase.ts";
import { UpdateHoldStatusUseCase } from "../application/services/reservation/update-hold-status.usecase.ts";
import { PharmacySseController } from "../http/controllers/pharmacy-sse.controller.ts";
import { PharmacyController } from "../http/controllers/pharmacy.controller.ts";
import { MongoIdempotencyRepository } from "../infrastructure/mongo/mongo-idempotency.repository.ts";
import { MongoInventoryRepository } from "../infrastructure/mongo/mongo-inventory.repository.ts";
import { MongoReservationRepository } from "../infrastructure/mongo/mongo-reservation.repository.ts";
import { MongoSessionTransactionManager } from "../infrastructure/mongo/mongo-session-tx-manager.ts";
import { ScryptPinHasherAdapter } from "../infrastructure/security/scrypt-pin-hasher.adapter.ts";
import { SingleNodeSseBroker } from "../infrastructure/sse/single-node-sse-broker.ts";
import type { CoreContainer } from "./core.ts";

export interface PharmacyContainerOptions {
  core: CoreContainer; mongoClient: MongoClient; db: Db; pinHasher?: IPinHasher;
  idGenerator?: IIdGenerator; pharmacyReadCap?: number; pharmacyWriteCap?: number; sseHeartbeatMs?: number;
}

export function mountPharmacyContainer(opts: PharmacyContainerOptions) {
  const { app, clock, ipResolver, rateLimitGuard, authHeaderGate } = opts.core;
  const inventoryRepo = new MongoInventoryRepository(opts.db);
  const reservationRepo = new MongoReservationRepository(opts.db);
  const idempotencyRepo = new MongoIdempotencyRepository(opts.db);
  const txManager = new MongoSessionTransactionManager(opts.mongoClient, clock);
  const idGenerator: IIdGenerator = opts.idGenerator ?? { randomUuidV4: () => randomUUID(), randomBytes: (n) => new Uint8Array(randomBytes(n)) };
  const pinHasher = opts.pinHasher ?? new ScryptPinHasherAdapter(4);

  const queryService = new ReservationQueryService({ reservationRepo, idempotencyRepo, clock });
  const sseBroker = new SingleNodeSseBroker({ clock, heartbeatIntervalMs: opts.sseHeartbeatMs, loadSnapshot: () => queryService.listPublicBoard() });
  const leaseCoordinator = new IdempotencyLeaseCoordinator({ idempotencyRepo, idGenerator, clock });
  const inventoryService = new PharmacyInventoryService({ inventoryRepo, clock });
  const txRunner = new HoldTransactionRunner({ txManager, inventoryRepo, reservationRepo, leaseCoordinator, idGenerator });
  const holdService = new ReservationHoldService({ txRunner, leaseCoordinator, reservationRepo, pinHasher, sseBroker, clock });
  const sweeper = new ReservationExpirySweeper({ txManager, reservationRepo, inventoryRepo, sseBroker, clock });
  const pinLockoutService = new PinLockoutService({ reservationRepo, pinHasher, clock });
  const stageReadyUseCase = new StageBoardReadyUseCase({ txManager, reservationRepo, leaseCoordinator, expirySweeper: sweeper, sseBroker, clock });
  const updateStatusUseCase = new UpdateHoldStatusUseCase({ txManager, inventoryRepo, reservationRepo, leaseCoordinator, expirySweeper: sweeper, pinLockoutService, sseBroker, clock });

  const sseController = new PharmacySseController(sseBroker);
  const controller = new PharmacyController({ inventoryService, holdService, queryService, stageReadyUseCase, updateStatusUseCase });
  const readLim = rateLimitGuard.limitRoute("pharmacy_read", opts.pharmacyReadCap ?? 30, 60_000);
  const writeLim = rateLimitGuard.limitRoute("pharmacy_write", opts.pharmacyWriteCap ?? 10, 60_000);

  app.get("/api/pharmacy/events", ipResolver.resolve("pharmacy_sse"), readLim, sseController.streamEvents);
  app.get("/api/pharmacy/inventory", ipResolver.resolve("pharmacy_read"), readLim, controller.listInventory);
  app.post("/api/pharmacy/quotes", ipResolver.resolve("pharmacy_read"), readLim, controller.createQuote);
  app.get("/api/pharmacy/reservations", ipResolver.resolve("pharmacy_read"), readLim, controller.listBoard);
  app.get("/api/pharmacy/reservations/by-idempotency/:clientAttemptId", ipResolver.resolve("pharmacy_read"), readLim, controller.lookupByIdempotency);
  app.get("/api/pharmacy/reservations/:code", ipResolver.resolve("pharmacy_read"), readLim, controller.lookupByCode);
  app.post("/api/pharmacy/reservations", ipResolver.resolve("pharmacy_write"), writeLim, controller.createReservation);
  app.patch("/api/pharmacy/board/:boardEntryId/stage-ready", ipResolver.resolve("pharmacy_write"), writeLim, authHeaderGate.extractOptionalPharmacistVerification(), controller.stageReady);
  app.patch("/api/pharmacy/reservations/:code/status", ipResolver.resolve("pharmacy_write"), writeLim, authHeaderGate.extractOptionalPharmacistVerification(), controller.updateStatus);
  return { inventoryRepo, reservationRepo, idempotencyRepo, sseBroker, sweeper, holdService, queryService };
}
