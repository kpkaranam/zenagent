/**
 * Channel Adapter Tests — TASK-065 + TASK-067 + TASK-068
 *
 * Covers:
 *   - ChannelRouterService: registration, retrieval, routing
 *   - WebAdapter: normalisation (string + object)
 *   - SlackAdapter: message normalisation, app_mention, bot filtering,
 *     request signature verification
 *   - Block Kit: plain text, code blocks, tool calls, source citations
 *   - SlackApiClient: postMessage, rate-limit retry (429), getUserInfo
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'crypto';

// ---------------------------------------------------------------------------
// Imports under test
// ---------------------------------------------------------------------------
import { ChannelRouterService } from '../channel-router.service.js';
import { WebAdapter } from './web.adapter.js';
import { SlackAdapter, type SlackVerifyBundle } from './slack.adapter.js';
import {
  formatAsBlocks,
  formatToolCallBlocks,
  createRichResponse,
} from '../slack/block-kit.js';
import { SlackApiClient, SlackApiError } from '../slack/slack-api.js';

// ---------------------------------------------------------------------------
// Helper: build a valid Slack signature bundle
// ---------------------------------------------------------------------------

function buildValidSlackBundle(
  rawBody: string,
  signingSecret: string,
  timestampOffset = 0,
): SlackVerifyBundle {
  const timestamp = String(Math.floor(Date.now() / 1000) + timestampOffset);
  const baseString = `v0:${timestamp}:${rawBody}`;
  const hmac = createHmac('sha256', signingSecret);
  hmac.update(baseString, 'utf8');
  const signature = `v0=${hmac.digest('hex')}`;
  return { rawBody, signature, timestamp, signingSecret };
}

// ---------------------------------------------------------------------------
// 1. ChannelRouterService
// ---------------------------------------------------------------------------

describe('ChannelRouterService', () => {
  let webAdapter: WebAdapter;
  let slackAdapter: SlackAdapter;
  let router: ChannelRouterService;

  beforeEach(() => {
    webAdapter = new WebAdapter();
    slackAdapter = new SlackAdapter();
    router = new ChannelRouterService([webAdapter, slackAdapter]);
  });

  it('routes to the web adapter for channel type "web"', () => {
    expect(router.getAdapter('web')).toBe(webAdapter);
  });

  it('routes to the slack adapter for channel type "slack"', () => {
    expect(router.getAdapter('slack')).toBe(slackAdapter);
  });

  it('throws when no adapter is registered for the given type', () => {
    const emptyRouter = new ChannelRouterService([]);
    expect(() => emptyRouter.getAdapter('slack')).toThrow(
      /no adapter registered for channel type "slack"/,
    );
  });

  it('replaces an existing adapter when the same type is re-registered', () => {
    const newWeb = new WebAdapter();
    router.registerAdapter(newWeb);
    expect(router.getAdapter('web')).toBe(newWeb);
  });

  it('hasAdapter returns true for registered types', () => {
    expect(router.hasAdapter('web')).toBe(true);
    expect(router.hasAdapter('slack')).toBe(true);
  });

  it('hasAdapter returns false for unregistered types', () => {
    expect(router.hasAdapter('webhook')).toBe(false);
  });

  it('registeredTypes returns all registered channel types', () => {
    const types = router.registeredTypes();
    expect(types).toContain('web');
    expect(types).toContain('slack');
  });

  it('normalizeIncoming delegates to the correct adapter', () => {
    const spy = vi.spyOn(webAdapter, 'normalizeIncoming');
    router.normalizeIncoming('web', { message: 'hi' });
    expect(spy).toHaveBeenCalledOnce();
  });

  it('verifyRequest delegates to the correct adapter', () => {
    const spy = vi.spyOn(webAdapter, 'verifyRequest');
    router.verifyRequest('web', {});
    expect(spy).toHaveBeenCalledOnce();
  });
});

// ---------------------------------------------------------------------------
// 2. WebAdapter
// ---------------------------------------------------------------------------

describe('WebAdapter', () => {
  let adapter: WebAdapter;

  beforeEach(() => {
    adapter = new WebAdapter();
  });

  it('has type "web"', () => {
    expect(adapter.type).toBe('web');
  });

  it('normalises a plain string to a user message', () => {
    const msg = adapter.normalizeIncoming('Hello world');
    expect(msg.role).toBe('user');
    expect(msg.content).toBe('Hello world');
  });

  it('normalises a WebWidgetPayload object to a user message', () => {
    const msg = adapter.normalizeIncoming({
      message: 'What can you do?',
      conversationId: 'conv_1',
      agentId: 'agent_a',
    });
    expect(msg.role).toBe('user');
    expect(msg.content).toBe('What can you do?');
    expect(msg.metadata?.['conversationId']).toBe('conv_1');
  });

  it('throws when the object payload is missing a "message" field', () => {
    expect(() => adapter.normalizeIncoming({ data: 'no message' })).toThrow(
      /must contain a non-empty "message" field/,
    );
  });

  it('throws for unsupported rawMessage types', () => {
    expect(() => adapter.normalizeIncoming(42)).toThrow(/unsupported rawMessage type/);
  });

  it('formatOutgoing returns the message content as-is', () => {
    const formatted = adapter.formatOutgoing({ content: 'Hello', role: 'assistant' });
    expect(formatted).toBe('Hello');
  });

  it('verifyRequest always returns true', () => {
    expect(adapter.verifyRequest({})).toBe(true);
    expect(adapter.verifyRequest(null)).toBe(true);
  });

  it('sendMessage resolves without error (no-op)', async () => {
    await expect(
      adapter.sendMessage({}, { content: 'hi', role: 'assistant' }),
    ).resolves.toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 3. SlackAdapter — normalisation
// ---------------------------------------------------------------------------

describe('SlackAdapter.normalizeIncoming', () => {
  let adapter: SlackAdapter;

  beforeEach(() => {
    adapter = new SlackAdapter();
  });

  it('normalises a message event', () => {
    const payload = {
      type: 'event_callback',
      team_id: 'T123',
      event: {
        type: 'message',
        text: 'Hello agent',
        user: 'U001',
        channel: 'C001',
        ts: '1234567890.000100',
        thread_ts: '1234567890.000100',
      },
    };
    const msg = adapter.normalizeIncoming(payload);
    expect(msg.role).toBe('user');
    expect(msg.content).toBe('Hello agent');
    expect(msg.metadata?.['userId']).toBe('U001');
    expect(msg.metadata?.['channel']).toBe('C001');
    expect(msg.metadata?.['thread_ts']).toBe('1234567890.000100');
  });

  it('normalises an app_mention event and strips the bot mention prefix', () => {
    const payload = {
      type: 'event_callback',
      team_id: 'T123',
      event: {
        type: 'app_mention',
        text: '<@U_BOT_ID> can you help me?',
        user: 'U002',
        channel: 'C001',
        ts: '1234567890.000200',
      },
    };
    const msg = adapter.normalizeIncoming(payload);
    expect(msg.role).toBe('user');
    expect(msg.content).toBe('can you help me?');
    expect(msg.metadata?.['type']).toBe('app_mention');
  });

  it('marks bot messages with role "assistant" and isBot = true', () => {
    const payload = {
      type: 'event_callback',
      event: {
        type: 'message',
        text: 'I am a bot',
        bot_id: 'B001',
        channel: 'C001',
        ts: '1234567890.000300',
      },
    };
    const msg = adapter.normalizeIncoming(payload);
    expect(msg.role).toBe('assistant');
    expect(msg.metadata?.['isBot']).toBe(true);
  });

  it('handles url_verification payloads', () => {
    const payload = { type: 'url_verification', challenge: 'abc123challenge' };
    const msg = adapter.normalizeIncoming(payload);
    expect(msg.metadata?.['type']).toBe('url_verification');
    expect(msg.content).toBe('abc123challenge');
  });

  it('throws when type is unsupported', () => {
    expect(() => adapter.normalizeIncoming({ type: 'block_actions' })).toThrow(
      /unsupported payload type/,
    );
  });

  it('throws when event is missing text', () => {
    expect(() =>
      adapter.normalizeIncoming({
        type: 'event_callback',
        event: { type: 'message', user: 'U1', channel: 'C1' },
      }),
    ).toThrow(/missing text content/);
  });

  it('falls back to ts when thread_ts is absent', () => {
    const payload = {
      type: 'event_callback',
      event: {
        type: 'message',
        text: 'hello',
        user: 'U1',
        channel: 'C1',
        ts: '111.222',
        // no thread_ts
      },
    };
    const msg = adapter.normalizeIncoming(payload);
    expect(msg.metadata?.['thread_ts']).toBe('111.222');
  });
});

// ---------------------------------------------------------------------------
// 4. SlackAdapter — request signature verification
// ---------------------------------------------------------------------------

describe('SlackAdapter.verifyRequest', () => {
  let adapter: SlackAdapter;
  const signingSecret = 'test-signing-secret-abc';

  beforeEach(() => {
    adapter = new SlackAdapter();
  });

  it('accepts a valid, fresh signature', () => {
    const bundle = buildValidSlackBundle('{"type":"event_callback"}', signingSecret);
    expect(adapter.verifyRequest(bundle)).toBe(true);
  });

  it('rejects a tampered signature', () => {
    const bundle = buildValidSlackBundle('{"type":"event_callback"}', signingSecret);
    const tampered = { ...bundle, signature: 'v0=deadbeefdeadbeef' };
    expect(adapter.verifyRequest(tampered)).toBe(false);
  });

  it('rejects a stale request (> 5 minutes old)', () => {
    const bundle = buildValidSlackBundle(
      '{"type":"event_callback"}',
      signingSecret,
      -400, // 400 seconds in the past → > 300 s threshold
    );
    expect(adapter.verifyRequest(bundle)).toBe(false);
  });

  it('rejects when rawBody is missing', () => {
    const bundle = buildValidSlackBundle('body', signingSecret);
    expect(adapter.verifyRequest({ ...bundle, rawBody: '' })).toBe(false);
  });

  it('rejects when signature is missing', () => {
    const bundle = buildValidSlackBundle('body', signingSecret);
    expect(adapter.verifyRequest({ ...bundle, signature: '' })).toBe(false);
  });

  it('rejects when signingSecret is missing', () => {
    const bundle = buildValidSlackBundle('body', signingSecret);
    expect(adapter.verifyRequest({ ...bundle, signingSecret: '' })).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 5. Block Kit formatting
// ---------------------------------------------------------------------------

describe('formatAsBlocks', () => {
  it('converts plain text to a single section block', () => {
    const blocks = formatAsBlocks('Hello world');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.type).toBe('section');
    expect((blocks[0] as { text: { text: string } }).text.text).toBe('Hello world');
  });

  it('returns a placeholder block for empty text', () => {
    const blocks = formatAsBlocks('');
    expect(blocks).toHaveLength(1);
    expect(
      (blocks[0] as { text: { text: string } }).text.text,
    ).toContain('empty response');
  });

  it('preserves fenced code blocks as mrkdwn section blocks', () => {
    const text = 'Here is some code:\n```javascript\nconsole.log("hi")\n```';
    const blocks = formatAsBlocks(text);
    const codeBlock = blocks.find((b) =>
      (b as { text?: { text: string } }).text?.text.includes('```'),
    );
    expect(codeBlock).toBeDefined();
  });

  it('returns multiple section blocks for very long text', () => {
    const longText = 'a'.repeat(6500);
    const blocks = formatAsBlocks(longText);
    expect(blocks.length).toBeGreaterThan(1);
  });
});

describe('formatToolCallBlocks', () => {
  it('returns empty array for empty tool calls', () => {
    expect(formatToolCallBlocks([])).toHaveLength(0);
  });

  it('creates section + context blocks per tool call', () => {
    const toolCalls = [
      { name: 'search_web', input: { query: 'NestJS' }, output: { results: [] } },
    ];
    const blocks = formatToolCallBlocks(toolCalls);
    expect(blocks.some((b) => b.type === 'section')).toBe(true);
    expect(blocks.some((b) => b.type === 'context')).toBe(true);
  });

  it('adds a divider between multiple tool calls', () => {
    const toolCalls = [
      { name: 'tool_a', input: {}, output: {} },
      { name: 'tool_b', input: {}, output: {} },
    ];
    const blocks = formatToolCallBlocks(toolCalls);
    expect(blocks.some((b) => b.type === 'divider')).toBe(true);
  });

  it('does NOT add a trailing divider', () => {
    const toolCalls = [{ name: 'only_tool', input: {}, output: {} }];
    const blocks = formatToolCallBlocks(toolCalls);
    expect(blocks[blocks.length - 1]!.type).not.toBe('divider');
  });
});

describe('createRichResponse', () => {
  it('creates blocks from content text', () => {
    const blocks = createRichResponse('I can help you with that.');
    expect(blocks.length).toBeGreaterThan(0);
  });

  it('appends divider and context block when sources are present', () => {
    const sources = [
      { documentName: 'guide.pdf', chunkIndex: 2, score: 0.92 },
    ];
    const blocks = createRichResponse('Here is the answer.', sources);
    expect(blocks.some((b) => b.type === 'divider')).toBe(true);
    expect(blocks.some((b) => b.type === 'context')).toBe(true);
  });

  it('includes document name and relevance percentage in context block', () => {
    const sources = [{ documentName: 'manual.pdf', chunkIndex: 0, score: 0.75 }];
    const blocks = createRichResponse('answer', sources);
    const ctxBlock = blocks.find((b) => b.type === 'context') as
      | { elements: Array<{ text: string }> }
      | undefined;
    expect(ctxBlock).toBeDefined();
    expect(ctxBlock!.elements[0]!.text).toContain('manual.pdf');
    expect(ctxBlock!.elements[0]!.text).toContain('75%');
  });

  it('omits divider and context when sources array is empty', () => {
    const blocks = createRichResponse('No sources here.', []);
    expect(blocks.every((b) => b.type !== 'context')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 6. SlackApiClient — fetch mocking
// ---------------------------------------------------------------------------

describe('SlackApiClient', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calls chat.postMessage with the correct payload', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, ts: '123.456' }),
      headers: { get: () => null },
    });

    const client = new SlackApiClient('xoxb-test-token');
    await client.postMessage('C001', 'fallback text', undefined, undefined);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('chat.postMessage');
    const body = JSON.parse(opts.body as string);
    expect(body.channel).toBe('C001');
    expect(body.text).toBe('fallback text');
  });

  it('includes thread_ts in postMessage when provided', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
      headers: { get: () => null },
    });

    const client = new SlackApiClient('xoxb-test-token');
    await client.postMessage('C001', 'reply text', undefined, '111.222');

    const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.thread_ts).toBe('111.222');
  });

  it('throws SlackApiError when the API returns ok: false', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: false, error: 'channel_not_found' }),
      headers: { get: () => null },
    });

    const client = new SlackApiClient('xoxb-test-token');
    await expect(client.postMessage('C_BAD', 'text')).rejects.toThrow(SlackApiError);
  });

  it('retries on HTTP 429 and succeeds on the second attempt', async () => {
    // First call: 429 rate-limit
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 429,
      headers: { get: (h: string) => (h === 'Retry-After' ? '0' : null) },
      json: async () => ({}),
    });
    // Second call: success
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
      headers: { get: () => null },
    });

    // Override _sleep so the test doesn't actually wait.
    class FastClient extends SlackApiClient {
      protected override _sleep(_ms: number): Promise<void> {
        return Promise.resolve();
      }
    }

    const client = new FastClient('xoxb-test-token');
    await expect(client.postMessage('C001', 'text')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws after exceeding max retries on persistent 429', async () => {
    const rateLimitResponse = {
      ok: false,
      status: 429,
      headers: { get: () => '0' },
      json: async () => ({}),
    };

    // Return 429 for every call (more than MAX_RETRY_ATTEMPTS = 3)
    fetchMock.mockResolvedValue(rateLimitResponse);

    class FastClient extends SlackApiClient {
      protected override _sleep(_ms: number): Promise<void> {
        return Promise.resolve();
      }
    }

    const client = new FastClient('xoxb-test-token');
    await expect(client.postMessage('C001', 'text')).rejects.toThrow(/Rate limit exceeded/);
  });

  it('getUserInfo fetches user data successfully', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        user: { id: 'U001', name: 'alice', real_name: 'Alice Smith' },
      }),
      headers: { get: () => null },
    });

    const client = new SlackApiClient('xoxb-test-token');
    const user = await client.getUserInfo('U001');
    expect(user.id).toBe('U001');
    expect(user.real_name).toBe('Alice Smith');
  });

  it('throws SlackApiError constructor requires botToken', () => {
    expect(() => new SlackApiClient('')).toThrow(/botToken is required/);
  });
});

// ---------------------------------------------------------------------------
// 7. SlackAdapter — sendMessage integration
// ---------------------------------------------------------------------------

describe('SlackAdapter.sendMessage', () => {
  it('throws when channelConfig lacks a botToken', async () => {
    const adapter = new SlackAdapter();
    await expect(
      adapter.sendMessage({ enabled: true }, { content: 'hi', role: 'assistant', metadata: { channel: 'C1' } }),
    ).rejects.toThrow(/must contain a botToken/);
  });

  it('throws when message metadata lacks a channel field', async () => {
    const adapter = new SlackAdapter();
    await expect(
      adapter.sendMessage(
        { botToken: 'xoxb-test' },
        { content: 'hi', role: 'assistant', metadata: {} },
      ),
    ).rejects.toThrow(/must contain a "channel" field/);
  });

  it('calls SlackApiClient.postMessage with thread_ts when present', async () => {
    let capturedThreadTs: string | undefined;

    class MockClientAdapter extends SlackAdapter {
      protected override _buildClient(_token: string) {
        return {
          postMessage: async (
            _ch: string,
            _text: string,
            _blocks: unknown,
            threadTs?: string,
          ) => {
            capturedThreadTs = threadTs;
          },
        } as unknown as SlackApiClient;
      }
    }

    const adapter = new MockClientAdapter();
    await adapter.sendMessage(
      { botToken: 'xoxb-test', enabled: true },
      {
        content: 'thread reply',
        role: 'assistant',
        metadata: { channel: 'C001', thread_ts: '111.222' },
      },
    );

    expect(capturedThreadTs).toBe('111.222');
  });
});
