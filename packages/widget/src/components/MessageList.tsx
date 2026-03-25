/**
 * MessageList — Scrollable list of conversation messages.
 *
 * Renders each message in a styled bubble differentiated by role
 * (user vs. assistant).  Auto-scrolls to the bottom when a new message
 * arrives.  Shows a typing indicator while the agent is composing a reply.
 *
 * Sprint 3 will add:
 *  - Markdown rendering via a lightweight parser.
 *  - Code-block syntax highlighting.
 *  - Message timestamps.
 *  - Source citations for RAG-grounded responses.
 */

import React, { useEffect, useRef } from 'react';
import type { Message } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface MessageListProps {
  /** Ordered list of messages to render. */
  messages: Message[];
  /** When true a typing indicator is shown below the last message. */
  isTyping: boolean;
  /** Optional greeting shown when the message list is empty. */
  greeting?: string;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function TypingIndicator(): React.ReactElement {
  return (
    <div
      style={{
        display: 'flex',
        gap: '4px',
        alignItems: 'center',
        padding: '12px 16px',
        maxWidth: '80px',
      }}
      aria-label="Agent is typing"
      role="status"
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: '#9ca3af',
            display: 'inline-block',
            // Placeholder animation — Sprint 3 will add keyframe CSS.
            opacity: 0.6,
          }}
        />
      ))}
    </div>
  );
}

interface MessageBubbleProps {
  message: Message;
}

function MessageBubble({ message }: MessageBubbleProps): React.ReactElement {
  const isUser = message.role === 'user';

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    justifyContent: isUser ? 'flex-end' : 'flex-start',
    marginBottom: '8px',
    padding: '0 16px',
  };

  const bubbleStyle: React.CSSProperties = {
    maxWidth: '75%',
    padding: '10px 14px',
    borderRadius: isUser ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
    backgroundColor: isUser ? '#6366f1' : '#f3f4f6',
    color: isUser ? '#ffffff' : '#111827',
    fontSize: '14px',
    lineHeight: 1.5,
    wordBreak: 'break-word',
    whiteSpace: 'pre-wrap',
  };

  return (
    <div style={rowStyle}>
      <div style={bubbleStyle} role="article" aria-label={`${message.role} message`}>
        {/* Sprint 3: replace with markdown renderer */}
        {message.content}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// MessageList
// ---------------------------------------------------------------------------

export function MessageList({
  messages,
  isTyping,
  greeting,
}: MessageListProps): React.ReactElement {
  const bottomRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom whenever messages change or typing starts/stops.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const containerStyle: React.CSSProperties = {
    flex: 1,
    overflowY: 'auto',
    padding: '16px 0 8px',
    display: 'flex',
    flexDirection: 'column',
  };

  const emptyStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    padding: '24px 16px',
    color: '#6b7280',
    fontSize: '14px',
    textAlign: 'center',
    fontStyle: 'italic',
  };

  return (
    <div style={containerStyle} role="log" aria-live="polite" aria-label="Conversation messages">
      {messages.length === 0 ? (
        <div style={emptyStyle}>{greeting ?? 'Hi! How can I help you today?'}</div>
      ) : (
        messages.map((msg) => <MessageBubble key={msg.id} message={msg} />)
      )}

      {isTyping && <TypingIndicator />}

      {/* Anchor element for auto-scroll */}
      <div ref={bottomRef} />
    </div>
  );
}

export default MessageList;
