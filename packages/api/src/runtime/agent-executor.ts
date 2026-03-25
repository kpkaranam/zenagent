/**
 * AgentExecutor — server-side execution engine for deployed ZenAgent agents.
 *
 * Implements the ReAct (Reason + Act) pattern:
 *   1. Build messages from system prompt + conversation history + user message
 *   2. Apply memory strategy to trim messages if needed
 *   3. (On first iteration only) Perform RAG retrieval if agent has a KB configured
 *   4. Call LLM gateway with messages + tool definitions
 *   5. If tool_calls in response: execute tools, add results, loop back to 4
 *   6. If text response: return / yield the result
 *
 * This is the backend counterpart to the SDK's Agent class and runs inside
 * the NestJS application rather than in user code.
 */

import { Injectable, Logger } from '@nestjs/common';
import type { AgentConfig } from '@zenagent/shared';
import type { LLMChatRequest } from '@zenagent/sdk';
import { LlmGatewayService } from '../modules/llm-gateway/llm-gateway.service.js';
import {
  ServerToolExecutor,
  type ToolCall,
  type ToolDefinition,
} from './tool-executor.js';
import {
  ServerMemoryManager,
  type ConversationMessage,
} from './memory-manager.js';
import type { RetrievalService, RetrievalResult } from '../modules/knowledge-base/retrieval.service.js';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * Parameters for a single agent execution turn.
 */
export interface ExecuteParams {
  /** Full agent configuration from the deployed version. */
  agentConfig: AgentConfig;
  /** Workspace that owns the agent. */
  workspaceId: string;
  /** Conversation being continued. */
  conversationId: string;
  /** The new user message to process. */
  userMessage: string;
  /** Conversation history loaded from the database (optional). */
  existingMessages?: ConversationMessage[];
  /** Maximum tool-call iterations before aborting. Defaults to 10. */
  maxIterations?: number;
  /** AbortSignal to cancel an in-flight execution. */
  signal?: AbortSignal;
  /**
   * Optional knowledge base ID. When provided, RAG retrieval is performed
   * before the first LLM call and the context is injected into the system prompt.
   */
  knowledgeBaseId?: string;
}

/**
 * Result of a completed non-streaming agent execution.
 */
export interface ExecuteResult {
  content: string;
  toolCalls?: Array<{ name: string; input: unknown; output: unknown }>;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  iterations: number;
  /** Sources used during RAG retrieval (present when KB context was injected). */
  sources?: Array<{ documentName: string; chunkIndex: number; score: number }>;
}

/**
 * Events emitted by the streaming execution generator.
 */
export type ExecuteStreamEvent =
  | { type: 'text'; content: string }
  | { type: 'tool_call_start'; name: string; input: unknown }
  | { type: 'tool_call_end'; name: string; output: unknown }
  | { type: 'done'; result: ExecuteResult }
  | { type: 'error'; error: Error };

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Thrown when the executor encounters an unrecoverable error.
 */
export class AgentExecutorError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'AgentExecutorError';
  }
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_MAX_ITERATIONS = 10;

const KB_SYSTEM_PROMPT_SECTION = `
## Relevant Knowledge
Use the following information to answer the user's question. Cite sources when applicable.

`;

// ---------------------------------------------------------------------------
// AgentExecutor
// ---------------------------------------------------------------------------

/**
 * AgentExecutor orchestrates the server-side ReAct loop.
 *
 * Injected via NestJS DI — use RuntimeModule to wire dependencies.
 */
@Injectable()
export class AgentExecutor {
  private readonly logger = new Logger(AgentExecutor.name);

  constructor(
    private readonly llmGateway: LlmGatewayService,
    private readonly toolExecutor: ServerToolExecutor,
    private readonly memoryManager: ServerMemoryManager,
    private readonly retrievalService?: RetrievalService,
  ) {}

  // -------------------------------------------------------------------------
  // execute() — non-streaming
  // -------------------------------------------------------------------------

