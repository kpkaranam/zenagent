import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { of, throwError } from 'rxjs';
import { TimingInterceptor } from './timing.interceptor.js';

/**
 * Creates a minimal mock ExecutionContext backed by Fastify-style request and
 * response objects.
 */
function createMockContext(method = 'GET', url = '/v1/agents') {
  const headers: Record<string, string> = {};
  const response = {
    header: vi.fn().mockImplementation((key: string, value: string) => {
      headers[key] = value;
    }),
  };
  const request = { method, url };

  const context = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  };

  return { context, response, request, headers };
}

describe('TimingInterceptor', () => {
  let interceptor: TimingInterceptor;

  beforeEach(() => {
    interceptor = new TimingInterceptor();
  });

  it('adds X-Response-Time header after a successful response', async () => {
    const { context, headers } = createMockContext();
    const handler = { handle: () => of({ id: '1' }) };

    await new Promise<void>((resolve, reject) => {
      interceptor
        .intercept(context as never, handler as never)
        .subscribe({ next: () => resolve(), error: reject });
    });

    expect(headers['X-Response-Time']).toMatch(/^\d+ms$/);
  });

  it('X-Response-Time value is a non-negative millisecond count', async () => {
    const { context, headers } = createMockContext();
    const handler = { handle: () => of(null) };

    await new Promise<void>((resolve, reject) => {
      interceptor
        .intercept(context as never, handler as never)
        .subscribe({ next: () => resolve(), error: reject });
    });

    const ms = parseInt(headers['X-Response-Time'], 10);
    expect(ms).toBeGreaterThanOrEqual(0);
  });

  it('adds X-Response-Time header even when the handler throws', async () => {
    const { context, headers } = createMockContext();
    const handler = { handle: () => throwError(() => new Error('boom')) };

    await new Promise<void>((resolve) => {
      interceptor
        .intercept(context as never, handler as never)
        .subscribe({ next: () => resolve(), error: () => resolve() });
    });

    expect(headers['X-Response-Time']).toMatch(/^\d+ms$/);
  });

  it('passes the response value through unchanged', async () => {
    const { context } = createMockContext();
    const payload = { id: '42', name: 'My Agent' };
    const handler = { handle: () => of(payload) };

    const result = await new Promise<unknown>((resolve, reject) => {
      interceptor
        .intercept(context as never, handler as never)
        .subscribe({ next: resolve, error: reject });
    });

    expect(result).toEqual(payload);
  });

  it('calls response.header with the correct key "X-Response-Time"', async () => {
    const { context, response } = createMockContext();
    const handler = { handle: () => of('ok') };

    await new Promise<void>((resolve, reject) => {
      interceptor
        .intercept(context as never, handler as never)
        .subscribe({ next: () => resolve(), error: reject });
    });

    expect(response.header).toHaveBeenCalledWith('X-Response-Time', expect.stringMatching(/^\d+ms$/));
  });

  it('does not mutate the original request object', async () => {
    const { context, request } = createMockContext('POST', '/v1/agents');
    const handler = { handle: () => of({}) };

    await new Promise<void>((resolve, reject) => {
      interceptor
        .intercept(context as never, handler as never)
        .subscribe({ next: () => resolve(), error: reject });
    });

    expect(request.method).toBe('POST');
    expect(request.url).toBe('/v1/agents');
  });
});
