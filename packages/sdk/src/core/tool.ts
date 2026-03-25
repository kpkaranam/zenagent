/**
 * Tool definition and execution framework for the ZenAgent SDK.
 *
 * Provides:
 *   - `Tool` interface with typed input/output
 *   - `defineTool` factory that validates the tool definition
 *   - `ToolExecutor` class for registering and running tools
 *   - `zodToJsonSchema` helper for converting Zod schemas to JSON Schema
 *   - `ToolExecutionError` for wrapping handler errors
 */

import { z, type ZodSchema, type ZodTypeAny } from 'zod';

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Thrown when a tool's handler throws or when input validation fails.
 */
export class ToolExecutionError extends Error {
  constructor(
    public readonly toolName: string,
    public readonly cause: unknown,
    message?: string,
  ) {
    super(message ?? `Tool "${toolName}" execution failed: ${String(cause)}`);
    this.name = 'ToolExecutionError';
  }
}

/**
 * Thrown when tool input fails Zod validation.
 */
export class ToolValidationError extends Error {
  constructor(
    public readonly toolName: string,
    public readonly zodError: z.ZodError,
  ) {
    super(
      `Tool "${toolName}" received invalid input: ${zodError.message}`,
    );
    this.name = 'ToolValidationError';
  }
}

// ---------------------------------------------------------------------------
// Tool interface
// ---------------------------------------------------------------------------

/**
 * A typed tool that an Agent can call during execution.
 *
 * @template TInput  - The validated input type (inferred from the Zod schema).
 * @template TOutput - The return type of the handler.
 */
export interface Tool<TInput = unknown, TOutput = unknown> {
  /** Unique name used to invoke the tool (alphanumeric + hyphens, 1-64 chars). */
  name: string;
  /** Human-readable description surfaced to the LLM. */
  description: string;
  /** Zod schema that describes and validates the tool parameters. */
  parameters: ZodSchema<TInput>;
  /** Async handler that executes the tool with validated input. */
  handler: (input: TInput) => Promise<TOutput>;
  /** Optional per-tool execution timeout in milliseconds (default: 30 000). */
  timeoutMs?: number;
}

// ---------------------------------------------------------------------------
// defineTool factory
// ---------------------------------------------------------------------------

const TOOL_NAME_REGEX = /^[a-zA-Z0-9-]{1,64}$/;

/**
 * Input shape accepted by `defineTool`.
 */
export interface ToolConfig<TInput, TOutput> {
  name: string;
  description: string;
  parameters: ZodSchema<TInput>;
  handler: (input: TInput) => Promise<TOutput>;
  /** Optional timeout in milliseconds. Defaults to 30 000. */
  timeoutMs?: number;
}

/**
 * Define a typed tool, validating the name and description at creation time.
 *
 * Returns a frozen `Tool` object.
 *
 * @example
 * ```ts
 * const lookupOrder = defineTool({
 *   name: 'lookup-order',
 *   description: 'Look up an order by its ID',
 *   parameters: z.object({ orderId: z.string() }),
 *   handler: async ({ orderId }) => fetchOrder(orderId),
 * });
 * ```
 */
export function defineTool<TInput, TOutput>(
  config: ToolConfig<TInput, TOutput>,
): Tool<TInput, TOutput> {
  if (!TOOL_NAME_REGEX.test(config.name)) {
    throw new Error(
      `Invalid tool name "${config.name}". Tool names must be 1-64 characters and contain only alphanumeric characters and hyphens.`,
    );
  }

  if (!config.description || config.description.trim().length === 0) {
    throw new Error(`Tool "${config.name}" must have a non-empty description.`);
  }

  return Object.freeze({
    name: config.name,
    description: config.description,
    parameters: config.parameters,
    handler: config.handler,
    timeoutMs: config.timeoutMs,
  }) as Tool<TInput, TOutput>;
}

// ---------------------------------------------------------------------------
// zodToJsonSchema
// ---------------------------------------------------------------------------

export interface JsonSchemaObject {
  type?: string;
  description?: string;
  properties?: Record<string, JsonSchemaObject>;
  items?: JsonSchemaObject;
  required?: string[];
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  [key: string]: unknown;
}

/**
 * Convert a Zod schema to a simplified JSON Schema object suitable for
 * inclusion in LLM function calling payloads.
 *
 * Supports: string, number, boolean, object, array, enum, nullable, optional,
 * and `.describe()` annotations.
 */
