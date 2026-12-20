import { ValidationError } from "../../domain/errors/domain-error.ts";

const HEX64_RE = /^[0-9a-f]{64}$/;

export function assertSafeString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new ValidationError(`${field} must be a non-empty string`);
  }
  return value;
}

export function assertSafeStringArray(values: unknown, field: string): string[] {
  if (!Array.isArray(values)) throw new ValidationError(`${field} must be an array of strings`);
  return values.map((v, i) => assertSafeString(v, `${field}[${i}]`));
}

export function assertHex64(value: unknown, field: string): string {
  if (typeof value !== "string" || !HEX64_RE.test(value)) {
    throw new ValidationError(`${field} must be a 64-character lowercase hex string`);
  }
  return value;
}

export function assertSafeInt(value: unknown, field: string, min = 0): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min) {
    throw new ValidationError(`${field} must be an integer >= ${min}`);
  }
  return value;
}

export function assertHoldQuantity(value: unknown): 30 | 60 | 90 {
  if (value !== 30 && value !== 60 && value !== 90) {
    throw new ValidationError("quantity must be 30, 60, or 90");
  }
  return value;
}

export function clampLimit(limit: unknown, max = 100): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) {
    throw new ValidationError("limit must be a finite number");
  }
  return Math.min(Math.max(1, Math.trunc(limit)), max);
}
