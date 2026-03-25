/**
 * InputBar — User text input with send and file-upload controls.
 *
 * Features:
 *  - Auto-resize textarea (grows up to 4 lines, then scrolls).
 *  - Enter to send; Shift+Enter for newline.
 *  - Send button enabled only when input is non-empty and not disabled.
 *  - Spinner on send button while agent is responding.
 *  - File upload button (paperclip) with file-preview chip.
 *  - Character count indicator when approaching the limit (800 chars).
 *  - Accessible: aria-labels, form semantics.
 */

import React, { useState, useRef, type KeyboardEvent } from 'react';

// ---------------------------------------------------------------------------
// Icons (inline SVG)
// ---------------------------------------------------------------------------

function PaperclipIcon(): React.ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  );
}

function SendIcon(): React.ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  );
}

function SpinnerIcon(): React.ReactElement {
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
      style={{ animation: 'zen-spin 0.7s linear infinite' }}
    >
      <path d="M12 2 A10 10 0 0 1 22 12" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// File preview chip
// ---------------------------------------------------------------------------

interface FileChipProps {
  file: File;
  onRemove: () => void;
}

function FileChip({ file, onRemove }: FileChipProps): React.ReactElement {
  const chipStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    backgroundColor: '#f3f4f6',
    border: '1px solid #e5e7eb',
    borderRadius: '6px',
    padding: '3px 8px',
    fontSize: '12px',
    color: '#374151',
    maxWidth: '160px',
    overflow: 'hidden',
  };

  const nameStyle: React.CSSProperties = {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  };

  return (
    <div style={chipStyle} data-testid="file-chip">
      <span style={nameStyle} title={file.name}>
        {file.name}
      </span>
      <button
        type="button"
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '0 2px',
          color: '#9ca3af',
          lineHeight: 1,
          flexShrink: 0,
        }}
        onClick={onRemove}
        aria-label={`Remove file ${file.name}`}
      >
        ×
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_CHARS = 1000;
const CHAR_WARNING_THRESHOLD = 800;
// 4 lines × ~24px line-height + 16px padding = ~112px
const MAX_TEXTAREA_HEIGHT = 112;

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface InputBarProps {
  /**
   * Called when the user submits a message. Receives the trimmed text.
   * Empty strings are never passed.
   */
  onSend: (content: string) => void;
  /** When true the input and buttons are disabled (agent is responding). */
  disabled: boolean;
  /** Primary color for the send button. */
  primaryColor?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function InputBar({
  onSend,
  disabled,
  primaryColor = '#6366f1',
}: InputBarProps): React.ReactElement {
  const [value, setValue] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canSend = value.trim().length > 0 && !disabled && value.length <= MAX_CHARS;

  function handleSubmit(): void {
    if (!canSend) return;
    onSend(value.trim());
    setValue('');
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
    const newValue = e.target.value;
    if (newValue.length > MAX_CHARS) return; // hard cap
    setValue(newValue);
    // Auto-grow up to MAX_TEXTAREA_HEIGHT
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>): void {
    const file = e.target.files?.[0];
    if (file) setSelectedFile(file);
    // Reset so the same file can be re-selected
    e.target.value = '';
  }

  const containerStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    padding: '10px 14px 12px',
    borderTop: '1px solid var(--zen-border, #E5E5E5)',
    backgroundColor: 'var(--zen-bg, #FFFFFF)',
    flexShrink: 0,
  };

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'flex-end',
    gap: '8px',
  };

  const textareaStyle: React.CSSProperties = {
    flex: 1,
    resize: 'none',
    border: '1px solid #d1d5db',
    borderRadius: '8px',
    padding: '8px 12px',
    fontSize: '14px',
    lineHeight: '1.5',
    color: disabled ? '#9ca3af' : '#111827',
    backgroundColor: disabled ? '#f9fafb' : '#ffffff',
    outline: 'none',
    fontFamily: 'inherit',
    minHeight: '38px',
    maxHeight: `${MAX_TEXTAREA_HEIGHT}px`,
    overflowY: 'auto',
    transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
  };

  const iconBtnBase: React.CSSProperties = {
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
    padding: 0,
    opacity: disabled ? 0.5 : 1,
    transition: 'background-color 0.15s ease, color 0.15s ease, opacity 0.15s ease',
  };

  const sendBtnStyle: React.CSSProperties = {
    ...iconBtnBase,
    backgroundColor: canSend ? primaryColor : '#e5e7eb',
    color: canSend ? '#ffffff' : '#9ca3af',
    cursor: canSend ? 'pointer' : 'not-allowed',
    opacity: 1,
  };

  const remainingChars = MAX_CHARS - value.length;
  const showCharCount = value.length >= CHAR_WARNING_THRESHOLD;

  return (
    <div style={containerStyle} className="zen-input-bar">
      {/* File preview chip */}
      {selectedFile && (
        <FileChip file={selectedFile} onRemove={() => setSelectedFile(null)} />
      )}

      <div style={rowStyle}>
        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          style={{ display: 'none' }}
          onChange={handleFileChange}
          aria-hidden="true"
          tabIndex={-1}
        />

        {/* Paperclip / attach button */}
        <button
          type="button"
          style={iconBtnBase}
          disabled={disabled}
          aria-label="Attach file"
          title="Attach file"
          onClick={() => fileInputRef.current?.click()}
          data-testid="attach-button"
        >
          <PaperclipIcon />
        </button>

        {/* Message textarea */}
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
          aria-multiline="true"
          data-testid="message-input"
        />

        {/* Send button */}
        <button
          type="button"
          style={sendBtnStyle}
          disabled={!canSend}
          onClick={handleSubmit}
          aria-label="Send message"
          data-testid="send-button"
        >
          {disabled ? <SpinnerIcon /> : <SendIcon />}
        </button>
      </div>

      {/* Character count */}
      {showCharCount && (
        <div
          style={{
            fontSize: '11px',
            textAlign: 'right',
            color: remainingChars < 50 ? '#ef4444' : '#9ca3af',
            paddingRight: '4px',
          }}
          aria-live="polite"
          data-testid="char-count"
        >
          {remainingChars} remaining
        </div>
      )}
    </div>
  );
}

export default InputBar;
