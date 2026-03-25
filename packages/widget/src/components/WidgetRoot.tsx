/**
 * WidgetRoot — Top-level React component rendered inside the Shadow DOM.
 *
 * Receives live `state` and `store`/`connection` references from `embed.ts`
 * and composes <ChatBubble> + <ChatWindow> based on the current widget state.
 *
 * Sprint 3 will:
 *  - Call `connection.connect()` on first open.
 *  - Wire `onSend` through the ConnectionManager.
 *  - Inject the scoped CSS stylesheet into the shadow root.
 */

import React, { useEffect, useRef } from 'react';
import type { ResolvedWidgetConfig } from '../core/config.js';
import type { WidgetState, WidgetStore } from '../core/state.js';
import type { ConnectionManager } from '../core/connection.js';
import { ChatBubble } from './ChatBubble.js';
import { ChatWindow } from './ChatWindow.js';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface WidgetRootProps {
  config: ResolvedWidgetConfig;
  state: WidgetState;
  store: WidgetStore;
  connection: ConnectionManager;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function WidgetRoot({
  config,
  state,
  store,
  connection,
}: WidgetRootProps): React.ReactElement {
  const hasConnectedRef = useRef(false);

  // Connect on first open.
  useEffect(() => {
    if (state.isOpen && !hasConnectedRef.current) {
      hasConnectedRef.current = true;
      connection.connect();
    }
  }, [state.isOpen, connection]);

  function handleToggle(): void {
    store.setOpen(!state.isOpen);
  }

  function handleClose(): void {
    store.setOpen(false);
  }

  function handleSend(content: string): void {
    // Sprint 3: send through connection manager and optimistically add message.
    connection.sendMessage(content);
  }

  return (
    <>
      {/* Chat window (rendered only when open) */}
      {state.isOpen && (
        <ChatWindow
          config={config}
          messages={state.messages}
          isTyping={state.isTyping}
          onSend={handleSend}
          onClose={handleClose}
        />
      )}

      {/* Floating chat bubble (always visible) */}
      <ChatBubble
        position={config.position}
        primaryColor={config.theme.primaryColor}
        isOpen={state.isOpen}
        unreadCount={state.unreadCount}
        onClick={handleToggle}
      />
    </>
  );
}

export default WidgetRoot;
