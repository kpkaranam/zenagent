import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HttpException, HttpStatus } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter.js';
import {
  NotFoundException,
  ForbiddenException,
  ConflictException,
  ValidationException,
  RateLimitException,
  LLMProviderException,
  QuotaExceededException,
} from '../exceptions/index.js';

/**
 * Creates a minimal mock of the ArgumentsHost used by NestJS exception filters.
 */
function createMockHost(url = '/test', method = 'GET') {
  const sent: { status?: number; body?: unknown } = {};

  const reply = {
    status: vi.fn().mockImplementation((s: number) => {
      sent.status = s;
      return reply;
    }),
    send: vi.fn().mockImplementation((b: unknown) => {
      sent.body = b;
    }),
  };

  const request = { url, method };

  const host = {
    switchToHttp: () => ({
      getResponse: () => reply,
      getRequest: () => request,
    }),
  };

  return { host, reply, request, sent };
}

// ---------------------------------------------------------------------------
// HttpExceptionFilter
// ---------------------------------------------------------------------------

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;
  const originalEnv = process.env['NODE_ENV'];

  beforeEach(() => {
    filter = new HttpExceptionFilter();
    // Default to development mode so stack traces are exercised.
    process.env['NODE_ENV'] = 'development';
  });

  afterEach(() => {
    process.env['NODE_ENV'] = originalEnv;
  });

  // ---- Basic HttpException handling ----------------------------------------

  it('handles a 404 HttpException correctly', () => {
    const { host, sent } = createMockHost();
    filter.catch(new HttpException('Not found', HttpStatus.NOT_FOUND), host as never);

    expect(sent.status).toBe(404);
    expect(sent.body).toMatchObject({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Not found' },
    });
  });

  it('sets success: false on all error responses', () => {
    const { host, sent } = createMockHost();
    filter.catch(new HttpException('Bad request', 400), host as never);

    expect((sent.body as { success: boolean }).success).toBe(false);
  });

  it('includes timestamp and path in error body', () => {
    const { host, sent } = createMockHost('/v1/agents');
    filter.catch(new HttpException('Unauthorized', 401), host as never);

    const body = sent.body as { timestamp: string; path: string };
    expect(body.path).toBe('/v1/agents');
    expect(() => new Date(body.timestamp)).not.toThrow();
  });

  it('handles generic Error (non-HTTP) as 500', () => {
    const { host, sent } = createMockHost();
    filter.catch(new Error('Something went wrong'), host as never);

    expect(sent.status).toBe(500);
    expect((sent.body as { error: { code: string } }).error.code).toBe('INTERNAL_ERROR');
  });

  it('maps 401 to UNAUTHORIZED code', () => {
    const { host, sent } = createMockHost();
    filter.catch(new HttpException('Unauthorized', 401), host as never);

    expect((sent.body as { error: { code: string } }).error.code).toBe('UNAUTHORIZED');
  });

  it('maps 429 to RATE_LIMITED code', () => {
    const { host, sent } = createMockHost();
    filter.catch(new HttpException('Too many requests', 429), host as never);

    expect((sent.body as { error: { code: string } }).error.code).toBe('RATE_LIMITED');
  });

  it('maps 403 to FORBIDDEN code', () => {
    const { host, sent } = createMockHost();
    filter.catch(new HttpException('Forbidden', 403), host as never);

    expect((sent.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
  });

  it('maps 409 to CONFLICT code', () => {
    const { host, sent } = createMockHost();
    filter.catch(new HttpException('Conflict', 409), host as never);

    expect((sent.body as { error: { code: string } }).error.code).toBe('CONFLICT');
  });

  // ---- Development mode stack trace ----------------------------------------

  it('includes stack trace in details in development mode', () => {
    process.env['NODE_ENV'] = 'development';
    const { host, sent } = createMockHost();
    filter.catch(new Error('Dev error'), host as never);

    const body = sent.body as { error: { details?: { stack?: string } } };
    expect(body.error.details?.stack).toBeDefined();
    expect(typeof body.error.details?.stack).toBe('string');
  });

  it('suppresses internal details in production mode', () => {
    process.env['NODE_ENV'] = 'production';
    const { host, sent } = createMockHost();
    filter.catch(new Error('Secret DB connection string'), host as never);

    const body = sent.body as { error: { message: string; details?: unknown } };
    // Generic message, no secret leak.
    expect(body.error.message).toBe('Internal server error');
    expect(body.error.details).toBeUndefined();
  });

  // ---- Object-shaped exception responses ------------------------------------

  it('picks up message array from NestJS validation pipe format', () => {
    const { host, sent } = createMockHost();
    const exception = new HttpException(
      { message: ['field is required', 'field must be a string'], statusCode: 400 },
      400,
    );
    filter.catch(exception, host as never);

    const body = sent.body as { error: { message: string } };
    expect(body.error.message).toContain('field is required');
    expect(body.error.message).toContain('field must be a string');
  });

  it('preserves details from object-shaped exception body', () => {
    const { host, sent } = createMockHost();
    const exception = new HttpException(
      { message: 'Validation failed', details: { field: 'email', reason: 'invalid' } },
      422,
    );
    filter.catch(exception, host as never);

    const body = sent.body as { error: { details?: { field: string } } };
    expect(body.error.details?.field).toBe('email');
  });

  // ---- Custom exception classes --------------------------------------------

  it('uses code from NotFoundException', () => {
    const { host, sent } = createMockHost();
    filter.catch(new NotFoundException('Agent not found'), host as never);

    expect(sent.status).toBe(404);
    expect((sent.body as { error: { code: string } }).error.code).toBe('NOT_FOUND');
    expect((sent.body as { error: { message: string } }).error.message).toBe('Agent not found');
  });

  it('uses code from ForbiddenException', () => {
    const { host, sent } = createMockHost();
    filter.catch(new ForbiddenException(), host as never);

    expect(sent.status).toBe(403);
    expect((sent.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
  });

  it('uses code from ConflictException', () => {
    const { host, sent } = createMockHost();
    filter.catch(new ConflictException('Slug already taken'), host as never);

    expect(sent.status).toBe(409);
    expect((sent.body as { error: { code: string } }).error.code).toBe('CONFLICT');
  });

  it('uses code from ValidationException', () => {
    const { host, sent } = createMockHost();
    filter.catch(
      new ValidationException('Email is invalid', { field: 'email' }),
      host as never,
    );

    expect(sent.status).toBe(422);
    expect((sent.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    const body = sent.body as { error: { details?: { field: string } } };
    expect(body.error.details?.field).toBe('email');
  });

  it('uses code from RateLimitException', () => {
    const { host, sent } = createMockHost();
    filter.catch(new RateLimitException(), host as never);

    expect(sent.status).toBe(429);
    expect((sent.body as { error: { code: string } }).error.code).toBe('RATE_LIMITED');
  });

  it('uses code from LLMProviderException', () => {
    const { host, sent } = createMockHost();
    filter.catch(new LLMProviderException('OpenAI timeout'), host as never);

    expect(sent.status).toBe(502);
    expect((sent.body as { error: { code: string } }).error.code).toBe('LLM_PROVIDER_ERROR');
  });

  it('uses code from QuotaExceededException', () => {
    const { host, sent } = createMockHost();
    filter.catch(new QuotaExceededException(), host as never);

    expect(sent.status).toBe(402);
    expect((sent.body as { error: { code: string } }).error.code).toBe('QUOTA_EXCEEDED');
  });
});
