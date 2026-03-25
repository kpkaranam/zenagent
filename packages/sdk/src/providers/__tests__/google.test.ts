/**
 * Unit tests for the GoogleProvider adapter.
 *
 * All network calls are intercepted by mocking the global `fetch` function.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GoogleProvider, GoogleAPIError, GOOGLE_MODELS } from '../google.js';
import type { LLMChatRequest } from '../base.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal valid GoogleProvider with a fake API key. */
function makeProvider(
  overrides: {
    apiKey?: string;
    baseUrl?: string;
    defaultModel?: string;
    timeout?: number;
  } = {},
) {
  return new GoogleProvider({
    apiKey: overrides.apiKey ?? 'test-api-key',
    baseUrl: overrides.baseUrl,
    defaultModel: overrides.defaultModel,
    timeout: overrides.timeout,
  });
}

/** Create a mock Response object. */
function mockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
    text: async () => JSON.stringify(body),
    body: null,
  } as unknown as Response;
}

/** Build a minimal Google GenerateContent response. */
function makeGoogleResponse(overrides: {
  text?: string;
  parts?: Array<{ text?: string; functionCall?: { name: string; args: Record<string, unknown> } }>;
  finishReason?: string;
  promptTokenCount?: number;
  candidatesTokenCount?: number;
} = {}) {
  const parts = overrides.parts ?? [{ text: overrides.text ?? 'Hello!' }];
  return {
    candidates: [
      {
        content: {
          role: 'model',
          parts,
        },
        finishReason: overrides.finishReason ?? 'STOP',
        index: 0,
      },
    ],
    usageMetadata: {
      promptTokenCount: overrides.promptTokenCount ?? 10,
      candidatesTokenCount: overrides.candidatesTokenCount ?? 20,
      totalTokenCount: (overrides.promptTokenCount ?? 10) + (overrides.candidatesTokenCount ?? 20),
    },
  };
}

// ---------------------------------------------------------------------------
// Constructor tests
// ---------------------------------------------------------------------------

describe('GoogleProvider — constructor', () => {
  it('throws if no API key is provided', () => {
    const originalEnv = process.env['GOOGLE_AI_API_KEY'];
    delete process.env['GOOGLE_AI_API_KEY'];

    expect(() => new GoogleProvider()).toThrow(/apiKey is required/i);

    if (originalEnv !== undefined) {
      process.env['GOOGLE_AI_API_KEY'] = originalEnv;
    }
  });

  it('accepts API key from environment variable', () => {
    const originalEnv = process.env['GOOGLE_AI_API_KEY'];
    process.env['GOOGLE_AI_API_KEY'] = 'env-key';

    expect(() => new GoogleProvider()).not.toThrow();

    if (originalEnv !== undefined) {
      process.env['GOOGLE_AI_API_KEY'] = originalEnv;
    } else {
      delete process.env['GOOGLE_AI_API_KEY'];
    }
  });

  it('exposes the correct providerId', () => {
    const provider = makeProvider();
    expect(provider.providerId).toBe('google');
  });
});

// ---------------------------------------------------------------------------
// chat() — message format mapping
// ---------------------------------------------------------------------------

describe('GoogleProvider — chat() — message format', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps messages to Google contents format with parts[].text', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(mockResponse(makeGoogleResponse()));

    const provider = makeProvider();
    await provider.chat({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      contents: Array<{ role: string; parts: Array<{ text: string }> }>;
    };

    expect(body.contents).toHaveLength(1);
    expect(body.contents[0].role).toBe('user');
    expect(body.contents[0].parts[0].text).toBe('Hello');
  });

  it('maps assistant role to model role', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(mockResponse(makeGoogleResponse()));

    const provider = makeProvider();
    await provider.chat({
      model: 'gemini-2.0-flash',
      messages: [
        { role: 'user', content: 'What is 2+2?' },
        { role: 'assistant', content: '4' },
        { role: 'user', content: 'Thanks' },
      ],
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      contents: Array<{ role: string }>;
    };

    expect(body.contents[1].role).toBe('model');
  });

  it('extracts system message to systemInstruction field', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(mockResponse(makeGoogleResponse()));

    const provider = makeProvider();
    await provider.chat({
      model: 'gemini-2.0-flash',
      messages: [
        { role: 'system', content: 'You are a helpful assistant.' },
        { role: 'user', content: 'Hello' },
      ],
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      systemInstruction?: { parts: Array<{ text: string }> };
      contents: Array<{ role: string }>;
    };

    expect(body.systemInstruction).toBeDefined();
    expect(body.systemInstruction!.parts[0].text).toBe('You are a helpful assistant.');
    // System message should not appear in contents
    expect(body.contents.every((c) => c.role !== 'system')).toBe(true);
  });

  it('concatenates multiple system messages into systemInstruction', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(mockResponse(makeGoogleResponse()));

    const provider = makeProvider();
    await provider.chat({
      model: 'gemini-2.0-flash',
      messages: [
        { role: 'system', content: 'You are helpful.' },
        { role: 'system', content: 'Reply concisely.' },
        { role: 'user', content: 'Hi' },
      ],
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      systemInstruction?: { parts: Array<{ text: string }> };
    };

    expect(body.systemInstruction!.parts[0].text).toBe('You are helpful.\nReply concisely.');
  });
});

