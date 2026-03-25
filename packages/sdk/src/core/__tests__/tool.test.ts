/**
 * Tests for Tool definition and execution framework (TASK-018).
 */

import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import {
  defineTool,
  ToolExecutor,
  zodToJsonSchema,
  ToolExecutionError,
  ToolValidationError,
} from '../tool.js';

// ---------------------------------------------------------------------------
// defineTool
// ---------------------------------------------------------------------------

describe('defineTool', () => {
  it('creates a valid tool with correct properties', () => {
    const tool = defineTool({
      name: 'get-weather',
      description: 'Get the current weather for a city',
      parameters: z.object({ city: z.string() }),
      handler: async ({ city }) => ({ city, temp: 22 }),
    });

    expect(tool.name).toBe('get-weather');
    expect(tool.description).toBe('Get the current weather for a city');
    expect(typeof tool.handler).toBe('function');
  });

  it('returns a frozen tool object', () => {
    const tool = defineTool({
      name: 'my-tool',
      description: 'Does something',
      parameters: z.object({}),
      handler: async () => 'ok',
    });
    expect(Object.isFrozen(tool)).toBe(true);
  });

  it('rejects an empty tool name', () => {
    expect(() =>
      defineTool({
        name: '',
        description: 'A tool',
        parameters: z.object({}),
        handler: async () => null,
      }),
    ).toThrow(/Invalid tool name/);
  });

  it('rejects a tool name exceeding 64 characters', () => {
    expect(() =>
      defineTool({
        name: 'a'.repeat(65),
        description: 'A tool',
        parameters: z.object({}),
        handler: async () => null,
      }),
    ).toThrow(/Invalid tool name/);
  });

  it('rejects a tool name with invalid characters (spaces)', () => {
    expect(() =>
      defineTool({
        name: 'my tool',
        description: 'A tool',
        parameters: z.object({}),
        handler: async () => null,
      }),
    ).toThrow(/Invalid tool name/);
  });

  it('rejects an empty description', () => {
    expect(() =>
      defineTool({
        name: 'my-tool',
        description: '   ',
        parameters: z.object({}),
        handler: async () => null,
      }),
    ).toThrow(/non-empty description/);
  });

  it('accepts tool names with alphanumeric characters and hyphens', () => {
    expect(() =>
      defineTool({
        name: 'lookup-order-123',
        description: 'Look up an order',
        parameters: z.object({ id: z.string() }),
        handler: async ({ id }) => ({ id }),
      }),
    ).not.toThrow();
  });

  it('preserves optional timeoutMs field', () => {
    const tool = defineTool({
      name: 'slow-tool',
      description: 'A slow tool',
      parameters: z.object({}),
      handler: async () => 'done',
      timeoutMs: 5000,
    });
    expect(tool.timeoutMs).toBe(5000);
  });
});

// ---------------------------------------------------------------------------
// ToolExecutor
// ---------------------------------------------------------------------------

