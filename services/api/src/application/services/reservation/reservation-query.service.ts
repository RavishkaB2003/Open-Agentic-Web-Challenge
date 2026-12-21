import { UuidV4Schema } from "@carebasket/contracts/common";
import type { IdempotencyLookupResponse, PublicBoardEntryDto, ReservationReceiptDto } from "@carebasket/contracts/pharmacy";
import type { IIdempotencyRepository, IReservationRepository } from "../../ports/repositories.ts";
import type { IClock } from "../../ports/runtime-ports.ts";
import { ResourceNotFoundError, ValidationError } from "../../../domain/errors/domain-error.ts";
import { ClaimCode } from "../../../domain/value-objects/claim-code.ts";
import { DEFAULT_PHARMACY_ID } from "../civicrx/pharmacy-inventory.service.ts";

export class ReservationQueryService {
  private readonly reservationRepo: IReservationRepository;
  private readonly idempotencyRepo: IIdempotencyRepository;
  private readonly clock: IClock;
  private readonly pharmacyId: string;

  constructor(deps: { reservationRepo: IReservationRepository; idempotencyRepo: IIdempotencyRepository; clock: IClock; pharmacyId?: string }) {
    this.reservationRepo = deps.reservationRepo;
    this.idempotencyRepo = deps.idempotencyRepo;
    this.clock = deps.clock;
    this.pharmacyId = deps.pharmacyId ?? DEFAULT_PHARMACY_ID;
  }

  listPublicBoard(limit = 50): Promise<PublicBoardEntryDto[]> {
    return this.reservationRepo.findPublicBoard(this.pharmacyId, limit);
  }

  async lookupByFullCode(rawCode: string): Promise<ReservationReceiptDto> {
    const code = ClaimCode.parse(rawCode);
    const agg = await this.reservationRepo.findByFullCode(code.fullCode);
    if (!agg) throw new ResourceNotFoundError(`Reservation "${code.maskedCode}" not found`);
    return agg.toReceiptDto();
  }

  async lookupByIdempotency(rawClientAttemptId: string, now = this.clock.now()): Promise<{ httpStatus: 200 | 202; body: IdempotencyLookupResponse }> {
    if (!UuidV4Schema.safeParse(rawClientAttemptId).success) {
      throw new ValidationError("clientAttemptId must be a valid UUID v4");
    }
    const existing = await this.reservationRepo.findByIdempotencyKey(rawClientAttemptId);
    if (existing) return { httpStatus: 200, body: { found: true, receipt: existing.toReceiptDto() } };

    const record = await this.idempotencyRepo.findByScopedKey(`POST:/api/pharmacy/reservations:${rawClientAttemptId}`);
    if (record?.state === "COMPLETED" && record.responseBody) {
      return { httpStatus: 200, body: { found: true, receipt: record.responseBody as unknown as ReservationReceiptDto } };
    }
    if (record?.state === "IN_FLIGHT" && record.leaseExpiresAt.getTime() > now.getTime()) {
      return { httpStatus: 202, body: { pending: true, retryAfterSeconds: 2 } };
    }
    return { httpStatus: 200, body: { found: false, pending: false } };
  }
}
