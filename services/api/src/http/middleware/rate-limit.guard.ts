import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { IRateLimitRepository } from "../../application/ports/repositories.ts";
import type { IClock } from "../../application/ports/runtime-ports.ts";
import { RateLimitExceededError } from "../../domain/errors/domain-error.ts";
import type { ContextualRequest } from "./correlation-id.middleware.ts";

export interface RateLimitGuardOptions {
  rateLimitRepo: IRateLimitRepository;
  clock: IClock;
  maxMemoryKeys?: number;
  llmPerMinuteCap?: number;
  llmPerIpDailyReqCap?: number;
  llmPerIpDailyTokenCap?: number;
  llmGlobalDailyTokenCap?: number;
}

export class RateLimitGuard {
  private readonly rateLimitRepo: IRateLimitRepository;
  private readonly clock: IClock;
  private readonly maxMemoryKeys: number;
  private readonly llmPerMinuteCap: number;
  private readonly llmPerIpDailyReqCap: number;
  private readonly llmPerIpDailyTokenCap: number;
  private readonly llmGlobalDailyTokenCap: number;
  private readonly rings = new Map<string, number[]>();

  constructor(opts: RateLimitGuardOptions) {
    this.rateLimitRepo = opts.rateLimitRepo;
    this.clock = opts.clock;
    this.maxMemoryKeys = opts.maxMemoryKeys ?? 10_000;
    this.llmPerMinuteCap = opts.llmPerMinuteCap ?? 20;
    this.llmPerIpDailyReqCap = opts.llmPerIpDailyReqCap ?? 150;
    this.llmPerIpDailyTokenCap = opts.llmPerIpDailyTokenCap ?? 60_000;
    this.llmGlobalDailyTokenCap = opts.llmGlobalDailyTokenCap ?? 5_000_000;
  }

  private checkMemoryRing(key: string, maxReq: number, windowMs: number): void {
    const nowMs = this.clock.nowMs();
    const cutoff = nowMs - windowMs;
    let stamps = this.rings.get(key) ?? [];
    stamps = stamps.filter((ts) => ts > cutoff);
    if (stamps.length >= maxReq) {
      this.rings.set(key, stamps);
      const retrySec = Math.max(1, Math.ceil(((stamps[0] ?? nowMs) + windowMs - nowMs) / 1000));
      throw new RateLimitExceededError("Rate limit exceeded", retrySec);
    }
    stamps.push(nowMs);
    if (!this.rings.has(key) && this.rings.size >= this.maxMemoryKeys) {
      const oldestKey = this.rings.keys().next().value;
      if (oldestKey !== undefined) this.rings.delete(oldestKey);
    }
    this.rings.set(key, stamps);
  }

  limitRoute(tier: string, maxReq: number, windowMs: number): RequestHandler {
    return (req: Request, _res: Response, next: NextFunction): void => {
      const ipHmac = (req as ContextualRequest).ctx?.callerIpHmac ?? "anonymous";
      try {
        this.checkMemoryRing(`${tier}:${ipHmac}`, maxReq, windowMs);
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  limitLlmGateway(): RequestHandler {
    return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
      try {
        const ipHmac = (req as ContextualRequest).ctx?.callerIpHmac ?? "0".repeat(64);
        this.checkMemoryRing(`llm_min:${ipHmac}`, this.llmPerMinuteCap, 60_000);
        const now = this.clock.now();
        const utcDay = now.toISOString().slice(0, 10);
        const windowStart = new Date(`${utcDay}T00:00:00.000Z`);
        const expiresAt = new Date(windowStart.getTime() + 48 * 3_600_000);
        const globalUsage = await this.rateLimitRepo.getDailyUsage(`llm:global:${utcDay}`);
        if (globalUsage && globalUsage.tokenCount >= this.llmGlobalDailyTokenCap) {
          throw new RateLimitExceededError("Daily shared AI budget reached; please configure your own key or retry tomorrow.", 3600);
        }
        const ipUsage = await this.rateLimitRepo.incrementDailyQuota(`rl:llm_day:${utcDay}:${ipHmac}`, windowStart, expiresAt);
        if (ipUsage.requestCount > this.llmPerIpDailyReqCap || ipUsage.tokenCount >= this.llmPerIpDailyTokenCap) {
          throw new RateLimitExceededError("Daily AI request limit reached for your network; retry tomorrow.", 3600);
        }
        next();
      } catch (err) {
        next(err);
      }
    };
  }
}
