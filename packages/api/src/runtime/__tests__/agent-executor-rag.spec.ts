/**
 * RAG / Knowledge Base integration tests for AgentExecutor.
 *
 * Tests cover:
 *  - Context injection when a KB is configured
 *  - No injection when no KB is provided
 *  - RAG retrieval only on the first iteration
 *  - Empty retrieval results — no context injected
 *  - kb_search tool auto-registration when KB exists
 *  - kb_search tool returns formatted results
 *  - kb_search tool not registered when no KB
 *  - Source metadata stored in assistant message result
 *  - Integration: full execute() with KB (mock retrieval)
 *  - Integration: stream with KB context
 *  - Error in retrieval does not crash agent (graceful fallback)
 *  - Retrieval service not available — no crash
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { AgentConfig } from '@zenagent/shared';
import type { LLMChatResponse, LLMStreamChunk } from '@zenagent/sdk';
import { AgentExecutor } from '../agent-executor.js';
import type { ExecuteParams } from '../agent-executor.js';
import type { LlmGatewayService } from '../../modules/llm-gateway/llm-gateway.service.js';
import type { ServerToolExecutor } from '../tool-executor.js';
import type { ServerMemoryManager } from '../memory-manager.js';
import type { ConversationMessage } from '../memory-manager.js';
import type { RetrievalService, RetrievalResult } from '../../modules/knowledge-base/retrieval.service.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const BASE_AGENT_CONFIG: AgentConfig = {
  name: 'Test Agent',
  systemPrompt: 'You are a helpful assistant.',
  llm: { provider: 'openai', model: 'gpt-4o' },
};

const KB_ID = 'kb-uuid-001';
const WORKSPACE_ID = 'ws-001';

const BASE_PARAMS: ExecuteParams = {
  agentConfig: BASE_AGENT_CONFIG,
  workspaceId: WORKSPACE_ID,
  conversationId: 'conv-001',
  userMessage: 'What is the refund policy?',
};

const SAMPLE_RETRIEVAL_RESULTS: RetrievalResult[] = [
  {
    content: 'Our refund policy allows returns within 30 days.',
    score: 0.92,
    documentId: 'doc-001',
    documentName: 'policy.pdf',
    chunkIndex: 0,
    metadata: { page: 1 },
  },
  {
    content: 'Items must be in original condition.',
    score: 0.85,
    documentId: 'doc-001',
    documentName: 'policy.pdf',
    chunkIndex: 1,
    metadata: { page: 2 },
  },
];

// ---------------------------------------------------------------------------
// Mock factories
// ---------------------------------------------------------------------------

function makeTextResponse(content: string): LLMChatResponse {
  return {
    content,
    toolCalls: [],
    usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
  };
}

function makeToolCallResponse(
  name: string,
  args: Record<string, unknown>,
): LLMChatResponse {
  return {
    content: '',
    toolCalls: [{ id: `call-${name}`, name, arguments: args }],
    usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
  };
}

async function* makeTextStream(chunks: string[]): AsyncGenerator<LLMStreamChunk> {
  for (const chunk of chunks) {
    yield { delta: chunk, done: false };
  }
  yield {
    delta: '',
    done: true,
    usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
  };
}

function makeMockGateway(
  chatImpl?: () => Promise<LLMChatResponse>,
  streamImpl?: () => AsyncGenerator<LLMStreamChunk>,
): LlmGatewayService {
  return {
    chat: vi.fn(chatImpl ?? (() => Promise.resolve(makeTextResponse('Default response')))),
    stream: vi.fn(streamImpl ?? (() => makeTextStream(['Hello', ' world']))),
  } as unknown as LlmGatewayService;
}

function makeMockToolExecutor(): ServerToolExecutor {
  const builtins = new Map<string, (args: Record<string, unknown>) => Promise<unknown>>();
  return {
    executeTool: vi.fn().mockResolvedValue({
      callId: 'call-1',
      name: 'test_tool',
      result: { success: true },
      latencyMs: 5,
    }),
    executeAll: vi.fn().mockResolvedValue([]),
    registerBuiltin: vi.fn((name: string, handler: (args: Record<string, unknown>) => Promise<unknown>) => {
      builtins.set(name, handler);
    }),
    _builtins: builtins,
  } as unknown as ServerToolExecutor;
}

function makeMockMemoryManager(): ServerMemoryManager {
  return {
    applyStrategy: vi.fn((messages: ConversationMessage[]) => messages),
    estimateTokens: vi.fn().mockReturnValue(100),
  } as unknown as ServerMemoryManager;
}

function makeMockRetrievalService(
  searchImpl?: () => Promise<RetrievalResult[]>,
): RetrievalService {
  return {
    search: vi.fn(searchImpl ?? (() => Promise.resolve(SAMPLE_RETRIEVAL_RESULTS))),
    buildContext: vi.fn((results: RetrievalResult[]) => {
      if (results.length === 0) return '';
      return results
        .map((r, i) => `[Source ${i + 1}: ${r.documentName}, page ${r.metadata['page'] ?? r.chunkIndex}]\n${r.content}`)
        .join('\n\n');
    }),
  } as unknown as RetrievalService;
}

function makeExecutor(opts?: {
  gateway?: LlmGatewayService;
  toolExecutor?: ServerToolExecutor;
  memoryManager?: ServerMemoryManager;
  retrievalService?: RetrievalService;
}): AgentExecutor {
  return new AgentExecutor(
    opts?.gateway ?? makeMockGateway(),
    opts?.toolExecutor ?? makeMockToolExecutor(),
    opts?.memoryManager ?? makeMockMemoryManager(),
    opts?.retrievalService,
  );
}

async function collectStreamEvents(
  gen: AsyncGenerator<import('../agent-executor.js').ExecuteStreamEvent>,
): Promise<import('../agent-executor.js').ExecuteStreamEvent[]> {
  const events: import('../agent-executor.js').ExecuteStreamEvent[] = [];
  for await (const event of gen) {
    events.push(event);
  }
  return events;
}

// ---------------------------------------------------------------------------
// Tests: KB context injection in execute()
// ---------------------------------------------------------------------------

describe('AgentExecutor RAG — context injection (execute)', () => {
  it('injects KB context into the system prompt when knowledgeBaseId is provided', async () => {
    const retrievalService = makeMockRetrievalService();
    let capturedRequest: Record<string, unknown> | null = null;

    const gateway = makeMockGateway(() => {
      return Promise.resolve(makeTextResponse('Based on the policy...'));
    });
    (gateway.chat as ReturnType<typeof vi.fn>).mockImplementation(
      (_wsId: string, req: Record<string, unknown>) => {
        capturedRequest = req;
        return Promise.resolve(makeTextResponse('Based on the policy...'));
      },
    );

    const executor = makeExecutor({ gateway, retrievalService });

    await executor.execute({ ...BASE_PARAMS, knowledgeBaseId: KB_ID });

    expect(capturedRequest).not.toBeNull();
    const messages = capturedRequest!['messages'] as Array<{ role: string; content: string }>;
    const systemMsg = messages.find((m) => m.role === 'system');
    expect(systemMsg).toBeDefined();
    expect(systemMsg!.content).toContain('## Relevant Knowledge');
    expect(systemMsg!.content).toContain('You are a helpful assistant.');
    expect(systemMsg!.content).toContain('policy.pdf');
  });

  it('does not inject KB context when no knowledgeBaseId is provided', async () => {
    const retrievalService = makeMockRetrievalService();
    let capturedRequest: Record<string, unknown> | null = null;

    const gateway = makeMockGateway();
    (gateway.chat as ReturnType<typeof vi.fn>).mockImplementation(
      (_wsId: string, req: Record<string, unknown>) => {
        capturedRequest = req;
        return Promise.resolve(makeTextResponse('Hello'));
      },
    );

    const executor = makeExecutor({ gateway, retrievalService });

    await executor.execute(BASE_PARAMS); // no knowledgeBaseId

    const messages = capturedRequest!['messages'] as Array<{ role: string; content: string }>;
    const systemMsg = messages.find((m) => m.role === 'system');
    expect(systemMsg?.content).not.toContain('## Relevant Knowledge');
    expect(retrievalService.search).not.toHaveBeenCalled();
  });

  it('does not inject context when retrieval returns empty results', async () => {
    const retrievalService = makeMockRetrievalService(() => Promise.resolve([]));
    let capturedRequest: Record<string, unknown> | null = null;

    const gateway = makeMockGateway();
    (gateway.chat as ReturnType<typeof vi.fn>).mockImplementation(
      (_wsId: string, req: Record<string, unknown>) => {
        capturedRequest = req;
        return Promise.resolve(makeTextResponse('Hello'));
      },
    );

    const executor = makeExecutor({ gateway, retrievalService });

    await executor.execute({ ...BASE_PARAMS, knowledgeBaseId: KB_ID });

    const messages = capturedRequest!['messages'] as Array<{ role: string; content: string }>;
    const systemMsg = messages.find((m) => m.role === 'system');
    expect(systemMsg?.content).not.toContain('## Relevant Knowledge');
  });

  it('RAG retrieval is only called once — not on subsequent tool-call loop iterations', async () => {
    const retrievalService = makeMockRetrievalService();

    let callCount = 0;
    const gateway = makeMockGateway(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve(makeToolCallResponse('lookup', {}));
      }
      return Promise.resolve(makeTextResponse('Final answer'));
    });

    const toolExecutor = makeMockToolExecutor();
    (toolExecutor.executeTool as ReturnType<typeof vi.fn>).mockResolvedValue({
      callId: 'c1',
      name: 'lookup',
      result: { data: 'found' },
      latencyMs: 5,
    });

    const agentConfig: AgentConfig = {
      ...BASE_AGENT_CONFIG,
      tools: [
        {
          name: 'lookup',
          description: 'Lookup data',
          parameters: { type: 'object', properties: {} },
        },
      ],
    };

    const executor = makeExecutor({ gateway, toolExecutor, retrievalService });
    await executor.execute({ ...BASE_PARAMS, agentConfig, knowledgeBaseId: KB_ID });

    // LLM was called twice (once for tool, once for final), but search only once
    expect(gateway.chat).toHaveBeenCalledTimes(2);
    expect(retrievalService.search).toHaveBeenCalledOnce();
  });
});

// ---------------------------------------------------------------------------
// Tests: Source citations
// ---------------------------------------------------------------------------

describe('AgentExecutor RAG — source citations', () => {
  it('attaches sources to the execute result when KB context was used', async () => {
    const retrievalService = makeMockRetrievalService();
    const executor = makeExecutor({ retrievalService });

    const result = await executor.execute({ ...BASE_PARAMS, knowledgeBaseId: KB_ID });

    expect(result.sources).toBeDefined();
    expect(result.sources).toHaveLength(2);
    expect(result.sources![0]).toMatchObject({
      documentName: 'policy.pdf',
      chunkIndex: 0,
      score: 0.92,
    });
  });

  it('does not attach sources when no KB was configured', async () => {
    const executor = makeExecutor();
    const result = await executor.execute(BASE_PARAMS);
    expect(result.sources).toBeUndefined();
  });

  it('does not attach sources when retrieval returns empty results', async () => {
    const retrievalService = makeMockRetrievalService(() => Promise.resolve([]));
    const executor = makeExecutor({ retrievalService });

    const result = await executor.execute({ ...BASE_PARAMS, knowledgeBaseId: KB_ID });
    expect(result.sources).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Tests: kb_search tool registration
// ---------------------------------------------------------------------------

describe('AgentExecutor RAG — kb_search tool', () => {
  it('registers kb_search built-in when knowledgeBaseId is provided', async () => {
    const retrievalService = makeMockRetrievalService();
    const toolExecutor = makeMockToolExecutor();
    const executor = makeExecutor({ retrievalService, toolExecutor });

    await executor.execute({ ...BASE_PARAMS, knowledgeBaseId: KB_ID });

    expect(toolExecutor.registerBuiltin).toHaveBeenCalledWith(
      'kb_search',
      expect.any(Function),
    );
  });

  it('does not register kb_search when no knowledgeBaseId is provided', async () => {
    const retrievalService = makeMockRetrievalService();
    const toolExecutor = makeMockToolExecutor();
    const executor = makeExecutor({ retrievalService, toolExecutor });

    await executor.execute(BASE_PARAMS); // no knowledgeBaseId

    expect(toolExecutor.registerBuiltin).not.toHaveBeenCalled();
  });

  it('does not register kb_search when no RetrievalService is injected', async () => {
    const toolExecutor = makeMockToolExecutor();
    const executor = makeExecutor({ toolExecutor }); // no retrievalService

    await executor.execute({ ...BASE_PARAMS, knowledgeBaseId: KB_ID });

    expect(toolExecutor.registerBuiltin).not.toHaveBeenCalled();
  });

  it('kb_search tool definition is included in tool definitions when KB is configured', async () => {
    const retrievalService = makeMockRetrievalService();
    let capturedRequest: Record<string, unknown> | null = null;

    const gateway = makeMockGateway();
    (gateway.chat as ReturnType<typeof vi.fn>).mockImplementation(
      (_wsId: string, req: Record<string, unknown>) => {
        capturedRequest = req;
        return Promise.resolve(makeTextResponse('Answer'));
      },
    );

    const executor = makeExecutor({ gateway, retrievalService });
    await executor.execute({ ...BASE_PARAMS, knowledgeBaseId: KB_ID });

    const tools = capturedRequest!['tools'] as Array<{ name: string }>;
    expect(tools).toBeDefined();
    const kbTool = tools.find((t) => t.name === 'kb_search');
    expect(kbTool).toBeDefined();
  });

  it('kb_search built-in handler calls RetrievalService.search with correct params', async () => {
    const retrievalService = makeMockRetrievalService();
    const toolExecutor = makeMockToolExecutor();

    // Capture the registered handler
    let capturedHandler: ((args: Record<string, unknown>) => Promise<unknown>) | null = null;
    (toolExecutor.registerBuiltin as ReturnType<typeof vi.fn>).mockImplementation(
      (name: string, handler: (args: Record<string, unknown>) => Promise<unknown>) => {
        if (name === 'kb_search') {
          capturedHandler = handler;
        }
      },
    );

    const executor = makeExecutor({ retrievalService, toolExecutor });
    await executor.execute({ ...BASE_PARAMS, knowledgeBaseId: KB_ID });

    expect(capturedHandler).not.toBeNull();

    // Invoke the captured handler directly
    const searchResult = await capturedHandler!({ query: 'test query', topK: 3 });

    expect(retrievalService.search).toHaveBeenCalledWith(
      expect.objectContaining({
        knowledgeBaseId: KB_ID,
        query: 'test query',
        topK: 3,
        workspaceId: WORKSPACE_ID,
      }),
    );

    // Should return formatted results
    expect(searchResult).toEqual([
      { content: 'Our refund policy allows returns within 30 days.', source: 'policy.pdf', score: 0.92 },
      { content: 'Items must be in original condition.', source: 'policy.pdf', score: 0.85 },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Tests: Error resilience
// ---------------------------------------------------------------------------

describe('AgentExecutor RAG — error resilience', () => {
  it('continues without KB context when retrieval service throws (graceful fallback)', async () => {
    const retrievalService = makeMockRetrievalService(() =>
      Promise.reject(new Error('DB connection error')),
    );

    let capturedRequest: Record<string, unknown> | null = null;
    const gateway = makeMockGateway();
    (gateway.chat as ReturnType<typeof vi.fn>).mockImplementation(
      (_wsId: string, req: Record<string, unknown>) => {
        capturedRequest = req;
        return Promise.resolve(makeTextResponse('Fallback answer'));
      },
    );

    const executor = makeExecutor({ gateway, retrievalService });

    // Should NOT throw
    const result = await executor.execute({ ...BASE_PARAMS, knowledgeBaseId: KB_ID });

    expect(result.content).toBe('Fallback answer');
    expect(result.sources).toBeUndefined();

    // System prompt should NOT contain KB context
    const messages = capturedRequest!['messages'] as Array<{ role: string; content: string }>;
    const systemMsg = messages.find((m) => m.role === 'system');
    expect(systemMsg?.content).not.toContain('## Relevant Knowledge');
  });

  it('works correctly when RetrievalService is not injected (no KB integration)', async () => {
    const executor = makeExecutor(); // no retrievalService
    const result = await executor.execute({ ...BASE_PARAMS, knowledgeBaseId: KB_ID });

    expect(result.content).toBe('Default response');
    expect(result.sources).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Integration test: full execute() with KB
// ---------------------------------------------------------------------------

describe('AgentExecutor RAG — integration: execute() with KB', () => {
  it('returns a result with sources when KB context is used in execute()', async () => {
    const retrievalService = makeMockRetrievalService();
    const gateway = makeMockGateway(() =>
      Promise.resolve(makeTextResponse('Our return window is 30 days.')),
    );

    const executor = makeExecutor({ gateway, retrievalService });

    const result = await executor.execute({
      ...BASE_PARAMS,
      knowledgeBaseId: KB_ID,
    });

    expect(result.content).toBe('Our return window is 30 days.');
    expect(result.sources).toBeDefined();
    expect(result.sources!.length).toBeGreaterThan(0);
    expect(result.sources![0]!.documentName).toBe('policy.pdf');
  });
});

// ---------------------------------------------------------------------------
// Integration test: executeStream() with KB
// ---------------------------------------------------------------------------

describe('AgentExecutor RAG — integration: executeStream() with KB', () => {
  it('injects KB context and yields done event with sources in stream mode', async () => {
    const retrievalService = makeMockRetrievalService();
    const gateway = {
      chat: vi.fn(),
      stream: vi.fn(() => makeTextStream(['Return policy:', ' 30 days.'])),
    } as unknown as LlmGatewayService;

    const executor = makeExecutor({ gateway, retrievalService });

    const events = await collectStreamEvents(
      executor.executeStream({ ...BASE_PARAMS, knowledgeBaseId: KB_ID }),
    );

    const doneEvent = events.find((e) => e.type === 'done') as
      | { type: 'done'; result: import('../agent-executor.js').ExecuteResult }
      | undefined;

    expect(doneEvent).toBeDefined();
    expect(doneEvent!.result.content).toBe('Return policy: 30 days.');
    expect(doneEvent!.result.sources).toBeDefined();
    expect(doneEvent!.result.sources!.length).toBeGreaterThan(0);
  });

  it('stream continues without error when retrieval fails (graceful fallback)', async () => {
    const retrievalService = makeMockRetrievalService(() =>
      Promise.reject(new Error('Vector DB timeout')),
    );

    const gateway = {
      chat: vi.fn(),
      stream: vi.fn(() => makeTextStream(['Fallback response'])),
    } as unknown as LlmGatewayService;

    const executor = makeExecutor({ gateway, retrievalService });

    const events = await collectStreamEvents(
      executor.executeStream({ ...BASE_PARAMS, knowledgeBaseId: KB_ID }),
    );

    const errorEvents = events.filter((e) => e.type === 'error');
    const doneEvent = events.find((e) => e.type === 'done');

    expect(errorEvents).toHaveLength(0);
    expect(doneEvent).toBeDefined();
  });

  it('stream does not call retrievalService when no knowledgeBaseId is provided', async () => {
    const retrievalService = makeMockRetrievalService();
    const gateway = {
      chat: vi.fn(),
      stream: vi.fn(() => makeTextStream(['Hello'])),
    } as unknown as LlmGatewayService;

    const executor = makeExecutor({ gateway, retrievalService });

    await collectStreamEvents(executor.executeStream(BASE_PARAMS));

    expect(retrievalService.search).not.toHaveBeenCalled();
  });
});
