/**
 * Embed script entry point.
 *
 * This module is the top-level entry for the compiled widget bundle
 * (`zenagent-widget.js`).  Host websites include it via:
 *
 *   <script src="https://cdn.zenagent.dev/widget/v1/zenagent-widget.js"></script>
 *   <script>window.ZenAgent.init({ agentId: '...', apiUrl: '...' });</script>
 *
 * The widget is mounted into a Shadow DOM root so its CSS never bleeds into
 * the host page and vice-versa.
 *
 * Programmatic API (after init):
 *   ZenAgent.open()
 *   ZenAgent.close()
 *   ZenAgent.toggle()
 *   ZenAgent.sendMessage('Hello')
 *   ZenAgent.destroy()
 */

import React from 'react';
import { createRoot } from 'react-dom/client';

import { resolveConfig } from './config.js';
import { createWidgetStore } from './state.js';
import { createConnectionManager } from './connection.js';
import { WidgetRoot } from '../components/WidgetRoot.js';

// ---------------------------------------------------------------------------
// Public config type
// ---------------------------------------------------------------------------

/**
 * Configuration object accepted by `window.ZenAgent.init()`.
 *
 * Mirrors `WidgetConfig` from config.ts but uses the public-facing field
 * names from the embed API specification (e.g. `authToken` instead of
 * `userToken`, `open` to auto-open on load).
 */
export interface WidgetInitConfig {
  /** UUID of the agent to connect to. Required. */
  agentId: string;
  /** Base API URL. Default: 'https://api.zenagent.dev'. */
  apiUrl?: string;
  /** JWT / API key for authenticated end-users. */
  authToken?: string;
  /** Visual theme overrides. */
  theme?: {
    primaryColor?: string;
    backgroundColor?: string;
    textColor?: string;
    position?: 'bottom-right' | 'bottom-left';
  };
  /** Greeting message shown in an empty conversation. */
  greeting?: string;
  /** Input placeholder text. */
  placeholder?: string;
  /** If true, the widget opens immediately after init. */
  open?: boolean;
}

// ---------------------------------------------------------------------------
// Global API type
// ---------------------------------------------------------------------------

declare global {
  interface Window {
    ZenAgent: ZenAgentGlobal;
  }
}

export interface ZenAgentGlobal {
  /** Initialise and mount the widget on the current page. */
  init(config: WidgetInitConfig): void;
  /** Programmatically open the chat window. */
  open(): void;
  /** Programmatically close the chat window. */
  close(): void;
  /** Programmatically toggle the chat window. */
  toggle(): void;
  /** Programmatically send a message (auto-opens the widget). */
  sendMessage(message: string): void;
  /** Unmount the widget and clean up all resources. */
  destroy(): void;
}

// ---------------------------------------------------------------------------
// Internal instance state
// ---------------------------------------------------------------------------

interface WidgetInstance {
  store: ReturnType<typeof createWidgetStore>;
  connection: ReturnType<typeof createConnectionManager>;
  /** The <div> injected into <body> that hosts the shadow root. */
  hostElement: HTMLDivElement;
  destroy: () => void;
}

let instance: WidgetInstance | null = null;

// ---------------------------------------------------------------------------
// Public API implementation
// ---------------------------------------------------------------------------

/**
 * Mount the ZenAgent chat widget onto the current page.
 *
 * Steps:
 *  1. Create a container <div> with max z-index.
 *  2. Attach an open Shadow DOM for style isolation.
 *  3. Inject widget CSS as a <style> tag inside the shadow root.
 *  4. Create a React root inside the shadow DOM.
 *  5. Render WidgetRoot with the resolved config.
 *  6. If config.open is true, auto-open the widget.
 *
 * Safe to call multiple times — subsequent calls are no-ops
 * (the first config wins).
 */
