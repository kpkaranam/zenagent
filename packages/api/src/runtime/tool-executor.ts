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
 * Stub ToolExecutor class.
 * Invokes tools in response to LLM tool_call events.
 * Supports HTTP endpoint tools and sandboxed inline handlers.
 *
 * TODO: Implement HTTP tool invocation with timeout and retry.
 * TODO: Implement sandboxed handler execution (vm2 or isolated-vm).
 * TODO: Enforce per-tool rate limits and timeouts.
 */
export class ToolExecutor {
  /**
   * Execute a single tool call against its definition.
   */
  async executeTool(
    _call: ToolCall,
    _definition: ToolDefinition,
    _context: { workspaceId: string; agentId: string },
  ): Promise<ToolResult> {
    // TODO: implement
    return {
      callId: _call.id,
      name: _call.name,
      result: null,
      latencyMs: 0,
    };
  }

  /**
   * Execute multiple tool calls in parallel (respecting concurrency limits).
   */
  async executeAll(
    _calls: ToolCall[],
    _definitions: ToolDefinition[],
    _context: { workspaceId: string; agentId: string },
  ): Promise<ToolResult[]> {
    // TODO: implement parallel execution with individual error isolation
    return [];
  }
}
