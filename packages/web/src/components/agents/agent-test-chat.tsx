"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  output?: string;
  status: "running" | "done" | "error";
}

type MessageRole = "user" | "assistant";

interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: Date;
  isStreaming?: boolean;
  toolCalls?: ToolCall[];
}

// ---------------------------------------------------------------------------
// Mock streaming data
// ---------------------------------------------------------------------------

const MOCK_RESPONSES = [
  {
    text: "I can help you with that! Based on our return policy, you have **30 days** from the date of purchase to return most items.\n\nHere's what you need to know:\n\n1. Items must be in **original condition** with all packaging intact\n2. Digital downloads and personalized products are **not returnable**\n3. Refunds are processed within **5-7 business days**\n\nTo initiate a return, you can:\n```\nvisit: returns.acme.com\nemail: support@acme.com\n```\n\nWould you like me to walk you through the return process step by step?",
    toolCalls: [
      {
        id: "tc_001",
        name: "knowledge_base_search",
        input: { query: "return policy", top_k: 3 },
        output:
          '[\n  {"score": 0.94, "content": "Acme Corp accepts returns within 30 days..."},\n  {"score": 0.87, "content": "Refunds are processed within 5-7 business days..."}\n]',
        status: "done" as const,
      },
    ],
  },
  {
    text: "Shipping times depend on your selected method and location:\n\n- **Standard shipping**: 3–5 business days (free over $50)\n- **Expedited shipping**: 1–2 business days (additional fee applies)\n- **International**: 7–21 business days (duties and taxes may apply)\n\nYou can track your order at any time using the tracking number sent to your email.",
    toolCalls: [
      {
        id: "tc_002",
        name: "knowledge_base_search",
        input: { query: "shipping times delivery", top_k: 3 },
        output: '[\n  {"score": 0.91, "content": "Standard shipping takes 3-5 business days..."}]',
        status: "done" as const,
      },
    ],
  },
  {
    text: "Great question! Here's how you can contact our support team:\n\n- **Email**: support@acme.com (response within 24 hours)\n- **Live chat**: Available on our website 9am–6pm EST, Monday–Friday\n- **Phone**: 1-800-ACME-HELP\n\nFor urgent issues, we recommend using live chat for the fastest response.",
    toolCalls: [],
  },
];

let responseIndex = 0;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function generateId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatTimestamp(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

// ---------------------------------------------------------------------------
// Markdown renderer (minimal — no external dep)
// ---------------------------------------------------------------------------

interface MarkdownProps {
  content: string;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard API may not be available in all environments
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? "Copied" : "Copy code"}
      className="absolute right-2 top-2 rounded border border-border bg-background px-2 py-0.5 text-xs text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground"
    >
      {copied ? "Copied!" : "Copy"}
    </button>
  );
}

