/**
 * Unit tests for ServerToolExecutor.
 *
 * Network calls (fetch) are mocked so no real HTTP requests are made.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ServerToolExecutor,
  ToolExecutionError,
  type ToolCall,
  type ToolDefinition,
} from '../tool-executor.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const CONTEXT = { workspaceId: 'ws-001' };

function makeCall(
  name: string,
  args: Record<string, unknown> = {},
  id = 'call-1',
): ToolCall {
  return { id, name, arguments: args };
}

function makeDef(
  name: string,
  overrides: Partial<ToolDefinition> = {},
): ToolDefinition {
  return {
    name,
    description: `${name} description`,
    parameters: {
      type: 'object',
      properties: {},
    },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ServerToolExecutor', () => {
  let executor: ServerToolExecutor;

  beforeEach(() => {
    executor = new ServerToolExecutor();
    // Suppress logger output in tests
    vi.spyOn(console, 'debug').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('built-in tools', () => {
    it('executes the no_op built-in tool successfully', async () => {
      const call = makeCall('no_op', { foo: 'bar' });
      const def = makeDef('no_op');

      const result = await executor.executeTool(call, def, CONTEXT);

      expect(result.error).toBeUndefined();
      expect(result.result).toMatchObject({ success: true });
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it('passes arguments to the no_op handler', async () => {
      const call = makeCall('no_op', { key: 'value' });
      const def = makeDef('no_op');

      const result = await executor.executeTool(call, def, CONTEXT);

      expect(result.result).toMatchObject({ args: { key: 'value' } });
    });

    it('executes http_request built-in tool with mocked fetch', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: () => Promise.resolve('{"message":"ok"}'),
      });
      vi.stubGlobal('fetch', mockFetch);

      const call = makeCall('http_request', { url: 'https://example.com/api' });
      const def = makeDef('http_request');

      const result = await executor.executeTool(call, def, CONTEXT);

      expect(result.error).toBeUndefined();
      expect(result.result).toMatchObject({ ok: true, status: 200 });
      expect(mockFetch).toHaveBeenCalledWith(
        'https://example.com/api',
        expect.objectContaining({ method: 'GET' }),
      );

      vi.unstubAllGlobals();
    });

    it('http_request returns error when url is missing', async () => {
      const call = makeCall('http_request', {});
      const def = makeDef('http_request');

      const result = await executor.executeTool(call, def, CONTEXT);

      expect(result.error).toBeDefined();
      expect(result.error).toContain('url');
    });
  });

  describe('timeout handling', () => {
    it('returns an error result when tool exceeds the timeout', async () => {
      const slowHandler = vi.fn(
        () =>
          new Promise<unknown>((resolve) => {
            setTimeout(resolve, 5000);
          }),
      );
      executor.registerBuiltin('slow_tool', slowHandler);

      const call = makeCall('slow_tool');
      const def = makeDef('slow_tool');

      // Use a very short timeout
      const result = await executor.executeTool(call, def, CONTEXT, 50);

      expect(result.error).toBeDefined();
      expect(result.error).toContain('timed out');
    }, 2000);
  });

  describe('error wrapping', () => {
    it('wraps handler errors in the result error field', async () => {
      const throwingHandler = vi.fn(() =>
        Promise.reject(new Error('Internal tool error')),
      );
      executor.registerBuiltin('bad_tool', throwingHandler);

      const call = makeCall('bad_tool');
      const def = makeDef('bad_tool');

      const result = await executor.executeTool(call, def, CONTEXT);

      expect(result.error).toBeDefined();
      expect(result.result).toBeNull();
    });

    it('returns an error result for unknown tool with no definition', async () => {
      const call = makeCall('nonexistent_tool');
      const def = makeDef('nonexistent_tool'); // no endpoint, not a builtin

      const result = await executor.executeTool(call, def, CONTEXT);

      expect(result.error).toBeDefined();
      expect(result.error).toContain('nonexistent_tool');
    });
  });

  describe('executeAll()', () => {
    it('executes all calls and returns results in order', async () => {
      const call1 = makeCall('no_op', { n: 1 }, 'c1');
      const call2 = makeCall('no_op', { n: 2 }, 'c2');
      const def = makeDef('no_op');

      const results = await executor.executeAll(
        [call1, call2],
        [def],
        CONTEXT,
      );

      expect(results).toHaveLength(2);
      expect(results[0]!.callId).toBe('c1');
      expect(results[1]!.callId).toBe('c2');
    });

    it('isolates errors — one failure does not prevent others from running', async () => {
      const failingHandler = vi.fn(() =>
        Promise.reject(new Error('Fail')),
      );
      executor.registerBuiltin('fail_tool', failingHandler);

      const call1 = makeCall('fail_tool', {}, 'c1');
      const call2 = makeCall('no_op', {}, 'c2');
      const defs = [makeDef('fail_tool'), makeDef('no_op')];

      const results = await executor.executeAll(
        [call1, call2],
        defs,
        CONTEXT,
      );

      expect(results).toHaveLength(2);
      expect(results[0]!.error).toBeDefined();
      expect(results[1]!.error).toBeUndefined();
    });

    it('returns an error result for calls with no matching definition', async () => {
      const call = makeCall('undefined_tool', {}, 'c1');

      const results = await executor.executeAll([call], [], CONTEXT);

      expect(results[0]!.error).toBeDefined();
      expect(results[0]!.error).toContain('undefined_tool');
    });
  });

  describe('endpoint-based tools', () => {
    it('calls the tool endpoint via POST', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: () => Promise.resolve('{"result":"done"}'),
      });
      vi.stubGlobal('fetch', mockFetch);

      const call = makeCall('api_tool', { id: '123' });
      const def = makeDef('api_tool', {
        endpoint: 'https://api.example.com/action',
      });

      const result = await executor.executeTool(call, def, CONTEXT);

      expect(result.error).toBeUndefined();
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.example.com/action',
        expect.objectContaining({ method: 'POST' }),
      );

      vi.unstubAllGlobals();
    });

    it('returns an error result when endpoint returns non-OK status', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        text: () => Promise.resolve('Service Unavailable'),
      });
      vi.stubGlobal('fetch', mockFetch);

      const call = makeCall('api_tool', {});
      const def = makeDef('api_tool', {
        endpoint: 'https://api.example.com/fail',
      });

      const result = await executor.executeTool(call, def, CONTEXT);

      expect(result.error).toBeDefined();
      expect(result.error).toContain('503');

      vi.unstubAllGlobals();
    });
  });

  describe('custom registered built-ins', () => {
    it('calls a custom registered handler', async () => {
      const handler = vi.fn().mockResolvedValue({ custom: true });
      executor.registerBuiltin('my_tool', handler);

      const call = makeCall('my_tool', { x: 1 });
      const def = makeDef('my_tool');

      const result = await executor.executeTool(call, def, CONTEXT);

      expect(handler).toHaveBeenCalledWith({ x: 1 }, CONTEXT);
      expect(result.result).toEqual({ custom: true });
    });
  });

  describe('result metadata', () => {
    it('includes callId in the result', async () => {
      const call = makeCall('no_op', {}, 'my-call-id');
      const def = makeDef('no_op');

      const result = await executor.executeTool(call, def, CONTEXT);

      expect(result.callId).toBe('my-call-id');
    });

    it('includes latencyMs as a non-negative number', async () => {
      const call = makeCall('no_op');
      const def = makeDef('no_op');

      const result = await executor.executeTool(call, def, CONTEXT);

      expect(typeof result.latencyMs).toBe('number');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });
  });
});