  /**
   * Execute a full agent turn and return the complete response.
   *
   * @param params - Execution parameters including agent config and user message.
   * @returns      The agent's final response with tool call log and token usage.
   * @throws       AgentExecutorError on LLM failure or max-iterations exceeded.
   */
  async execute(params: ExecuteParams): Promise<ExecuteResult> {
    const {
      agentConfig,
      workspaceId,
      userMessage,
      existingMessages = [],
      maxIterations = DEFAULT_MAX_ITERATIONS,
      signal,
      knowledgeBaseId,
    } = params;

    this._checkAbort(signal);

    // Build initial message list.
    const messages: ConversationMessage[] = [
      ...this._buildSystemMessages(agentConfig),
      ...existingMessages.filter((m) => m.role !== 'system'),
      { role: 'user', content: userMessage },
    ];

    // Apply memory strategy.
    const memoryConfig = agentConfig.memory ?? { strategy: 'sliding-window' as const };
    const trimmedMessages = this.memoryManager.applyStrategy(messages, {
      strategy: memoryConfig.strategy,
      windowSize: memoryConfig.maxMessages,
    });

    // Perform RAG retrieval on the first iteration when a KB is configured.
    let ragSources: RetrievalResult[] = [];
    let workingMessages = [...trimmedMessages];

    if (knowledgeBaseId) {
      const { messages: messagesWithContext, sources } =
        await this._injectKbContext(workingMessages, userMessage, knowledgeBaseId, workspaceId, agentConfig);
      workingMessages = messagesWithContext;
      ragSources = sources;
    }

    // Resolve tool definitions, auto-registering kb_search when KB is configured.
    const toolDefs = this._buildToolDefinitions(agentConfig, knowledgeBaseId, workspaceId);

    const cumulativeUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    const toolCallLog: Array<{ name: string; input: unknown; output: unknown }> = [];
    let iterations = 0;

    while (iterations < maxIterations) {
      this._checkAbort(signal);
      iterations++;

      const request = this._buildLlmRequest(agentConfig, workingMessages, toolDefs);

      let response;
      try {
        response = await this.llmGateway.chat(workspaceId, request);
      } catch (err) {
        throw new AgentExecutorError(
          `LLM gateway error on iteration ${iterations}: ${
            err instanceof Error ? err.message : String(err)
          }`,
          err,
        );
      }

      // Accumulate usage.
      if (response.usage) {
        cumulativeUsage.promptTokens += response.usage.promptTokens ?? 0;
        cumulativeUsage.completionTokens += response.usage.completionTokens ?? 0;
        cumulativeUsage.totalTokens += response.usage.totalTokens ?? 0;
      }

      const hasToolCalls =
        response.toolCalls && response.toolCalls.length > 0;

      if (!hasToolCalls) {
        // Final text response.
        this.logger.debug(
          `Agent produced final response after ${iterations} iteration(s)`,
        );

        const result: ExecuteResult = {
          content: response.content,
          toolCalls: toolCallLog.length > 0 ? toolCallLog : undefined,
          usage: cumulativeUsage,
          iterations,
        };

        // Attach source citations if KB context was used.
        if (ragSources.length > 0) {
          result.sources = ragSources.map((r) => ({
            documentName: r.documentName,
            chunkIndex: r.chunkIndex,
            score: r.score,
          }));
        }

        return result;
      }

      // Add assistant message with tool call annotations.
      workingMessages.push({
        role: 'assistant',
        content: response.content ?? '',
      });

      // Execute each tool call.
      for (const tc of response.toolCalls!) {
        this._checkAbort(signal);

        const toolCall: ToolCall = {
          id: tc.id,
          name: tc.name,
          arguments:
            typeof tc.arguments === 'string'
              ? this._parseJson(tc.arguments)
              : (tc.arguments as Record<string, unknown>),
        };

        const def = toolDefs.find((d) => d.name === toolCall.name);

        let toolOutput: unknown;
        if (!def) {
          toolOutput = { error: `Tool "${toolCall.name}" is not defined in the agent config` };
        } else {
          const result = await this.toolExecutor.executeTool(
            toolCall,
            def,
            { workspaceId },
          );
          toolOutput = result.error
            ? { error: result.error }
            : result.result;
        }

        toolCallLog.push({
          name: toolCall.name,
          input: toolCall.arguments,
          output: toolOutput,
        });

        workingMessages.push({
          role: 'tool',
          content: JSON.stringify(toolOutput),
        });
      }
    }

    throw new AgentExecutorError(
      `Agent exceeded maxIterations (${maxIterations}) without producing a final response.`,
    );
  }

