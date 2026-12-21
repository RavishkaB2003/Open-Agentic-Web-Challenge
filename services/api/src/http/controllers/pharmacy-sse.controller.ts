import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { ISseBroker, ISseClientSink } from "../../application/ports/runtime-ports.ts";
import type { ContextualRequest } from "../middleware/correlation-id.middleware.ts";

export class PharmacySseController {
  private readonly sseBroker: ISseBroker;

  constructor(sseBroker: ISseBroker) {
    this.sseBroker = sseBroker;
  }

  streamEvents = (req: Request, res: Response): void => {
    const callerIpHmac = (req as ContextualRequest).ctx?.callerIpHmac ?? "0".repeat(64);
    this.sseBroker.assertCanSubscribe?.(callerIpHmac);
    req.setTimeout(0);
    res.setTimeout(0);
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.setHeader("Content-Encoding", "identity");
    res.flushHeaders();

    const sink: ISseClientSink = {
      clientId: randomUUID(),
      writeFrame: (chunk: string) => (!res.writableEnded ? res.write(chunk) : false),
      getBufferedBytes: () => res.writableLength,
      onClientDisconnect: (cb: () => void) => {
        let called = false;
        const once = (): void => { if (!called) { called = true; cb(); } };
        res.on("close", once);
        res.on("error", once);
      },
      end: () => { if (!res.writableEnded) res.end(); },
    };
    this.sseBroker.subscribe(sink, callerIpHmac, req.header("last-event-id") ?? null);
  };
}
