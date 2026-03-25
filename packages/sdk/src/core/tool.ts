/**
 * Tool definition helpers for the ZenAgent SDK.
 *
 * Provides a `defineTool` factory that gives full TypeScript inference over
 * tool parameter types so users get type-safe tool implementations.
 *
 * TODO: implement in Sprint 1
 */

import type { ZodTypeAny, z } from 'zod';

// ---------------------------------------------------------------------------
// Tool interface
// ---------------------------------------------------------------------------

/**
 * A typed tool that an Agent can call during execution.
 *
 * @template TParams - The Zod schema describing the tool parameters.
 */
export interface Tool<TParams extends ZodTypeAny = ZodTypeAny> {
  /** Unique name used to invoke the tool (must be snake_case). */
  name: string;
  /** Human-readable description surfaced to the LLM. */
  description: string;
  /** Zod schema that describes and validates the tool parameters. */
  parameters: TParams;
  /**
   * Async function that executes the tool.
   *
   * @param params - Validated parameters inferred from `parameters` schema.
   * @returns The tool result (will be JSON-serialised for the LLM).
   */
  execute: (params: z.infer<TParams>) => Promise<unknown>;
}

// ---------------------------------------------------------------------------
// defineTool factory
// ---------------------------------------------------------------------------

/**
 * Input shape for `defineTool`.
 */
export interface ToolDefinitionInput<TParams extends ZodTypeAny> {
  name: string;
  description: string;
  parameters: TParams;
  execute: (params: z.infer<TParams>) => Promise<unknown>;
}

/**
 * Define a typed tool.
 *
 * @example
 * ```ts
 * import { defineTool } from '@zenagent/sdk';
 * import { z } from 'zod';
 *
 * export const lookupOrder = defineTool({
 *   name: 'lookupOrder',
 *   description: 'Look up an order by its ID',
 *   parameters: z.object({ orderId: z.string() }),
 *   execute: async ({ orderId }) => fetchOrder(orderId),
 * });
 * ```
 *
 * TODO: add parameter validation against the Zod schema before calling execute in Sprint 1
 */
export function defineTool<TParams extends ZodTypeAny>(
  definition: ToolDefinitionInput<TParams>,
): Tool<TParams> {
  // TODO: implement in Sprint 1 — wrap execute with Zod parse + error handling
  return definition;
}
