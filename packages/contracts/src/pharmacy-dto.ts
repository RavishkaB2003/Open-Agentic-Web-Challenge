import { z } from "zod";
import {
  ClaimCodeSchema,
  hasUniqueStrings,
  IsoTimestampSchema,
  MaskedClaimCodeSchema,
  MoneyCentsSchema,
  PositiveVersionSchema,
  RxCuiSchema,
  UuidV4Schema,
} from "./common.ts";

export const DISPENSING_FEE_CENTS = 400 as const;
export const HOLD_STATUSES = ["RESERVED", "READY_FOR_PICKUP", "COMPLETED", "CANCELLED", "EXPIRED"] as const;
export const STAGED_BY_ROLES = ["BOARD_VIEWER", "PHARMACIST_OPERATOR"] as const;
export const VERIFICATION_MODES = ["CUSTOMER_PIN", "PHARMACIST_OVERRIDE"] as const;

export const HoldStatusSchema = z.enum(HOLD_STATUSES);
export const StagedByRoleSchema = z.enum(STAGED_BY_ROLES);
export const VerificationModeSchema = z.enum(VERIFICATION_MODES);
export const PickupPinSchema = z.string().regex(/^\d{4}$/, "Expected 4-digit pickup PIN");
export const CounterInitialsSchema = z.string().regex(/^[A-Z]{2,3}$/, "Expected 2-3 uppercase initials");

export const PharmacyInventoryItemSchema = z.object({
  pharmacyId: z.string().min(2).max(64),
  rxcui: RxCuiSchema,
  displayName: z.string().min(2).max(160),
  availableUnits: z.number().int().min(0),
  reservedUnits: z.number().int().min(0),
  unitNadacCents: MoneyCentsSchema,
  dispensingFeeCents: z.literal(DISPENSING_FEE_CENTS),
  version: PositiveVersionSchema,
  updatedAt: IsoTimestampSchema,
}).strict();

export const ReservationLineItemSchema = z.object({
  rxcui: RxCuiSchema,
  displayName: z.string().min(2).max(160),
  quantity: z.union([z.literal(30), z.literal(60), z.literal(90)]),
  unitNadacCents: MoneyCentsSchema,
  dispensingFeeCents: z.literal(DISPENSING_FEE_CENTS),
  lineTotalCents: z.number().int().min(DISPENSING_FEE_CENTS),
}).strict();

export const ReservationReceiptDtoSchema = z.object({
  reservationCode: ClaimCodeSchema,
  maskedCode: MaskedClaimCodeSchema,
  boardEntryId: UuidV4Schema,
  clientAttemptId: UuidV4Schema,
  pharmacyId: z.string().min(2).max(64),
  status: HoldStatusSchema,
  counterInitials: CounterInitialsSchema.nullable(),
  lineItems: z.array(ReservationLineItemSchema).min(1).max(12)
    .refine((items) => hasUniqueStrings(items.map((i) => i.rxcui)), "Duplicate rxcui lineItems are forbidden"),
  lockedTotalCents: z.number().int().min(DISPENSING_FEE_CENTS),
  version: PositiveVersionSchema,
  createdAt: IsoTimestampSchema,
  expiresAt: IsoTimestampSchema,
}).strict();

export const PublicBoardEntryDtoSchema = z.object({
  boardEntryId: UuidV4Schema,
  maskedCode: MaskedClaimCodeSchema,
  status: HoldStatusSchema,
  stagedBy: StagedByRoleSchema.nullable(),
  counterInitials: CounterInitialsSchema.nullable(),
  itemCount: z.number().int().min(1).max(12),
  lockedTotalCents: z.number().int().min(DISPENSING_FEE_CENTS),
  version: PositiveVersionSchema,
  createdAt: IsoTimestampSchema,
  expiresAt: IsoTimestampSchema,
}).strict();

export type HoldStatus = z.infer<typeof HoldStatusSchema>;
export type StagedByRole = z.infer<typeof StagedByRoleSchema>;
export type VerificationMode = z.infer<typeof VerificationModeSchema>;
export type PharmacyInventoryItemDto = z.infer<typeof PharmacyInventoryItemSchema>;
export type ReservationLineItemDto = z.infer<typeof ReservationLineItemSchema>;
export type ReservationReceiptDto = z.infer<typeof ReservationReceiptDtoSchema>;
export type PublicBoardEntryDto = z.infer<typeof PublicBoardEntryDtoSchema>;
