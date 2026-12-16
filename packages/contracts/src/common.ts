import { z } from "zod";
import { findUnsafeObjectKey } from "./seeded-rxcuis.ts";

export {
  assertNoUnsafeObjectKeys,
  findUnsafeObjectKey,
  SEEDED_CATALOG_RXCUIS,
  SEEDED_INVENTORY_RXCUIS,
  type SeededCatalogRxcui,
  type SeededInventoryRxcui,
} from "./seeded-rxcuis.ts";

export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNEXPECTED_CLIENT_AUTH_HEADER",
  "PHARMACIST_TOKEN_MISSING",
  "PHARMACIST_TOKEN_INVALID",
  "PIN_INVALID",
  "ORIGIN_NOT_ALLOWED",
  "RESOURCE_NOT_FOUND",
  "OCC_VERSION_CONFLICT",
  "INSUFFICIENT_STOCK",
  "QUOTED_PRICE_MISMATCH",
  "RESERVATION_EXPIRED",
  "IDEMPOTENCY_IN_FLIGHT",
  "PAYLOAD_TOO_LARGE",
  "IDEMPOTENCY_PAYLOAD_MISMATCH",
  "PIN_LOCKED_OUT",
  "RATE_LIMIT_EXCEEDED",
  "LLM_UPSTREAMS_UNAVAILABLE",
  "DEPENDENCY_NOT_READY",
] as const;

export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const UuidV4Schema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i, "Expected UUID v4");

export const IsoTimestampSchema = z.string().datetime({ offset: true });
export const RxCuiSchema = z.string().regex(/^[0-9]{2,12}$/, "Expected numeric RxCUI (2-12 digits)");
export const Ndc11Schema = z.string().regex(/^[0-9]{11}$/, "Expected 11-digit NDC");
export const GenericGroupIdSchema = z.string().regex(/^GRP-[A-Z0-9-]{3,80}$/, "Expected GRP-* group ID");
export const ClaimCodeSchema = z.string().regex(/^GL-[0-9A-HJKMNP-TV-Z]{8}$/, "Expected Crockford Base32 GL-XXXXXXXX");
export const MaskedClaimCodeSchema = z.string().regex(/^GL-\*{4}[0-9A-HJKMNP-TV-Z]{2}$/, "Expected masked GL-****XX");
export const Sha256HexSchema = z.string().regex(/^[a-f0-9]{64}$/, "Expected 64-char lowercase SHA-256 hex");
export const MoneyCentsSchema = z.number().int().min(0).max(10_000_000);
export const PositiveVersionSchema = z.number().int().min(1);
export const IdempotencyKeySchema = z.string().regex(/^[A-Za-z0-9._:-]{16,128}$/, "Expected 16-128 char Idempotency-Key");

export function hasUniqueStrings(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

export function withSafeKeys<T extends z.ZodTypeAny>(schema: T) {
  return z
    .unknown()
    .superRefine((raw, ctx) => {
      const unsafe = findUnsafeObjectKey(raw);
      if (unsafe !== null) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Unsafe key "${unsafe}" is forbidden` });
      }
    })
    .pipe(schema);
}

export const SafeUnknownSchema = withSafeKeys(z.unknown());
export const SafeRecordSchema = withSafeKeys(z.record(z.unknown()));

export const ErrorEnvelopeSchema = z
  .object({
    error: z
      .object({
        code: ErrorCodeSchema,
        message: z.string().min(1).max(500),
        correlationId: UuidV4Schema,
        details: SafeRecordSchema.optional(),
        currentResource: SafeRecordSchema.optional(),
      })
      .strict(),
  })
  .strict();

export type ErrorEnvelope = z.infer<typeof ErrorEnvelopeSchema>;
