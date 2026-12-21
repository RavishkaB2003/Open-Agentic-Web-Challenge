import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { ISseClientSink } from "../../application/ports/runtime-ports.ts";
import type { SingleNodeSseBroker } from "../../infrastructure/sse/single-node-sse-broker.ts";
import type { ContextualRequest } from "../middleware/correlation-id.middleware.ts";

export class PharmacySseController {
  private readonly sseBroker: SingleNodeSseBroker;

  constructor(sseBroker: SingleNodeSseBroker) {
    this.sseBroker = sseBroker;
  }

  streamEvents = (req: Request, res: Response): void => {
    const callerIpHmac = (req as ContextualRequest).ctx?.callerIpHmac ?? "0".repeat(64);
    this.sseBroker.assertCanSubscribe(callerIpHmac);
    req.setTimeout(0);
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
      onClientDisconnect: (cb: () => void) => { res.on("close", cb); },
      end: () => { if (!res.writableEnded) res.end(); },
    };
    this.sseBroker.subscribe(sink, callerIpHmac, req.header("last-event-id") ?? null);
  };
}
