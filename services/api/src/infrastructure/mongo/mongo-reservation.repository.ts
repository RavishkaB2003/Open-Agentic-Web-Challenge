import type { HoldStatus, PublicBoardEntryDto, StagedByRole } from "@carebasket/contracts/pharmacy";
import type { Collection, Db, Document } from "mongodb";
import type { IReservationRepository } from "../../application/ports/repositories.ts";
import type { TxContext } from "../../application/ports/transaction-manager.ts";
import { PickupReservationAggregate, type HoldLineItem, type IpLockoutEntry } from "../../domain/entities/pickup-reservation-aggregate.ts";
import type { PinAttemptOutcome } from "../../domain/policies/pin-verification-policy.ts";
import { ClaimCode } from "../../domain/value-objects/claim-code.ts";
import { MoneyCents } from "../../domain/value-objects/money-cents.ts";
import { PICKUP_RESERVATIONS_COLLECTION } from "../../persistence/validators/index.ts";
import { unwrapMongoSession } from "./mongo-session-tx-manager.ts";
import { runPinLockoutPipeline } from "./pin-lockout-pipeline.ts";

interface ReservationDoc extends Document {
  reservationCode: string; boardEntryId: string; maskedCode: string; clientAttemptId: string; requestHash: string;
  pharmacyId: string; status: HoldStatus; stagedBy: StagedByRole | null; counterInitials: string | null;
  lineItems: Array<{ rxcui: string; displayName: string; quantity: 30 | 60 | 90; lockedUnitNadacCents: number; lockedDispensingFeeCents: number; lockedLineTotalCents: number }>;
  lockedTotalCents: number; pinSalt: string; pinScryptHash: string; globalFailedPinAttempts: number;
  pinGlobalLockedUntil: Date | null; pinLockoutsByIp: IpLockoutEntry[];
  version: number; createdAt: Date; updatedAt: Date; expiresAt: Date; purgeAt: Date; schemaVersion: number;
}

function toDomain(doc: ReservationDoc): PickupReservationAggregate {
  const lineItems: HoldLineItem[] = doc.lineItems.map((i) => ({
    rxcui: i.rxcui, displayName: i.displayName, quantity: i.quantity,
    lockedUnitNadacCents: MoneyCents.of(i.lockedUnitNadacCents), lockedDispensingFeeCents: MoneyCents.of(i.lockedDispensingFeeCents), lockedLineTotalCents: MoneyCents.of(i.lockedLineTotalCents),
  }));
  return new PickupReservationAggregate({
    boardEntryId: doc.boardEntryId, claimCode: ClaimCode.parse(doc.reservationCode), idempotencyKey: doc.clientAttemptId, requestHash: doc.requestHash,
    pharmacyId: doc.pharmacyId, status: doc.status, stagedBy: doc.stagedBy, version: doc.version, counterInitials: doc.counterInitials,
    pinHashHex: doc.pinScryptHash, pinSaltHex: doc.pinSalt, pinLockoutsByIp: doc.pinLockoutsByIp, globalFailedPinCount: doc.globalFailedPinAttempts,
    pinGlobalLockedUntil: doc.pinGlobalLockedUntil, lockedTotalCents: MoneyCents.of(doc.lockedTotalCents), lineItems,
    createdAt: doc.createdAt, updatedAt: doc.updatedAt, expiresAt: doc.expiresAt, purgeAt: doc.purgeAt,
  });
}

export class MongoReservationRepository implements IReservationRepository {
  private readonly col: Collection<ReservationDoc>;
  constructor(db: Db) { this.col = db.collection<ReservationDoc>(PICKUP_RESERVATIONS_COLLECTION); }

  async insert(agg: PickupReservationAggregate, tx: TxContext): Promise<void> {
    const p = agg.props;
    await this.col.insertOne({
      reservationCode: p.claimCode.fullCode, boardEntryId: p.boardEntryId, maskedCode: p.claimCode.maskedCode, clientAttemptId: p.idempotencyKey,
      requestHash: p.requestHash, pharmacyId: p.pharmacyId, status: p.status, stagedBy: p.stagedBy, counterInitials: p.counterInitials,
      lineItems: p.lineItems.map((i) => ({ rxcui: i.rxcui, displayName: i.displayName, quantity: i.quantity, lockedUnitNadacCents: i.lockedUnitNadacCents.cents, lockedDispensingFeeCents: i.lockedDispensingFeeCents.cents, lockedLineTotalCents: i.lockedLineTotalCents.cents })),
      lockedTotalCents: p.lockedTotalCents.cents, pinSalt: p.pinSaltHex, pinScryptHash: p.pinHashHex, globalFailedPinAttempts: p.globalFailedPinCount,
      pinGlobalLockedUntil: p.pinGlobalLockedUntil, pinLockoutsByIp: [...p.pinLockoutsByIp], version: p.version,
      createdAt: p.createdAt, updatedAt: p.updatedAt, expiresAt: p.expiresAt, purgeAt: p.purgeAt, schemaVersion: 1,
    }, { session: unwrapMongoSession(tx) });
  }

