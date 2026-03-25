/**
 * Unit tests for the AnthropicProvider adapter.
 *
 * All network calls are intercepted by mocking the global `fetch` function.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AnthropicProvider, AnthropicAPIError, ANTHROPIC_MODELS } from '../anthropic.js';
import type { LLMChatRequest } from '../base.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal valid AnthropicProvider with a fake API key. */
function makeProvider(overrides: { apiKey?: string; baseUrl?: string; defaultModel?: string; timeout?: number } = {}) {
  return new AnthropicProvider({
    apiKey: overrides.apiKey ?? 'test-api-key',
    baseUrl: overrides.baseUrl,
    defaultModel: overrides.defaultModel,
    timeout: overrides.timeout,
  });
}

/** Create a mock Response object. */
function mockResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json', ...headers }),
    json: async () => body,
    text: async () => JSON.stringify(body),
    body: null,
  } as unknown as Response;
}

/** Build a minimal Anthropic Messages API response. */
function makeAnthropicResponse(overrides: {
  content?: Array<{ type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }>;
  stop_reason?: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
} = {}) {
  return {
    id: 'msg_01XFDUDYJgAACzvnptvVoYEL',
    type: 'message',
    role: 'assistant',
    content: overrides.content ?? [{ type: 'text', text: 'Hello!' }],
    model: overrides.model ?? 'claude-sonnet-4-20250514',
    stop_reason: overrides.stop_reason ?? 'end_turn',
    usage: {
      input_tokens: overrides.inputTokens ?? 10,
      output_tokens: overrides.outputTokens ?? 20,
    },
  };
}

// ---------------------------------------------------------------------------
// Constructor tests
// ---------------------------------------------------------------------------

describe('AnthropicProvider — constructor', () => {
  it('throws if no API key is provided', () => {
    const originalEnv = process.env['ANTHROPIC_API_KEY'];
    delete process.env['ANTHROPIC_API_KEY'];

    expect(() => new AnthropicProvider()).toThrow(
      /apiKey is required/i,
    );

    if (originalEnv !== undefined) {
      process.env['ANTHROPIC_API_KEY'] = originalEnv;
    }
  });

  it('accepts API key from environment variable', () => {
    const originalEnv = process.env['ANTHROPIC_API_KEY'];
    process.env['ANTHROPIC_API_KEY'] = 'env-key';

    expect(() => new AnthropicProvider()).not.toThrow();

    if (originalEnv !== undefined) {
      process.env['ANTHROPIC_API_KEY'] = originalEnv;
    } else {
      delete process.env['ANTHROPIC_API_KEY'];
    }
  });

  it('exposes the correct providerId', () => {
    const provider = makeProvider();
    expect(provider.providerId).toBe('anthropic');
  });
});

// ---------------------------------------------------------------------------
// chat() — system message extraction
// ---------------------------------------------------------------------------

describe('AnthropicProvider — chat() — system message extraction', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('extracts system message to the top-level system field', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(mockResponse(makeAnthropicResponse()));

    const provider = makeProvider();
    await provider.chat({
      model: 'claude-sonnet-4-20250514',
      messages: [
        { role: 'system', content: 'You are a helpful assistant.' },
        { role: 'user', content: 'Hello' },
      ],
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      system?: string;
      messages: Array<{ role: string }>;
    };

    expect(body.system).toBe('You are a helpful assistant.');
    // System message should not appear in the messages array
    expect(body.messages.every((m) => m.role !== 'system')).toBe(true);
  });

  it('concatenates multiple system messages', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(mockResponse(makeAnthropicResponse()));

    const provider = makeProvider();
    await provider.chat({
      model: 'claude-sonnet-4-20250514',
      messages: [
        { role: 'system', content: 'You are helpful.' },
        { role: 'system', content: 'Reply concisely.' },
        { role: 'user', content: 'Hi' },
      ],
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { system?: string };
    expect(body.system).toBe('You are helpful.\nReply concisely.');
  });
});

// ---------------------------------------------------------------------------
// chat() — tool definitions
// ---------------------------------------------------------------------------

