import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { DomainError } from "../../domain/errors/domain-error.ts";
import type { ContextualRequest } from "./correlation-id.middleware.ts";

export interface SafeLogRecord {
  timestamp: string;
  level: "warn" | "error";
  correlationId: string;
  route: string;
  method: string;
  statusCode: number;
  durationMs: number;
  errorCode: string;
}

export type StructuredSafeLogger = (record: SafeLogRecord) => void;

const FULL_CODE_RE = /GL-[0-9A-HJKMNP-TV-Z]{6}([0-9A-HJKMNP-TV-Z]{2})/g;
const UUID_V4_RE = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi;

function safeRouteLabel(req: Request): string {
  const matched = req.route && typeof (req.route as { path?: unknown }).path === "string"
    ? `${req.baseUrl}${(req.route as { path: string }).path}`
    : req.path;
  return matched.replace(FULL_CODE_RE, "GL-****$1").replace(UUID_V4_RE, ":uuid");
}

export class ErrorBoundaryMiddleware {
  private readonly logger: StructuredSafeLogger;

  constructor(logger?: StructuredSafeLogger) {
    this.logger = logger ?? ((rec) => { process.stderr.write(`${JSON.stringify(rec)}\n`); });
  }

  handle = (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const ctx = (req as ContextualRequest).ctx;
    const correlationId = ctx?.correlationId ?? randomUUID();
    const durationMs = ctx ? Math.max(0, Date.now() - ctx.startedAtMs) : 0;
    const raw = err as { type?: string; status?: number; statusCode?: number } | null;

    let statusCode = 500;
    let code = "DEPENDENCY_NOT_READY";
    let message = "Unexpected internal server error";
    let details: Record<string, unknown> | undefined;
    let currentResource: Record<string, unknown> | undefined;
    let retryAfterSeconds: number | undefined;

    if (err instanceof DomainError) {
      statusCode = err.statusCode;
      code = err.code;
      message = err.message;
      details = err.details;
      currentResource = err.currentResource;
      retryAfterSeconds = err.retryAfterSeconds;
    } else if (err instanceof ZodError) {
      statusCode = 400;
      code = "VALIDATION_ERROR";
      message = "Request validation failed";
      details = { issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) };
    } else if (raw?.type === "entity.parse.failed" || (err instanceof SyntaxError && raw?.status === 400)) {
      statusCode = 400;
      code = "VALIDATION_ERROR";
      message = "Malformed JSON request body";
    } else if (raw?.type === "entity.too.large" || raw?.status === 413 || raw?.statusCode === 413) {
      statusCode = 413;
      code = "PAYLOAD_TOO_LARGE";
      message = "Request payload exceeds 64 KB limit";
    }

    this.logger({
      timestamp: new Date().toISOString(),
      level: statusCode >= 500 ? "error" : "warn",
      correlationId,
      route: safeRouteLabel(req),
      method: req.method,
      statusCode,
      durationMs,
      errorCode: code,
    });

    if (res.headersSent) { res.end(); return; }
    if (retryAfterSeconds !== undefined) res.setHeader("Retry-After", String(retryAfterSeconds));
    if (statusCode === 429 && req.path.replace(/\/+$/, "") === "/api/llm/v1/chat/completions") {
      res.status(429).type("text/plain; charset=utf-8").send(message);
      return;
    }
    res.status(statusCode).json({
      error: {
        code,
        message,
        correlationId,
        ...(details ? { details } : {}),
        ...(currentResource ? { currentResource } : {}),
      },
    });
  };
}