  // -------------------------------------------------------------------------
  // executeStream() — streaming
  // -------------------------------------------------------------------------

  /**
   * Execute a full agent turn and yield events as they occur.
   *
   * Yields:
   *   - { type: 'text', content } — text delta chunks from the LLM
   *   - { type: 'tool_call_start', name, input } — before executing a tool
   *   - { type: 'tool_call_end', name, output } — after executing a tool
   *   - { type: 'done', result } — final summary (always last on success)
   *   - { type: 'error', error } — on unrecoverable error
   *
   * @param params - Execution parameters.
   * @yields       ExecuteStreamEvent objects.
   */
  async *executeStream(
    params: ExecuteParams,
  ): AsyncGenerator<ExecuteStreamEvent> {
    const {
      agentConfig,
      workspaceId,
      userMessage,
      existingMessages = [],
      maxIterations = DEFAULT_MAX_ITERATIONS,
      signal,
      knowledgeBaseId,
    } = params;

    try {
      this._checkAbort(signal);
    } catch (err) {
      yield {
        type: 'error',
        error: err instanceof Error ? err : new AgentExecutorError(String(err)),
      };
      return;
    }

    // Build initial message list.
    const messages: ConversationMessage[] = [
      ...this._buildSystemMessages(agentConfig),
      ...existingMessages.filter((m) => m.role !== 'system'),
      { role: 'user', content: userMessage },
    ];

    const memoryConfig = agentConfig.memory ?? { strategy: 'sliding-window' as const };
    const trimmedMessages = this.memoryManager.applyStrategy(messages, {
      strategy: memoryConfig.strategy,
      windowSize: memoryConfig.maxMessages,
    });

    // Perform RAG retrieval on the first iteration when a KB is configured.
    let ragSources: RetrievalResult[] = [];
    let workingMessages = [...trimmedMessages];

    if (knowledgeBaseId) {
      try {
        const { messages: messagesWithContext, sources } =
          await this._injectKbContext(workingMessages, userMessage, knowledgeBaseId, workspaceId, agentConfig);
        workingMessages = messagesWithContext;
        ragSources = sources;
      } catch (err) {
        this.logger.warn(
          `RAG retrieval failed for KB ${knowledgeBaseId}, continuing without context: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        // Graceful fallback: continue without KB context.
      }
    }

    // Resolve tool definitions, auto-registering kb_search when KB is configured.
    const toolDefs = this._buildToolDefinitions(agentConfig, knowledgeBaseId, workspaceId);

    const cumulativeUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    const toolCallLog: Array<{ name: string; input: unknown; output: unknown }> = [];
    let iterations = 0;

    while (iterations < maxIterations) {
      try {
        this._checkAbort(signal);
      } catch (err) {
        yield {
          type: 'error',
          error: err instanceof Error ? err : new AgentExecutorError(String(err)),
        };
        return;
      }

      iterations++;

      const request = this._buildLlmRequest(agentConfig, workingMessages, toolDefs);

      // Use the streaming LLM path.
      let accumulatedContent = '';
      let streamedToolCalls: Array<{
        id: string;
        name: string;
        arguments: string;
      }> = [];

      try {
        for await (const chunk of this.llmGateway.stream(workspaceId, request)) {
          if (signal?.aborted) {
            yield {
              type: 'error',
              error: new AgentExecutorError('Run was aborted.'),
            };
            return;
          }

          if (chunk.delta) {
            accumulatedContent += chunk.delta;
            yield { type: 'text', content: chunk.delta };
          }

          if (chunk.usage) {
            cumulativeUsage.promptTokens += chunk.usage.promptTokens ?? 0;
            cumulativeUsage.completionTokens += chunk.usage.completionTokens ?? 0;
            cumulativeUsage.totalTokens += chunk.usage.totalTokens ?? 0;
          }

          // Collect streaming tool calls if the provider surfaces them.
          if ((chunk as Record<string, unknown>)['toolCalls']) {
            streamedToolCalls = (chunk as Record<string, unknown>)['toolCalls'] as typeof streamedToolCalls;
          }

          if (chunk.done) {
            break;
          }
        }
      } catch (err) {
        const agentErr = new AgentExecutorError(
          `LLM gateway stream error: ${err instanceof Error ? err.message : String(err)}`,
          err,
        );
        yield { type: 'error', error: agentErr };
        return;
      }

      // If no tool calls accumulated, this is the final text response.
      if (streamedToolCalls.length === 0) {
        const result: ExecuteResult = {
          content: accumulatedContent,
          toolCalls: toolCallLog.length > 0 ? toolCallLog : undefined,
          usage: cumulativeUsage,
          iterations,
        };

        // Attach source citations if KB context was used.
        if (ragSources.length > 0) {
          result.sources = ragSources.map((r) => ({
            documentName: r.documentName,
            chunkIndex: r.chunkIndex,
            score: r.score,
          }));
        }

        yield { type: 'done', result };
        return;
      }

      // Has tool calls — add assistant message and execute them.
      workingMessages.push({ role: 'assistant', content: accumulatedContent });

      for (const tc of streamedToolCalls) {
        try {
          this._checkAbort(signal);
        } catch (err) {
          yield {
            type: 'error',
            error: err instanceof Error ? err : new AgentExecutorError(String(err)),
          };
          return;
        }

        const toolArgs = this._parseJson(tc.arguments) as Record<string, unknown>;
        const toolCall: ToolCall = {
          id: tc.id,
          name: tc.name,
          arguments: toolArgs,
        };

        yield { type: 'tool_call_start', name: tc.name, input: toolArgs };

        const def = toolDefs.find((d) => d.name === tc.name);
        let toolOutput: unknown;

        if (!def) {
          toolOutput = { error: `Tool "${tc.name}" is not defined in the agent config` };
        } else {
          const result = await this.toolExecutor.executeTool(
            toolCall,
            def,
            { workspaceId },
          );
          toolOutput = result.error ? { error: result.error } : result.result;
        }

        yield { type: 'tool_call_end', name: tc.name, output: toolOutput };
        toolCallLog.push({ name: tc.name, input: toolArgs, output: toolOutput });

        workingMessages.push({
          role: 'tool',
          content: JSON.stringify(toolOutput),
        });
      }
    }

    // Exceeded max iterations.
    yield {
      type: 'error',
      error: new AgentExecutorError(
        `Agent exceeded maxIterations (${maxIterations}) without producing a final response.`,
      ),
    };
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /**
   * Perform RAG retrieval for the given knowledge base and inject the context
   * into the system prompt.  Only called on the first iteration.
   *
   * If retrieval returns no results above the minimum score threshold, the
   * messages are returned unchanged.  Any retrieval error is swallowed with a
   * warning so the agent can still respond without KB context.
   *
   * @param messages         - Current message list (before injection).
   * @param query            - The user message used as the search query.
   * @param knowledgeBaseId  - UUID of the knowledge base to search.
   * @param workspaceId      - Workspace UUID for ownership verification.
   * @param agentConfig      - Agent configuration (for system prompt).
   * @returns Object with the (possibly modified) message list and retrieved sources.
   */
  private async _injectKbContext(
    messages: ConversationMessage[],
    query: string,
    knowledgeBaseId: string,
    workspaceId: string,
    agentConfig: AgentConfig,
  ): Promise<{ messages: ConversationMessage[]; sources: RetrievalResult[] }> {
    if (!this.retrievalService) {
      return { messages, sources: [] };
    }

    let results: RetrievalResult[] = [];
    try {
      results = await this.retrievalService.search({
        knowledgeBaseId,
        query,
        workspaceId,
      });
    } catch (err) {
      this.logger.warn(
        `KB retrieval search failed for KB ${knowledgeBaseId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return { messages, sources: [] };
    }

    if (results.length === 0) {
      this.logger.debug(
        `No relevant KB results found for KB ${knowledgeBaseId}; skipping context injection`,
      );
      return { messages, sources: [] };
    }

    const context = this.retrievalService.buildContext(results);
    if (!context) {
      return { messages, sources: [] };
    }

    // Build the augmented system prompt.
    const originalSystemPrompt = agentConfig.systemPrompt ?? '';
    const augmentedSystemPrompt =
      originalSystemPrompt +
      KB_SYSTEM_PROMPT_SECTION +
      context;

    // Replace or insert the system message at position 0.
    const updatedMessages = messages.map((m) =>
      m.role === 'system' ? { ...m, content: augmentedSystemPrompt } : m,
    );

    // If there was no system message, prepend one.
    if (!messages.some((m) => m.role === 'system')) {
      updatedMessages.unshift({ role: 'system', content: augmentedSystemPrompt });
    }

    this.logger.debug(
      `Injected KB context from ${results.length} chunk(s) for KB ${knowledgeBaseId}`,
    );

    return { messages: updatedMessages, sources: results };
  }

  /**
   * Build the effective tool definitions for this execution turn.
   *
   * When a knowledge base ID is provided and a RetrievalService is available,
   * a built-in `kb_search` tool is automatically appended so the agent can
   * perform additional mid-conversation searches.
   *
   * @param agentConfig      - Agent configuration (contains user-defined tools).
   * @param knowledgeBaseId  - Optional KB UUID to auto-register kb_search for.
   * @param workspaceId      - Workspace UUID for kb_search context.
   * @returns Array of tool definitions for this execution.
   */
  private _buildToolDefinitions(
    agentConfig: AgentConfig,
    knowledgeBaseId: string | undefined,
    workspaceId: string,
  ): ToolDefinition[] {
    const toolDefs = (agentConfig.tools ?? []) as unknown as ToolDefinition[];

    if (!knowledgeBaseId || !this.retrievalService) {
      return toolDefs;
    }

    // Register the kb_search built-in with the tool executor for this execution.
    const retrievalService = this.retrievalService;
    this.toolExecutor.registerBuiltin(
      'kb_search',
      async (args: Record<string, unknown>) => {
        const query = args['query'] as string;
        const topK = args['topK'] as number | undefined;

        if (!query) {
          return { error: 'kb_search requires a query argument' };
        }

        const results = await retrievalService.search({
          knowledgeBaseId,
          query,
          topK,
          workspaceId,
        });

        return results.map((r) => ({
          content: r.content,
          source: r.documentName,
          score: r.score,
        }));
      },
    );

    const kbSearchDef: ToolDefinition = {
      name: 'kb_search',
      description: 'Search the knowledge base for relevant information',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'The search query',
          },
          topK: {
            type: 'number',
            description: 'Maximum number of results to return (optional, default 5)',
          },
        },
        required: ['query'],
      },
    };

    return [...toolDefs, kbSearchDef];
  }

