/**
 * ChatWindow — The main chat panel shown when the widget is open.
 *
 * Composed of:
 *  - A header bar with the agent name and a close button.
 *  - A <MessageList> for the conversation history.
 *  - An <InputBar> for user input.
 *
 * Sprint 3 will wire `onSend` through the ConnectionManager to actually
 * dispatch messages to the agent runtime.
 */

import React from 'react';
import type { Message } from '@zenagent/shared';
import type { ResolvedWidgetConfig } from '../core/config.js';
import { MessageList } from './MessageList.js';
import { InputBar } from './InputBar.js';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface ChatWindowProps {
  /** Resolved widget configuration (agentId, theme, agentName, …). */
  config: ResolvedWidgetConfig;
  /** Ordered list of conversation messages. */
  messages: Message[];
  /** Whether the agent is currently generating a response. */
  isTyping: boolean;
  /** Called when the user sends a message. */
  onSend: (content: string) => void;
  /** Called when the user clicks the close button. */
  onClose: () => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ChatWindow({
  config,
  messages,
  isTyping,
  onSend,
  onClose,
}: ChatWindowProps): React.ReactElement {
  const isLeft = config.position === 'bottom-left';

  const windowStyle: React.CSSProperties = {
    position: 'fixed',
    bottom: '96px',
    ...(isLeft ? { left: '24px' } : { right: '24px' }),
    width: '380px',
    maxWidth: 'calc(100vw - 48px)',
    height: '560px',
    maxHeight: 'calc(100vh - 120px)',
    borderRadius: '16px',
    boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
    backgroundColor: config.theme.backgroundColor,
    color: config.theme.textColor,
    fontFamily: config.theme.fontFamily,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    zIndex: 9997,
    // Sprint 3: add slide-up / fade-in animation.
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '14px 16px',
    backgroundColor: config.theme.primaryColor,
    color: '#ffffff',
    flexShrink: 0,
  };

  const agentNameStyle: React.CSSProperties = {
    fontSize: '15px',
    fontWeight: 600,
    margin: 0,
    flex: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  };

  const closeButtonStyle: React.CSSProperties = {
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    color: '#ffffff',
    fontSize: '18px',
    lineHeight: 1,
    padding: '4px',
    borderRadius: '4px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  };

  return (
    <div style={windowStyle} role="dialog" aria-label={`Chat with ${config.agentName}`}>
      {/* Header */}
      <header style={headerStyle}>
        <h2 style={agentNameStyle}>{config.agentName}</h2>
        <button
          type="button"
          style={closeButtonStyle}
          onClick={onClose}
          aria-label="Close chat window"
        >
          <span aria-hidden="true">✕</span>
        </button>
      </header>

      {/* Message list */}
      <MessageList
        messages={messages}
        isTyping={isTyping}
        greeting={config.greeting}
      />

      {/* Input bar */}
      <InputBar onSend={onSend} disabled={isTyping} />
    </div>
  );
}

export default ChatWindow;
