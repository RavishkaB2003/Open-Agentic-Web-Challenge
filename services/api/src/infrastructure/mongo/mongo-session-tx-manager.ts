import { randomInt } from "node:crypto";
import { ReadPreference, type ClientSession, type MongoClient, type TransactionOptions } from "mongodb";
import type { IClock } from "../../application/ports/runtime-ports.ts";
import type { ITransactionManager, TxContext } from "../../application/ports/transaction-manager.ts";
import { DomainError, TransactionConflictExhaustedError } from "../../domain/errors/domain-error.ts";

export const CANONICAL_TX_OPTIONS: TransactionOptions = {
  readConcern: { level: "snapshot" },
  writeConcern: { w: "majority", j: true, wtimeoutMS: 5_000 },
  readPreference: ReadPreference.primary,
  maxCommitTimeMS: 5_000,
};

const SESSION_SYM = Symbol("mongoClientSession");

export class MongoTxContext implements TxContext {
  readonly __opaqueTxContext = true as const;
  readonly [SESSION_SYM]: ClientSession;
  constructor(session: ClientSession) { this[SESSION_SYM] = session; }
}

export function unwrapMongoSession(tx: TxContext | undefined): ClientSession | undefined {
  if (!tx) return undefined;
  if (!(tx instanceof MongoTxContext)) throw new Error("INVALID_TX_CONTEXT");
  return tx[SESSION_SYM];
}

function hasLabel(err: unknown, label: string): boolean {
  const e = err as { hasErrorLabel?: (l: string) => boolean; errorLabels?: string[] } | null;
  if (typeof e?.hasErrorLabel === "function") return e.hasErrorLabel(label);
  return Array.isArray(e?.errorLabels) && e.errorLabels.includes(label);
}

function isTransientConflict(err: unknown): boolean {
  const code = (err as { code?: number } | null)?.code;
  return code === 112 || hasLabel(err, "TransientTransactionError");
}

export class MongoSessionTransactionManager implements ITransactionManager {
  private readonly client: MongoClient;
  private readonly clock: IClock;
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(client: MongoClient, clock: IClock = { now: () => new Date(), nowMs: () => Date.now() }, sleepFn?: (ms: number) => Promise<void>) {
    this.client = client;
    this.clock = clock;
    this.sleepFn = sleepFn ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  async withTransaction<T>(work: (tx: TxContext) => Promise<T>, maxConflictRetries = 2): Promise<T> {
    const deadlineMs = this.clock.nowMs() + 3_000;
    const session = this.client.startSession();
    try {
      for (let attempt = 0; attempt <= maxConflictRetries; attempt += 1) {
        session.startTransaction(CANONICAL_TX_OPTIONS);
        try {
          const result = await work(new MongoTxContext(session));
          const maxCommitRetries = 5;
          for (let commitAttempt = 0; commitAttempt <= maxCommitRetries; commitAttempt += 1) {
            try {
              await session.commitTransaction();
              return result;
            } catch (commitErr) {
              if (hasLabel(commitErr, "UnknownTransactionCommitResult") && commitAttempt < maxCommitRetries && this.clock.nowMs() < deadlineMs) {
                await this.sleepFn(15 + randomInt(0, 31));
                continue;
              }
              throw commitErr;
            }
          }
        } catch (err) {
          if (session.inTransaction()) await session.abortTransaction().catch(() => undefined);
          if (err instanceof DomainError) throw err;
          if (isTransientConflict(err)) {
            if (attempt < maxConflictRetries && this.clock.nowMs() < deadlineMs) {
              await this.sleepFn(15 + randomInt(0, 31));
              continue;
            }
            throw new TransactionConflictExhaustedError("Write conflict retries exhausted", err);
          }
          throw err;
        }
      }
      throw new TransactionConflictExhaustedError("Write conflict retries exhausted");
    } finally {
      await session.endSession();
    }
  }
}
