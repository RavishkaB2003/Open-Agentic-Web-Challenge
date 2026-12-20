import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { UuidV4Schema } from "@carebasket/contracts/common";

export interface CareBasketRequestContext {
  correlationId: string;
  callerIpHmac?: string;
  operatorVerified?: boolean;
  startedAtMs: number;
}

export type ContextualRequest = Request & { ctx?: CareBasketRequestContext };

export function correlationIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header("x-correlation-id");
  const correlationId = incoming && UuidV4Schema.safeParse(incoming).success ? incoming : randomUUID();
  (req as ContextualRequest).ctx = { correlationId, startedAtMs: Date.now() };
  res.setHeader("X-Correlation-Id", correlationId);
  next();
}
