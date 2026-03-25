/**
 * Unit tests for AgentExecutor.
 *
 * All external dependencies (LlmGatewayService, ServerToolExecutor,
 * ServerMemoryManager) are fully mocked — no real network or DB calls.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { AgentConfig } from '@zenagent/shared';
import type { LLMChatResponse, LLMStreamChunk } from '@zenagent/sdk';
import { AgentExecutor, AgentExecutorError } from '../agent-executor.js';
import type { ExecuteParams } from '../agent-executor.js';
import type { LlmGatewayService } from '../../modules/llm-gateway/llm-gateway.service.js';
import type { ServerToolExecutor } from '../tool-executor.js';
import type { ServerMemoryManager } from '../memory-manager.js';
import type { ConversationMessage } from '../memory-manager.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const BASE_AGENT_CONFIG: AgentConfig = {
  name: 'Test Agent',
  systemPrompt: 'You are a helpful assistant.',
  llm: { provider: 'openai', model: 'gpt-4o' },
};

const BASE_PARAMS: ExecuteParams = {
  agentConfig: BASE_AGENT_CONFIG,
  workspaceId: 'ws-001',
  conversationId: 'conv-001',
  userMessage: 'Hello',
};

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

async function* makeTextStream(
  chunks: string[],
): AsyncGenerator<LLMStreamChunk> {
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

function makeMockToolExecutor(
  result: unknown = { success: true },
): ServerToolExecutor {
  return {
    executeTool: vi.fn().mockResolvedValue({
      callId: 'call-1',
      name: 'test_tool',
      result,
      latencyMs: 5,
    }),
    executeAll: vi.fn().mockResolvedValue([]),
  } as unknown as ServerToolExecutor;
}

function makeMockMemoryManager(): ServerMemoryManager {
  return {
    applyStrategy: vi.fn((messages: ConversationMessage[]) => messages),
    estimateTokens: vi.fn().mockReturnValue(100),
  } as unknown as ServerMemoryManager;
}

function makeExecutor(
  gateway?: LlmGatewayService,
  toolExecutor?: ServerToolExecutor,
  memoryManager?: ServerMemoryManager,
): AgentExecutor {
  return new AgentExecutor(
    gateway ?? makeMockGateway(),
    toolExecutor ?? makeMockToolExecutor(),
    memoryManager ?? makeMockMemoryManager(),
  );
}

// ---------------------------------------------------------------------------
// execute() — non-streaming tests
// ---------------------------------------------------------------------------

describe('AgentExecutor.execute()', () => {
  describe('simple text response (no tools)', () => {
    it('returns the LLM content in the result', async () => {
      const gateway = makeMockGateway(() =>
        Promise.resolve(makeTextResponse('Hello, how can I help?')),
      );
      const executor = makeExecutor(gateway);

      const result = await executor.execute(BASE_PARAMS);

      expect(result.content).toBe('Hello, how can I help?');
    });

    it('returns iterations=1 for a direct text reply', async () => {
      const executor = makeExecutor();
      const result = await executor.execute(BASE_PARAMS);
      expect(result.iterations).toBe(1);
    });

    it('returns no toolCalls field when no tools were used', async () => {
      const executor = makeExecutor();
      const result = await executor.execute(BASE_PARAMS);
      expect(result.toolCalls).toBeUndefined();
    });

    it('records token usage from the LLM response', async () => {
      const gateway = makeMockGateway(() =>
        Promise.resolve(makeTextResponse('Hi')),
      );
      const executor = makeExecutor(gateway);

      const result = await executor.execute(BASE_PARAMS);

      expect(result.usage.promptTokens).toBe(10);
      expect(result.usage.completionTokens).toBe(5);
      expect(result.usage.totalTokens).toBe(15);
    });
  });

  describe('tool call → tool result → final response', () => {
    it('executes the tool and returns the final assistant reply', async () => {
      const toolConfig = {
        name: 'weather',
        description: 'Get weather',
        parameters: {
          type: 'object' as const,
          properties: { city: { type: 'string' } },
        },
      };
      const agentConfig: AgentConfig = {
        ...BASE_AGENT_CONFIG,
        tools: [toolConfig],
      };

      let callCount = 0;
      const gateway = makeMockGateway(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve(
            makeToolCallResponse('weather', { city: 'London' }),
          );
        }
        return Promise.resolve(makeTextResponse('It is sunny in London.'));
      });

      const toolExecutor = makeMockToolExecutor({ temperature: '22C' });
      const executor = makeExecutor(
        gateway,
        toolExecutor,
        makeMockMemoryManager(),
      );

      const result = await executor.execute({
        ...BASE_PARAMS,
        agentConfig,
      });

      expect(result.content).toBe('It is sunny in London.');
      expect(result.toolCalls).toHaveLength(1);
      expect(result.toolCalls![0]!.name).toBe('weather');
      expect(result.toolCalls![0]!.input).toEqual({ city: 'London' });
      expect(result.toolCalls![0]!.output).toEqual({ temperature: '22C' });
    });

    it('adds a tool message to working messages after execution', async () => {
      const toolConfig = {
        name: 'lookup',
        description: 'Lookup info',
        parameters: { type: 'object' as const, properties: {} },
      };
      const agentConfig: AgentConfig = {
        ...BASE_AGENT_CONFIG,
        tools: [toolConfig],
      };

      let callCount = 0;
      const gateway = makeMockGateway(() => {
        callCount++;
        return callCount === 1
          ? Promise.resolve(makeToolCallResponse('lookup', {}))
          : Promise.resolve(makeTextResponse('Done'));
      });

      const toolExecutor = makeMockToolExecutor({ data: 'found' });
      const executor = makeExecutor(
        gateway,
        toolExecutor,
        makeMockMemoryManager(),
      );

      const result = await executor.execute({ ...BASE_PARAMS, agentConfig });

      expect(result.content).toBe('Done');
      expect(toolExecutor.executeTool).toHaveBeenCalledOnce();
    });
  });

  describe('multiple tool calls in one turn', () => {
    it('executes all tool calls and logs them all', async () => {
      const toolConfig1 = {
        name: 'tool_a',
        description: 'Tool A',
        parameters: { type: 'object' as const, properties: {} },
      };
      const toolConfig2 = {
        name: 'tool_b',
        description: 'Tool B',
        parameters: { type: 'object' as const, properties: {} },
      };
      const agentConfig: AgentConfig = {
        ...BASE_AGENT_CONFIG,
        tools: [toolConfig1, toolConfig2],
      };

      let callCount = 0;
      const gateway = makeMockGateway(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            content: '',
            toolCalls: [
              { id: 'c1', name: 'tool_a', arguments: { x: 1 } },
              { id: 'c2', name: 'tool_b', arguments: { y: 2 } },
            ],
            usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
          } as LLMChatResponse);
        }
        return Promise.resolve(makeTextResponse('Both tools done.'));
      });

      const toolExecutor = {
        executeTool: vi.fn().mockResolvedValue({
          callId: 'c1',
          name: 'tool_a',
          result: { ok: true },
          latencyMs: 1,
        }),
      } as unknown as ServerToolExecutor;

      const executor = makeExecutor(gateway, toolExecutor);

      const result = await executor.execute({ ...BASE_PARAMS, agentConfig });

      expect(toolExecutor.executeTool).toHaveBeenCalledTimes(2);
      expect(result.toolCalls).toHaveLength(2);
    });
  });

  describe('maxIterations guard', () => {
    it('throws AgentExecutorError when maxIterations is exceeded', async () => {
      const gateway = makeMockGateway(() =>
        Promise.resolve(makeToolCallResponse('loop_tool', {})),
      );

      const toolConfig = {
        name: 'loop_tool',
        description: 'Loops forever',
        parameters: { type: 'object' as const, properties: {} },
      };
      const agentConfig: AgentConfig = {
        ...BASE_AGENT_CONFIG,
        tools: [toolConfig],
      };

      const executor = makeExecutor(gateway, makeMockToolExecutor());

      await expect(
        executor.execute({ ...BASE_PARAMS, agentConfig, maxIterations: 3 }),
      ).rejects.toThrow(AgentExecutorError);
    });

    it('throws with a message containing the maxIterations count', async () => {
      const gateway = makeMockGateway(() =>
        Promise.resolve(makeToolCallResponse('inf', {})),
      );
      const agentConfig: AgentConfig = {
        ...BASE_AGENT_CONFIG,
        tools: [
          {
            name: 'inf',
            description: '',
            parameters: { type: 'object' as const, properties: {} },
          },
        ],
      };

      const executor = makeExecutor(gateway);

      await expect(
        executor.execute({ ...BASE_PARAMS, agentConfig, maxIterations: 2 }),
      ).rejects.toThrow('maxIterations (2)');
    });
  });

  describe('cumulative token usage', () => {
    it('sums token usage across multiple iterations', async () => {
      let callCount = 0;
      const gateway = makeMockGateway(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            content: '',
            toolCalls: [{ id: 'c1', name: 'tool_a', arguments: {} }],
            usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
          } as LLMChatResponse);
        }
        return Promise.resolve({
          content: 'Done',
          toolCalls: [],
          usage: { promptTokens: 20, completionTokens: 8, totalTokens: 28 },
        } as LLMChatResponse);
      });

      const agentConfig: AgentConfig = {
        ...BASE_AGENT_CONFIG,
        tools: [
          {
            name: 'tool_a',
            description: '',
            parameters: { type: 'object' as const, properties: {} },
          },
        ],
      };

      const executor = makeExecutor(gateway, makeMockToolExecutor());
      const result = await executor.execute({ ...BASE_PARAMS, agentConfig });

      expect(result.usage.promptTokens).toBe(30);
      expect(result.usage.completionTokens).toBe(13);
      expect(result.usage.totalTokens).toBe(43);
    });
  });

  describe('error handling', () => {
    it('throws AgentExecutorError when LLM gateway fails', async () => {
      const gateway = makeMockGateway(() =>
        Promise.reject(new Error('Network error')),
      );
      const executor = makeExecutor(gateway);

      await expect(executor.execute(BASE_PARAMS)).rejects.toThrow(
        AgentExecutorError,
      );
    });

    it('includes original error message in the wrapped error', async () => {
      const gateway = makeMockGateway(() =>
        Promise.reject(new Error('Rate limit exceeded')),
      );
      const executor = makeExecutor(gateway);

      await expect(executor.execute(BASE_PARAMS)).rejects.toThrow(
        'Rate limit exceeded',
      );
    });

    it('tool failure does not crash the executor — continues with error message', async () => {
      const toolConfig = {
        name: 'failing_tool',
        description: 'Fails',
        parameters: { type: 'object' as const, properties: {} },
      };
      const agentConfig: AgentConfig = {
        ...BASE_AGENT_CONFIG,
        tools: [toolConfig],
      };

      let callCount = 0;
      const gateway = makeMockGateway(() => {
        callCount++;
        return callCount === 1
          ? Promise.resolve(makeToolCallResponse('failing_tool', {}))
          : Promise.resolve(makeTextResponse('Tool failed but I recovered.'));
      });

      const failingToolExecutor = {
        executeTool: vi.fn().mockResolvedValue({
          callId: 'c1',
          name: 'failing_tool',
          result: null,
          error: 'Service unavailable',
          latencyMs: 10,
        }),
      } as unknown as ServerToolExecutor;

      const executor = makeExecutor(gateway, failingToolExecutor);
      const result = await executor.execute({ ...BASE_PARAMS, agentConfig });

      expect(result.content).toBe('Tool failed but I recovered.');
      expect(result.toolCalls![0]!.output).toEqual({ error: 'Service unavailable' });
    });

    it('handles unknown tool gracefully', async () => {
      const gateway = makeMockGateway(() => {
        if ((gateway.chat as ReturnType<typeof vi.fn>).mock.calls.length === 1) {
          return Promise.resolve(
            makeToolCallResponse('unknown_tool', {}),
          );
        }
        return Promise.resolve(makeTextResponse('Recovered'));
      });

      let callCount = 0;
      const chatMock = vi.fn(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve(makeToolCallResponse('unknown_tool', {}));
        }
        return Promise.resolve(makeTextResponse('Recovered'));
      });

      const gatewayWithUnknown = {
        chat: chatMock,
        stream: vi.fn(),
      } as unknown as LlmGatewayService;

      const executor = makeExecutor(gatewayWithUnknown, makeMockToolExecutor());
      const result = await executor.execute(BASE_PARAMS);

      expect(result.content).toBe('Recovered');
      expect(result.toolCalls![0]!.output).toMatchObject({ error: expect.stringContaining('unknown_tool') });
    });
  });

  describe('AbortSignal cancellation', () => {
    it('throws AgentExecutorError immediately when signal is already aborted', async () => {
      const controller = new AbortController();
      controller.abort();

      const executor = makeExecutor();

      await expect(
        executor.execute({ ...BASE_PARAMS, signal: controller.signal }),
      ).rejects.toThrow(AgentExecutorError);
    });
  });

  describe('memory strategy', () => {
    it('calls applyStrategy before the first LLM call', async () => {
      const memoryManager = makeMockMemoryManager();
      const executor = makeExecutor(
        makeMockGateway(),
        makeMockToolExecutor(),
        memoryManager,
      );

      await executor.execute(BASE_PARAMS);

      expect(memoryManager.applyStrategy).toHaveBeenCalledOnce();
    });

    it('passes agentConfig memory settings to applyStrategy', async () => {
      const agentConfig: AgentConfig = {
        ...BASE_AGENT_CONFIG,
        memory: { strategy: 'sliding-window', maxMessages: 5 },
      };
      const memoryManager = makeMockMemoryManager();
      const executor = makeExecutor(
        makeMockGateway(),
        makeMockToolExecutor(),
        memoryManager,
      );

      await executor.execute({ ...BASE_PARAMS, agentConfig });

      expect(memoryManager.applyStrategy).toHaveBeenCalledWith(
        expect.any(Array),
        expect.objectContaining({ strategy: 'sliding-window', windowSize: 5 }),
      );
    });
  });
});

// ---------------------------------------------------------------------------
// executeStream() — streaming tests
// ---------------------------------------------------------------------------

describe('AgentExecutor.executeStream()', () => {
  async function collectEvents(
    gen: AsyncGenerator<import('../agent-executor.js').ExecuteStreamEvent>,
  ) {
    const events: import('../agent-executor.js').ExecuteStreamEvent[] = [];
    for await (const event of gen) {
      events.push(event);
    }
    return events;
  }

  describe('text streaming', () => {
    it('yields text events for each chunk', async () => {
      const gateway = {
        chat: vi.fn(),
        stream: vi.fn(() => makeTextStream(['Hello', ', ', 'world'])),
      } as unknown as LlmGatewayService;

      const executor = makeExecutor(gateway);
      const events = await collectEvents(executor.executeStream(BASE_PARAMS));

      const textEvents = events.filter((e) => e.type === 'text');
      expect(textEvents).toHaveLength(3);
      expect((textEvents[0] as { type: 'text'; content: string }).content).toBe('Hello');
    });

    it('yields a done event as the last event', async () => {
      const gateway = {
        chat: vi.fn(),
        stream: vi.fn(() => makeTextStream(['Hi'])),
      } as unknown as LlmGatewayService;

      const executor = makeExecutor(gateway);
      const events = await collectEvents(executor.executeStream(BASE_PARAMS));

      const last = events.at(-1);
      expect(last?.type).toBe('done');
    });

    it('done event contains the accumulated content', async () => {
      const gateway = {
        chat: vi.fn(),
        stream: vi.fn(() => makeTextStream(['Hello', ' there'])),
      } as unknown as LlmGatewayService;

      const executor = makeExecutor(gateway);
      const events = await collectEvents(executor.executeStream(BASE_PARAMS));

      const doneEvent = events.find((e) => e.type === 'done') as {
        type: 'done';
        result: import('../agent-executor.js').ExecuteResult;
      };
      expect(doneEvent?.result.content).toBe('Hello there');
    });

    it('done event contains token usage', async () => {
      async function* streamWithUsage(): AsyncGenerator<LLMStreamChunk> {
        yield { delta: 'Hi', done: false };
        yield {
          delta: '',
          done: true,
          usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
        };
      }

      const gateway = {
        chat: vi.fn(),
        stream: vi.fn(() => streamWithUsage()),
      } as unknown as LlmGatewayService;

      const executor = makeExecutor(gateway);
      const events = await collectEvents(executor.executeStream(BASE_PARAMS));

      const doneEvent = events.find((e) => e.type === 'done') as {
        type: 'done';
        result: import('../agent-executor.js').ExecuteResult;
      };
      expect(doneEvent?.result.usage.promptTokens).toBe(10);
    });
  });

  describe('tool call events (streaming)', () => {
    it('yields a done event when streaming returns a plain text response', async () => {
      // When the streaming response has no tool calls, the executor should
      // emit a done event directly after the stream finishes.
      const gateway = {
        chat: vi.fn(),
        stream: vi.fn(() => makeTextStream(['The weather in Paris is sunny.'])),
      } as unknown as LlmGatewayService;

      const agentConfig: AgentConfig = {
        ...BASE_AGENT_CONFIG,
        tools: [
          {
            name: 'weather',
            description: 'Weather tool',
            parameters: {
              type: 'object',
              properties: { city: { type: 'string' } },
            },
          },
        ],
      };

      const executor = makeExecutor(gateway, makeMockToolExecutor({ temp: '20C' }));
      const events = await collectEvents(
        executor.executeStream({ ...BASE_PARAMS, agentConfig }),
      );

      const doneEvent = events.find((e) => e.type === 'done') as {
        type: 'done';
        result: import('../agent-executor.js').ExecuteResult;
      };
      expect(doneEvent).toBeDefined();
      expect(doneEvent?.result.content).toBe('The weather in Paris is sunny.');
    });

    it('yields tool_call_start and tool_call_end before done when streaming tool calls are provided', async () => {
      // Simulate a provider that signals tool calls via a chunk field, then
      // returns a text response on the second call.
      let streamCallCount = 0;

      async function* firstStreamHasToolCall(): AsyncGenerator<LLMStreamChunk> {
        // First chunk has the tool call annotation as an extension field.
        const chunk = {
          delta: '',
          done: true,
          toolCalls: [{ id: 'c1', name: 'weather', arguments: '{"city":"Paris"}' }],
        };
        yield chunk as unknown as LLMStreamChunk;
      }

      const streamMock = vi.fn(() => {
        streamCallCount++;
        if (streamCallCount === 1) {
          return firstStreamHasToolCall();
        }
        return makeTextStream(['It is sunny in Paris.']);
      });

      const gateway = {
        chat: vi.fn(),
        stream: streamMock,
      } as unknown as LlmGatewayService;

      const agentConfig: AgentConfig = {
        ...BASE_AGENT_CONFIG,
        tools: [
          {
            name: 'weather',
            description: 'Weather tool',
            parameters: {
              type: 'object',
              properties: { city: { type: 'string' } },
            },
          },
        ],
      };

      const executor = makeExecutor(gateway, makeMockToolExecutor({ temp: '20C' }));
      const events = await collectEvents(
        executor.executeStream({ ...BASE_PARAMS, agentConfig }),
      );

      const toolStartEvent = events.find((e) => e.type === 'tool_call_start') as {
        type: 'tool_call_start';
        name: string;
        input: unknown;
      } | undefined;
      const toolEndEvent = events.find((e) => e.type === 'tool_call_end');
      const doneEvent = events.find((e) => e.type === 'done');

      expect(toolStartEvent).toBeDefined();
      expect(toolStartEvent?.name).toBe('weather');
      expect(toolEndEvent).toBeDefined();
      expect(doneEvent).toBeDefined();
    });
  });

  describe('error handling in stream', () => {
    it('yields an error event when LLM stream throws', async () => {
      async function* failingStream(): AsyncGenerator<LLMStreamChunk> {
        yield { delta: 'Hello', done: false };
        throw new Error('Stream disconnected');
      }

      const gateway = {
        chat: vi.fn(),
        stream: vi.fn(() => failingStream()),
      } as unknown as LlmGatewayService;

      const executor = makeExecutor(gateway);
      const events = await collectEvents(executor.executeStream(BASE_PARAMS));

      const errorEvent = events.find((e) => e.type === 'error') as {
        type: 'error';
        error: Error;
      };
      expect(errorEvent).toBeDefined();
      expect(errorEvent?.error.message).toContain('Stream disconnected');
    });

    it('yields an error event when AbortSignal is already aborted', async () => {
      const controller = new AbortController();
      controller.abort();

      const executor = makeExecutor();
      const events = await collectEvents(
        executor.executeStream({ ...BASE_PARAMS, signal: controller.signal }),
      );

      expect(events[0]?.type).toBe('error');
    });

    it('yields error event when maxIterations exceeded in stream mode', async () => {
      // Stream always yields tool calls, forcing infinite loop.
      async function* streamWithToolCall(): AsyncGenerator<LLMStreamChunk> {
        yield {
          delta: '',
          done: true,
          ...(({ toolCalls: [{ id: 'c1', name: 'tool_a', arguments: '{}' }] }) as object),
        } as LLMStreamChunk;
      }

      const gateway = {
        chat: vi.fn(),
        stream: vi.fn(() => streamWithToolCall()),
      } as unknown as LlmGatewayService;

      const agentConfig: AgentConfig = {
        ...BASE_AGENT_CONFIG,
        tools: [
          {
            name: 'tool_a',
            description: '',
            parameters: { type: 'object' as const, properties: {} },
          },
        ],
      };

      const executor = makeExecutor(gateway, makeMockToolExecutor());
      const events = await collectEvents(
        executor.executeStream({
          ...BASE_PARAMS,
          agentConfig,
          maxIterations: 2,
        }),
      );

      const errorEvent = events.find((e) => e.type === 'error');
      expect(errorEvent).toBeDefined();
    });
  });
});