describe('AnthropicProvider — chat() — tool definitions', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps tool definitions to Anthropic tools array format', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(mockResponse(makeAnthropicResponse()));

    const provider = makeProvider();
    const request: LLMChatRequest = {
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'What is the weather?' }],
      tools: [
        {
          name: 'get_weather',
          description: 'Get the current weather',
          parameters: {
            type: 'object',
            properties: {
              location: { type: 'string', description: 'City name' },
            },
            required: ['location'],
          },
        },
      ],
    };

    await provider.chat(request);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      tools?: Array<{ name: string; description: string; input_schema: unknown }>;
    };

    expect(body.tools).toHaveLength(1);
    expect(body.tools![0].name).toBe('get_weather');
    expect(body.tools![0].description).toBe('Get the current weather');
    expect(body.tools![0].input_schema).toEqual(request.tools![0].parameters);
  });

  it('parses tool_use content blocks in the response', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      mockResponse(
        makeAnthropicResponse({
          content: [
            {
              type: 'tool_use',
              id: 'toolu_01A09q90qw90lq917835lq9',
              name: 'get_weather',
              input: { location: 'Paris' },
            },
          ],
          stop_reason: 'tool_use',
        }),
      ),
    );

    const provider = makeProvider();
    const response = await provider.chat({
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'What is the weather in Paris?' }],
    });

    expect(response.toolCalls).toHaveLength(1);
    expect(response.toolCalls![0].id).toBe('toolu_01A09q90qw90lq917835lq9');
    expect(response.toolCalls![0].name).toBe('get_weather');
    expect(response.toolCalls![0].arguments).toEqual({ location: 'Paris' });
    expect(response.stopReason).toBe('tool_calls');
  });
});

// ---------------------------------------------------------------------------
// chat() — response mapping
// ---------------------------------------------------------------------------

describe('AnthropicProvider — chat() — response mapping', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps usage tokens correctly', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      mockResponse(
        makeAnthropicResponse({ inputTokens: 100, outputTokens: 50 }),
      ),
    );

    const provider = makeProvider();
    const response = await provider.chat({
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    expect(response.usage?.promptTokens).toBe(100);
    expect(response.usage?.completionTokens).toBe(50);
    expect(response.usage?.totalTokens).toBe(150);
  });

  it('maps stop reason end_turn to stop', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      mockResponse(makeAnthropicResponse({ stop_reason: 'end_turn' })),
    );

    const provider = makeProvider();
    const response = await provider.chat({
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    expect(response.stopReason).toBe('stop');
  });

  it('maps stop reason max_tokens to length', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      mockResponse(makeAnthropicResponse({ stop_reason: 'max_tokens' })),
    );

    const provider = makeProvider();
    const response = await provider.chat({
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    expect(response.stopReason).toBe('length');
  });

  it('includes anthropic-version header', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(mockResponse(makeAnthropicResponse()));

    const provider = makeProvider();
    await provider.chat({
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['anthropic-version']).toBe('2023-06-01');
    expect(headers['x-api-key']).toBe('test-api-key');
  });
});

// ---------------------------------------------------------------------------
// stream() — SSE event parsing
// ---------------------------------------------------------------------------

