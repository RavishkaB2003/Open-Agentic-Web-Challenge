import type { ErrorCode } from "@carebasket/contracts/common";

export interface DomainErrorOptions {
  details?: Record<string, unknown>;
  currentResource?: Record<string, unknown>;
  retryAfterSeconds?: number;
  cause?: unknown;
}

export class DomainError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;
  readonly currentResource?: Record<string, unknown>;
  readonly retryAfterSeconds?: number;

  constructor(statusCode: number, code: ErrorCode, message: string, opts: DomainErrorOptions = {}) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = opts.details;
    this.currentResource = opts.currentResource;
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}

export class ValidationError extends DomainError { constructor(m: string, o?: DomainErrorOptions) { super(400, "VALIDATION_ERROR", m, o); } }
export class UnexpectedAuthHeaderError extends DomainError { constructor(m = "Client Authorization header not permitted") { super(400, "UNEXPECTED_CLIENT_AUTH_HEADER", m); } }
export class PharmacistAuthMissingError extends DomainError { constructor(m = "Missing X-Pharmacist-Token header") { super(401, "PHARMACIST_TOKEN_MISSING", m); } }
export class PharmacistTokenInvalidError extends DomainError { constructor(m = "Invalid X-Pharmacist-Token header") { super(403, "PHARMACIST_TOKEN_INVALID", m); } }
export class PinInvalidError extends DomainError { constructor(m = "Pickup PIN is invalid") { super(403, "PIN_INVALID", m); } }
export class OriginDeniedError extends DomainError { constructor(m = "Origin is not allowed") { super(403, "ORIGIN_NOT_ALLOWED", m); } }
export class ResourceNotFoundError extends DomainError { constructor(m: string, o?: DomainErrorOptions) { super(404, "RESOURCE_NOT_FOUND", m, o); } }
export class OccVersionConflictError extends DomainError { constructor(m: string, o?: DomainErrorOptions) { super(409, "OCC_VERSION_CONFLICT", m, o); } }
export class InsufficientStockError extends DomainError { constructor(m: string, o?: DomainErrorOptions) { super(409, "INSUFFICIENT_STOCK", m, o); } }
export class QuotedPriceMismatchError extends DomainError { constructor(m: string, o?: DomainErrorOptions) { super(409, "QUOTED_PRICE_MISMATCH", m, o); } }
export class ReservationExpiredError extends DomainError { constructor(m = "Reservation hold has expired", o?: DomainErrorOptions) { super(409, "RESERVATION_EXPIRED", m, o); } }
export class IdempotencyInFlightError extends DomainError { constructor(m = "Idempotent request is currently in flight") { super(409, "IDEMPOTENCY_IN_FLIGHT", m); } }
export class PayloadTooLargeError extends DomainError { constructor(m = "Request payload exceeds 64 KB limit") { super(413, "PAYLOAD_TOO_LARGE", m); } }
export class IdempotencyPayloadMismatchError extends DomainError { constructor(m = "Idempotency-Key reused with different payload") { super(422, "IDEMPOTENCY_PAYLOAD_MISMATCH", m); } }
export class PinLockedOutError extends DomainError { constructor(m = "PIN verification temporarily locked", retryAfterSeconds = 900) { super(429, "PIN_LOCKED_OUT", m, { retryAfterSeconds }); } }
export class RateLimitExceededError extends DomainError { constructor(m = "Rate limit exceeded", retryAfterSeconds = 60) { super(429, "RATE_LIMIT_EXCEEDED", m, { retryAfterSeconds }); } }
export class LlmUpstreamsUnavailableError extends DomainError { constructor(m = "Upstream LLM providers unavailable") { super(502, "LLM_UPSTREAMS_UNAVAILABLE", m); } }
export class DependencyNotReadyError extends DomainError { constructor(m: string, o?: DomainErrorOptions) { super(503, "DEPENDENCY_NOT_READY", m, o); } }

export class TransactionConflictExhaustedError extends Error {
  constructor(message = "Write conflict retries exhausted", cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = "TransactionConflictExhaustedError";
  }
}
