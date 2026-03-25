/**
 * ServerToolExecutor — executes server-side tools during agent runs.
 *
 * Built-in tools (http_request, no_op) are registered at instantiation.
 * Agent-config tools are resolved per-execution.  All tool calls are
 * subject to a per-tool timeout (default 30 s) and errors are wrapped in
 * ToolExecutionError so the agent loop can continue rather than crash.
 */

import { Injectable, Logger } from '@nestjs/common';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * Definition of a single tool available to an agent.
 */
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, { type: string; description?: string }>;
    required?: string[];
  };
  /** HTTP endpoint template — supports {paramName} path variables. */
  endpoint?: string;
  /** Inline JavaScript handler (sandbox-executed). */
  handler?: string;
}

/**
 * A tool invocation request from the LLM.
 */
export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

/**
 * Result of a tool invocation.
 */
export interface ToolResult {
  callId: string;
  name: string;
  result: unknown;
  error?: string;
  latencyMs: number;
}

/**
 * Thrown when a tool execution fails (timeout, network error, etc.).
 * The agent loop treats these as non-fatal and forwards the error message
 * to the LLM as the tool result.
 */
export class ToolExecutionError extends Error {
  constructor(
    message: string,
    public readonly toolName: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'ToolExecutionError';
  }
}

/** Function signature for built-in tool handlers. */
type BuiltinToolHandler = (
  args: Record<string, unknown>,
  context: { workspaceId: string },
) => Promise<unknown>;

// ---------------------------------------------------------------------------
// Built-in tool implementations
// ---------------------------------------------------------------------------

/**
 * http_request — performs an outbound HTTP GET/POST call.
 *
 * Required args: url (string)
 * Optional args: method (string), body (string), headers (object)
 */
async function httpRequestHandler(
  args: Record<string, unknown>,
): Promise<unknown> {
  const url = args['url'] as string | undefined;
  if (!url) {
    throw new ToolExecutionError('http_request requires a url argument', 'http_request');
  }

  const method = (args['method'] as string | undefined)?.toUpperCase() ?? 'GET';
  const bodyStr = args['body'] as string | undefined;
  const headersArg = args['headers'] as Record<string, string> | undefined;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...headersArg,
  };

  const requestInit: RequestInit = {
    method,
    headers,
  };

  if (bodyStr && method !== 'GET' && method !== 'HEAD') {
    requestInit.body = bodyStr;
  }

  const response = await fetch(url, requestInit);
  const text = await response.text();

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }

  return {
    status: response.status,
    ok: response.ok,
    body: parsed,
  };
}

/**
 * no_op — placeholder tool that does nothing and returns success.
 * Useful as a template when defining agent tools without a real handler.
 */
async function noOpHandler(
  args: Record<string, unknown>,
): Promise<unknown> {
  return { success: true, args };
}

// ---------------------------------------------------------------------------
// ServerToolExecutor
// ---------------------------------------------------------------------------

/** Default timeout per tool call in milliseconds. */
const DEFAULT_TOOL_TIMEOUT_MS = 30_000;

/**
 * ServerToolExecutor executes tools in response to LLM tool_call events.
 *
 * It maintains a registry of built-in handlers and delegates to them (or to
 * HTTP endpoint tools) when the agent loop calls executeTool / executeAll.
 */
@Injectable()
export class ServerToolExecutor {
  private readonly logger = new Logger(ServerToolExecutor.name);
  private readonly builtins = new Map<string, BuiltinToolHandler>();

