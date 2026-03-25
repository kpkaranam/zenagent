import { Logger } from '@nestjs/common';

/**
 * Input to a single agent execution turn.
 */
export interface AgentExecutionInput {
  conversationId: string;
  agentId: string;
  workspaceId: string;
  userMessage: string;
  /** Full conversation history for context window management. */
  history: Array<{ role: string; content: string }>;
  /** Resolved agent configuration snapshot from the active version. */
  config: Record<string, unknown>;
}

/**
 * Result of a completed (non-streaming) agent execution.
 */
export interface AgentExecutionResult {
  messageId: string;
  content: string;
  toolCallCount: number;
  tokenUsage: {
    inputTokens: number;
    outputTokens: number;
  };
  latencyMs: number;
  provider: string;
  model: string;
}

/**
 * Stub AgentExecutor class.
 * Orchestrates the full agent execution loop:
 * system prompt → memory resolution → LLM call → tool execution → response streaming.
 *
 * TODO: Inject LlmGatewayService, ToolExecutor, MemoryManager, KnowledgeBaseService.
 * TODO: Implement agentic loop with tool call handling.
 * TODO: Integrate streaming output via StreamingManager.
 */
export class AgentExecutor {
  private readonly logger = new Logger(AgentExecutor.name);

  /**
   * Execute a single agent turn and return the full response.
   */
  async execute(_input: AgentExecutionInput): Promise<AgentExecutionResult> {
    // TODO: implement
    this.logger.debug(`Stub execute for agent ${_input.agentId}`);
    return {
      messageId: 'stub-message-id',
      content: 'Stub agent response',
      toolCallCount: 0,
      tokenUsage: { inputTokens: 0, outputTokens: 0 },
      latencyMs: 0,
      provider: 'openai',
      model: 'gpt-4o',
    };
  }

  /**
   * Execute a single agent turn and yield tokens as they arrive (SSE streaming).
   */
  async *executeStream(
    _input: AgentExecutionInput,
  ): AsyncGenerator<{ type: 'token' | 'tool_call' | 'tool_result' | 'done'; data: unknown }> {
    // TODO: implement
    yield { type: 'token', data: { content: 'Stub', type: 'text' } };
    yield { type: 'done', data: { messageId: 'stub-id', tokenUsage: {} } };
  }
}
