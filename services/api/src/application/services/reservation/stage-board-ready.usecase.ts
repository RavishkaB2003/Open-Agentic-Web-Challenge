import { UuidV4Schema } from "@carebasket/contracts/common";
import { StageBoardReadyRequestSchema, type PublicBoardEntryDto, type StagedByRole } from "@carebasket/contracts/pharmacy";
import type { IReservationRepository } from "../../ports/repositories.ts";
import type { IClock, ISseBroker } from "../../ports/runtime-ports.ts";
import type { ITransactionManager } from "../../ports/transaction-manager.ts";
import { OccVersionConflictError, ReservationExpiredError, ResourceNotFoundError, TransactionConflictExhaustedError, ValidationError } from "../../../domain/errors/domain-error.ts";
import type { IdempotencyLeaseCoordinator } from "../civicrx/idempotency-lease-coordinator.ts";
import type { ReservationExpirySweeper } from "./reservation-expiry-sweeper.ts";

class StageConflictSignal extends Error { constructor() { super("STAGE_CONFLICT"); } }

export interface StageBoardReadyCommand {
  boardEntryId: string; idempotencyKey: string; expectedVersion: number; stagedBy: StagedByRole; now?: Date;
}

export class StageBoardReadyUseCase {
  private readonly deps: {
    txManager: ITransactionManager; reservationRepo: IReservationRepository;
    leaseCoordinator: IdempotencyLeaseCoordinator; expirySweeper: ReservationExpirySweeper;
    sseBroker: ISseBroker; clock: IClock;
  };
  constructor(deps: {
    txManager: ITransactionManager; reservationRepo: IReservationRepository;
    leaseCoordinator: IdempotencyLeaseCoordinator; expirySweeper: ReservationExpirySweeper;
    sseBroker: ISseBroker; clock: IClock;
  }) { this.deps = deps; }

  async stageReady(cmd: StageBoardReadyCommand): Promise<{ httpStatus: 200; entry: PublicBoardEntryDto; replayed: boolean }> {
    const { txManager, reservationRepo, leaseCoordinator, expirySweeper, sseBroker, clock } = this.deps;
    if (!UuidV4Schema.safeParse(cmd.boardEntryId).success) throw new ValidationError("boardEntryId must be a valid UUID v4");
    const parsed = StageBoardReadyRequestSchema.parse({ expectedVersion: cmd.expectedVersion });
    const now = cmd.now ?? clock.now();
    const lease = await leaseCoordinator.acquireLease({
      endpointScope: "PATCH:/api/pharmacy/board/stage-ready", clientKey: cmd.idempotencyKey, method: "PATCH",
      canonicalPath: `/api/pharmacy/board/${cmd.boardEntryId}/stage-ready`, ifMatchVersion: parsed.expectedVersion, body: parsed, now,
    });
    if (lease.kind === "REPLAY") return { httpStatus: 200, entry: lease.responseBody as unknown as PublicBoardEntryDto, replayed: true };
    try {
      const agg = await reservationRepo.findByBoardEntryId(cmd.boardEntryId);
      if (!agg) throw new ResourceNotFoundError("Board entry not found");
      if ((agg.props.status === "RESERVED" || agg.props.status === "READY_FOR_PICKUP") && now.getTime() >= agg.props.expiresAt.getTime()) {
        const exp = (await expirySweeper.expireSingleHoldLazy(cmd.boardEntryId, now)) ?? (await reservationRepo.findByBoardEntryId(cmd.boardEntryId)) ?? agg;
        throw new ReservationExpiredError("Reservation hold has expired", { currentResource: exp.toPublicBoardProjection() as unknown as Record<string, unknown> });
      }
      agg.assertStageReadyValid(parsed.expectedVersion, now);
      let updatedEntry: PublicBoardEntryDto;
      try {
        updatedEntry = await txManager.withTransaction(async (tx) => {
          const updated = await reservationRepo.stageReadyWithOcc(cmd.boardEntryId, parsed.expectedVersion, cmd.stagedBy, now, tx);
          if (!updated) throw new StageConflictSignal();
          const entry = updated.toPublicBoardProjection();
          await leaseCoordinator.completeInTx(lease, { httpStatus: 200, responseBody: entry as unknown as Record<string, unknown> }, tx);
          return entry;
        });
      } catch (txErr) {
        if (txErr instanceof StageConflictSignal || txErr instanceof TransactionConflictExhaustedError) {
          const fresh = await reservationRepo.findByBoardEntryId(cmd.boardEntryId);
          if (!fresh) throw new ResourceNotFoundError("Board entry not found");
          const cur = fresh.toPublicBoardProjection() as unknown as Record<string, unknown>;
          if (fresh.props.status === "EXPIRED" || now.getTime() >= fresh.props.expiresAt.getTime()) throw new ReservationExpiredError("Reservation hold has expired", { currentResource: cur });
          throw new OccVersionConflictError("Board entry version conflict", { currentResource: cur });
        }
        throw txErr;
      }
      sseBroker.publish("reservation.updated", { entry: updatedEntry });
      return { httpStatus: 200, entry: updatedEntry, replayed: false };
    } catch (err) { await leaseCoordinator.releaseLeaseOnFailure(lease); throw err; }
  }
}
