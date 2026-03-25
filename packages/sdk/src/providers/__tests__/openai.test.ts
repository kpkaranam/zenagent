/**
 * Tests for OpenAIProvider adapter.
 *
 * All fetch calls are intercepted via a global mock — no real network requests
 * are made.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OpenAIProvider, OpenAIError } from '../openai.js';
import { LLMProviderError } from '../base.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal valid OpenAI chat completion response. */
function makeChatCompletionResponse(
  content: string,
  model = 'gpt-4o',
  finishReason = 'stop',
  toolCalls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>,
) {
  return {
    id: 'chatcmpl-test',
    object: 'chat.completion',
    created: 1700000000,
    model,
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          content: toolCalls ? null : content,
          tool_calls: toolCalls,
        },
        finish_reason: finishReason,
      },
    ],
    usage: {
      prompt_tokens: 10,
      completion_tokens: 20,
      total_tokens: 30,
    },
  };
}

/** Create a readable stream from an array of SSE lines. */
function makeSSEStream(lines: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const text = lines.join('\n') + '\n';
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(text));
      controller.close();
    },
  });
}

/** Build an SSE data line for an OpenAI streaming chunk. */
function sseChunk(delta: { content?: string; tool_calls?: unknown[] }, finishReason: string | null = null): string {
  const chunk = {
    id: 'chatcmpl-test',
    object: 'chat.completion.chunk',
    created: 1700000000,
    model: 'gpt-4o',
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  };
  return `data: ${JSON.stringify(chunk)}`;
}

/** Build a mock fetch function that returns the given response once. */
function mockFetch(response: Response): ReturnType<typeof vi.fn> {
  return vi.fn().mockResolvedValue(response);
}

/** Create a Response with JSON body. */
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// ---------------------------------------------------------------------------
// Test setup
// ---------------------------------------------------------------------------

const TEST_API_KEY = 'sk-test-key-123';

let provider: OpenAIProvider;

beforeEach(() => {
  provider = new OpenAIProvider({ apiKey: TEST_API_KEY });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Constructor
// ---------------------------------------------------------------------------

describe('OpenAIProvider — constructor', () => {
  it('throws OpenAIError when no apiKey is provided and env var is missing', () => {
    const original = process.env['OPENAI_API_KEY'];
    delete process.env['OPENAI_API_KEY'];
    try {
      expect(() => new OpenAIProvider()).toThrow(OpenAIError);
    } finally {
      if (original !== undefined) process.env['OPENAI_API_KEY'] = original;
    }
  });

  it('reads apiKey from OPENAI_API_KEY environment variable', () => {
    process.env['OPENAI_API_KEY'] = 'env-key';
    try {
      const p = new OpenAIProvider();
      expect(p.providerId).toBe('openai');
    } finally {
      delete process.env['OPENAI_API_KEY'];
    }
  });

  it('exposes providerId as "openai"', () => {
    expect(provider.providerId).toBe('openai');
  });
});

// ---------------------------------------------------------------------------
// chat() — success paths
// ---------------------------------------------------------------------------

describe('OpenAIProvider.chat() — success', () => {
  it('returns a properly mapped LLMChatResponse for a simple text reply', async () => {
    const fetchMock = mockFetch(jsonResponse(makeChatCompletionResponse('Hello, world!')));
    vi.stubGlobal('fetch', fetchMock);

    const response = await provider.chat({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'Hi' }],
    });

    expect(response.content).toBe('Hello, world!');
    expect(response.usage).toEqual({
      promptTokens: 10,
      completionTokens: 20,
      totalTokens: 30,
    });
    expect(response.stopReason).toBe('stop');
    expect(response.toolCalls).toBeUndefined();
  });

  it('calls the correct OpenAI endpoint with proper headers', async () => {
    const fetchMock = mockFetch(jsonResponse(makeChatCompletionResponse('OK')));
    vi.stubGlobal('fetch', fetchMock);

    await provider.chat({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'test' }],
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect((init.headers as Record<string, string>)['Authorization']).toBe(`Bearer ${TEST_API_KEY}`);
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('passes temperature and maxTokens to the API request body', async () => {
    const fetchMock = mockFetch(jsonResponse(makeChatCompletionResponse('OK')));
    vi.stubGlobal('fetch', fetchMock);

    await provider.chat({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'test' }],
      temperature: 0.5,
      maxTokens: 256,
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body['temperature']).toBe(0.5);
    expect(body['max_tokens']).toBe(256);
  });
});

// ---------------------------------------------------------------------------
// chat() — tool calls
// ---------------------------------------------------------------------------

describe('OpenAIProvider.chat() — tool calls', () => {
  it('maps tool call response to LLMChatResponse.toolCalls', async () => {
    const apiToolCalls = [
      {
        id: 'call_abc123',
        type: 'function' as const,
        function: { name: 'get_weather', arguments: '{"city":"London"}' },
      },
    ];
    const fetchMock = mockFetch(
      jsonResponse(makeChatCompletionResponse('', 'gpt-4o', 'tool_calls', apiToolCalls)),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await provider.chat({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'What is the weather in London?' }],
      tools: [
        {
          name: 'get_weather',
          description: 'Returns current weather',
          parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
        },
      ],
    });

    expect(response.toolCalls).toHaveLength(1);
    expect(response.toolCalls![0]).toMatchObject({
      id: 'call_abc123',
      name: 'get_weather',
    });
    // arguments should be parsed to an object for the legacy interface
    expect(response.toolCalls![0]!.arguments).toEqual({ city: 'London' });
    expect(response.stopReason).toBe('tool_calls');
  });

  it('sends tool definitions in the correct OpenAI format', async () => {
    const fetchMock = mockFetch(jsonResponse(makeChatCompletionResponse('OK')));
    vi.stubGlobal('fetch', fetchMock);

    await provider.chat({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'test' }],
      tools: [
        {
          name: 'my_tool',
          description: 'Does something',
          parameters: { type: 'object', properties: {} },
        },
      ],
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      tools: Array<{ type: string; function: { name: string; description: string } }>;
      tool_choice: string;
    };
    expect(body.tools).toHaveLength(1);
    expect(body.tools[0]).toMatchObject({
      type: 'function',
      function: { name: 'my_tool', description: 'Does something' },
    });
    expect(body.tool_choice).toBe('auto');
  });
});

