import type { HoldStatus, PublicBoardEntryDto, ReservationReceiptDto, StagedByRole } from "@carebasket/contracts/pharmacy";
import { OccVersionConflictError, ReservationExpiredError } from "../errors/domain-error.ts";
import type { ClaimCode } from "../value-objects/claim-code.ts";
import type { MoneyCents } from "../value-objects/money-cents.ts";
import { DISPENSING_FEE_CENTS } from "./pharmacy-inventory-stock.ts";

export interface HoldLineItem {
  rxcui: string;
  displayName: string;
  quantity: 30 | 60 | 90;
  lockedUnitNadacCents: MoneyCents;
  lockedDispensingFeeCents: MoneyCents;
  lockedLineTotalCents: MoneyCents;
}
export interface IpLockoutEntry { callerIpHmac: string; failedAttempts: number; windowStartedAt: Date; lockedUntil: Date | null; }
export interface PickupReservationProps {
  boardEntryId: string; claimCode: ClaimCode; idempotencyKey: string; requestHash: string;
  pharmacyId: string; status: HoldStatus; stagedBy: StagedByRole | null; version: number;
  counterInitials: string | null; pinHashHex: string; pinSaltHex: string;
  pinLockoutsByIp: ReadonlyArray<IpLockoutEntry>; globalFailedPinCount: number;
  pinGlobalLockedUntil: Date | null; lockedTotalCents: MoneyCents;
  lineItems: ReadonlyArray<HoldLineItem>; createdAt: Date; updatedAt: Date; expiresAt: Date; purgeAt: Date;
}

const NON_EXPIRY_TERMINALS = new Set<HoldStatus>(["COMPLETED", "CANCELLED"]);

export class PickupReservationAggregate {
  readonly props: PickupReservationProps;
  constructor(props: PickupReservationProps) { this.props = props; }

  totalUnits(): number { return this.props.lineItems.reduce((sum, i) => sum + i.quantity, 0); }

  toPublicBoardProjection(): PublicBoardEntryDto {
    const p = this.props;
    return {
      boardEntryId: p.boardEntryId, maskedCode: p.claimCode.maskedCode, status: p.status,
      stagedBy: p.stagedBy, counterInitials: p.counterInitials, itemCount: p.lineItems.length,
      lockedTotalCents: p.lockedTotalCents.cents, version: p.version,
      createdAt: p.createdAt.toISOString(), expiresAt: p.expiresAt.toISOString(),
    };
  }

  toReceiptDto(): ReservationReceiptDto {
    const p = this.props;
    return {
      reservationCode: p.claimCode.fullCode, maskedCode: p.claimCode.maskedCode,
      boardEntryId: p.boardEntryId, clientAttemptId: p.idempotencyKey, pharmacyId: p.pharmacyId,
      status: p.status, counterInitials: p.counterInitials,
      lineItems: p.lineItems.map((i) => ({
        rxcui: i.rxcui, displayName: i.displayName, quantity: i.quantity,
        unitNadacCents: i.lockedUnitNadacCents.cents, dispensingFeeCents: DISPENSING_FEE_CENTS,
        lineTotalCents: i.lockedLineTotalCents.cents,
      })),
      lockedTotalCents: p.lockedTotalCents.cents, version: p.version,
      createdAt: p.createdAt.toISOString(), expiresAt: p.expiresAt.toISOString(),
    };
  }

  assertStageReadyValid(expectedVersion: number, now: Date): void {
    const currentResource = this.toPublicBoardProjection() as unknown as Record<string, unknown>;
    if (NON_EXPIRY_TERMINALS.has(this.props.status)) {
      throw new OccVersionConflictError("Hold is already in a terminal state", { currentResource });
    }
    if (this.props.status === "EXPIRED" || now.getTime() >= this.props.expiresAt.getTime()) {
      throw new ReservationExpiredError("Reservation hold has expired", { currentResource });
    }
    if (this.props.status !== "RESERVED" || this.props.version !== expectedVersion) {
      throw new OccVersionConflictError("Hold cannot be staged ready at this version/status", { currentResource });
    }
  }

  assertTransitionAllowed(targetStatus: HoldStatus, expectedVersion: number, now: Date): void {
    const currentResource = this.toPublicBoardProjection() as unknown as Record<string, unknown>;
    if (NON_EXPIRY_TERMINALS.has(this.props.status)) {
      throw new OccVersionConflictError("Hold is already in a terminal state", { currentResource });
    }
    if (this.props.status === "EXPIRED" || now.getTime() >= this.props.expiresAt.getTime()) {
      throw new ReservationExpiredError("Reservation hold has expired", { currentResource });
    }
    const validTarget = this.props.status === "RESERVED"
      ? (targetStatus === "READY_FOR_PICKUP" || targetStatus === "COMPLETED" || targetStatus === "CANCELLED")
      : (this.props.status === "READY_FOR_PICKUP" && (targetStatus === "COMPLETED" || targetStatus === "CANCELLED"));
    if (!validTarget || this.props.version !== expectedVersion) {
      throw new OccVersionConflictError("Hold status transition conflicts with current state", { currentResource });
    }
  }
}
