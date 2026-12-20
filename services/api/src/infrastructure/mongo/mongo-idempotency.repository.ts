import type { Collection, Db, Document } from "mongodb";
import type { EndpointScope, IdempotencyRecordSnapshot, IIdempotencyRepository, LeaseAcquireResult } from "../../application/ports/repositories.ts";
import type { TxContext } from "../../application/ports/transaction-manager.ts";
import { IdempotencyInFlightError, IdempotencyPayloadMismatchError } from "../../domain/errors/domain-error.ts";
import { IDEMPOTENCY_RECORDS_COLLECTION } from "../../persistence/validators/index.ts";
import { unwrapMongoSession } from "./mongo-session-tx-manager.ts";

interface IdempotencyDoc extends Document {
  scopedKey: string; endpointScope: EndpointScope; clientKey: string; requestHash: string;
  state: "IN_FLIGHT" | "COMPLETED"; leaseToken: string; leaseExpiresAt: Date;
  httpStatus: 200 | 201 | null; responseHeaders: Record<string, string> | null; responseBody: Record<string, unknown> | null;
  createdAt: Date; expiresAt: Date; schemaVersion: number;
}

export class MongoIdempotencyRepository implements IIdempotencyRepository {
  private readonly col: Collection<IdempotencyDoc>;
  constructor(db: Db) { this.col = db.collection<IdempotencyDoc>(IDEMPOTENCY_RECORDS_COLLECTION); }

  async findByScopedKey(scopedKey: string): Promise<IdempotencyRecordSnapshot | null> {
    const d = await this.col.findOne({ scopedKey });
    if (!d) return null;
    return {
      scopedKey: d.scopedKey, endpointScope: d.endpointScope, clientKey: d.clientKey, requestHash: d.requestHash,
      state: d.state, leaseToken: d.leaseToken, leaseExpiresAt: d.leaseExpiresAt,
      httpStatus: d.httpStatus, responseHeaders: d.responseHeaders, responseBody: d.responseBody,
    };
  }

  async acquireOrReplayLease(input: { endpointScope: EndpointScope; clientKey: string; requestHash: string; leaseToken: string; now: Date; leaseTtlMs?: number }): Promise<LeaseAcquireResult> {
    const scopedKey = `${input.endpointScope}:${input.clientKey}`;
    const leaseExpiresAt = new Date(input.now.getTime() + (input.leaseTtlMs ?? 15_000));
    const tryTakeover = () => this.col.findOneAndUpdate(
      { scopedKey, state: "IN_FLIGHT", leaseExpiresAt: { $lte: input.now }, requestHash: input.requestHash },
      { $set: { leaseToken: input.leaseToken, leaseExpiresAt } },
      { returnDocument: "after" },
    );
    if (await tryTakeover()) return { kind: "ACQUIRED", scopedKey, leaseToken: input.leaseToken };
    try {
      await this.col.insertOne({
        scopedKey, endpointScope: input.endpointScope, clientKey: input.clientKey, requestHash: input.requestHash,
        state: "IN_FLIGHT", leaseToken: input.leaseToken, leaseExpiresAt,
        httpStatus: null, responseHeaders: null, responseBody: null,
        createdAt: input.now, expiresAt: new Date(input.now.getTime() + 86_400_000), schemaVersion: 1,
      });
      return { kind: "ACQUIRED", scopedKey, leaseToken: input.leaseToken };
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      const existing = await this.col.findOne({ scopedKey });
      if (!existing) throw new IdempotencyInFlightError();
      if (existing.requestHash !== input.requestHash) throw new IdempotencyPayloadMismatchError();
      if (existing.state === "COMPLETED" && existing.httpStatus !== null && existing.responseBody !== null) {
        return { kind: "REPLAY", httpStatus: existing.httpStatus, responseHeaders: existing.responseHeaders ?? {}, responseBody: existing.responseBody };
      }
      if (existing.state === "IN_FLIGHT" && existing.leaseExpiresAt.getTime() > input.now.getTime()) throw new IdempotencyInFlightError();
      if (await tryTakeover()) return { kind: "ACQUIRED", scopedKey, leaseToken: input.leaseToken };
      throw new IdempotencyInFlightError();
    }
  }

  async completeInTx(input: { scopedKey: string; leaseToken: string; httpStatus: 200 | 201; responseHeaders: Record<string, string>; responseBody: Record<string, unknown> }, tx: TxContext): Promise<boolean> {
    const res = await this.col.updateOne(
      { scopedKey: input.scopedKey, state: "IN_FLIGHT", leaseToken: input.leaseToken },
      { $set: { state: "COMPLETED", httpStatus: input.httpStatus, responseHeaders: input.responseHeaders, responseBody: input.responseBody } },
      { session: unwrapMongoSession(tx) },
    );
    return res.modifiedCount === 1;
  }

  async releaseLeaseOnFailure(scopedKey: string, leaseToken: string): Promise<void> {
    await this.col.deleteOne({ scopedKey, state: "IN_FLIGHT", leaseToken });
  }
}