// ---------------------------------------------------------------------------
// chat() — error handling
// ---------------------------------------------------------------------------

describe('OpenAIProvider.chat() — error handling', () => {
  it('throws OpenAIError with status 401 for unauthorized requests', async () => {
    const fetchMock = mockFetch(
      jsonResponse({ error: { message: 'Invalid API key', type: 'invalid_request_error' } }, 401),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      provider.chat({ model: 'gpt-4o', messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toThrow(OpenAIError);

    try {
      await provider.chat({ model: 'gpt-4o', messages: [{ role: 'user', content: 'hi' }] });
    } catch (err) {
      expect(err).toBeInstanceOf(LLMProviderError);
      expect((err as OpenAIError).statusCode).toBe(401);
      expect((err as OpenAIError).retryable).toBe(false);
    }
  });

  it('throws OpenAIError with status 500 for server errors', async () => {
    const fetchMock = mockFetch(
      jsonResponse({ error: { message: 'Internal server error', type: 'server_error' } }, 500),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      provider.chat({ model: 'gpt-4o', messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toMatchObject({ statusCode: 500 });
  });

  it('retries up to 3 times on 429 rate limit then throws', async () => {
    // Each call needs a fresh Response since the body can only be consumed once.
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'Rate limit exceeded', type: 'requests' } }, 429))
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'Rate limit exceeded', type: 'requests' } }, 429))
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'Rate limit exceeded', type: 'requests' } }, 429));
    vi.stubGlobal('fetch', fetchMock);

    // Speed up retries by using a provider with tiny timeout but we need to
    // override sleep — mock the module-level sleep via fake timers is complex,
    // so we just verify the retry count and that the final error is thrown.
    await expect(
      provider.chat({ model: 'gpt-4o', messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toMatchObject({ statusCode: 429, retryable: true });

    // 3 attempts total (MAX_RETRIES = 3)
    expect(fetchMock).toHaveBeenCalledTimes(3);
  }, 30_000 /* generous timeout for backoff */);

  it('stops retrying after 3 attempts and preserves the last error', async () => {
    // Each call needs a fresh Response since the body can only be consumed once.
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'Rate limit exceeded', type: 'requests' } }, 429))
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'Rate limit exceeded', type: 'requests' } }, 429))
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'Rate limit exceeded', type: 'requests' } }, 429));
    vi.stubGlobal('fetch', fetchMock);

    let caught: unknown;
    try {
      await provider.chat({ model: 'gpt-4o', messages: [{ role: 'user', content: 'x' }] });
    } catch (e) {
      caught = e;
    }

    expect(caught).toBeInstanceOf(OpenAIError);
    expect((caught as OpenAIError).statusCode).toBe(429);
  }, 30_000);
});

