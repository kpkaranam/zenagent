/**
 * Agent class — the core execution engine for the ZenAgent SDK.
 *
 * Implements the ReAct (Reason + Act) pattern:
 *   1. Add user message to memory
 *   2. Build LLM request from memory + system prompt + tool definitions
 *   3. Call LLM provider
 *   4. If the LLM returns tool calls → execute them, add results, loop back
 *   5. If the LLM returns text → return/yield the response
 */

import type { AgentConfig } from '@zenagent/shared';
import type { LLMProvider, LLMToolCall } from '../providers/base.js';
import { ToolExecutor, type Tool } from './tool.js';
import {
  createMemoryStrategy,
  type MemoryStrategy,
  type ChatMessage,
} from './memory.js';

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Thrown when the Agent encounters an unrecoverable error during execution.
 */
export class AgentError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'AgentError';
  }
}

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** Options passed to a single run() or stream() call. */
export interface RunOptions {
  /** Optional conversation identifier for routing / logging. */
  conversationId?: string;
  /** Arbitrary metadata attached to the run. */
  metadata?: Record<string, unknown>;
  /**
   * Maximum number of tool-call → LLM iterations before aborting.
   * Defaults to 10.
   */
  maxIterations?: number;
  /** AbortSignal to cancel an in-flight run. */
  signal?: AbortSignal;
}

/** Final result of a run() call. */
export interface AgentResponse {
  content: string;
  toolCalls?: Array<{ name: string; input: unknown; output: unknown }>;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  iterations: number;
}

/** Events emitted by stream(). */
export type AgentStreamEvent =
  | { type: 'text'; content: string }
  | { type: 'tool_call_start'; name: string; input: unknown }
  | { type: 'tool_call_end'; name: string; output: unknown }
  | { type: 'done'; response: AgentResponse }
  | { type: 'error'; error: Error };

/** Constructor options for the Agent. */
export interface AgentOptions {
  provider?: LLMProvider;
  tools?: Tool[];
}

// ---------------------------------------------------------------------------
// Message type (used by getHistory)
// ---------------------------------------------------------------------------

export type { ChatMessage as Message } from './memory.js';

// ---------------------------------------------------------------------------
// Agent
// ---------------------------------------------------------------------------

const DEFAULT_MAX_ITERATIONS = 10;

/**
 * The Agent class wraps an AgentConfig and provides methods to run the agent
 * locally during development or as a serializable unit for platform deployment.
 */
export class Agent {
  readonly config: AgentConfig;
  private readonly toolExecutor: ToolExecutor;
  private readonly memory: MemoryStrategy;
  private readonly provider: LLMProvider;

  constructor(config: AgentConfig, options: AgentOptions = {}) {
    this.config = config;

    if (!options.provider) {
      // Allow construction without a provider for serialisation / config-only use cases.
      // run() and stream() will throw if no provider is set.
      this.provider = null as unknown as LLMProvider;
    } else {
      this.provider = options.provider;
    }

    // Build ToolExecutor and register supplied tools
    this.toolExecutor = new ToolExecutor();
    for (const tool of options.tools ?? []) {
      this.toolExecutor.registerTool(tool);
    }

    // Build memory from config (defaults to sliding-window / 20)
    const memoryConfig = config.memory ?? { strategy: 'sliding-window' as const };
    this.memory = createMemoryStrategy({
      strategy: memoryConfig.strategy,
      maxMessages: memoryConfig.maxMessages,
    });
  }

  // -------------------------------------------------------------------------
  // run()
  // -------------------------------------------------------------------------

