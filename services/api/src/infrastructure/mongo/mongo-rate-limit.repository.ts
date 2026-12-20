import type { Collection, Db, Document } from "mongodb";
import type { DailyRateLimitUsage, IRateLimitRepository } from "../../application/ports/repositories.ts";
import { RATE_LIMIT_BUCKETS_COLLECTION } from "../../persistence/validators/index.ts";
import { assertSafeInt, assertSafeString } from "./mongo-query-guards.ts";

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
    const safeKey = assertSafeString(bucketKey, "bucketKey");
    const doc = await this.col.findOneAndUpdate(
      { bucketKey: { $eq: safeKey } },
      { $inc: { requestCount: 1 }, $setOnInsert: { bucketKey: safeKey, windowStart, tokenCount: 0, expiresAt, schemaVersion: 1 } },
      { upsert: true, returnDocument: "after" },
    );
    return toUsage(doc!);
  }

  async incrementLlmDailyTokens(bucketKey: string, tokenDelta: number, windowStart: Date, expiresAt: Date): Promise<DailyRateLimitUsage> {
    const safeKey = assertSafeString(bucketKey, "bucketKey");
    const safeDelta = assertSafeInt(tokenDelta, "tokenDelta", 0);
    const doc = await this.col.findOneAndUpdate(
      { bucketKey: { $eq: safeKey } },
      { $inc: { tokenCount: safeDelta }, $setOnInsert: { bucketKey: safeKey, windowStart, requestCount: 0, expiresAt, schemaVersion: 1 } },
      { upsert: true, returnDocument: "after" },
    );
    return toUsage(doc!);
  }

  async getDailyUsage(bucketKey: string): Promise<DailyRateLimitUsage | null> {
    const doc = await this.col.findOne({ bucketKey: { $eq: assertSafeString(bucketKey, "bucketKey") } });
    return doc ? toUsage(doc) : null;
  }
}
