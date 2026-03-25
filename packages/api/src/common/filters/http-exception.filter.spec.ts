import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpException, HttpStatus } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter.js';

/**
 * Creates a minimal mock of the ArgumentsHost used by NestJS exception filters.
 */
function createMockHost(overrides?: {
  status?: number;
  url?: string;
  sentBody?: Record<string, unknown>;
}) {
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

  const request = { url: overrides?.url ?? '/test' };

  const host = {
    switchToHttp: () => ({
      getResponse: () => reply,
      getRequest: () => request,
    }),
  };

  return { host, reply, request, sent };
}

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;

  beforeEach(() => {
    filter = new HttpExceptionFilter();
  });

  it('handles a 404 HttpException correctly', () => {
    const { host, sent } = createMockHost();
    const exception = new HttpException('Not found', HttpStatus.NOT_FOUND);

    filter.catch(exception, host as never);

    expect(sent.status).toBe(404);
    expect(sent.body).toMatchObject({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Not found' },
    });
  });

  it('sets success: false on all responses', () => {
    const { host, sent } = createMockHost();
    filter.catch(new HttpException('Bad request', 400), host as never);

    expect((sent.body as { success: boolean }).success).toBe(false);
  });

  it('includes timestamp and path in error body', () => {
    const { host, sent } = createMockHost({ url: '/v1/agents' });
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
});
