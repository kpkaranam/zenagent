/**
 * ChatBubble — Floating chat button rendered in the corner of the viewport.
 *
 * Renders a 56px circular button fixed to the specified `position`. When there
 * are unread messages a numeric badge is overlaid on the top-right edge of
 * the bubble. Clicking the button toggles the chat window.
 *
 * Accessibility: aria-label, aria-expanded, keyboard focusable.
 * Animations: smooth scale on hover/active via CSS classes.
 */

import React from 'react';
import type { WidgetPosition } from '../core/config.js';

// ---------------------------------------------------------------------------
// Icons (inline SVG — no external dependency)
// ---------------------------------------------------------------------------

function ChatIcon(): React.ReactElement {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function CloseIcon(): React.ReactElement {
  return (
    <svg
      width="20"
      height="20"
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
// Props
// ---------------------------------------------------------------------------

export interface ChatBubbleProps {
  /** Viewport anchor for the floating button. */
  position: WidgetPosition;
  /** CSS color value used for the bubble background. */
  primaryColor: string;
  /** Whether the chat window is currently open. */
  isOpen: boolean;
  /** Number of unread messages to display as a badge. 0 hides the badge. */
  unreadCount: number;
  /** Called when the user clicks the bubble. */
  onClick: () => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ChatBubble({
  position,
  primaryColor,
  isOpen,
  unreadCount,
  onClick,
}: ChatBubbleProps): React.ReactElement {
  const isLeft = position === 'bottom-left';

  const bubbleStyle: React.CSSProperties = {
    position: 'fixed',
    bottom: '24px',
    ...(isLeft ? { left: '24px' } : { right: '24px' }),
    width: '56px',
    height: '56px',
    borderRadius: '50%',
    backgroundColor: primaryColor,
    border: 'none',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
    zIndex: 9998,
    transition: 'transform 0.2s ease, box-shadow 0.2s ease',
    outline: 'none',
    color: '#ffffff',
    // Hover handled by onMouseEnter/onMouseLeave for shadow DOM compat
  };

  const [hovered, setHovered] = React.useState(false);
  const [pressed, setPressed] = React.useState(false);

  const computedStyle: React.CSSProperties = {
    ...bubbleStyle,
    transform: pressed ? 'scale(0.96)' : hovered ? 'scale(1.08)' : 'scale(1)',
    boxShadow: hovered
      ? '0 6px 18px rgba(0,0,0,0.25)'
      : '0 4px 12px rgba(0,0,0,0.2)',
  };

  const badgeStyle: React.CSSProperties = {
    position: 'absolute',
    top: '-4px',
    right: '-4px',
    minWidth: '20px',
    height: '20px',
    borderRadius: '10px',
    backgroundColor: '#ef4444',
    color: '#ffffff',
    fontSize: '11px',
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '0 5px',
    lineHeight: 1,
    pointerEvents: 'none',
    boxSizing: 'border-box' as const,
  };

  const displayCount = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <button
      type="button"
      style={computedStyle}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { setHovered(false); setPressed(false); }}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => { setHovered(false); setPressed(false); }}
      aria-label={isOpen ? 'Close chat' : 'Open chat'}
      aria-expanded={isOpen}
      data-testid="chat-bubble"
      data-position={position}
    >
      {isOpen ? <CloseIcon /> : <ChatIcon />}

      {/* Unread badge — hidden when window is open */}
      {unreadCount > 0 && !isOpen && (
        <span
          style={badgeStyle}
          aria-label={`${unreadCount} unread message${unreadCount === 1 ? '' : 's'}`}
          data-testid="unread-badge"
        >
          {displayCount}
        </span>
      )}
    </button>
  );
}

export default ChatBubble;