  /** Build system messages from the agent config. */
  private _buildSystemMessages(config: AgentConfig): ConversationMessage[] {
    if (!config.systemPrompt) {
      return [];
    }
    return [{ role: 'system', content: config.systemPrompt }];
  }

  /** Construct the LLMChatRequest from messages and tool definitions. */
  private _buildLlmRequest(
    config: AgentConfig,
    messages: ConversationMessage[],
    toolDefs: ToolDefinition[],
  ): LLMChatRequest {
    const llmMessages = messages.map((m) => ({
      role: m.role as 'user' | 'assistant' | 'system' | 'tool',
      content: m.content,
    }));

    const request: LLMChatRequest = {
      model: config.llm.model,
      messages: llmMessages,
      temperature: config.llm.temperature,
      maxTokens: config.llm.maxTokens,
    };

    if (toolDefs.length > 0) {
      // Map ToolDefinition[] to the SDK's tool format.
      (request as Record<string, unknown>)['tools'] = toolDefs.map((d) => ({
        name: d.name,
        description: d.description,
        parameters: d.parameters,
      }));
    }

    return request;
  }

  /** Parse a JSON string, returning the original string on failure. */
  private _parseJson(str: string): unknown {
    try {
      return JSON.parse(str);
    } catch {
      return str;
    }
  }

  /** Throw AgentExecutorError if the signal is aborted. */
  private _checkAbort(signal?: AbortSignal): void {
    if (signal?.aborted) {
      throw new AgentExecutorError('Run was aborted.');
    }
  }
}
