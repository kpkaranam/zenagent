/**
 * ChatBubble — Floating chat button rendered in the corner of the viewport.
 *
 * Renders a circular button fixed to the specified `position`.  When there
 * are unread messages a numeric badge is overlaid on the top-right edge of
 * the bubble.  Clicking the button toggles the chat window.
 *
 * Sprint 3 will add animation (scale + fade) and ARIA live-region
 * announcements for the unread badge.
 */

import React from 'react';
import type { WidgetPosition } from '../core/config.js';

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
  /** Number of unread messages to display as a badge.  0 hides the badge. */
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
    transition: 'transform 0.2s ease',
    outline: 'none',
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
  };

  return (
    <button
      type="button"
      style={bubbleStyle}
      onClick={onClick}
      aria-label={isOpen ? 'Close chat' : 'Open chat'}
      aria-expanded={isOpen}
    >
      {/* Icon placeholder — Sprint 3 will use an SVG chat/close icon */}
      <span
        style={{ color: '#ffffff', fontSize: '24px', lineHeight: 1, userSelect: 'none' }}
        aria-hidden="true"
      >
        {isOpen ? '✕' : '💬'}
      </span>

      {/* Unread badge */}
      {unreadCount > 0 && !isOpen && (
        <span style={badgeStyle} aria-label={`${unreadCount} unread messages`}>
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
}

export default ChatBubble;