// ---------------------------------------------------------------------------
// chatRich() — rich response types
// ---------------------------------------------------------------------------

describe('OpenAIProvider.chatRich()', () => {
  it('returns a ChatResponse with all fields properly mapped', async () => {
    const fetchMock = mockFetch(jsonResponse(makeChatCompletionResponse('Rich response', 'gpt-4o-mini', 'stop')));
    vi.stubGlobal('fetch', fetchMock);

    const response = await provider.chatRich({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'test' }],
    });

    expect(response.content).toBe('Rich response');
    expect(response.model).toBe('gpt-4o-mini');
    expect(response.finishReason).toBe('stop');
    expect(response.usage).toEqual({
      promptTokens: 10,
      completionTokens: 20,
      totalTokens: 30,
    });
  });

  it('maps finish_reason "tool_calls" correctly', async () => {
    const fetchMock = mockFetch(
      jsonResponse(
        makeChatCompletionResponse('', 'gpt-4o', 'tool_calls', [
          { id: 'tc1', type: 'function', function: { name: 'fn', arguments: '{}' } },
        ]),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await provider.chatRich({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'call something' }],
    });

    expect(response.finishReason).toBe('tool_calls');
    expect(response.toolCalls).toHaveLength(1);
    expect(response.toolCalls![0]).toMatchObject({ id: 'tc1', name: 'fn', arguments: '{}' });
  });
});

// ---------------------------------------------------------------------------
// stream() — legacy interface
// ---------------------------------------------------------------------------

describe('OpenAIProvider.stream() — legacy interface', () => {
  it('yields text delta chunks and a done chunk', async () => {
    const lines = [
      sseChunk({ content: 'Hello' }),
      sseChunk({ content: ', world' }),
      sseChunk({}, 'stop'),
      'data: [DONE]',
    ];

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(makeSSEStream(lines), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const chunks: Array<{ delta: string; done: boolean }> = [];
    for await (const chunk of provider.stream({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'hi' }],
    })) {
      chunks.push(chunk);
    }

    const textChunks = chunks.filter((c) => !c.done);
    const doneChunks = chunks.filter((c) => c.done);

    expect(textChunks.map((c) => c.delta).join('')).toBe('Hello, world');
    expect(doneChunks).toHaveLength(1);
  });

  it('handles [DONE] sentinel and stops iteration', async () => {
    const lines = [sseChunk({ content: 'Hi' }), 'data: [DONE]', sseChunk({ content: 'AFTER_DONE' })];
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(makeSSEStream(lines), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const deltas: string[] = [];
    for await (const chunk of provider.stream({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'hi' }],
    })) {
      if (!chunk.done) deltas.push(chunk.delta);
    }

    // 'AFTER_DONE' should not appear in the output
    expect(deltas).toEqual(['Hi']);
  });
});

// ---------------------------------------------------------------------------
// streamRich() — rich streaming interface
// ---------------------------------------------------------------------------

