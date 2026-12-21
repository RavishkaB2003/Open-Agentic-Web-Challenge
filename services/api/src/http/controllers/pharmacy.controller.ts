import type { Request, Response } from "express";
import { StageBoardReadyRequestSchema } from "@carebasket/contracts/pharmacy";
import type { PharmacyInventoryService } from "../../application/services/civicrx/pharmacy-inventory.service.ts";
import type { ReservationHoldService } from "../../application/services/reservation/reservation-hold.service.ts";
import type { ReservationQueryService } from "../../application/services/reservation/reservation-query.service.ts";
import type { StageBoardReadyUseCase } from "../../application/services/reservation/stage-board-ready.usecase.ts";
import type { UpdateHoldStatusUseCase } from "../../application/services/reservation/update-hold-status.usecase.ts";
import { ValidationError } from "../../domain/errors/domain-error.ts";
import type { ContextualRequest } from "../middleware/correlation-id.middleware.ts";

function requireIdempotencyKey(req: Request): string {
  const key = req.header("idempotency-key")?.trim();
  if (!key) throw new ValidationError("Missing required Idempotency-Key header");
  return key;
}

function requireIfMatchVersion(req: Request): number {
  const raw = req.header("if-match")?.trim();
  if (!raw) throw new ValidationError("Missing required If-Match header");
  const m = /^(?:W\/)?"?(\d+)"?$/.exec(raw);
  const ver = m ? Number(m[1]) : NaN;
  if (!Number.isSafeInteger(ver) || ver < 1) throw new ValidationError("Invalid If-Match version header");
  return ver;
}

export class PharmacyController {
  private readonly deps: {
    inventoryService: PharmacyInventoryService; holdService: ReservationHoldService;
    queryService: ReservationQueryService; stageReadyUseCase: StageBoardReadyUseCase;
    updateStatusUseCase: UpdateHoldStatusUseCase;
  };
  constructor(deps: {
    inventoryService: PharmacyInventoryService; holdService: ReservationHoldService;
    queryService: ReservationQueryService; stageReadyUseCase: StageBoardReadyUseCase;
    updateStatusUseCase: UpdateHoldStatusUseCase;
  }) { this.deps = deps; }

  listInventory = async (_req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.deps.inventoryService.listInventory());
  };

  createQuote = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.deps.inventoryService.computeQuote(req.body));
  };

  listBoard = async (_req: Request, res: Response): Promise<void> => {
    res.status(200).json({ entries: await this.deps.queryService.listPublicBoard() });
  };

  lookupByIdempotency = async (req: Request, res: Response): Promise<void> => {
    const id = typeof req.params.clientAttemptId === "string" ? req.params.clientAttemptId : "";
    const result = await this.deps.queryService.lookupByIdempotency(id);
    res.status(result.httpStatus).json(result.body);
  };

  lookupByCode = async (req: Request, res: Response): Promise<void> => {
    const code = typeof req.params.code === "string" ? req.params.code : "";
    res.status(200).json(await this.deps.queryService.lookupByFullCode(code));
  };

  createReservation = async (req: Request, res: Response): Promise<void> => {
    const idempotencyKey = requireIdempotencyKey(req);
    const result = await this.deps.holdService.createHold(idempotencyKey, req.body);
    res.setHeader("X-Idempotency-Replayed", String(result.replayed));
    res.setHeader("ETag", `"${result.receipt.version}"`);
    res.status(result.httpStatus).json(result.receipt);
  };

  stageReady = async (req: Request, res: Response): Promise<void> => {
    const idempotencyKey = requireIdempotencyKey(req);
    const ifMatchVer = requireIfMatchVersion(req);
    const bodyObj = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? { ...(req.body as Record<string, unknown>) } : {};
    if (bodyObj.expectedVersion !== undefined && bodyObj.expectedVersion !== ifMatchVer) {
      throw new ValidationError("If-Match header does not match body expectedVersion");
    }
    StageBoardReadyRequestSchema.parse({ ...bodyObj, expectedVersion: ifMatchVer });
    const boardEntryId = typeof req.params.boardEntryId === "string" ? req.params.boardEntryId : "";
    const stagedBy = (req as ContextualRequest).ctx?.operatorVerified ? "PHARMACIST_OPERATOR" : "BOARD_VIEWER";
    const result = await this.deps.stageReadyUseCase.stageReady({ boardEntryId, idempotencyKey, expectedVersion: ifMatchVer, stagedBy });
    res.setHeader("X-Idempotency-Replayed", String(result.replayed));
    res.setHeader("ETag", `"${result.entry.version}"`);
    res.status(result.httpStatus).json(result.entry);
  };

  updateStatus = async (req: Request, res: Response): Promise<void> => {
    const idempotencyKey = requireIdempotencyKey(req);
    const ifMatchVer = requireIfMatchVersion(req);
    const bodyObj = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? { ...(req.body as Record<string, unknown>) } : {};
    if (bodyObj.expectedVersion !== undefined && bodyObj.expectedVersion !== ifMatchVer) {
      throw new ValidationError("If-Match header does not match body expectedVersion");
    }
    bodyObj.expectedVersion = ifMatchVer;
    const ctx = (req as ContextualRequest).ctx;
    const fullCode = typeof req.params.code === "string" ? req.params.code : "";
    const result = await this.deps.updateStatusUseCase.execute({
      fullCode, idempotencyKey, body: bodyObj,
      callerIpHmac: ctx?.callerIpHmac ?? "0".repeat(64),
      operatorVerified: ctx?.operatorVerified === true,
    });
    res.setHeader("X-Idempotency-Replayed", String(result.replayed));
    res.setHeader("ETag", `"${result.entry.version}"`);
    res.status(result.httpStatus).json(result.entry);
  };
}
