import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { CANONICAL_LLM_MODEL } from "@carebasket/contracts/llm";
import type { SseStreamWriter } from "../../application/ports/external-clients.ts";
import type { LlmGatewayService } from "../../application/services/llm/llm-gateway.service.ts";
import type { ContextualRequest } from "../middleware/correlation-id.middleware.ts";

export class LlmGatewayController {
  private readonly llmGatewayService: LlmGatewayService;

  constructor(llmGatewayService: LlmGatewayService) {
    this.llmGatewayService = llmGatewayService;
  }

  listModels = (_req: Request, res: Response): void => {
    res.status(200).json({ object: "list", data: [{ id: CANONICAL_LLM_MODEL, object: "model" }] });
  };

  chatCompletions = async (req: Request, res: Response): Promise<void> => {
    const ctx = (req as ContextualRequest).ctx;
    const correlationId = ctx?.correlationId ?? randomUUID();
    const callerIpHmac = ctx?.callerIpHmac ?? "0".repeat(64);
    const disconnectController = new AbortController();

    const onClose = (): void => {
      if (!res.writableEnded) disconnectController.abort();
    };
    res.on("close", onClose);
    req.setTimeout(0);

    let committed = false;
    const writer: SseStreamWriter = {
      commitHeaders: (statusCode: number) => {
        if (committed) return;
        committed = true;
        res.status(statusCode);
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        res.flushHeaders();
      },
      writeChunk: (text: string) => {
        if (!res.writableEnded) res.write(text);
      },
      end: () => {
        if (!res.writableEnded) res.end();
      },
      isCommitted: () => committed,
    };

    try {
      await this.llmGatewayService.streamChatCompletions(
        { request: req.body, correlationId, callerIpHmac },
        writer,
        disconnectController.signal
      );
    } finally {
      res.off("close", onClose);
    }
  };
}