// ---------------------------------------------------------------------------
// chat() — tool calling
// ---------------------------------------------------------------------------

describe('GoogleProvider — chat() — tool calling', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps tool definitions to functionDeclarations format', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(mockResponse(makeGoogleResponse()));

    const provider = makeProvider();
    const request: LLMChatRequest = {
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Get weather' }],
      tools: [
        {
          name: 'get_weather',
          description: 'Get the current weather for a city',
          parameters: {
            type: 'object',
            properties: { location: { type: 'string' } },
            required: ['location'],
          },
        },
      ],
    };

    await provider.chat(request);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      tools?: Array<{
        functionDeclarations: Array<{ name: string; description: string; parameters: unknown }>;
      }>;
    };

    expect(body.tools).toHaveLength(1);
    expect(body.tools![0].functionDeclarations).toHaveLength(1);
    expect(body.tools![0].functionDeclarations[0].name).toBe('get_weather');
    expect(body.tools![0].functionDeclarations[0].description).toBe(
      'Get the current weather for a city',
    );
    expect(body.tools![0].functionDeclarations[0].parameters).toEqual(
      request.tools![0].parameters,
    );
  });

  it('parses function call responses from candidates', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      mockResponse(
        makeGoogleResponse({
          parts: [
            {
              functionCall: {
                name: 'get_weather',
                args: { location: 'London' },
              },
            },
          ],
          finishReason: 'STOP',
        }),
      ),
    );

    const provider = makeProvider();
    const response = await provider.chat({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Weather in London?' }],
    });

    expect(response.toolCalls).toHaveLength(1);
    expect(response.toolCalls![0].name).toBe('get_weather');
    expect(response.toolCalls![0].arguments).toEqual({ location: 'London' });
  });

  it('sends API key as a query parameter', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(mockResponse(makeGoogleResponse()));

    const provider = makeProvider({ apiKey: 'my-secret-key' });
    await provider.chat({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('key=my-secret-key');
    // API key should NOT be in request headers
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    const headerValues = Object.values(headers).join(' ');
    expect(headerValues).not.toContain('my-secret-key');
  });
});

// ---------------------------------------------------------------------------
// chat() — response mapping
// ---------------------------------------------------------------------------

describe('GoogleProvider — chat() — response mapping', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps usage metadata correctly', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      mockResponse(
        makeGoogleResponse({ promptTokenCount: 100, candidatesTokenCount: 50 }),
      ),
    );

    const provider = makeProvider();
    const response = await provider.chat({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    expect(response.usage?.promptTokens).toBe(100);
    expect(response.usage?.completionTokens).toBe(50);
    expect(response.usage?.totalTokens).toBe(150);
  });

  it('maps STOP finishReason to stop', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      mockResponse(makeGoogleResponse({ finishReason: 'STOP' })),
    );

    const provider = makeProvider();
    const response = await provider.chat({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Hi' }],
    });

    expect(response.stopReason).toBe('stop');
  });

  it('maps MAX_TOKENS finishReason to length', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      mockResponse(makeGoogleResponse({ finishReason: 'MAX_TOKENS' })),
    );

    const provider = makeProvider();
    const response = await provider.chat({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Hi' }],
    });

    expect(response.stopReason).toBe('length');
  });

  it('constructs the correct URL with model name', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(mockResponse(makeGoogleResponse()));

    const provider = makeProvider({ baseUrl: 'https://generativelanguage.googleapis.com' });
    await provider.chat({
      model: 'gemini-2.0-pro',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/v1beta/models/gemini-2.0-pro:generateContent');
  });
});

// ---------------------------------------------------------------------------
// stream() — SSE parsing
// ---------------------------------------------------------------------------

