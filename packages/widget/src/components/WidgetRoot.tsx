/**
 * WidgetRoot — Top-level React component rendered inside the Shadow DOM.
 *
 * Orchestrates ChatBubble + ChatWindow:
 *  - Manages open/close toggle state via the store.
 *  - Connects to the ConnectionManager on first open.
 *  - Wires onSend through the connection.sendMessage().
 *  - Injects the scoped CSS stylesheet into the shadow root.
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

  // Initiate connection on first open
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
    connection.sendMessage(content);
  }

  return (
    <>
      {/* Chat window rendered only when open */}
      {state.isOpen && (
        <ChatWindow
          config={config}
          messages={state.messages}
          isTyping={state.isTyping}
          onSend={handleSend}
          onClose={handleClose}
        />
      )}

      {/* Floating chat bubble — always visible */}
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