  async findPublicBoard(pharmacyId: string, limit = 50): Promise<PublicBoardEntryDto[]> {
    const docs = await this.col.find(
      { pharmacyId, status: { $in: ["RESERVED", "READY_FOR_PICKUP"] } },
      { projection: { _id: 0, boardEntryId: 1, maskedCode: 1, status: 1, stagedBy: 1, counterInitials: 1, lockedTotalCents: 1, version: 1, createdAt: 1, expiresAt: 1, "lineItems.rxcui": 1 } },
    ).sort({ createdAt: -1 }).limit(limit).toArray();
    return docs.map((d) => ({
      boardEntryId: d.boardEntryId, maskedCode: d.maskedCode, status: d.status, stagedBy: d.stagedBy,
      counterInitials: d.counterInitials, itemCount: d.lineItems.length, lockedTotalCents: d.lockedTotalCents,
      version: d.version, createdAt: d.createdAt.toISOString(), expiresAt: d.expiresAt.toISOString(),
    }));
  }

  async findByFullCode(fullCode: string): Promise<PickupReservationAggregate | null> { const d = await this.col.findOne({ reservationCode: fullCode }); return d ? toDomain(d) : null; }
  async findByBoardEntryId(boardEntryId: string): Promise<PickupReservationAggregate | null> { const d = await this.col.findOne({ boardEntryId }); return d ? toDomain(d) : null; }
  async findByIdempotencyKey(idempotencyKey: string): Promise<PickupReservationAggregate | null> { const d = await this.col.findOne({ clientAttemptId: idempotencyKey }); return d ? toDomain(d) : null; }

  async findExpiredIds(now: Date, limit: number): Promise<string[]> {
    const docs = await this.col.find({ status: { $in: ["RESERVED", "READY_FOR_PICKUP"] }, expiresAt: { $lte: now } }, { projection: { _id: 0, boardEntryId: 1 } }).sort({ expiresAt: 1 }).limit(limit).toArray();
    return docs.map((d) => d.boardEntryId);
  }

  async markExpiredCas(boardEntryId: string, now: Date, tx: TxContext): Promise<PickupReservationAggregate | null> {
    const d = await this.col.findOneAndUpdate({ boardEntryId, status: { $in: ["RESERVED", "READY_FOR_PICKUP"] }, expiresAt: { $lte: now } }, { $set: { status: "EXPIRED", updatedAt: now }, $inc: { version: 1 } }, { session: unwrapMongoSession(tx), returnDocument: "after" });
    return d ? toDomain(d) : null;
  }

  async stageReadyWithOcc(boardEntryId: string, expectedVersion: number, stagedBy: StagedByRole, now: Date, tx: TxContext): Promise<PickupReservationAggregate | null> {
    const d = await this.col.findOneAndUpdate({ boardEntryId, status: "RESERVED", version: expectedVersion, expiresAt: { $gt: now } }, { $set: { status: "READY_FOR_PICKUP", stagedBy, updatedAt: now }, $inc: { version: 1 } }, { session: unwrapMongoSession(tx), returnDocument: "after" });
    return d ? toDomain(d) : null;
  }

  async updateStatusWithOcc(fullCode: string, expectedVersion: number, nextStatus: HoldStatus, stagedBy: StagedByRole | null, now: Date, tx: TxContext): Promise<PickupReservationAggregate | null> {
    const setFields: Document = { status: nextStatus, updatedAt: now, ...(stagedBy !== null ? { stagedBy } : {}) };
    const d = await this.col.findOneAndUpdate({ reservationCode: fullCode, version: expectedVersion, status: { $in: ["RESERVED", "READY_FOR_PICKUP"] }, expiresAt: { $gt: now } }, { $set: setFields, $inc: { version: 1 } }, { session: unwrapMongoSession(tx), returnDocument: "after" });
    return d ? toDomain(d) : null;
  }

  async recordFailedPinAttemptNonTx(fullCode: string, callerIpHmac: string, attemptedAt: Date): Promise<PinAttemptOutcome | null> {
    return runPinLockoutPipeline(this.col as unknown as Collection<Document>, fullCode, callerIpHmac, attemptedAt);
  }

  async resetPinLockoutNonTx(fullCode: string, now: Date): Promise<void> {
    await this.col.updateOne({ reservationCode: fullCode }, { $set: { globalFailedPinAttempts: 0, pinGlobalLockedUntil: null, pinLockoutsByIp: [], updatedAt: now } });
  }
}