describe('OpenAIProvider.streamRich()', () => {
  it('yields StreamChunk objects with type "text" for content deltas', async () => {
    const lines = [
      sseChunk({ content: 'chunk1' }),
      sseChunk({ content: 'chunk2' }),
      'data: [DONE]',
    ];
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(makeSSEStream(lines), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const chunks = [];
    for await (const c of provider.streamRich({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'hi' }],
    })) {
      chunks.push(c);
    }

    const textChunks = chunks.filter((c) => c.type === 'text');
    expect(textChunks.map((c) => c.content).join('')).toBe('chunk1chunk2');
  });

  it('accumulates tool call deltas and emits a tool_call chunk before done', async () => {
    const toolCallDelta1 = {
      tool_calls: [
        { index: 0, id: 'call_xyz', type: 'function', function: { name: 'search', arguments: '' } },
      ],
    };
    const toolCallDelta2 = {
      tool_calls: [{ index: 0, function: { arguments: '{"q":"test"}' } }],
    };

    const lines = [
      sseChunk(toolCallDelta1),
      sseChunk(toolCallDelta2),
      'data: [DONE]',
    ];
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(makeSSEStream(lines), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const chunks = [];
    for await (const c of provider.streamRich({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'search for test' }],
    })) {
      chunks.push(c);
    }

    const toolCallChunks = chunks.filter((c) => c.type === 'tool_call');
    const doneChunks = chunks.filter((c) => c.type === 'done');

    expect(toolCallChunks).toHaveLength(1);
    expect(toolCallChunks[0]!.toolCall).toMatchObject({
      id: 'call_xyz',
      name: 'search',
      arguments: '{"q":"test"}',
    });
    expect(doneChunks).toHaveLength(1);
  });

  it('yields an error chunk when the API returns a non-200 status', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ error: { message: 'Unauthorized', type: 'auth_error' } }, 401),
    );
    vi.stubGlobal('fetch', fetchMock);

    const chunks = [];
    for await (const c of provider.streamRich({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'hi' }],
    })) {
      chunks.push(c);
    }

    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.type).toBe('error');
    expect(chunks[0]!.error).toContain('Unauthorized');
  });
});

// ---------------------------------------------------------------------------
// healthCheck()
// ---------------------------------------------------------------------------

describe('OpenAIProvider.healthCheck()', () => {
  it('returns true when the /v1/models endpoint responds with 200', async () => {
    const fetchMock = mockFetch(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await provider.healthCheck();
    expect(result).toBe(true);
  });

  it('returns false when the /v1/models endpoint responds with 401', async () => {
    const fetchMock = mockFetch(new Response('{}', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await provider.healthCheck();
    expect(result).toBe(false);
  });

  it('returns false when fetch throws a network error', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('Network failure'));
    vi.stubGlobal('fetch', fetchMock);

    const result = await provider.healthCheck();
    expect(result).toBe(false);
  });

  it('calls the correct URL for the health check', async () => {
    const fetchMock = mockFetch(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await provider.healthCheck();

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('https://api.openai.com/v1/models');
  });
});

// ---------------------------------------------------------------------------
// Error class hierarchy
// ---------------------------------------------------------------------------

describe('OpenAIError', () => {
  it('is an instance of LLMProviderError', () => {
    const err = new OpenAIError('test error', 500);
    expect(err).toBeInstanceOf(LLMProviderError);
  });

  it('sets retryable=true for status 429', () => {
    const err = new OpenAIError('rate limited', 429);
    expect(err.retryable).toBe(true);
  });

  it('sets retryable=false for non-429 status codes', () => {
    const err = new OpenAIError('unauthorized', 401);
    expect(err.retryable).toBe(false);
  });

  it('stores provider as "openai"', () => {
    const err = new OpenAIError('some error', 400);
    expect(err.provider).toBe('openai');
  });

  it('has name "OpenAIError"', () => {
    const err = new OpenAIError('some error');
    expect(err.name).toBe('OpenAIError');
  });
});

// ---------------------------------------------------------------------------
// Custom baseUrl support
// ---------------------------------------------------------------------------

describe('OpenAIProvider — custom baseUrl', () => {
  it('uses a custom base URL when provided', async () => {
    const customProvider = new OpenAIProvider({
      apiKey: TEST_API_KEY,
      baseUrl: 'https://my-proxy.example.com',
    });

    const fetchMock = mockFetch(jsonResponse(makeChatCompletionResponse('OK')));
    vi.stubGlobal('fetch', fetchMock);

    await customProvider.chat({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'test' }],
    });

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toContain('https://my-proxy.example.com');
  });

  it('strips trailing slash from baseUrl', async () => {
    const customProvider = new OpenAIProvider({
      apiKey: TEST_API_KEY,
      baseUrl: 'https://my-proxy.example.com/',
    });

    const fetchMock = mockFetch(jsonResponse(makeChatCompletionResponse('OK')));
    vi.stubGlobal('fetch', fetchMock);

    await customProvider.chat({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'test' }],
    });

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('https://my-proxy.example.com/v1/chat/completions');
  });
});
