import { DISPENSING_FEE_CENTS, UpdateHoldStatusRequestSchema, type PublicBoardEntryDto } from "@carebasket/contracts/pharmacy";
import type { IInventoryRepository, IReservationRepository } from "../../ports/repositories.ts";
import type { IClock, ISseBroker } from "../../ports/runtime-ports.ts";
import type { ITransactionManager } from "../../ports/transaction-manager.ts";
import { OccVersionConflictError, PharmacistAuthMissingError, ReservationExpiredError, ResourceNotFoundError, TransactionConflictExhaustedError } from "../../../domain/errors/domain-error.ts";
import { ClaimCode } from "../../../domain/value-objects/claim-code.ts";
import type { IdempotencyLeaseCoordinator } from "../civicrx/idempotency-lease-coordinator.ts";
import type { PinLockoutService } from "./pin-lockout.service.ts";
import type { ReservationExpirySweeper } from "./reservation-expiry-sweeper.ts";

class StatusConflictSignal extends Error { constructor() { super("STATUS_CONFLICT"); } }

export interface UpdateHoldStatusCommand {
  fullCode: string; idempotencyKey: string; body: unknown; callerIpHmac: string; operatorVerified: boolean; now?: Date;
}

export class UpdateHoldStatusUseCase {
  private readonly deps: {
    txManager: ITransactionManager; inventoryRepo: IInventoryRepository; reservationRepo: IReservationRepository;
    leaseCoordinator: IdempotencyLeaseCoordinator; expirySweeper: ReservationExpirySweeper;
    pinLockoutService: PinLockoutService; sseBroker: ISseBroker; clock: IClock;
  };
  constructor(deps: {
    txManager: ITransactionManager; inventoryRepo: IInventoryRepository; reservationRepo: IReservationRepository;
    leaseCoordinator: IdempotencyLeaseCoordinator; expirySweeper: ReservationExpirySweeper;
    pinLockoutService: PinLockoutService; sseBroker: ISseBroker; clock: IClock;
  }) { this.deps = deps; }

