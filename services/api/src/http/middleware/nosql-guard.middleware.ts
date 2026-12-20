import type { NextFunction, Request, Response } from "express";
import { findUnsafeObjectKey } from "@carebasket/contracts/common";
import { ValidationError } from "../../domain/errors/domain-error.ts";

export function noSqlGuardMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.method === "GET" && req.path === "/api/pharmacy/events") { next(); return; }
  for (const [label, target] of [["body", req.body], ["query", req.query], ["params", req.params]] as const) {
    if (target && typeof target === "object") {
      const unsafe = findUnsafeObjectKey(target, 16);
      if (unsafe !== null) {
        next(new ValidationError(`Unsafe key "${unsafe}" is forbidden in request ${label}`));
        return;
      }
    }
  }
  next();
}
