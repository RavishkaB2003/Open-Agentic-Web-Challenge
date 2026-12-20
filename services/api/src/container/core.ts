import express, { type Express } from "express";
import type { Db } from "mongodb";
import type { IClock } from "../application/ports/runtime-ports.ts";
import type { EnvConfig } from "../config/env-config.ts";
import { AuthHeaderGate } from "../http/middleware/auth-header-gate.ts";
import { correlationIdMiddleware } from "../http/middleware/correlation-id.middleware.ts";
import { EdgeProxyIpResolver } from "../http/middleware/edge-proxy-ip-resolver.ts";
import { ErrorBoundaryMiddleware, type StructuredSafeLogger } from "../http/middleware/error-boundary.middleware.ts";
import { GlobalCorsMiddleware } from "../http/middleware/global-cors.middleware.ts";
import { createHelmetSecurityMiddleware } from "../http/middleware/helmet-security.middleware.ts";
import { noSqlGuardMiddleware } from "../http/middleware/nosql-guard.middleware.ts";
import { RateLimitGuard } from "../http/middleware/rate-limit.guard.ts";
import { MongoRateLimitRepository } from "../infrastructure/mongo/mongo-rate-limit.repository.ts";

export interface CoreContainerOptions {
  env: EnvConfig;
  db: Db;
  clock?: IClock;
  logger?: StructuredSafeLogger;
  llmPerMinuteCap?: number;
}

export interface CoreContainer {
  app: Express;
  clock: IClock;
  rateLimitRepo: MongoRateLimitRepository;
  ipResolver: EdgeProxyIpResolver;
  rateLimitGuard: RateLimitGuard;
  authHeaderGate: AuthHeaderGate;
  errorBoundary: ErrorBoundaryMiddleware;
  mountErrorBoundary: () => void;
}

export function createCoreContainer(opts: CoreContainerOptions): CoreContainer {
  const clock: IClock = opts.clock ?? { now: () => new Date(), nowMs: () => Date.now() };
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", opts.env.TRUST_PROXY_HOPS);

  const cors = new GlobalCorsMiddleware({
    carebasketOrigin: opts.env.CAREBASKET_ORIGIN,
    civicrxOrigin: opts.env.CIVICRX_ORIGIN,
    greenleafOrigin: opts.env.GREENLEAF_ORIGIN,
  });
  app.use(correlationIdMiddleware);
  app.use(createHelmetSecurityMiddleware());
  app.use("/api/health", cors.forPolicy("WILDCARD"));
  app.use("/api/civicrx", cors.forPolicy("WILDCARD"));
  app.use("/mcp", cors.forPolicy("WILDCARD"));
  app.use("/api/llm", cors.forPolicy("OWNED_ORIGINS"));
  const greenleafOnlyCors = cors.forPolicy("GREENLEAF_ONLY");
  const cbAndGlCors = cors.forPolicy("CAREBASKET_AND_GREENLEAF");
  app.use("/api/pharmacy/inventory", cors.forPolicy("WILDCARD"));
  app.use("/api/pharmacy/quotes", cors.forPolicy("WILDCARD"));
  app.use("/api/pharmacy/board", greenleafOnlyCors);
  app.use("/api/pharmacy/events", greenleafOnlyCors);
  app.use("/api/pharmacy/reservations", (req, res, next) => {
    if (req.path.startsWith("/by-idempotency/")) cbAndGlCors(req, res, next);
    else greenleafOnlyCors(req, res, next);
  });
  app.use(express.json({ limit: "64kb" }));
  app.use(noSqlGuardMiddleware);

  const rateLimitRepo = new MongoRateLimitRepository(opts.db);
  const ipResolver = new EdgeProxyIpResolver({ edgeProxySecret: opts.env.EDGE_PROXY_SECRET, ipHashPepper: opts.env.IP_HASH_PEPPER, clock });
  const rateLimitGuard = new RateLimitGuard({
    rateLimitRepo, clock,
    llmPerMinuteCap: opts.llmPerMinuteCap,
    llmGlobalDailyTokenCap: opts.env.DAILY_LLM_BUDGET_USD_CENTS * 10_000,
  });
  const authHeaderGate = new AuthHeaderGate(opts.env.DEMO_PHARMACIST_TOKEN);
  const errorBoundary = new ErrorBoundaryMiddleware(opts.logger);
  return {
    app, clock, rateLimitRepo, ipResolver, rateLimitGuard, authHeaderGate, errorBoundary,
    mountErrorBoundary: () => { app.use(errorBoundary.handle); },
  };
}
