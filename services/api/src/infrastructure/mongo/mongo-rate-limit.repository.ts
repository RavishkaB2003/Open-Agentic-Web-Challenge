import type { Collection, Db, Document } from "mongodb";
import type { DailyRateLimitUsage, IRateLimitRepository } from "../../application/ports/repositories.ts";
import { ValidationError } from "../../domain/errors/domain-error.ts";
import { RATE_LIMIT_BUCKETS_COLLECTION } from "../../persistence/validators/index.ts";

interface RateLimitDoc extends Document {
  bucketKey: string;
  windowStart: Date;
  requestCount: number;
  tokenCount: number;
  expiresAt: Date;
  schemaVersion: number;
}

function toUsage(doc: RateLimitDoc): DailyRateLimitUsage {
  return {
    bucketKey: doc.bucketKey,
    requestCount: doc.requestCount,
    tokenCount: doc.tokenCount,
    windowResetAt: new Date(doc.windowStart.getTime() + 86_400_000),
  };
}

export class MongoRateLimitRepository implements IRateLimitRepository {
  private readonly col: Collection<RateLimitDoc>;
  constructor(db: Db) { this.col = db.collection<RateLimitDoc>(RATE_LIMIT_BUCKETS_COLLECTION); }

  async incrementDailyQuota(bucketKey: string, windowStart: Date, expiresAt: Date): Promise<DailyRateLimitUsage> {
    const doc = await this.col.findOneAndUpdate(
      { bucketKey },
      { $inc: { requestCount: 1 }, $setOnInsert: { bucketKey, windowStart, tokenCount: 0, expiresAt, schemaVersion: 1 } },
      { upsert: true, returnDocument: "after" },
    );
    return toUsage(doc!);
  }

  async incrementLlmDailyTokens(bucketKey: string, tokenDelta: number, windowStart: Date, expiresAt: Date): Promise<DailyRateLimitUsage> {
    if (!Number.isSafeInteger(tokenDelta) || tokenDelta < 0) {
      throw new ValidationError("tokenDelta must be a non-negative integer");
    }
    const doc = await this.col.findOneAndUpdate(
      { bucketKey },
      { $inc: { tokenCount: tokenDelta }, $setOnInsert: { bucketKey, windowStart, requestCount: 0, expiresAt, schemaVersion: 1 } },
      { upsert: true, returnDocument: "after" },
    );
    return toUsage(doc!);
  }

  async getDailyUsage(bucketKey: string): Promise<DailyRateLimitUsage | null> {
    const doc = await this.col.findOne({ bucketKey });
    return doc ? toUsage(doc) : null;
  }
}