  constructor() {
    this._registerBuiltins();
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /**
   * Execute a single tool call against its definition.
   *
   * @param call       - The LLM's tool call (id, name, arguments).
   * @param definition - The tool's definition from the agent config.
   * @param context    - Execution context (workspaceId for isolation).
   * @param timeoutMs  - Per-call timeout in ms (default 30 s).
   * @returns          The tool result including latency.
   */
  async executeTool(
    call: ToolCall,
    definition: ToolDefinition,
    context: { workspaceId: string },
    timeoutMs = DEFAULT_TOOL_TIMEOUT_MS,
  ): Promise<ToolResult> {
    const start = Date.now();

    this.logger.debug(
      `Executing tool ${call.name} (callId=${call.id}) in workspace ${context.workspaceId}`,
    );

    try {
      const result = await this._executeWithTimeout(
        call,
        definition,
        context,
        timeoutMs,
      );
      const latencyMs = Date.now() - start;

      this.logger.debug(
        `Tool ${call.name} succeeded in ${latencyMs}ms`,
      );

      return {
        callId: call.id,
        name: call.name,
        result,
        latencyMs,
      };
    } catch (err) {
      const latencyMs = Date.now() - start;
      const message =
        err instanceof ToolExecutionError
          ? err.message
          : `Tool ${call.name} failed: ${err instanceof Error ? err.message : String(err)}`;

      this.logger.warn(
        `Tool ${call.name} failed (callId=${call.id}) after ${latencyMs}ms: ${message}`,
      );

      return {
        callId: call.id,
        name: call.name,
        result: null,
        error: message,
        latencyMs,
      };
    }
  }

  /**
   * Execute multiple tool calls in parallel with individual error isolation.
   *
   * Each tool call is executed independently — a failure in one does not
   * prevent the others from completing.
   *
   * @param calls       - Array of LLM tool calls.
   * @param definitions - Tool definitions indexed by name.
   * @param context     - Execution context.
   * @returns           Array of results in the same order as calls.
   */
  async executeAll(
    calls: ToolCall[],
    definitions: ToolDefinition[],
    context: { workspaceId: string },
  ): Promise<ToolResult[]> {
    const defMap = new Map(definitions.map((d) => [d.name, d]));

    return Promise.all(
      calls.map((call) => {
        const def = defMap.get(call.name);
        if (!def) {
          const latencyMs = 0;
          return Promise.resolve<ToolResult>({
            callId: call.id,
            name: call.name,
            result: null,
            error: `No definition found for tool "${call.name}"`,
            latencyMs,
          });
        }
        return this.executeTool(call, def, context);
      }),
    );
  }

  /**
   * Register a custom built-in tool handler.
   * Used in tests or for platform extensions.
   *
   * @param name    - Tool name to register.
   * @param handler - Async handler function.
   */
  registerBuiltin(name: string, handler: BuiltinToolHandler): void {
    this.builtins.set(name, handler);
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /** Register platform built-in tools. */
  private _registerBuiltins(): void {
    this.builtins.set('http_request', httpRequestHandler);
    this.builtins.set('no_op', noOpHandler);
  }

  /**
   * Dispatch to the correct handler and enforce the timeout.
   */
  private async _executeWithTimeout(
    call: ToolCall,
    definition: ToolDefinition,
    context: { workspaceId: string },
    timeoutMs: number,
  ): Promise<unknown> {
    const execution = this._dispatch(call, definition, context);

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(
        () =>
          reject(
            new ToolExecutionError(
              `Tool "${call.name}" timed out after ${timeoutMs}ms`,
              call.name,
            ),
          ),
        timeoutMs,
      ),
    );

    return Promise.race([execution, timeout]);
  }

  /**
   * Resolve and invoke the correct handler for a tool call:
   *   1. If the definition has an `endpoint`, call it via HTTP.
   *   2. If the tool name matches a registered built-in, use that.
   *   3. Otherwise throw a ToolExecutionError.
   */
  private async _dispatch(
    call: ToolCall,
    definition: ToolDefinition,
    context: { workspaceId: string },
  ): Promise<unknown> {
    // HTTP endpoint tool.
    if (definition.endpoint) {
      return this._callEndpoint(call, definition);
    }

    // Built-in tool.
    const builtin = this.builtins.get(call.name);
    if (builtin) {
      return builtin(call.arguments, context);
    }

    throw new ToolExecutionError(
      `No handler found for tool "${call.name}". Register it as a built-in or provide an endpoint.`,
      call.name,
    );
  }

  /**
   * Invoke an HTTP endpoint-based tool.
   * Substitutes {paramName} path variables from the call arguments.
   */
  private async _callEndpoint(
    call: ToolCall,
    definition: ToolDefinition,
  ): Promise<unknown> {
    let url = definition.endpoint!;

    // Substitute path variables.
    for (const [key, value] of Object.entries(call.arguments)) {
      url = url.replace(`{${key}}`, encodeURIComponent(String(value)));
    }

    // Pass remaining args as query string for GET or body for POST.
    const method = 'POST';
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(call.arguments),
    });

    if (!response.ok) {
      throw new ToolExecutionError(
        `Endpoint ${url} returned HTTP ${response.status}`,
        call.name,
      );
    }

    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
}

/**
 * Legacy export alias for backwards compatibility.
 */
export { ServerToolExecutor as ToolExecutor };
