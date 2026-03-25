/**
 * InputBar — User text input with send and file-upload controls.
 *
 * The text area expands up to 3 lines before scrolling.  Pressing Enter
 * without Shift submits the message.  The send button and textarea are
 * disabled while `disabled` is true (i.e. agent is responding).
 *
 * Sprint 3 will implement:
 *  - Real file upload via pre-signed S3 URL.
 *  - Character / token limit indicator.
 *  - Emoji picker.
 */

import React, { useState, useRef, type KeyboardEvent } from 'react';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface InputBarProps {
  /**
   * Called when the user submits a message.  The trimmed text content is
   * passed as the argument.  Empty strings are never passed.
   */
  onSend: (content: string) => void;
  /** When true the input and buttons are disabled. */
  disabled: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function InputBar({ onSend, disabled }: InputBarProps): React.ReactElement {
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function handleSubmit(): void {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue('');
    // Reset textarea height.
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>): void {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  }

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>): void {
    setValue(e.target.value);
    // Auto-grow the textarea up to ~3 lines.
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
  }

  const containerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'flex-end',
    gap: '8px',
    padding: '12px 16px',
    borderTop: '1px solid #e5e7eb',
    backgroundColor: '#ffffff',
  };

  const textareaStyle: React.CSSProperties = {
    flex: 1,
    resize: 'none',
    border: '1px solid #d1d5db',
    borderRadius: '8px',
    padding: '8px 12px',
    fontSize: '14px',
    lineHeight: 1.5,
    color: '#111827',
    backgroundColor: disabled ? '#f9fafb' : '#ffffff',
    outline: 'none',
    fontFamily: 'inherit',
    minHeight: '38px',
    maxHeight: '96px',
    overflowY: 'auto',
  };

  const iconButtonStyle: React.CSSProperties = {
    flexShrink: 0,
    width: '36px',
    height: '36px',
    borderRadius: '50%',
    border: 'none',
    cursor: disabled ? 'not-allowed' : 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    color: '#9ca3af',
    fontSize: '18px',
    padding: 0,
    opacity: disabled ? 0.5 : 1,
  };

  const sendButtonStyle: React.CSSProperties = {
    ...iconButtonStyle,
    backgroundColor: value.trim() && !disabled ? '#6366f1' : '#e5e7eb',
    color: value.trim() && !disabled ? '#ffffff' : '#9ca3af',
    cursor: value.trim() && !disabled ? 'pointer' : 'not-allowed',
  };

  return (
    <div style={containerStyle}>
      {/* File upload button — placeholder, Sprint 3 wires to real upload */}
      <button
        type="button"
        style={iconButtonStyle}
        disabled={disabled}
        aria-label="Attach file (coming soon)"
        title="Attach file (coming soon)"
        onClick={() => {
          /* Sprint 3: open file picker */
        }}
      >
        {/* Paperclip placeholder */}
        <span aria-hidden="true">📎</span>
      </button>

      <textarea
        ref={textareaRef}
        style={textareaStyle}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={disabled ? 'Agent is responding…' : 'Type a message…'}
        disabled={disabled}
        rows={1}
        aria-label="Message input"
      />

      <button
        type="button"
        style={sendButtonStyle}
        disabled={disabled || !value.trim()}
        onClick={handleSubmit}
        aria-label="Send message"
      >
        {/* Send icon placeholder — Sprint 3 replaces with SVG */}
        <span aria-hidden="true">➤</span>
      </button>
    </div>
  );
}

export default InputBar;