function init(rawConfig: WidgetInitConfig): void {
  if (instance !== null) {
    console.warn('[ZenAgent] init() was already called. Use destroy() first to re-initialise.');
    return;
  }

  // Map WidgetInitConfig to the internal WidgetConfig shape
  const internalConfig = resolveConfig({
    agentId: rawConfig.agentId,
    apiUrl: rawConfig.apiUrl ?? 'https://api.zenagent.dev',
    userToken: rawConfig.authToken,
    position: rawConfig.theme?.position,
    theme: rawConfig.theme
      ? {
          primaryColor: rawConfig.theme.primaryColor,
          backgroundColor: rawConfig.theme.backgroundColor,
          textColor: rawConfig.theme.textColor,
        }
      : undefined,
    greeting: rawConfig.greeting,
  });

  const store = createWidgetStore();

  const connection = createConnectionManager({
    apiUrl: internalConfig.apiUrl,
    agentId: internalConfig.agentId,
    authToken: rawConfig.authToken,
  });

  // 1. Create the host element
  const hostElement = document.createElement('div');
  hostElement.id = 'zenagent-widget-host';
  // Reset host styles so the page cannot inadvertently affect our container
  hostElement.style.cssText =
    'all: initial; position: fixed; z-index: 2147483647; pointer-events: none;';
  document.body.appendChild(hostElement);

  // 2. Attach Shadow DOM for style isolation
  const shadowRoot = hostElement.attachShadow({ mode: 'open' });

  // 3. Inject CSS into shadow root
  injectStyles(shadowRoot);

  // 4. Create a React mount point inside shadow root
  const mountPoint = document.createElement('div');
  mountPoint.id = 'zenagent-widget-root';
  mountPoint.style.cssText = 'pointer-events: auto;';
  shadowRoot.appendChild(mountPoint);

  // 5. Render React widget into shadow DOM
  const reactRoot = createRoot(mountPoint);

  function renderWidget(): void {
    const state = store.getState();
    reactRoot.render(
      React.createElement(WidgetRoot, {
        config: internalConfig,
        state,
        store,
        connection,
      }),
    );
  }

  renderWidget();

  // Re-render on every state change
  const unsubscribe = store.subscribe(() => renderWidget());

  // 6. Auto-open if requested
  if (rawConfig.open) {
    store.open();
  }

  function destroyInstance(): void {
    unsubscribe();
    reactRoot.unmount();
    connection.disconnect();
    if (document.body.contains(hostElement)) {
      document.body.removeChild(hostElement);
    }
    instance = null;
  }

  instance = { store, connection, hostElement, destroy: destroyInstance };
}

/** Open the chat window. No-op if not initialised. */
function open(): void {
  if (!instance) {
    console.warn('[ZenAgent] open() called before init().');
    return;
  }
  instance.store.open();
}

/** Close the chat window. No-op if not initialised. */
function close(): void {
  if (!instance) {
    console.warn('[ZenAgent] close() called before init().');
    return;
  }
  instance.store.close();
}

/** Toggle the chat window. No-op if not initialised. */
function toggle(): void {
  if (!instance) {
    console.warn('[ZenAgent] toggle() called before init().');
    return;
  }
  instance.store.toggle();
}

/**
 * Programmatically send a message.
 * Auto-opens the widget and connects if needed.
 */
function sendMessage(message: string): void {
  if (!instance) {
    console.warn('[ZenAgent] sendMessage() called before init().');
    return;
  }
  // Ensure widget is open and connected
  if (!instance.store.getState().isOpen) {
    instance.store.open();
  }
  // Add the user message to the store optimistically
  instance.store.addUserMessage(message);
  // Send via connection manager (streaming)
  instance.store.setTyping(true);
  instance.store.setConnectionState('connecting');

  instance.connection
    .sendMessageStream(message, {
      onChunk: (chunk) => {
        // On first chunk, add an empty assistant message then append
        const state = instance!.store.getState();
        const lastMsg = state.messages[state.messages.length - 1];
        if (!lastMsg || lastMsg.role !== 'assistant') {
          instance!.store.addAssistantMessage('');
        }
        instance!.store.appendToLastMessage(chunk);
        instance!.store.setConnectionState('connected');
      },
      onDone: (_response) => {
        instance!.store.setTyping(false);
        instance!.store.setConnectionState('connected');
      },
      onError: (error) => {
        instance!.store.setTyping(false);
        instance!.store.setError(error.message);
      },
    })
    .catch((err: unknown) => {
      if (instance) {
        const message = err instanceof Error ? err.message : String(err);
        instance.store.setTyping(false);
        instance.store.setError(message);
      }
    });
}

/** Unmount the widget and clean up all resources. */
function destroy(): void {
  if (!instance) return;
  instance.destroy();
}

// ---------------------------------------------------------------------------
// Style injection helper
// ---------------------------------------------------------------------------

/**
 * Inject the widget CSS into the shadow root as a <style> tag.
 * The CSS content is either imported at bundle time or fetched lazily.
 */
function injectStyles(shadowRoot: ShadowRoot): void {
  const style = document.createElement('style');
  // In the compiled bundle, the CSS is inlined by the bundler (tsup/esbuild).
  // At runtime in tests, we inject a minimal reset.
  style.textContent = getWidgetCSS();
  shadowRoot.appendChild(style);
}

/**
 * Returns the widget CSS content.
 * In the production bundle this is replaced by the bundler with the actual
 * contents of widget.css.  In tests and dev it returns a minimal reset.
 */
function getWidgetCSS(): string {
  // The actual CSS is injected by the build tool.  This fallback is used
  // in test environments where the bundler is not running.
  return `
    *, *::before, *::after { box-sizing: border-box; }
    :host { all: initial; }
  `;
}

// ---------------------------------------------------------------------------
// Register on window
// ---------------------------------------------------------------------------

const ZenAgentAPI: ZenAgentGlobal = { init, open, close, toggle, sendMessage, destroy };

if (typeof window !== 'undefined') {
  window.ZenAgent = ZenAgentAPI;
}

export { ZenAgentAPI };

// Re-export WidgetConfig for consumers who import the module directly
export type { WidgetConfig } from './config.js';