function SimpleMarkdown({ content }: MarkdownProps) {
  // Split content into segments: code blocks vs plain text
  const segments = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {segments.map((segment, i) => {
        if (segment.startsWith("```") && segment.endsWith("```")) {
          const inner = segment.slice(3, -3).trim();
          // Detect optional language tag on first line
          const newlineIdx = inner.indexOf("\n");
          const code = newlineIdx > -1 ? inner.slice(newlineIdx + 1) : inner;
          return (
            <div key={i} className="group relative">
              <pre className="overflow-x-auto rounded-md border border-border bg-muted p-3 font-mono text-xs leading-relaxed text-foreground/90 whitespace-pre">
                {code}
              </pre>
              <CopyButton text={code} />
            </div>
          );
        }

        // Process inline markdown: **bold**, *italic*, \n → <br/>
        const lines = segment.split("\n");
        return (
          <div key={i} className="space-y-1.5">
            {lines.map((line, j) => {
              if (!line.trim()) return <div key={j} className="h-1" />;

              // Numbered list item
              const numberedMatch = line.match(/^(\d+)\.\s+(.*)/);
              if (numberedMatch) {
                return (
                  <div key={j} className="flex gap-2">
                    <span className="shrink-0 font-medium text-foreground">{numberedMatch[1]}.</span>
                    <span dangerouslySetInnerHTML={{ __html: renderInline(numberedMatch[2]) }} />
                  </div>
                );
              }

              // Bullet list
              const bulletMatch = line.match(/^[-*]\s+(.*)/);
              if (bulletMatch) {
                return (
                  <div key={j} className="flex gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground" />
                    <span dangerouslySetInnerHTML={{ __html: renderInline(bulletMatch[1]) }} />
                  </div>
                );
              }

              return (
                <p key={j} dangerouslySetInnerHTML={{ __html: renderInline(line) }} />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function renderInline(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`(.+?)`/g, '<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">$1</code>');
}

// ---------------------------------------------------------------------------
// Tool Call Card
// ---------------------------------------------------------------------------

function ToolCallCard({ toolCall }: { toolCall: ToolCall }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="mt-2 rounded-md border border-border bg-muted/40 text-xs">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/60"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-label={`${expanded ? "Collapse" : "Expand"} tool call: ${toolCall.name}`}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`shrink-0 transition-transform ${expanded ? "rotate-90" : ""}`}
          aria-hidden="true"
        >
          <path d="m9 18 6-6-6-6" />
        </svg>
        <span className="font-medium text-foreground">Tool:</span>
        <code className="rounded bg-background px-1 font-mono text-foreground">{toolCall.name}</code>
        {toolCall.status === "running" && (
          <svg
            className="ml-auto h-3 w-3 animate-spin text-blue-500"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            aria-label="Running"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
        )}
        {toolCall.status === "done" && (
          <span className="ml-auto text-green-600 dark:text-green-400">Done</span>
        )}
        {toolCall.status === "error" && (
          <span className="ml-auto text-destructive">Error</span>
        )}
      </button>

      {expanded && (
        <div className="border-t border-border px-3 pb-3 pt-2 space-y-2">
          <div>
            <p className="mb-1 font-semibold text-muted-foreground">Input</p>
            <pre className="overflow-x-auto rounded bg-background p-2 font-mono text-xs text-foreground/80 whitespace-pre-wrap">
              {JSON.stringify(toolCall.input, null, 2)}
            </pre>
          </div>
          {toolCall.output && (
            <div>
              <p className="mb-1 font-semibold text-muted-foreground">Output</p>
              <pre className="overflow-x-auto rounded bg-background p-2 font-mono text-xs text-foreground/80 whitespace-pre-wrap">
                {toolCall.output}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Message bubble
// ---------------------------------------------------------------------------

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";

  return (
    <article
      className={`flex gap-2 ${isUser ? "flex-row-reverse" : "flex-row"}`}
      aria-label={`${isUser ? "Your message" : "Assistant message"} at ${formatTimestamp(message.timestamp)}`}
    >
      {/* Avatar */}
      <div
        className={[
          "mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
          isUser
            ? "bg-primary text-primary-foreground"
            : "bg-muted text-muted-foreground",
        ].join(" ")}
        aria-hidden="true"
      >
        {isUser ? "U" : "A"}
      </div>

      <div className={`max-w-[80%] space-y-1 ${isUser ? "items-end" : "items-start"} flex flex-col`}>
        {/* Message content */}
        <div
          className={[
            "rounded-2xl px-4 py-2.5",
            isUser
              ? "rounded-tr-sm bg-primary text-primary-foreground"
              : "rounded-tl-sm border border-border bg-card text-foreground",
          ].join(" ")}
        >
          {isUser ? (
            <p className="text-sm">{message.content}</p>
          ) : (
            <SimpleMarkdown content={message.content} />
          )}
          {message.isStreaming && (
            <span className="ml-1 inline-block h-4 w-0.5 animate-pulse bg-current" aria-hidden="true" />
          )}
        </div>

        {/* Tool calls */}
        {message.toolCalls && message.toolCalls.length > 0 && (
          <div className="w-full space-y-1">
            {message.toolCalls.map((tc) => (
              <ToolCallCard key={tc.id} toolCall={tc} />
            ))}
          </div>
        )}

        {/* Timestamp */}
        <time
          className="px-1 text-[11px] text-muted-foreground"
          dateTime={message.timestamp.toISOString()}
        >
          {formatTimestamp(message.timestamp)}
        </time>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export interface AgentTestChatProps {
  agentName: string;
  /** Compact mode for embedding in a tab; default = false (full height). */
  compact?: boolean;
}

export function AgentTestChat({ agentName, compact = false }: AgentTestChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [connected] = useState(true); // simulated — always connected in mock
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const simulateResponse = useCallback((userText: string) => {
    const mockResponse = MOCK_RESPONSES[responseIndex % MOCK_RESPONSES.length];
    responseIndex += 1;

    const assistantId = generateId();
    const timestamp = new Date();

    // Add tool-call phase first (with short delay)
    if (mockResponse.toolCalls.length > 0) {
      const runningToolCalls: ToolCall[] = mockResponse.toolCalls.map((tc) => ({
        ...tc,
        status: "running" as const,
        output: undefined,
      }));

      setMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          role: "assistant",
          content: "",
          timestamp,
          isStreaming: true,
          toolCalls: runningToolCalls,
        },
      ]);

      // Resolve tool calls after 600ms
      setTimeout(() => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, toolCalls: mockResponse.toolCalls }
              : m
          )
        );

        // Start streaming text after tool calls resolve
        streamText(assistantId, mockResponse.text, mockResponse.toolCalls);
      }, 600);
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          role: "assistant",
          content: "",
          timestamp,
          isStreaming: true,
          toolCalls: [],
        },
      ]);
      streamText(assistantId, mockResponse.text, []);
    }
  }, []);

  function streamText(msgId: string, fullText: string, toolCalls: ToolCall[]) {
    // Simulate token streaming: chunk the text into ~5-char pieces
    const chunkSize = 5;
    const chunks: string[] = [];
    for (let i = 0; i < fullText.length; i += chunkSize) {
      chunks.push(fullText.slice(i, i + chunkSize));
    }

    let built = "";
    let chunkIdx = 0;

    function deliverNext() {
      if (chunkIdx >= chunks.length) {
        // Streaming done
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId ? { ...m, isStreaming: false, content: fullText, toolCalls } : m
          )
        );
        setIsTyping(false);
        return;
      }
      built += chunks[chunkIdx];
      chunkIdx += 1;
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, content: built, toolCalls } : m))
      );
      // Vary delay slightly for realistic feel
      setTimeout(deliverNext, 18 + Math.random() * 12);
    }

    deliverNext();
  }

  function handleSend() {
    const text = input.trim();
    if (!text || isTyping) return;

    const userMessage: ChatMessage = {
      id: generateId(),
      role: "user",
      content: text,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsTyping(true);

    setTimeout(() => simulateResponse(text), 300);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleClear() {
    setMessages([]);
    setIsTyping(false);
    inputRef.current?.focus();
  }

  function handleReset() {
    setMessages([]);
    setIsTyping(false);
    responseIndex = 0;
    inputRef.current?.focus();
  }

  return (
    <div
      className={[
        "flex flex-col overflow-hidden rounded-lg border border-border bg-card",
        compact ? "h-[560px]" : "h-[calc(100vh-220px)] min-h-[480px]",
      ].join(" ")}
      role="region"
      aria-label={`Test chat with ${agentName}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-3">
        <div className="flex items-center gap-2">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
            aria-hidden="true"
          >
            {agentName.charAt(0).toUpperCase()}
          </span>
          <span className="text-sm font-medium text-foreground">{agentName}</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            Test mode
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Connection status */}
          <div className="flex items-center gap-1.5" aria-label={`Connection: ${connected ? "connected" : "disconnected"}`}>
            <span
              className={[
                "h-2 w-2 rounded-full",
                connected ? "bg-green-500 animate-pulse" : "bg-red-500",
              ].join(" ")}
              aria-hidden="true"
            />
            <span className="text-xs text-muted-foreground">
              {connected ? "Connected" : "Disconnected"}
            </span>
          </div>

          <Button variant="ghost" size="sm" onClick={handleClear} aria-label="Clear conversation">
            Clear
          </Button>
          <Button variant="ghost" size="sm" onClick={handleReset} aria-label="Reset conversation memory">
            Reset
          </Button>
        </div>
      </div>

      {/* Message list */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-4 overflow-y-auto px-4 py-4"
        role="log"
        aria-live="polite"
        aria-label="Chat messages"
        aria-relevant="additions"
      >
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-muted-foreground"
                aria-hidden="true"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">Start a conversation</p>
              <p className="mt-0.5 max-w-xs text-xs text-muted-foreground">
                Send a message to test how {agentName} responds. Tool calls and streaming will be
                simulated.
              </p>
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} />
        ))}

        {isTyping && messages.at(-1)?.role === "user" && (
          <div className="flex items-center gap-2" role="status" aria-label="Assistant is typing">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted">
              <span className="text-xs font-bold text-muted-foreground">A</span>
            </div>
            <div className="flex gap-1 rounded-2xl rounded-tl-sm border border-border bg-card px-4 py-3">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-1.5 w-1.5 rounded-full bg-muted-foreground"
                  style={{ animation: `bounce 1.2s ease-in-out ${i * 0.2}s infinite` }}
                  aria-hidden="true"
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Input bar */}
      <div className="border-t border-border bg-background px-4 py-3">
        <div className="flex items-center gap-2">
          <Input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Message ${agentName}…`}
            disabled={!connected}
            aria-label="Type a message"
            className="flex-1"
          />
          <Button
            type="button"
            onClick={handleSend}
            disabled={!input.trim() || isTyping || !connected}
            aria-label="Send message"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m22 2-7 20-4-9-9-4Z" />
              <path d="M22 2 11 13" />
            </svg>
            <span className="sr-only">Send</span>
          </Button>
        </div>
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          Press Enter to send. Responses are simulated — wire up to the API for live testing.
        </p>
      </div>

      {/* Bounce animation */}
      <style>{`
        @keyframes bounce {
          0%, 60%, 100% { transform: translateY(0); }
          30% { transform: translateY(-5px); }
        }
      `}</style>
    </div>
  );
}