  /**
   * Run a single conversation turn and return the full assistant response.
   *
   * Persists conversation history across calls — call reset() to start fresh.
   */
  async run(input: string, options: RunOptions = {}): Promise<AgentResponse> {
    this._requireProvider();
    this._checkAbort(options.signal);

    const maxIterations = options.maxIterations ?? DEFAULT_MAX_ITERATIONS;

    // Add user message to memory
    this.memory.addMessage({ role: 'user', content: input });

    const cumulativeUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    const toolCallLog: Array<{ name: string; input: unknown; output: unknown }> = [];
    let iterations = 0;

    while (iterations < maxIterations) {
      this._checkAbort(options.signal);
      iterations++;

      const request = this._buildRequest();

      let response;
      try {
        response = await this.provider.chat(request);
      } catch (err) {
        throw new AgentError(
          `LLM provider error: ${err instanceof Error ? err.message : String(err)}`,
          err,
        );
      }

      // Accumulate usage
      if (response.usage) {
        cumulativeUsage.promptTokens += response.usage.promptTokens;
        cumulativeUsage.completionTokens += response.usage.completionTokens;
        cumulativeUsage.totalTokens += response.usage.totalTokens;
      }

      // No tool calls — final response
      if (!response.toolCalls || response.toolCalls.length === 0) {
        this.memory.addMessage({ role: 'assistant', content: response.content });
        return {
          content: response.content,
          toolCalls: toolCallLog.length > 0 ? toolCallLog : undefined,
          usage: cumulativeUsage,
          iterations,
        };
      }

      // Has tool calls — execute them and loop
      const assistantContent = response.content ?? '';
      const toolCallsForMemory = this._toolCallsToMemoryContent(response.toolCalls);
      this.memory.addMessage({
        role: 'assistant',
        content: assistantContent + toolCallsForMemory,
      });

      for (const toolCall of response.toolCalls) {
        this._checkAbort(options.signal);

        const toolInput = typeof toolCall.arguments === 'string'
          ? this._parseJson(toolCall.arguments)
          : toolCall.arguments;

        let toolOutput: unknown;
        try {
          toolOutput = await this.toolExecutor.executeTool(toolCall.name, toolInput);
        } catch (err) {
          // Tool errors are non-fatal — report the error as the tool result
          toolOutput = { error: err instanceof Error ? err.message : String(err) };
        }

        toolCallLog.push({ name: toolCall.name, input: toolInput, output: toolOutput });

        this.memory.addMessage({
          role: 'tool',
          content: JSON.stringify(toolOutput),
        });
      }
    }

    // Exceeded max iterations
    throw new AgentError(
      `Agent exceeded maxIterations (${maxIterations}) without producing a final response.`,
    );
  }

  // -------------------------------------------------------------------------
  // stream()
  // -------------------------------------------------------------------------