  async execute(cmd: UpdateHoldStatusCommand): Promise<{ httpStatus: 200; entry: PublicBoardEntryDto; replayed: boolean }> {
    const { txManager, inventoryRepo, reservationRepo, leaseCoordinator, expirySweeper, pinLockoutService, sseBroker, clock } = this.deps;
    const claim = ClaimCode.parse(cmd.fullCode);
    const parsed = UpdateHoldStatusRequestSchema.parse(cmd.body);
    const now = cmd.now ?? clock.now();
    const hashBody = { targetStatus: parsed.targetStatus, verificationMode: parsed.verificationMode, expectedVersion: parsed.expectedVersion };
    const lease = await leaseCoordinator.acquireLease({
      endpointScope: "PATCH:/api/pharmacy/reservations/status", clientKey: cmd.idempotencyKey, method: "PATCH",
      canonicalPath: `/api/pharmacy/reservations/${claim.fullCode}/status`, ifMatchVersion: parsed.expectedVersion, body: hashBody, now,
    });
    if (lease.kind === "REPLAY") return { httpStatus: 200, entry: lease.responseBody as unknown as PublicBoardEntryDto, replayed: true };
    try {
      const agg = await reservationRepo.findByFullCode(claim.fullCode);
      if (!agg) throw new ResourceNotFoundError(`Reservation "${claim.maskedCode}" not found`);
      if ((agg.props.status === "RESERVED" || agg.props.status === "READY_FOR_PICKUP") && now.getTime() >= agg.props.expiresAt.getTime()) {
        const exp = (await expirySweeper.expireSingleHoldLazy(agg.props.boardEntryId, now)) ?? (await reservationRepo.findByFullCode(claim.fullCode)) ?? agg;
        throw new ReservationExpiredError("Reservation hold has expired", { currentResource: exp.toPublicBoardProjection() as unknown as Record<string, unknown> });
      }
      if (agg.props.status === "EXPIRED") {
        throw new ReservationExpiredError("Reservation hold has expired", { currentResource: agg.toPublicBoardProjection() as unknown as Record<string, unknown> });
      }
      if (parsed.verificationMode === "PHARMACIST_OVERRIDE") {
        if (!cmd.operatorVerified) throw new PharmacistAuthMissingError();
        if (parsed.targetStatus === "UNLOCK") {
          const cur = agg.toPublicBoardProjection() as unknown as Record<string, unknown>;
          if (agg.props.status === "COMPLETED" || agg.props.status === "CANCELLED" || agg.props.version !== parsed.expectedVersion) {
            throw new OccVersionConflictError("Hold cannot be unlocked at this version/status", { currentResource: cur });
          }
          await pinLockoutService.resetLockoutByOperator(agg, true, now);
          try {
            await txManager.withTransaction((tx) => leaseCoordinator.completeInTx(lease, { httpStatus: 200, responseBody: cur }, tx));
          } catch (txErr) {
            if (txErr instanceof TransactionConflictExhaustedError) {
              const fresh = (await reservationRepo.findByFullCode(claim.fullCode)) ?? agg;
              throw new OccVersionConflictError("Concurrent write conflict on unlock", { currentResource: fresh.toPublicBoardProjection() as unknown as Record<string, unknown> });
            }
            throw txErr;
          }
          return { httpStatus: 200, entry: agg.toPublicBoardProjection(), replayed: false };
        }
      } else {
        if (parsed.targetStatus === "UNLOCK") throw new PharmacistAuthMissingError();
        await pinLockoutService.verifyPinOrThrow(agg, parsed.pin!, cmd.callerIpHmac, now);
      }
      const nextStatus: "COMPLETED" | "CANCELLED" = parsed.targetStatus === "CANCELLED" ? "CANCELLED" : "COMPLETED";
      agg.assertTransitionAllowed(nextStatus, parsed.expectedVersion, now);
      let result: { entry: PublicBoardEntryDto; stocks: Awaited<ReturnType<IInventoryRepository["restoreStockBatch"]>> };
      try {
        result = await txManager.withTransaction(async (tx) => {
          const updated = await reservationRepo.updateStatusWithOcc(claim.fullCode, parsed.expectedVersion, nextStatus, null, now, tx);
          if (!updated) throw new StatusConflictSignal();
          const items = updated.props.lineItems.map((i) => ({ rxcui: i.rxcui, quantity: i.quantity }));
          const stocks = nextStatus === "CANCELLED"
            ? await inventoryRepo.restoreStockBatch(updated.props.pharmacyId, items, now, tx)
            : await inventoryRepo.decrementReservedBatch(updated.props.pharmacyId, items, now, tx);
          const entry = updated.toPublicBoardProjection();
          await leaseCoordinator.completeInTx(lease, { httpStatus: 200, responseBody: entry as unknown as Record<string, unknown> }, tx);
          return { entry, stocks };
        });
      } catch (txErr) {
        if (txErr instanceof StatusConflictSignal || txErr instanceof TransactionConflictExhaustedError) {
          const fresh = await reservationRepo.findByFullCode(claim.fullCode);
          if (!fresh) throw new ResourceNotFoundError(`Reservation "${claim.maskedCode}" not found`);
          const cur = fresh.toPublicBoardProjection() as unknown as Record<string, unknown>;
          if (fresh.props.status === "EXPIRED" || now.getTime() >= fresh.props.expiresAt.getTime()) throw new ReservationExpiredError("Reservation hold has expired", { currentResource: cur });
          throw new OccVersionConflictError("Hold status conflict", { currentResource: cur });
        }
        throw txErr;
      }
      sseBroker.publish("reservation.updated", { entry: result.entry });
      for (const s of result.stocks) {
        sseBroker.publish("inventory.updated", { rxcui: s.props.rxcui.value, availableUnits: s.props.availableUnits, inventoryVersion: s.props.version, dispensingFeeCents: DISPENSING_FEE_CENTS });
      }
      return { httpStatus: 200, entry: result.entry, replayed: false };
    } catch (err) { await leaseCoordinator.releaseLeaseOnFailure(lease); throw err; }
  }
}