describe('AnthropicProvider — stream() — SSE parsing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Create a ReadableStream from a string of SSE lines. */
  function sseStream(lines: string[]): ReadableStream<Uint8Array> {
    const encoder = new TextEncoder();
    const data = lines.join('\n') + '\n';
    return new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(data));
        controller.close();
      },
    });
  }

  it('parses text_delta events into text chunks', async () => {
    const events = [
      'data: {"type":"message_start","message":{"model":"claude-sonnet-4-20250514","usage":{"input_tokens":10,"output_tokens":0}}}',
      'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello"}}',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":" world"}}',
      'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":5}}',
      'data: {"type":"message_stop"}',
    ];

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: sseStream(events),
    }));

    const provider = makeProvider();
    const chunks: string[] = [];

    for await (const chunk of provider.stream({
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'Hello' }],
    })) {
      if (!chunk.done && chunk.delta) chunks.push(chunk.delta);
    }

    expect(chunks).toEqual(['Hello', ' world']);
  });

  it('accumulates tool input JSON deltas and emits tool calls on message_stop', async () => {
    const events = [
      'data: {"type":"message_start","message":{"model":"claude-sonnet-4-20250514","usage":{"input_tokens":20,"output_tokens":0}}}',
      'data: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"toolu_01","name":"get_weather","input":{}}}',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"{\\"loc"}}',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"ation\\":\\"Paris\\"}"}}',
      'data: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":15}}',
      'data: {"type":"message_stop"}',
    ];

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: sseStream(events),
    }));

    const provider = makeProvider();
    const allChunks: Array<{ done: boolean; toolCall?: unknown }> = [];

    for await (const chunk of provider.stream({
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'Weather?' }],
    })) {
      allChunks.push(chunk as typeof allChunks[0]);
    }

    const toolChunk = allChunks.find((c) => (c as { toolCall?: unknown }).toolCall);
    expect(toolChunk).toBeDefined();
    expect((toolChunk as { toolCall: { name: string } }).toolCall.name).toBe('get_weather');
  });
});

// ---------------------------------------------------------------------------
// Error handling
// ---------------------------------------------------------------------------

describe('AnthropicProvider — error handling', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('throws AnthropicAPIError on 401 Unauthorized', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(
      mockResponse({ error: { message: 'Invalid API key', type: 'authentication_error' } }, 401),
    ));

    const provider = makeProvider();
    await expect(
      provider.chat({
        model: 'claude-sonnet-4-20250514',
        messages: [{ role: 'user', content: 'Hello' }],
      }),
    ).rejects.toThrow(AnthropicAPIError);
  });

  it('retries on 429 and eventually throws if retries exhausted', async () => {
    const rateLimitResponse = mockResponse(
      { error: { message: 'Rate limited', type: 'rate_limit_error' } },
      429,
    );

    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(rateLimitResponse)
      .mockResolvedValueOnce(rateLimitResponse)
      .mockResolvedValueOnce(rateLimitResponse),
    );

    vi.useFakeTimers();

    const provider = makeProvider({ timeout: 5000 });

    // Start the request; run timers concurrently so retries complete
    const chatPromise = provider.chat({
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'Hello' }],
    }).catch((err: unknown) => err); // catch to prevent unhandled rejection

    await vi.runAllTimersAsync();

    const result = await chatPromise;
    expect(result).toBeInstanceOf(AnthropicAPIError);

    vi.useRealTimers();
  }, 10000);

  it('retries on 429 and succeeds on subsequent attempt', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(
        mockResponse({ error: { message: 'Rate limited' } }, 429),
      )
      .mockResolvedValueOnce(mockResponse(makeAnthropicResponse())),
    );

    vi.useFakeTimers();

    const provider = makeProvider();
    const chatPromise = provider.chat({
      model: 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    // Advance fake timers so retry back-off completes, then resolve
    await vi.runAllTimersAsync();
    const response = await chatPromise;

    expect(response.content).toBe('Hello!');
    vi.useRealTimers();
  });
});

// ---------------------------------------------------------------------------
// healthCheck()
// ---------------------------------------------------------------------------

describe('AnthropicProvider — healthCheck()', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns true when the API responds successfully', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(
      mockResponse(makeAnthropicResponse()),
    ));

    const provider = makeProvider();
    const result = await provider.healthCheck();
    expect(result).toBe(true);
  });

  it('returns false when the API call fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('Network error')));

    const provider = makeProvider();
    const result = await provider.healthCheck();
    expect(result).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// ANTHROPIC_MODELS export
// ---------------------------------------------------------------------------

describe('ANTHROPIC_MODELS', () => {
  it('includes the expected models', () => {
    expect(ANTHROPIC_MODELS).toContain('claude-sonnet-4-20250514');
    expect(ANTHROPIC_MODELS).toContain('claude-haiku-4-5-20251001');
  });
});