  /**
   * Stream a single conversation turn, yielding events as they arrive.
   *
   * Yields:
   *   - { type: 'text', content } — text delta chunks
   *   - { type: 'tool_call_start', name, input } — before executing a tool
   *   - { type: 'tool_call_end', name, output } — after executing a tool
   *   - { type: 'done', response } — final summary (always last)
   *   - { type: 'error', error } — on unrecoverable error
   */
  async *stream(input: string, options: RunOptions = {}): AsyncGenerator<AgentStreamEvent> {
    try {
      this._requireProvider();
      this._checkAbort(options.signal);
    } catch (err) {
      yield { type: 'error', error: err instanceof Error ? err : new AgentError(String(err)) };
      return;
    }

    const maxIterations = options.maxIterations ?? DEFAULT_MAX_ITERATIONS;

    this.memory.addMessage({ role: 'user', content: input });

    const cumulativeUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    const toolCallLog: Array<{ name: string; input: unknown; output: unknown }> = [];
    let iterations = 0;
    let finalContent = '';

    while (iterations < maxIterations) {
      try {
        this._checkAbort(options.signal);
      } catch (err) {
        yield { type: 'error', error: err instanceof Error ? err : new AgentError(String(err)) };
        return;
      }

      iterations++;

      const request = this._buildRequest();
      let accumulatedContent = '';
      const pendingToolCalls: LLMToolCall[] = [];

      try {
        for await (const chunk of this.provider.stream(request)) {
          if (chunk.delta) {
            accumulatedContent += chunk.delta;
            yield { type: 'text', content: chunk.delta };
          }

          if (chunk.usage) {
            cumulativeUsage.promptTokens += chunk.usage.promptTokens;
            cumulativeUsage.completionTokens += chunk.usage.completionTokens;
            cumulativeUsage.totalTokens += chunk.usage.totalTokens;
          }

          if (chunk.done) {
            break;
          }
        }
      } catch (err) {
        const agentErr = new AgentError(
          `LLM provider error: ${err instanceof Error ? err.message : String(err)}`,
          err,
        );
        yield { type: 'error', error: agentErr };
        return;
      }

      // If no tool calls were accumulated during streaming, we're done
      if (pendingToolCalls.length === 0) {
        finalContent = accumulatedContent;
        this.memory.addMessage({ role: 'assistant', content: finalContent });

        yield {
          type: 'done',
          response: {
            content: finalContent,
            toolCalls: toolCallLog.length > 0 ? toolCallLog : undefined,
            usage: cumulativeUsage,
            iterations,
          },
        };
        return;
      }

      // Execute tool calls from streaming
      this.memory.addMessage({
        role: 'assistant',
        content: accumulatedContent + this._toolCallsToMemoryContent(pendingToolCalls),
      });

      for (const toolCall of pendingToolCalls) {
        try {
          this._checkAbort(options.signal);
        } catch (err) {
          yield { type: 'error', error: err instanceof Error ? err : new AgentError(String(err)) };
          return;
        }

        const toolInput = typeof toolCall.arguments === 'string'
          ? this._parseJson(toolCall.arguments)
          : toolCall.arguments;

        yield { type: 'tool_call_start', name: toolCall.name, input: toolInput };

        let toolOutput: unknown;
        try {
          toolOutput = await this.toolExecutor.executeTool(toolCall.name, toolInput);
        } catch (err) {
          toolOutput = { error: err instanceof Error ? err.message : String(err) };
        }

        yield { type: 'tool_call_end', name: toolCall.name, output: toolOutput };
        toolCallLog.push({ name: toolCall.name, input: toolInput, output: toolOutput });

        this.memory.addMessage({
          role: 'tool',
          content: JSON.stringify(toolOutput),
        });
      }
    }

    // Exceeded max iterations
    const iterErr = new AgentError(
      `Agent exceeded maxIterations (${maxIterations}) without producing a final response.`,
    );
    yield { type: 'error', error: iterErr };
  }

  // -------------------------------------------------------------------------
  // reset() / getHistory()
  // -------------------------------------------------------------------------

  /** Clear all stored conversation history. */
  reset(): void {
    this.memory.clear();
  }

  /** Return the current conversation history. */
  getHistory(): ChatMessage[] {
    return this.memory.getMessages();
  }

  // -------------------------------------------------------------------------
  // Serialisation
  // -------------------------------------------------------------------------

  /** Serialize the agent configuration for `POST /v1/agents/:id/deploy`. */
  toJSON(): AgentConfig {
    return this.config;
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private _buildRequest() {
    const messages = this.memory.getMessages();

    // Prepend system message if not already first
    const hasSystem = messages.length > 0 && messages[0].role === 'system';
    const fullMessages: ChatMessage[] = hasSystem
      ? messages
      : [{ role: 'system', content: this.config.systemPrompt }, ...messages];

    const toolDefs = this.toolExecutor.getToolDefinitions();

    return {
      messages: fullMessages,
      model: this.config.llm.model,
      temperature: this.config.llm.temperature,
      maxTokens: this.config.llm.maxTokens,
      tools: toolDefs.length > 0 ? toolDefs : undefined,
    };
  }

  private _requireProvider(): void {
    if (!this.provider) {
      throw new AgentError(
        'Agent requires an LLMProvider. Pass one via options.provider when constructing the Agent.',
      );
    }
  }

  private _checkAbort(signal?: AbortSignal): void {
    if (signal?.aborted) {
      throw new AgentError('Run was aborted.');
    }
  }

  private _parseJson(str: string): unknown {
    try {
      return JSON.parse(str);
    } catch {
      return str;
    }
  }

  private _toolCallsToMemoryContent(toolCalls: LLMToolCall[]): string {
    if (toolCalls.length === 0) return '';
    return '\n[tool_calls:' + JSON.stringify(toolCalls.map((tc) => ({ id: tc.id, name: tc.name }))) + ']';
  }
}
