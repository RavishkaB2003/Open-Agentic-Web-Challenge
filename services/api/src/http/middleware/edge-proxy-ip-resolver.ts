import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { IClock } from "../../application/ports/runtime-ports.ts";
import type { ContextualRequest } from "./correlation-id.middleware.ts";

export function constantTimeStringEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb);
}

export class EdgeProxyIpResolver {
  private readonly edgeProxySecret: string;
  private readonly ipHashPepper: string;
  private readonly clock: IClock;

  constructor(opts: { edgeProxySecret: string; ipHashPepper: string; clock: IClock }) {
    this.edgeProxySecret = opts.edgeProxySecret;
    this.ipHashPepper = opts.ipHashPepper;
    this.clock = opts.clock;
  }

  hashIpForDay(rawIp: string): string {
    const utcDay = this.clock.now().toISOString().slice(0, 10);
    return createHmac("sha256", `${utcDay}:${this.ipHashPepper}`).update(rawIp.trim()).digest("hex");
  }

  resolve(routeScope: string): RequestHandler {
    return (req: Request, _res: Response, next: NextFunction): void => {
      let clientIp = req.ip || req.socket?.remoteAddress || "127.0.0.1";
      if (routeScope === "mcp") {
        const secretHeader = req.header("x-edge-proxy-secret");
        const forwardedClientIp = req.header("x-forwarded-client-ip")?.trim() ?? "";
        if (secretHeader && constantTimeStringEqual(secretHeader, this.edgeProxySecret) && isIP(forwardedClientIp) !== 0) {
          clientIp = forwardedClientIp;
        } else {
          clientIp = req.socket?.remoteAddress || "127.0.0.1";
        }
      }
      const creq = req as ContextualRequest;
      if (creq.ctx) creq.ctx.callerIpHmac = this.hashIpForDay(clientIp);
      next();
    };
  }
}