describe('ToolExecutor', () => {
  it('registers a tool successfully', () => {
    const executor = new ToolExecutor();
    const tool = defineTool({
      name: 'ping',
      description: 'Ping test',
      parameters: z.object({}),
      handler: async () => 'pong',
    });
    executor.registerTool(tool);
    expect(executor.hasTool('ping')).toBe(true);
  });

  it('hasTool returns false for unregistered tools', () => {
    const executor = new ToolExecutor();
    expect(executor.hasTool('nonexistent')).toBe(false);
  });

  it('throws when registering a tool with a duplicate name', () => {
    const executor = new ToolExecutor();
    const tool = defineTool({
      name: 'duplicate',
      description: 'First',
      parameters: z.object({}),
      handler: async () => null,
    });
    executor.registerTool(tool);
    expect(() => executor.registerTool(tool)).toThrow(/already registered/);
  });

  it('executes a tool and returns the handler result', async () => {
    const executor = new ToolExecutor();
    executor.registerTool(
      defineTool({
        name: 'add',
        description: 'Add two numbers',
        parameters: z.object({ a: z.number(), b: z.number() }),
        handler: async ({ a, b }) => a + b,
      }),
    );
    const result = await executor.executeTool('add', { a: 3, b: 4 });
    expect(result).toBe(7);
  });

  it('throws ToolValidationError when input fails schema validation', async () => {
    const executor = new ToolExecutor();
    executor.registerTool(
      defineTool({
        name: 'greet',
        description: 'Greet someone',
        parameters: z.object({ name: z.string() }),
        handler: async ({ name }) => `Hello, ${name}!`,
      }),
    );
    await expect(executor.executeTool('greet', { name: 42 })).rejects.toBeInstanceOf(ToolValidationError);
  });

  it('throws ToolExecutionError when tool is not registered', async () => {
    const executor = new ToolExecutor();
    await expect(executor.executeTool('missing', {})).rejects.toBeInstanceOf(ToolExecutionError);
  });

  it('wraps handler errors in ToolExecutionError', async () => {
    const executor = new ToolExecutor();
    executor.registerTool(
      defineTool({
        name: 'failing-tool',
        description: 'Always fails',
        parameters: z.object({}),
        handler: async () => {
          throw new Error('Handler blew up');
        },
      }),
    );
    await expect(executor.executeTool('failing-tool', {})).rejects.toBeInstanceOf(ToolExecutionError);
  });

  it('times out if tool exceeds configured timeout', async () => {
    const executor = new ToolExecutor();
    executor.registerTool(
      defineTool({
        name: 'slow',
        description: 'Never resolves quickly',
        parameters: z.object({}),
        handler: () => new Promise<string>((resolve) => setTimeout(() => resolve('late'), 500)),
        timeoutMs: 50,
      }),
    );
    await expect(executor.executeTool('slow', {})).rejects.toBeInstanceOf(ToolExecutionError);
  }, 2000);

  it('can register and execute multiple distinct tools', async () => {
    const executor = new ToolExecutor();
    executor.registerTool(
      defineTool({
        name: 'tool-a',
        description: 'Tool A',
        parameters: z.object({ v: z.string() }),
        handler: async ({ v }) => `A:${v}`,
      }),
    );
    executor.registerTool(
      defineTool({
        name: 'tool-b',
        description: 'Tool B',
        parameters: z.object({ v: z.number() }),
        handler: async ({ v }) => v * 2,
      }),
    );

    expect(await executor.executeTool('tool-a', { v: 'hello' })).toBe('A:hello');
    expect(await executor.executeTool('tool-b', { v: 5 })).toBe(10);
  });

  it('getToolDefinitions returns correct OpenAI function calling format', () => {
    const executor = new ToolExecutor();
    executor.registerTool(
      defineTool({
        name: 'search',
        description: 'Search the web',
        parameters: z.object({
          query: z.string().describe('The search query'),
          maxResults: z.number().optional(),
        }),
        handler: async () => [],
      }),
    );

    const defs = executor.getToolDefinitions();
    expect(defs).toHaveLength(1);
    expect(defs[0].name).toBe('search');
    expect(defs[0].description).toBe('Search the web');
    expect(defs[0].parameters.type).toBe('object');
    expect(defs[0].parameters.properties).toBeDefined();
    const props = defs[0].parameters.properties as Record<string, { type: string; description?: string }>;
    expect(props.query.type).toBe('string');
    expect(props.query.description).toBe('The search query');
  });

  it('getToolDefinitions returns empty array when no tools registered', () => {
    const executor = new ToolExecutor();
    expect(executor.getToolDefinitions()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// zodToJsonSchema
// ---------------------------------------------------------------------------

describe('zodToJsonSchema', () => {
  it('converts ZodString to JSON Schema string type', () => {
    const schema = zodToJsonSchema(z.string());
    expect(schema.type).toBe('string');
  });

  it('converts ZodNumber to JSON Schema number type', () => {
    const schema = zodToJsonSchema(z.number());
    expect(schema.type).toBe('number');
  });

  it('converts ZodBoolean to JSON Schema boolean type', () => {
    const schema = zodToJsonSchema(z.boolean());
    expect(schema.type).toBe('boolean');
  });

  it('converts ZodEnum to JSON Schema enum', () => {
    const schema = zodToJsonSchema(z.enum(['a', 'b', 'c']));
    expect(schema.enum).toEqual(['a', 'b', 'c']);
  });

  it('converts ZodArray to JSON Schema array with items', () => {
    const schema = zodToJsonSchema(z.array(z.string()));
    expect(schema.type).toBe('array');
    expect(schema.items).toBeDefined();
    expect((schema.items as { type: string }).type).toBe('string');
  });

  it('converts ZodObject with required and optional fields', () => {
    const schema = zodToJsonSchema(
      z.object({
        required: z.string(),
        optional: z.string().optional(),
      }),
    );
    expect(schema.type).toBe('object');
    expect(schema.required).toContain('required');
    expect(schema.required).not.toContain('optional');
  });

  it('includes description from .describe()', () => {
    const schema = zodToJsonSchema(z.string().describe('A user name'));
    expect(schema.description).toBe('A user name');
  });

  it('unwraps ZodOptional transparently', () => {
    const schema = zodToJsonSchema(z.string().optional());
    expect(schema.type).toBe('string');
  });
});
