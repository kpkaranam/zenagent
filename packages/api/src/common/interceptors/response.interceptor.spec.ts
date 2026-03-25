import { describe, it, expect, vi } from 'vitest';
import { of } from 'rxjs';
import { ResponseInterceptor } from './response.interceptor.js';

/**
 * Minimal ExecutionContext mock (the interceptor does not read from context).
 */
const mockContext = {} as never;

/**
 * Helper — creates a CallHandler that emits a single value.
 */
function mockHandler(value: unknown) {
  return { handle: () => of(value) };
}

/**
 * Runs the interceptor and resolves the first emitted value.
 */
async function run(value: unknown): Promise<unknown> {
  const interceptor = new ResponseInterceptor();
  return new Promise((resolve, reject) => {
    interceptor
      .intercept(mockContext, mockHandler(value) as never)
      .subscribe({ next: resolve, error: reject });
  });
}

describe('ResponseInterceptor', () => {
  it('wraps a plain object in { success: true, data }', async () => {
    const result = await run({ id: '1', name: 'Test Agent' });

    expect(result).toEqual({ success: true, data: { id: '1', name: 'Test Agent' } });
  });

  it('wraps a primitive string in { success: true, data }', async () => {
    const result = await run('hello');

    expect(result).toEqual({ success: true, data: 'hello' });
  });

  it('wraps a primitive number in { success: true, data }', async () => {
    const result = await run(42);

    expect(result).toEqual({ success: true, data: 42 });
  });

  it('wraps an array in { success: true, data }', async () => {
    const result = await run([1, 2, 3]);

    expect(result).toEqual({ success: true, data: [1, 2, 3] });
  });

  it('passes null through without wrapping (204 No Content)', async () => {
    const result = await run(null);

    expect(result).toBeNull();
  });

  it('passes undefined through without wrapping', async () => {
    const result = await run(undefined);

    expect(result).toBeUndefined();
  });

  it('hoists meta from paginated payload', async () => {
    const payload = {
      data: [{ id: '1' }, { id: '2' }],
      meta: { page: 1, perPage: 20, total: 2, totalPages: 1 },
    };
    const result = await run(payload);

    expect(result).toEqual({
      success: true,
      data: [{ id: '1' }, { id: '2' }],
      meta: { page: 1, perPage: 20, total: 2, totalPages: 1 },
    });
  });

  it('does not double-wrap an already-wrapped success payload', async () => {
    const wrapped = { success: true, data: { id: '1' } };
    const result = await run(wrapped);

    // Should be passed through unchanged.
    expect(result).toEqual(wrapped);
    // Specifically must NOT become { success: true, data: { success: true, data: {...} } }
    expect((result as { data?: unknown }).data).not.toHaveProperty('success');
  });

  it('does not double-wrap an already-wrapped error payload', async () => {
    const wrapped = { success: false, error: { code: 'NOT_FOUND', message: 'not found' } };
    const result = await run(wrapped);

    expect(result).toEqual(wrapped);
  });
});
