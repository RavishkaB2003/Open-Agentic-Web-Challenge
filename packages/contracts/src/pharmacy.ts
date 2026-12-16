import { z } from "zod";
import { hasUniqueStrings, IsoTimestampSchema, MoneyCentsSchema, PositiveVersionSchema, RxCuiSchema } from "./common.ts";
import {
  CounterInitialsSchema,
  DISPENSING_FEE_CENTS,
  PickupPinSchema,
  PublicBoardEntryDtoSchema,
  ReservationReceiptDtoSchema,
  VerificationModeSchema,
} from "./pharmacy-dto.ts";

export * from "./pharmacy-dto.ts";

const QuoteLineInputSchema = z.object({
  rxcui: RxCuiSchema,
  quantity: z.union([z.literal(30), z.literal(60), z.literal(90)]),
}).strict();

export const QuoteRequestSchema = z.object({
  items: z.array(QuoteLineInputSchema).min(1).max(12)
    .refine((items) => hasUniqueStrings(items.map((i) => i.rxcui)), "Duplicate rxcui items are forbidden"),
}).strict();

const HoldLineInputSchema = z.object({
  rxcui: RxCuiSchema,
  quantity: z.union([z.literal(30), z.literal(60), z.literal(90)]),
  expectedInventoryVersion: PositiveVersionSchema,
  quotedUnitNadacCents: MoneyCentsSchema,
}).strict();

export const CreateReservationRequestSchema = z.object({
  items: z.array(HoldLineInputSchema).min(1).max(12)
    .refine((items) => hasUniqueStrings(items.map((i) => i.rxcui)), "Duplicate rxcui items are forbidden"),
  pin: PickupPinSchema,
  counterInitials: CounterInitialsSchema.nullable().optional(),
}).strict();

export const IdempotencyLookupResponseSchema = z.union([
  z.object({ pending: z.literal(true), retryAfterSeconds: z.number().int().min(1).max(15) }).strict(),
  z.object({ found: z.literal(false), pending: z.literal(false).optional() }).strict(),
  z.object({ found: z.literal(true), receipt: ReservationReceiptDtoSchema }).strict(),
]);

export const StageBoardReadyRequestSchema = z.object({
  expectedVersion: PositiveVersionSchema,
}).strict();

export const UpdateHoldStatusRequestSchema = z.object({
  targetStatus: z.enum(["COMPLETED", "CANCELLED", "UNLOCK"]),
  verificationMode: VerificationModeSchema,
  pin: PickupPinSchema.optional(),
  expectedVersion: PositiveVersionSchema,
}).strict().superRefine((val, ctx) => {
  if (val.verificationMode === "CUSTOMER_PIN" && !val.pin) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["pin"], message: "4-digit PIN is required for CUSTOMER_PIN mode" });
  }
  if (val.targetStatus === "UNLOCK" && val.verificationMode !== "PHARMACIST_OVERRIDE") {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["verificationMode"], message: "UNLOCK requires PHARMACIST_OVERRIDE" });
  }
});

export const SseEventIdSchema = z.string().regex(/^[a-z0-9_-]{4,32}-\d+$/i, "Expected <streamEpoch>-<seq>");

export const PharmacySseEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("snapshot"), id: SseEventIdSchema, entries: z.array(PublicBoardEntryDtoSchema), ts: IsoTimestampSchema }).strict(),
  z.object({ type: z.literal("reservation.created"), id: SseEventIdSchema, entry: PublicBoardEntryDtoSchema, ts: IsoTimestampSchema }).strict(),
  z.object({ type: z.literal("reservation.updated"), id: SseEventIdSchema, entry: PublicBoardEntryDtoSchema, ts: IsoTimestampSchema }).strict(),
  z.object({
    type: z.literal("inventory.updated"),
    id: SseEventIdSchema,
    rxcui: RxCuiSchema,
    availableUnits: z.number().int().min(0),
    inventoryVersion: PositiveVersionSchema,
    dispensingFeeCents: z.literal(DISPENSING_FEE_CENTS),
    ts: IsoTimestampSchema,
  }).strict(),
]);

export type QuoteRequest = z.infer<typeof QuoteRequestSchema>;
export type CreateReservationRequest = z.infer<typeof CreateReservationRequestSchema>;
export type IdempotencyLookupResponse = z.infer<typeof IdempotencyLookupResponseSchema>;
export type UpdateHoldStatusRequest = z.infer<typeof UpdateHoldStatusRequestSchema>;
export type PharmacySseEvent = z.infer<typeof PharmacySseEventSchema>;