export function zodToJsonSchema(schema: ZodTypeAny): JsonSchemaObject {
  // Unwrap ZodOptional / ZodNullable
  if (schema._def.typeName === 'ZodOptional') {
    return zodToJsonSchema((schema as z.ZodOptional<ZodTypeAny>).unwrap());
  }
  if (schema._def.typeName === 'ZodNullable') {
    const inner = zodToJsonSchema((schema as z.ZodNullable<ZodTypeAny>).unwrap());
    return { ...inner, nullable: true };
  }
  if (schema._def.typeName === 'ZodDefault') {
    return zodToJsonSchema((schema as z.ZodDefault<ZodTypeAny>)._def.innerType);
  }

  const description: string | undefined = schema.description;
  const base: JsonSchemaObject = description ? { description } : {};

  switch (schema._def.typeName) {
    case 'ZodString': {
      const checks = (schema._def as { checks: Array<{ kind: string; value?: number }> }).checks ?? [];
      const result: JsonSchemaObject = { ...base, type: 'string' };
      for (const check of checks) {
        if (check.kind === 'min') result.minLength = check.value;
        if (check.kind === 'max') result.maxLength = check.value;
      }
      return result;
    }

    case 'ZodNumber': {
      const checks = (schema._def as { checks: Array<{ kind: string; value?: number }> }).checks ?? [];
      const result: JsonSchemaObject = { ...base, type: 'number' };
      for (const check of checks) {
        if (check.kind === 'min') result.minimum = check.value;
        if (check.kind === 'max') result.maximum = check.value;
      }
      return result;
    }

    case 'ZodBoolean':
      return { ...base, type: 'boolean' };

    case 'ZodEnum': {
      const values = (schema._def as { values: unknown[] }).values;
      return { ...base, type: 'string', enum: values };
    }

    case 'ZodNativeEnum': {
      const nativeEnum = (schema._def as { values: Record<string, unknown> }).values;
      const enumValues = Object.values(nativeEnum);
      return { ...base, type: 'string', enum: enumValues };
    }

    case 'ZodArray': {
      const itemSchema = zodToJsonSchema(
        (schema as z.ZodArray<ZodTypeAny>).element,
      );
      return { ...base, type: 'array', items: itemSchema };
    }

    case 'ZodObject': {
      const shape = (schema as z.ZodObject<z.ZodRawShape>).shape;
      const properties: Record<string, JsonSchemaObject> = {};
      const required: string[] = [];

      for (const [key, value] of Object.entries(shape)) {
        properties[key] = zodToJsonSchema(value as ZodTypeAny);
        // A field is required unless it is Optional or has a default
        const typeName = (value as ZodTypeAny)._def.typeName;
        if (typeName !== 'ZodOptional' && typeName !== 'ZodDefault') {
          required.push(key);
        }
      }

      const result: JsonSchemaObject = {
        ...base,
        type: 'object',
        properties,
      };
      if (required.length > 0) result.required = required;
      return result;
    }

    default:
      return { ...base, type: 'string' };
  }
}

// ---------------------------------------------------------------------------
// ToolExecutor
// ---------------------------------------------------------------------------

/**
 * OpenAI-compatible function definition as returned by `getToolDefinitions`.
 */
export interface FunctionDefinition {
  name: string;
  description: string;
  parameters: JsonSchemaObject;
}

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Registry and execution engine for tools.
 */
export class ToolExecutor {
  private readonly tools = new Map<string, Tool<unknown, unknown>>();

  /**
   * Register a tool. Throws if a tool with the same name is already registered.
   */
  registerTool<TInput, TOutput>(tool: Tool<TInput, TOutput>): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`A tool named "${tool.name}" is already registered.`);
    }
    this.tools.set(tool.name, tool as Tool<unknown, unknown>);
  }

  /**
   * Check whether a tool with the given name has been registered.
   */
  hasTool(name: string): boolean {
    return this.tools.has(name);
  }

  /**
   * Execute a registered tool by name, validating the input against the tool's
   * Zod schema before calling the handler.
   *
   * @throws {ToolExecutionError} if the tool is not found or the handler throws.
   * @throws {ToolValidationError} if the input fails schema validation.
   */
  async executeTool(name: string, input: unknown): Promise<unknown> {
    const tool = this.tools.get(name);
    if (!tool) {
      throw new ToolExecutionError(name, new Error('Tool not found'), `Tool "${name}" is not registered.`);
    }

    // Validate input
    const parsed = tool.parameters.safeParse(input);
    if (!parsed.success) {
      throw new ToolValidationError(name, parsed.error);
    }

    const timeoutMs = tool.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    // Execute with timeout
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(
          new ToolExecutionError(
            name,
            new Error('Timeout'),
            `Tool "${name}" timed out after ${timeoutMs}ms.`,
          ),
        );
      }, timeoutMs);
    });

    try {
      const result = await Promise.race([
        tool.handler(parsed.data),
        timeoutPromise,
      ]);
      return result;
    } catch (err) {
      if (err instanceof ToolExecutionError || err instanceof ToolValidationError) {
        throw err;
      }
      throw new ToolExecutionError(name, err);
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  /**
   * Return all registered tools as OpenAI-compatible function definitions.
   */
  getToolDefinitions(): FunctionDefinition[] {
    return Array.from(this.tools.values()).map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: zodToJsonSchema(tool.parameters),
    }));
  }
}

// Keep legacy ToolDefinitionInput export for backward compatibility with index.ts
export type ToolDefinitionInput<TParams extends ZodTypeAny> = {
  name: string;
  description: string;
  parameters: TParams;
  execute: (params: z.infer<TParams>) => Promise<unknown>;
};
