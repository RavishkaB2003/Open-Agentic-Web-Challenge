import type { NextFunction, Request, RequestHandler, Response } from "express";
import { OriginDeniedError } from "../../domain/errors/domain-error.ts";

export type CorsPolicyName = "WILDCARD" | "OWNED_ORIGINS" | "CAREBASKET_AND_GREENLEAF" | "GREENLEAF_ONLY";

export class GlobalCorsMiddleware {
  private readonly ownedOrigins: Set<string>;
  private readonly carebasketAndGreenleaf: Set<string>;
  private readonly greenleafOnly: Set<string>;

  constructor(opts: { carebasketOrigin: string; civicrxOrigin: string; greenleafOrigin: string }) {
    const cb = new URL(opts.carebasketOrigin).origin;
    const cx = new URL(opts.civicrxOrigin).origin;
    const gl = new URL(opts.greenleafOrigin).origin;
    this.ownedOrigins = new Set([cb, cx, gl]);
    this.carebasketAndGreenleaf = new Set([cb, gl]);
    this.greenleafOnly = new Set([gl]);
  }

  forPolicy(policy: CorsPolicyName): RequestHandler {
    return (req: Request, res: Response, next: NextFunction): void => {
      const origin = req.header("origin");
      res.setHeader("Access-Control-Expose-Headers", "X-Correlation-Id, Retry-After");
      if (policy === "WILDCARD") {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Session-Id, X-Correlation-Id");
        if (req.method === "OPTIONS") { res.status(204).end(); return; }
        next(); return;
      }
      res.setHeader("Vary", "Origin");
      const allowSet = policy === "OWNED_ORIGINS" ? this.ownedOrigins : policy === "CAREBASKET_AND_GREENLEAF" ? this.carebasketAndGreenleaf : this.greenleafOnly;
      const missingRequiredOrigin = policy === "OWNED_ORIGINS" && !origin;
      if (missingRequiredOrigin || (origin && !allowSet.has(origin))) { next(new OriginDeniedError()); return; }
      if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
      const allowHeaders = policy === "OWNED_ORIGINS"
        ? "Content-Type, Authorization, X-Correlation-Id"
        : "Content-Type, X-Correlation-Id, Idempotency-Key, If-Match, X-Pharmacist-Token, Last-Event-ID";
      res.setHeader("Access-Control-Allow-Methods", policy === "OWNED_ORIGINS" ? "GET, POST, OPTIONS" : "GET, POST, PATCH, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", allowHeaders);
      if (req.method === "OPTIONS") { res.status(204).end(); return; }
      next();
    };
  }
}
