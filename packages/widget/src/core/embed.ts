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
 */

import React from 'react';
import { createRoot } from 'react-dom/client';

import { resolveConfig, type WidgetConfig } from './config.js';
import { createWidgetStore } from './state.js';
import { createConnectionManager } from './connection.js';
import { WidgetRoot } from '../components/WidgetRoot.js';

// ---------------------------------------------------------------------------
// Global API
// ---------------------------------------------------------------------------

declare global {
  interface Window {
    ZenAgent: ZenAgentGlobal;
  }
}

export interface ZenAgentGlobal {
  /** Initialise and mount the widget on the current page. */
  init(config: WidgetConfig): void;
  /** Programmatically open or close the chat window. */
  toggle(): void;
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
 * Creates a Shadow DOM container so widget styles are fully isolated from
 * the host page.  Safe to call multiple times — subsequent calls are no-ops
 * (the first config wins).
 */
function init(rawConfig: WidgetConfig): void {
  if (instance !== null) {
    console.warn('[ZenAgent] init() was already called.  Use destroy() first to re-initialise.');
    return;
  }

  const config = resolveConfig(rawConfig);
  const store = createWidgetStore();
  const connection = createConnectionManager(config, store);

  // Create the host element and attach a shadow root.
  const hostElement = document.createElement('div');
  hostElement.id = 'zenagent-widget-host';
  // Inline reset to prevent host-page styles from leaking into the host element.
  hostElement.style.cssText = 'all: initial; position: fixed; z-index: 2147483647;';
  document.body.appendChild(hostElement);

  const shadowRoot = hostElement.attachShadow({ mode: 'open' });

  // Create a mount point inside the shadow root.
  const mountPoint = document.createElement('div');
  mountPoint.id = 'zenagent-widget-root';
  shadowRoot.appendChild(mountPoint);

  // Render the React widget tree into the shadow DOM.
  const reactRoot = createRoot(mountPoint);

  function renderWidget(): void {
    const state = store.getState();
    reactRoot.render(
      React.createElement(WidgetRoot, {
        config,
        state,
        store,
        connection,
      }),
    );
  }

  // Initial render.
  renderWidget();

  // Re-render on every state change.
  const unsubscribe = store.subscribe(() => renderWidget());

  function destroy(): void {
    unsubscribe();
    reactRoot.unmount();
    connection.disconnect();
    document.body.removeChild(hostElement);
    instance = null;
  }

  instance = { store, connection, hostElement, destroy };
}

function toggle(): void {
  if (!instance) {
    console.warn('[ZenAgent] toggle() called before init().');
    return;
  }
  const { isOpen } = instance.store.getState();
  instance.store.setOpen(!isOpen);
}

function destroy(): void {
  if (!instance) return;
  instance.destroy();
}

// ---------------------------------------------------------------------------
// Register on window
// ---------------------------------------------------------------------------

const ZenAgentAPI: ZenAgentGlobal = { init, toggle, destroy };

if (typeof window !== 'undefined') {
  window.ZenAgent = ZenAgentAPI;
}

export { ZenAgentAPI };
