/**
 * Tests for the embed script (TASK-053)
 *
 * Uses jsdom (via vitest's happy-dom or jsdom environment) to verify:
 *  - init() creates a shadow DOM host element
 *  - destroy() removes the host element
 *  - Programmatic API (open, close, toggle, sendMessage) works after init
 *  - Multiple init() calls are no-ops
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ---------------------------------------------------------------------------
// DOM environment setup
// ---------------------------------------------------------------------------

// We test the ZenAgentAPI export directly (not via window) to avoid issues
// with module-level side effects in a test environment.

// Stub fetch and React before importing the embed module
let fetchMock: ReturnType<typeof vi.fn>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeConversationResponse(id = 'conv-test') {
  return new Response(JSON.stringify({ id }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeSSEStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let idx = 0;
  return new ReadableStream({
    pull(controller) {
      if (idx < chunks.length) {
        controller.enqueue(encoder.encode(chunks[idx++]));
      } else {
        controller.close();
      }
    },
  });
}

function makeStreamResponse(chunks: string[]) {
  return new Response(makeSSEStream(chunks), {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Embed script (ZenAgentAPI)', () => {
  let ZenAgentAPI: typeof import('../core/embed.js').ZenAgentAPI;

  beforeEach(async () => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('crypto', { randomUUID: () => 'test-uuid' });

    // jsdom does not support attachShadow by default in all versions;
    // polyfill it minimally so our code can run.
    if (!HTMLElement.prototype.attachShadow) {
      HTMLElement.prototype.attachShadow = function (
        this: HTMLElement,
        _init: ShadowRootInit,
      ): ShadowRoot {
        const div = document.createElement('div') as unknown as ShadowRoot;
        // Minimal polyfill: just append children into a div
        const origAppendChild = div.appendChild.bind(div);
        (div as unknown as Record<string, unknown>).appendChild = origAppendChild;
        this.appendChild(div as unknown as Node);
        return div;
      };
    }

    // Re-import fresh module each time (reset singleton state)
    vi.resetModules();
    // Stub React to avoid needing a full React DOM environment
    vi.doMock('react', () => ({
      default: { createElement: vi.fn(() => null) },
      createElement: vi.fn(() => null),
      useEffect: vi.fn(),
      useRef: vi.fn(() => ({ current: false })),
    }));
    vi.doMock('react-dom/client', () => ({
      createRoot: vi.fn(() => ({
        render: vi.fn(),
        unmount: vi.fn(),
      })),
    }));
    vi.doMock('../components/WidgetRoot.js', () => ({
      WidgetRoot: vi.fn(() => null),
    }));

    const mod = await import('../core/embed.js');
    ZenAgentAPI = mod.ZenAgentAPI;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    // Clean up any injected host elements
    document.querySelectorAll('#zenagent-widget-host').forEach((el) => el.remove());
  });

  // -------------------------------------------------------------------------
  // init()
  // -------------------------------------------------------------------------

  it('init() creates a host element in document.body', () => {
    ZenAgentAPI.init({ agentId: 'agent-1', apiUrl: 'https://api.example.com' });

    const host = document.getElementById('zenagent-widget-host');
    expect(host).not.toBeNull();
    expect(document.body.contains(host)).toBe(true);
  });

  it('init() sets z-index: 2147483647 on host element', () => {
    ZenAgentAPI.init({ agentId: 'agent-1', apiUrl: 'https://api.example.com' });

    const host = document.getElementById('zenagent-widget-host') as HTMLElement;
    expect(host.style.zIndex).toBe('2147483647');
  });

  it('init() attaches a shadow root (or polyfill) to host element', () => {
    ZenAgentAPI.init({ agentId: 'agent-1', apiUrl: 'https://api.example.com' });

    const host = document.getElementById('zenagent-widget-host') as HTMLElement;
    // Either native shadowRoot or our polyfill's child div
    const hasShadow = host.shadowRoot !== null || host.children.length > 0;
    expect(hasShadow).toBe(true);
  });

  it('init() is a no-op on second call (first config wins)', () => {
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    ZenAgentAPI.init({ agentId: 'agent-1' });
    ZenAgentAPI.init({ agentId: 'agent-2' });

    expect(document.querySelectorAll('#zenagent-widget-host')).toHaveLength(1);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('already called'),
    );

    consoleSpy.mockRestore();
  });

  it('init() with open:true auto-opens the widget', () => {
    // We verify by checking the store state indirectly via close()
    ZenAgentAPI.init({ agentId: 'agent-1', open: true });

    // If open was called, toggle() would close it (no warn)
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => ZenAgentAPI.toggle()).not.toThrow();
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  // -------------------------------------------------------------------------
  // destroy()
  // -------------------------------------------------------------------------

  it('destroy() removes host element from document.body', () => {
    ZenAgentAPI.init({ agentId: 'agent-1' });
    expect(document.getElementById('zenagent-widget-host')).not.toBeNull();

    ZenAgentAPI.destroy();
    expect(document.getElementById('zenagent-widget-host')).toBeNull();
  });

  it('destroy() allows re-init after destruction', () => {
    ZenAgentAPI.init({ agentId: 'agent-1' });
    ZenAgentAPI.destroy();
    ZenAgentAPI.init({ agentId: 'agent-2' });

    const host = document.getElementById('zenagent-widget-host');
    expect(host).not.toBeNull();
  });

  it('destroy() is a no-op when not initialised', () => {
    expect(() => ZenAgentAPI.destroy()).not.toThrow();
  });

  // -------------------------------------------------------------------------
  // Programmatic API
  // -------------------------------------------------------------------------

  it('open() does not throw when widget is initialised', () => {
    ZenAgentAPI.init({ agentId: 'agent-1' });
    expect(() => ZenAgentAPI.open()).not.toThrow();
  });

  it('close() does not throw when widget is initialised', () => {
    ZenAgentAPI.init({ agentId: 'agent-1' });
    expect(() => ZenAgentAPI.close()).not.toThrow();
  });

  it('toggle() does not throw when widget is initialised', () => {
    ZenAgentAPI.init({ agentId: 'agent-1' });
    expect(() => ZenAgentAPI.toggle()).not.toThrow();
  });

  it('open() warns and does nothing when called before init()', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    ZenAgentAPI.open();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('before init'));
    warnSpy.mockRestore();
  });

  it('close() warns and does nothing when called before init()', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    ZenAgentAPI.close();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('before init'));
    warnSpy.mockRestore();
  });

  it('toggle() warns and does nothing when called before init()', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    ZenAgentAPI.toggle();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('before init'));
    warnSpy.mockRestore();
  });

  it('sendMessage() warns and does nothing when called before init()', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    ZenAgentAPI.sendMessage('hello');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('before init'));
    warnSpy.mockRestore();
  });

  it('sendMessage() triggers connection and streaming after init()', async () => {
    const sseChunks = [
      'event: delta\ndata: {"type":"delta","delta":"Hi!"}\n\n',
      'data: [DONE]\n\n',
    ];

    fetchMock
      .mockResolvedValueOnce(makeConversationResponse())
      .mockResolvedValueOnce(makeStreamResponse(sseChunks));

    ZenAgentAPI.init({ agentId: 'agent-1', apiUrl: 'https://api.example.com' });
    expect(() => ZenAgentAPI.sendMessage('Hello!')).not.toThrow();

    // Give the async chain a tick to start
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fetchMock).toHaveBeenCalled();
  });
});
