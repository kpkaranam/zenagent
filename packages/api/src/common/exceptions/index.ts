import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Shape of the serialised response body for all ZenAgent custom exceptions.
 * NestJS reads `getResponse()` and uses it as the error body; the filter
 * picks up `code` and `message` from this object.
 */
interface CustomExceptionBody {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// NotFoundException — 404
// ---------------------------------------------------------------------------

/**
 * Thrown when a requested resource does not exist.
 * Maps to HTTP 404 with error code `NOT_FOUND`.
 */
export class NotFoundException extends HttpException {
  constructor(message = 'Resource not found', details?: Record<string, unknown>) {
    const body: CustomExceptionBody = { code: 'NOT_FOUND', message, ...(details ? { details } : {}) };
    super(body, HttpStatus.NOT_FOUND);
  }
}

// ---------------------------------------------------------------------------
// ForbiddenException — 403
// ---------------------------------------------------------------------------

/**
 * Thrown when the authenticated principal lacks permission for the operation.
 * Maps to HTTP 403 with error code `FORBIDDEN`.
 */
export class ForbiddenException extends HttpException {
  constructor(message = 'Access denied', details?: Record<string, unknown>) {
    const body: CustomExceptionBody = { code: 'FORBIDDEN', message, ...(details ? { details } : {}) };
    super(body, HttpStatus.FORBIDDEN);
  }
}

// ---------------------------------------------------------------------------
// ConflictException — 409
// ---------------------------------------------------------------------------

/**
 * Thrown when a create/update operation conflicts with existing state
 * (e.g. duplicate slug, concurrent modification).
 * Maps to HTTP 409 with error code `CONFLICT`.
 */
export class ConflictException extends HttpException {
  constructor(message = 'Resource conflict', details?: Record<string, unknown>) {
    const body: CustomExceptionBody = { code: 'CONFLICT', message, ...(details ? { details } : {}) };
    super(body, HttpStatus.CONFLICT);
  }
}

// ---------------------------------------------------------------------------
// ValidationException — 422
// ---------------------------------------------------------------------------

/**
 * Thrown when input fails business-logic or schema validation.
 * Prefer this over NestJS's built-in `BadRequestException` for semantic
 * clarity in the domain layer.
 * Maps to HTTP 422 with error code `VALIDATION_ERROR`.
 */
export class ValidationException extends HttpException {
  constructor(message = 'Validation failed', details?: Record<string, unknown>) {
    const body: CustomExceptionBody = { code: 'VALIDATION_ERROR', message, ...(details ? { details } : {}) };
    super(body, HttpStatus.UNPROCESSABLE_ENTITY);
  }
}

// ---------------------------------------------------------------------------
// RateLimitException — 429
// ---------------------------------------------------------------------------

/**
 * Thrown when a client exceeds its allowed request rate.
 * Maps to HTTP 429 with error code `RATE_LIMITED`.
 */
export class RateLimitException extends HttpException {
  constructor(message = 'Too many requests — please slow down', details?: Record<string, unknown>) {
    const body: CustomExceptionBody = { code: 'RATE_LIMITED', message, ...(details ? { details } : {}) };
    super(body, HttpStatus.TOO_MANY_REQUESTS);
  }
}

// ---------------------------------------------------------------------------
// LLMProviderException — 502
// ---------------------------------------------------------------------------

/**
 * Thrown when an upstream LLM provider returns an error or is unreachable.
 * Maps to HTTP 502 with error code `LLM_PROVIDER_ERROR`.
 */
export class LLMProviderException extends HttpException {
  constructor(message = 'LLM provider error', details?: Record<string, unknown>) {
    const body: CustomExceptionBody = { code: 'LLM_PROVIDER_ERROR', message, ...(details ? { details } : {}) };
    super(body, HttpStatus.BAD_GATEWAY);
  }
}

// ---------------------------------------------------------------------------
// QuotaExceededException — 402
// ---------------------------------------------------------------------------

/**
 * Thrown when a tenant or user has exhausted a metered quota
 * (e.g. monthly agent executions, token budget).
 * Maps to HTTP 402 with error code `QUOTA_EXCEEDED`.
 */
export class QuotaExceededException extends HttpException {
  constructor(message = 'Quota exceeded', details?: Record<string, unknown>) {
    const body: CustomExceptionBody = { code: 'QUOTA_EXCEEDED', message, ...(details ? { details } : {}) };
    super(body, HttpStatus.PAYMENT_REQUIRED);
  }
}
