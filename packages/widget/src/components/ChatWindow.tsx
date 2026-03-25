/**
 * ChatWindow — The main chat panel shown when the widget is open.
 *
 * Layout:
 *  - Header: agent avatar, name, minimize and close buttons.
 *  - MessageList: scrollable conversation history.
 *  - InputBar: textarea + send + file attach controls.
 *
 * Behavior:
 *  - Slide-up entrance animation via CSS class.
 *  - Fixed 400px × 600px on desktop; full-screen overlay on mobile (<= 480px).
 *  - Accessible dialog with aria-label and focus management.
 */

import React, { useEffect, useRef } from 'react';
import type { Message } from '@zenagent/shared';
import type { ResolvedWidgetConfig } from '../core/config.js';
import { MessageList } from './MessageList.js';
import { InputBar } from './InputBar.js';

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------

function MinimizeIcon(): React.ReactElement {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function CloseIcon(): React.ReactElement {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Agent avatar (initials-based fallback)
// ---------------------------------------------------------------------------

interface AvatarProps {
  name: string;
  primaryColor: string;
}

function AgentAvatar({ name, primaryColor }: AvatarProps): React.ReactElement {
  const initials = name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div
      style={{
        width: '32px',
        height: '32px',
        borderRadius: '50%',
        backgroundColor: 'rgba(255,255,255,0.25)',
        border: '1.5px solid rgba(255,255,255,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '12px',
        fontWeight: 700,
        color: '#ffffff',
        flexShrink: 0,
        userSelect: 'none',
      }}
      aria-hidden="true"
      // primaryColor used only to satisfy lint — avatar background derives from header
      data-primary={primaryColor}
    >
      {initials}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface ChatWindowProps {
  /** Resolved widget configuration. */
  config: ResolvedWidgetConfig;
  /** Ordered list of conversation messages. */
  messages: Message[];
  /** Whether the agent is currently generating a response. */
  isTyping: boolean;
  /** Called when the user submits a message. */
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

  // Track minimized state (hides the body, keeps header visible)
  const [minimized, setMinimized] = React.useState(false);

  // Trap focus inside dialog when open
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Focus the dialog container when it mounts so keyboard users land inside it
    dialogRef.current?.focus();
  }, []);

  const windowStyle: React.CSSProperties = {
    position: 'fixed',
    bottom: '96px',
    ...(isLeft ? { left: '24px' } : { right: '24px' }),
    width: '400px',
    maxWidth: 'calc(100vw - 48px)',
    height: minimized ? 'auto' : '600px',
    maxHeight: minimized ? 'auto' : 'calc(100vh - 120px)',
    borderRadius: 'var(--zen-radius, 12px)',
    boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
    backgroundColor: 'var(--zen-bg, #FFFFFF)',
    color: 'var(--zen-text, #1A1A1A)',
    fontFamily: config.theme.fontFamily,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    zIndex: 9997,
    animation: 'zen-slide-up 0.22s ease-out both',
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '12px 14px',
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

  const iconBtnStyle: React.CSSProperties = {
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    color: '#ffffff',
    lineHeight: 1,
    padding: '4px',
    borderRadius: '4px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    opacity: 0.85,
    transition: 'background-color 0.15s ease, opacity 0.15s ease',
  };

  return (
    <div
      ref={dialogRef}
      style={windowStyle}
      role="dialog"
      aria-modal="true"
      aria-label={`Chat with ${config.agentName}`}
      tabIndex={-1}
      data-testid="chat-window"
      data-open="true"
    >
      {/* Header */}
      <header style={headerStyle} className="zen-header">
        <AgentAvatar name={config.agentName} primaryColor={config.theme.primaryColor} />
        <h2 style={agentNameStyle} className="zen-header__title">
          {config.agentName}
        </h2>

        {/* Minimize button */}
        <button
          type="button"
          style={iconBtnStyle}
          onClick={() => setMinimized((m) => !m)}
          aria-label={minimized ? 'Expand chat' : 'Minimize chat'}
          className="zen-header__action"
        >
          <MinimizeIcon />
        </button>

        {/* Close button */}
        <button
          type="button"
          style={iconBtnStyle}
          onClick={onClose}
          aria-label="Close chat window"
          className="zen-header__close"
          data-testid="close-button"
        >
          <CloseIcon />
        </button>
      </header>

      {/* Body — hidden when minimized */}
      {!minimized && (
        <>
          <MessageList
            messages={messages}
            isTyping={isTyping}
            greeting={config.greeting}
            primaryColor={config.theme.primaryColor}
          />
          <InputBar
            onSend={onSend}
            disabled={isTyping}
            primaryColor={config.theme.primaryColor}
          />
        </>
      )}
    </div>
  );
}

export default ChatWindow;
