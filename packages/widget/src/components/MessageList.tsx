/**
 * MessageList — Scrollable list of conversation messages.
 *
 * Features:
 *  - User messages: right-aligned, primary-color background, white text.
 *  - Assistant messages: left-aligned, gray background, dark text.
 *  - Auto-scroll to bottom on new messages (smooth).
 *  - "Scroll to bottom" button when user has scrolled up.
 *  - Typing indicator (3 animated dots) while agent is responding.
 *  - Lightweight markdown: bold, italic, inline code, code blocks, links, lists.
 *  - Code block: monospace + gray background.
 *  - Relative timestamps ("just now", "2m ago", …).
 *  - Tool call display: collapsible section showing name + input + output.
 *  - Empty state: greeting from config.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import type { Message, ToolCall, ToolResult } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Timestamp helper
// ---------------------------------------------------------------------------

function formatRelativeTime(isoString: string): string {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

// ---------------------------------------------------------------------------
// Lightweight markdown renderer
// ---------------------------------------------------------------------------

/** Parse a string that may contain ``` code blocks into segments. */
type TextSegment = { kind: 'text'; value: string } | { kind: 'code'; lang: string; value: string };

function splitCodeBlocks(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const codeBlockRe = /```([a-z]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codeBlockRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: text.slice(lastIndex, match.index) });
    }
    segments.push({ kind: 'code', lang: match[1] ?? '', value: match[2] ?? '' });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ kind: 'text', value: text.slice(lastIndex) });
  }

  return segments;
}

/** Render inline markdown within a line of text. */
function renderInline(text: string, key: string | number): React.ReactNode {
  // Bold (**text**), italic (*text*), inline code (`code`), links ([label](url))
  const parts: React.ReactNode[] = [];
  const pattern = /(\*\*(.+?)\*\*|\*(.+?)\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = pattern.exec(text)) !== null) {
    if (m.index > last) {
      parts.push(text.slice(last, m.index));
    }

    if (m[2] !== undefined) {
      parts.push(<strong key={`${key}-b${idx}`}>{m[2]}</strong>);
    } else if (m[3] !== undefined) {
      parts.push(<em key={`${key}-i${idx}`}>{m[3]}</em>);
    } else if (m[4] !== undefined) {
      parts.push(
        <code
          key={`${key}-c${idx}`}
          style={{
            fontFamily: 'monospace',
            fontSize: '12px',
            backgroundColor: 'rgba(0,0,0,0.08)',
            borderRadius: '3px',
            padding: '1px 4px',
          }}
        >
          {m[4]}
        </code>,
      );
    } else if (m[5] !== undefined && m[6] !== undefined) {
      parts.push(
        <a
          key={`${key}-a${idx}`}
          href={m[6]}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: 'inherit', textDecoration: 'underline' }}
        >
          {m[5]}
        </a>,
      );
    }

    last = m.index + m[0].length;
    idx++;
  }

  if (last < text.length) {
    parts.push(text.slice(last));
  }

  return parts.length === 0 ? text : parts;
}

interface MarkdownProps {
  content: string;
  isUser: boolean;
}

function MarkdownContent({ content, isUser }: MarkdownProps): React.ReactElement {
  const segments = splitCodeBlocks(content);

  const codeBlockStyle: React.CSSProperties = {
    fontFamily: 'monospace',
    fontSize: '12px',
    backgroundColor: isUser ? 'rgba(0,0,0,0.15)' : 'rgba(0,0,0,0.07)',
    borderRadius: '6px',
    padding: '10px 12px',
    overflowX: 'auto',
    whiteSpace: 'pre',
    margin: '4px 0',
    display: 'block',
  };

  return (
    <>
      {segments.map((seg, si) => {
        if (seg.kind === 'code') {
          return (
            <pre key={si} style={codeBlockStyle}>
              <code>{seg.value.trimEnd()}</code>
            </pre>
          );
        }

        // Text segment — split into lines, handle lists and paragraphs
        const lines = seg.value.split('\n');
        const nodes: React.ReactNode[] = [];
        let listItems: string[] = [];

        const flushList = (key: string): void => {
          if (listItems.length > 0) {
            nodes.push(
              <ul key={key} style={{ margin: '4px 0', paddingLeft: '18px' }}>
                {listItems.map((item, li) => (
                  <li key={li} style={{ marginBottom: '2px' }}>
                    {renderInline(item, `${key}-${li}`)}
                  </li>
                ))}
              </ul>,
            );
            listItems = [];
          }
        };

        lines.forEach((line, li) => {
          const listMatch = /^[-*]\s+(.+)/.exec(line);
          if (listMatch) {
            listItems.push(listMatch[1]);
            return;
          }

          flushList(`${si}-list-${li}`);

          if (line.trim() === '') {
            nodes.push(<br key={`${si}-br-${li}`} />);
          } else {
            nodes.push(
              <span key={`${si}-l-${li}`}>
                {renderInline(line, `${si}-${li}`)}
                {li < lines.length - 1 && '\n'}
              </span>,
            );
          }
        });

        flushList(`${si}-list-end`);

        return <React.Fragment key={si}>{nodes}</React.Fragment>;
      })}
    </>
  );
}

// ---------------------------------------------------------------------------
// Tool call display
// ---------------------------------------------------------------------------

interface ToolCallDisplayProps {
  toolCall: ToolCall;
  result?: ToolResult;
}

function ToolCallDisplay({ toolCall, result }: ToolCallDisplayProps): React.ReactElement {
  const [expanded, setExpanded] = useState(false);

  const containerStyle: React.CSSProperties = {
    marginTop: '6px',
    borderRadius: '6px',
    border: '1px solid rgba(0,0,0,0.12)',
    overflow: 'hidden',
    fontSize: '12px',
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '5px 8px',
    backgroundColor: 'rgba(0,0,0,0.06)',
    cursor: 'pointer',
    userSelect: 'none',
  };

  const bodyStyle: React.CSSProperties = {
    padding: '8px',
    backgroundColor: 'rgba(0,0,0,0.03)',
    fontFamily: 'monospace',
    fontSize: '11px',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  };

  return (
    <div style={containerStyle} data-testid="tool-call">
      <button
        type="button"
        style={{
          ...headerStyle,
          width: '100%',
          border: 'none',
          textAlign: 'left',
          background: 'rgba(0,0,0,0.06)',
        }}
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        aria-label={`Tool call: ${toolCall.name}`}
      >
        <span>{expanded ? '▼' : '▶'}</span>
        <span style={{ fontWeight: 600 }}>{toolCall.name}</span>
        {result && (
          <span style={{ marginLeft: 'auto', color: result.isError ? '#ef4444' : '#10b981' }}>
            {result.isError ? 'error' : 'done'}
          </span>
        )}
      </button>

      {expanded && (
        <div style={bodyStyle}>
          <div style={{ marginBottom: '4px' }}>
            <strong>Input:</strong>
            {'\n'}
            {JSON.stringify(toolCall.arguments, null, 2)}
          </div>
          {result && (
            <div>
              <strong>Output:</strong>
              {'\n'}
              {result.content}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Typing indicator
// ---------------------------------------------------------------------------

function TypingIndicator(): React.ReactElement {
  const dotBase: React.CSSProperties = {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    backgroundColor: '#9ca3af',
    display: 'inline-block',
  };

  return (
    <div
      style={{
        display: 'flex',
        gap: '4px',
        alignItems: 'center',
        padding: '10px 14px',
        maxWidth: '70px',
        backgroundColor: '#f3f4f6',
        borderRadius: '18px 18px 18px 4px',
        marginLeft: '16px',
        marginBottom: '8px',
      }}
      aria-label="Agent is typing"
      role="status"
      data-testid="typing-indicator"
    >
      {([0, 1, 2] as const).map((i) => (
        <span
          key={i}
          className="zen-typing__dot"
          style={dotBase}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Message bubble
// ---------------------------------------------------------------------------

interface MessageBubbleProps {
  message: Message;
  primaryColor: string;
}

function MessageBubble({ message, primaryColor }: MessageBubbleProps): React.ReactElement {
  const isUser = message.role === 'user';

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    justifyContent: isUser ? 'flex-end' : 'flex-start',
    marginBottom: '6px',
    padding: '0 16px',
  };

  const bubbleStyle: React.CSSProperties = {
    maxWidth: '78%',
    padding: '10px 14px',
    borderRadius: isUser ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
    backgroundColor: isUser ? primaryColor : '#f3f4f6',
    color: isUser ? '#ffffff' : '#111827',
    fontSize: '14px',
    lineHeight: 1.55,
    wordBreak: 'break-word',
  };

  const timeStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '10px',
    marginTop: '4px',
    opacity: 0.65,
    textAlign: isUser ? 'right' : 'left',
  };

  // Collect tool results for lookup by toolCallId
  const resultMap = new Map<string, ToolResult>();
  if (message.toolResults) {
    for (const r of message.toolResults) {
      resultMap.set(r.toolCallId, r);
    }
  }

  return (
    <div style={rowStyle} data-testid={`message-${message.role}`}>
      <div>
        <div style={bubbleStyle} role="article" aria-label={`${message.role} message`}>
          <MarkdownContent content={message.content} isUser={isUser} />

          {/* Tool calls */}
          {message.toolCalls?.map((tc) => (
            <ToolCallDisplay key={tc.id} toolCall={tc} result={resultMap.get(tc.id)} />
          ))}
        </div>
        <time style={timeStyle} dateTime={message.createdAt} title={message.createdAt}>
          {formatRelativeTime(message.createdAt)}
        </time>
      </div>
    </div>
  );
}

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
  /** Primary color for user message bubbles. */
  primaryColor?: string;
}

// ---------------------------------------------------------------------------
// MessageList
// ---------------------------------------------------------------------------

export function MessageList({
  messages,
  isTyping,
  greeting,
  primaryColor = '#6366f1',
}: MessageListProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior, block: 'end' });
  }, []);

  // Auto-scroll to bottom whenever messages change or typing starts/stops,
  // but only if the user hasn't scrolled up.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    // Auto-scroll if within 100px of the bottom
    if (distanceFromBottom < 100) {
      scrollToBottom('smooth');
    }
  }, [messages, isTyping, scrollToBottom]);

  function handleScroll(): void {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(distanceFromBottom > 120);
  }

  const containerStyle: React.CSSProperties = {
    flex: 1,
    overflowY: 'auto',
    padding: '16px 0 8px',
    display: 'flex',
    flexDirection: 'column',
    scrollBehavior: 'smooth',
  };

  const emptyStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    padding: '32px 20px',
    color: '#6b7280',
    fontSize: '14px',
    textAlign: 'center',
    fontStyle: 'italic',
    lineHeight: 1.6,
  };

  const scrollBtnStyle: React.CSSProperties = {
    position: 'absolute',
    bottom: '72px',
    left: '50%',
    transform: 'translateX(-50%)',
    backgroundColor: '#ffffff',
    border: '1px solid #e5e7eb',
    borderRadius: '20px',
    padding: '5px 14px',
    fontSize: '12px',
    cursor: 'pointer',
    boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
    color: '#374151',
    whiteSpace: 'nowrap',
    zIndex: 1,
  };

  return (
    <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
      <div
        ref={containerRef}
        style={containerStyle}
        role="log"
        aria-live="polite"
        aria-label="Conversation messages"
        onScroll={handleScroll}
        data-testid="message-list"
      >
        {messages.length === 0 ? (
          <div style={emptyStyle} data-testid="empty-state">
            {greeting ?? 'Hi! How can I help you today?'}
          </div>
        ) : (
          messages.map((msg) => (
            <MessageBubble
              key={msg.id}
              message={msg}
              primaryColor={primaryColor}
            />
          ))
        )}

        {isTyping && <TypingIndicator />}

        {/* Scroll anchor */}
        <div ref={bottomRef} style={{ height: 1 }} />
      </div>

      {/* Scroll-to-bottom button */}
      {showScrollBtn && (
        <button
          type="button"
          style={scrollBtnStyle}
          onClick={() => scrollToBottom('smooth')}
          aria-label="Scroll to latest message"
          data-testid="scroll-to-bottom"
        >
          ↓ Latest
        </button>
      )}
    </div>
  );
}

export default MessageList;