describe('GoogleProvider — stream() — SSE parsing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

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

  it('parses text parts from SSE chunks', async () => {
    const chunk1 = makeGoogleResponse({ text: 'Hello' });
    const chunk2 = makeGoogleResponse({ text: ' world' });

    const events = [
      `data: ${JSON.stringify(chunk1)}`,
      `data: ${JSON.stringify(chunk2)}`,
    ];

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: sseStream(events),
    }));

    const provider = makeProvider();
    const deltas: string[] = [];

    for await (const chunk of provider.stream({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Hello' }],
    })) {
      if (!chunk.done && chunk.delta) deltas.push(chunk.delta);
    }

    expect(deltas).toEqual(['Hello', ' world']);
  });

  it('emits a done chunk with usage at the end', async () => {
    const responseChunk = makeGoogleResponse({
      text: 'Test',
      promptTokenCount: 5,
      candidatesTokenCount: 3,
    });

    const events = [`data: ${JSON.stringify(responseChunk)}`];

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: sseStream(events),
    }));

    const provider = makeProvider();
    const allChunks = [];

    for await (const chunk of provider.stream({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Hello' }],
    })) {
      allChunks.push(chunk);
    }

    const doneChunk = allChunks[allChunks.length - 1];
    expect(doneChunk.done).toBe(true);
    expect(doneChunk.usage?.promptTokens).toBe(5);
    expect(doneChunk.usage?.completionTokens).toBe(3);
    expect(doneChunk.usage?.totalTokens).toBe(8);
  });

  it('parses functionCall parts from SSE chunks', async () => {
    const chunk = makeGoogleResponse({
      parts: [
        {
          functionCall: {
            name: 'search',
            args: { query: 'test' },
          },
        },
      ],
    });

    const events = [`data: ${JSON.stringify(chunk)}`];

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: sseStream(events),
    }));

    const provider = makeProvider();
    const allChunks: Array<unknown> = [];

    for await (const chunk of provider.stream({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Search something' }],
    })) {
      allChunks.push(chunk);
    }

    const toolChunk = allChunks.find(
      (c) => (c as { toolCall?: { name: string } }).toolCall,
    );
    expect(toolChunk).toBeDefined();
    expect(
      (toolChunk as { toolCall: { name: string; arguments: Record<string, unknown> } }).toolCall.name,
    ).toBe('search');
  });

  it('uses streamGenerateContent URL with alt=sse', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: sseStream([]),
    }));

    const provider = makeProvider();
    for await (const _ of provider.stream({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Hello' }],
    })) {
      // consume
    }

    const [url] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toContain('streamGenerateContent');
    expect(url).toContain('alt=sse');
  });
});

// ---------------------------------------------------------------------------
// Error handling
// ---------------------------------------------------------------------------

describe('GoogleProvider — error handling', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('throws GoogleAPIError on 401 Unauthorized', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(
      mockResponse(
        { error: { message: 'API key not valid', status: 'UNAUTHENTICATED' } },
        401,
      ),
    ));

    const provider = makeProvider();
    await expect(
      provider.chat({
        model: 'gemini-2.0-flash',
        messages: [{ role: 'user', content: 'Hello' }],
      }),
    ).rejects.toThrow(GoogleAPIError);
  });

  it('retries on 429 and succeeds on subsequent attempt', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(
        mockResponse({ error: { message: 'Quota exceeded', status: 'RESOURCE_EXHAUSTED' } }, 429),
      )
      .mockResolvedValueOnce(mockResponse(makeGoogleResponse())),
    );

    vi.useFakeTimers();

    const provider = makeProvider();
    const chatPromise = provider.chat({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    await vi.runAllTimersAsync();
    const response = await chatPromise;

    expect(response.content).toBe('Hello!');
    vi.useRealTimers();
  });

  it('throws GoogleAPIError after exhausting retries on 429', async () => {
    const rateLimitResponse = mockResponse(
      { error: { message: 'Rate limited', status: 'RESOURCE_EXHAUSTED' } },
      429,
    );

    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(rateLimitResponse)
      .mockResolvedValueOnce(rateLimitResponse)
      .mockResolvedValueOnce(rateLimitResponse),
    );

    vi.useFakeTimers();

    const provider = makeProvider();

    // Catch early to prevent unhandled rejection while timers are advanced
    const chatPromise = provider.chat({
      model: 'gemini-2.0-flash',
      messages: [{ role: 'user', content: 'Hello' }],
    }).catch((err: unknown) => err);

    await vi.runAllTimersAsync();

    const result = await chatPromise;
    expect(result).toBeInstanceOf(GoogleAPIError);

    vi.useRealTimers();
  }, 10000);
});

// ---------------------------------------------------------------------------
// healthCheck()
// ---------------------------------------------------------------------------

describe('GoogleProvider — healthCheck()', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns true when the API responds successfully', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(
      mockResponse(makeGoogleResponse()),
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
// GOOGLE_MODELS export
// ---------------------------------------------------------------------------

describe('GOOGLE_MODELS', () => {
  it('includes the expected models', () => {
    expect(GOOGLE_MODELS).toContain('gemini-2.0-flash');
    expect(GOOGLE_MODELS).toContain('gemini-2.0-pro');
    expect(GOOGLE_MODELS).toContain('gemini-1.5-flash');
  });
});
