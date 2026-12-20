import type { RequestHandler } from "express";
import helmet from "helmet";

export function createHelmetSecurityMiddleware(): RequestHandler {
  return helmet({
    crossOriginOpenerPolicy: false,
    xFrameOptions: false,
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
    hsts: { maxAge: 31_536_000, includeSubDomains: true },
    noSniff: true,
  });
}
