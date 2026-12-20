import type { NextFunction, Request, RequestHandler, Response } from "express";
import { PharmacistAuthMissingError, PharmacistTokenInvalidError, UnexpectedAuthHeaderError } from "../../domain/errors/domain-error.ts";
import type { ContextualRequest } from "./correlation-id.middleware.ts";
import { constantTimeStringEqual } from "./edge-proxy-ip-resolver.ts";

export class AuthHeaderGate {
  private readonly pharmacistToken: string;

  constructor(pharmacistToken: string) {
    this.pharmacistToken = pharmacistToken;
  }

  rejectUnexpectedAuthOnLlm(): RequestHandler {
    return (req: Request, _res: Response, next: NextFunction): void => {
      if (req.header("authorization") !== undefined) {
        next(new UnexpectedAuthHeaderError());
        return;
      }
      next();
    };
  }

  extractOptionalPharmacistVerification(): RequestHandler {
    return (req: Request, _res: Response, next: NextFunction): void => {
      const tokenHeader = req.header("x-pharmacist-token");
      const mode = req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>).verificationMode : undefined;
      const creq = req as ContextualRequest;
      if (tokenHeader !== undefined) {
        if (!tokenHeader || !constantTimeStringEqual(tokenHeader, this.pharmacistToken)) {
          next(new PharmacistTokenInvalidError());
          return;
        }
        if (creq.ctx) creq.ctx.operatorVerified = true;
        next();
        return;
      }
      if (mode === "PHARMACIST_OVERRIDE") {
        next(new PharmacistAuthMissingError());
        return;
      }
      if (creq.ctx) creq.ctx.operatorVerified = false;
      next();
    };
  }
}
