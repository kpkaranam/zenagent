"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ToolDefinition } from "@zenagent/shared";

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
// Props
// ---------------------------------------------------------------------------

export interface LivePreviewPanelProps {
  agentName: string;
  systemPrompt: string;
  greetingMessage?: string;
  llmProvider?: string;
  llmModel?: string;
  tools?: (ToolDefinition & { enabled?: boolean })[];
  /** Called when config has changed and preview is stale */
  configVersion?: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function generateId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatTimestamp(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

function getProviderLabel(provider?: string): string {
  if (!provider) return "Unknown";
  const labels: Record<string, string> = {
    openai: "OpenAI",
    anthropic: "Anthropic",
    google: "Google",
  };
  return labels[provider] ?? provider;
}

function getProviderColor(provider?: string): string {
  const colors: Record<string, string> = {
    openai: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200",
    anthropic: "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
    google: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  };
  return colors[provider ?? ""] ?? "bg-muted text-muted-foreground";
}

// ---------------------------------------------------------------------------
// Mock response generator — reflects current system prompt keywords
// ---------------------------------------------------------------------------

function generateMockResponse(
  userText: string,
  systemPrompt: string,
  tools: (ToolDefinition & { enabled?: boolean })[]
): { text: string; toolCalls: ToolCall[] } {
  const lowerPrompt = systemPrompt.toLowerCase();
  const lowerUser = userText.toLowerCase();

  // Simulate a tool call if tools are configured and user text contains relevant words
  const enabledTools = tools.filter((t) => t.enabled !== false);
  const shouldUseTool =
    enabledTools.length > 0 &&
    Math.random() > 0.4 &&
    (lowerUser.includes("search") ||
      lowerUser.includes("find") ||
      lowerUser.includes("look up") ||
      lowerUser.includes("what") ||
      lowerUser.includes("how") ||
      Math.random() > 0.6);

  const toolCalls: ToolCall[] = shouldUseTool
    ? [
        {
          id: generateId(),
          name: enabledTools[Math.floor(Math.random() * enabledTools.length)].name,
          input: { query: userText.slice(0, 60) },
          output: JSON.stringify([{ score: 0.92, content: "Relevant result found..." }]),
          status: "done" as const,
        },
      ]
    : [];

  // Build a contextual mock reply
  let text =
    lowerPrompt.includes("support") || lowerPrompt.includes("customer")
      ? `Thanks for reaching out! I can help you with that.\n\nBased on our information, here's what I found:\n\n- Your request has been received\n- I'll look into this right away\n- You can expect a resolution shortly\n\nIs there anything else you need help with?`
      : lowerPrompt.includes("sales") || lowerPrompt.includes("qualify")
      ? `Great to hear from you! I'd love to learn more about your needs.\n\nTo make sure I connect you with the right resources, could you tell me:\n\n1. **Team size**: How large is your team?\n2. **Use case**: What problem are you looking to solve?\n3. **Timeline**: When are you looking to get started?\n\nThis helps me find the best fit for you.`
      : lowerPrompt.includes("onboard") || lowerPrompt.includes("setup")
      ? `Welcome! I'm here to guide you through getting started.\n\nHere are the first steps:\n\n1. **Account setup** — Complete your profile\n2. **Connect integrations** — Link your existing tools\n3. **First workflow** — Create your first automation\n\nWhich step would you like help with?`
      : `I understand your question about "${userText.slice(0, 40)}${userText.length > 40 ? "..." : ""}".\n\nBased on my configuration, here's my response:\n\n${systemPrompt ? "I'm operating with a specific set of instructions that shapes how I respond to you." : "I'm ready to assist you with a wide range of tasks."}\n\nHow can I help you further?`;

  return { text, toolCalls };
}

// ---------------------------------------------------------------------------
// Inline markdown renderer (reuse pattern from agent-test-chat)
// ---------------------------------------------------------------------------

function renderInline(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`(.+?)`/g, '<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">$1</code>');
}

function SimpleMarkdown({ content }: { content: string }) {
  const segments = content.split(/(```[\s\S]*?```)/g);
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {segments.map((segment, i) => {
        if (segment.startsWith("```") && segment.endsWith("```")) {
          const inner = segment.slice(3, -3).trim();
          const newlineIdx = inner.indexOf("\n");
          const code = newlineIdx > -1 ? inner.slice(newlineIdx + 1) : inner;
          return (
            <pre key={i} className="overflow-x-auto rounded-md border border-border bg-muted p-3 font-mono text-xs leading-relaxed text-foreground/90 whitespace-pre">
              {code}
            </pre>
          );
        }
        const lines = segment.split("\n");
        return (
          <div key={i} className="space-y-1.5">
            {lines.map((line, j) => {
              if (!line.trim()) return <div key={j} className="h-1" />;
              const numberedMatch = line.match(/^(\d+)\.\s+(.*)/);
              if (numberedMatch) {
                return (
                  <div key={j} className="flex gap-2">
                    <span className="shrink-0 font-medium text-foreground">{numberedMatch[1]}.</span>
                    <span dangerouslySetInnerHTML={{ __html: renderInline(numberedMatch[2]) }} />
                  </div>
                );
              }
              const bulletMatch = line.match(/^[-*]\s+(.*)/);
              if (bulletMatch) {
                return (
                  <div key={j} className="flex gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground" />
                    <span dangerouslySetInnerHTML={{ __html: renderInline(bulletMatch[1]) }} />
                  </div>
                );
              }
              return <p key={j} dangerouslySetInnerHTML={{ __html: renderInline(line) }} />;
            })}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tool call card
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
          <svg className="ml-auto h-3 w-3 animate-spin text-blue-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-label="Running">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        )}
        {toolCall.status === "done" && <span className="ml-auto text-green-600 dark:text-green-400">Done</span>}
        {toolCall.status === "error" && <span className="ml-auto text-destructive">Error</span>}
      </button>
      {expanded && toolCall.output && (
        <div className="border-t border-border px-3 pb-3 pt-2">
          <p className="mb-1 font-semibold text-muted-foreground">Output</p>
          <pre className="overflow-x-auto rounded bg-background p-2 font-mono text-xs text-foreground/80 whitespace-pre-wrap">
            {toolCall.output}
          </pre>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Message bubble
// ---------------------------------------------------------------------------

function MessageBubble({
  message,
  agentName,
  agentInitial,
}: {
  message: ChatMessage;
  agentName: string;
  agentInitial: string;
}) {
  const isUser = message.role === "user";
  return (
    <article
      className={`flex gap-2 ${isUser ? "flex-row-reverse" : "flex-row"}`}
      aria-label={`${isUser ? "Your message" : "Assistant message"} at ${formatTimestamp(message.timestamp)}`}
    >
      <div
        className={cn(
          "mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
          isUser ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
        )}
        aria-hidden="true"
      >
        {isUser ? "U" : agentInitial}
      </div>

      <div className={`max-w-[82%] space-y-1 ${isUser ? "items-end" : "items-start"} flex flex-col`}>
        <div
          className={cn(
            "rounded-2xl px-3 py-2",
            isUser
              ? "rounded-tr-sm bg-primary text-primary-foreground"
              : "rounded-tl-sm border border-border bg-card text-foreground"
          )}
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

        {message.toolCalls && message.toolCalls.length > 0 && (
          <div className="w-full space-y-1">
            {message.toolCalls.map((tc) => (
              <ToolCallCard key={tc.id} toolCall={tc} />
            ))}
          </div>
        )}

        <time className="px-1 text-[11px] text-muted-foreground" dateTime={message.timestamp.toISOString()}>
          {formatTimestamp(message.timestamp)}
        </time>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Toast notification (inline, no external dep)
// ---------------------------------------------------------------------------

interface InlineToastProps {
  message: string;
  onDismiss: () => void;
}

function InlineToast({ message, onDismiss }: InlineToastProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, 3500);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute bottom-20 left-3 right-3 z-10 flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 shadow-md text-xs text-foreground"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="text-muted-foreground hover:text-foreground"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 6 6 18" /><path d="m6 6 12 12" />
        </svg>
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function LivePreviewPanel({
  agentName,
  systemPrompt,
  greetingMessage,
  llmProvider,
  llmModel,
  tools = [],
  configVersion = 0,
}: LivePreviewPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [prevConfigVersion, setPrevConfigVersion] = useState(configVersion);
  const [prevSystemPrompt, setPrevSystemPrompt] = useState(systemPrompt);
  const [prevProvider, setPrevProvider] = useState(llmProvider);
  const [prevGreeting, setPrevGreeting] = useState(greetingMessage);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const agentInitial = agentName.charAt(0).toUpperCase();

  // Show greeting message on initial load / when greeting changes
  useEffect(() => {
    if (greetingMessage && greetingMessage !== prevGreeting) {
      setPrevGreeting(greetingMessage);
      if (messages.length === 0) {
        // Inject the greeting as an assistant message
        setMessages([
          {
            id: generateId(),
            role: "assistant",
            content: greetingMessage,
            timestamp: new Date(),
          },
        ]);
      } else {
        setToastMessage("Greeting message updated — reset preview to see it.");
      }
    }
    // Initialize greeting on first mount if provided
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [greetingMessage]);

  // Show greeting on mount if provided and messages empty
  useEffect(() => {
    if (greetingMessage && messages.length === 0) {
      setMessages([
        {
          id: generateId(),
          role: "assistant",
          content: greetingMessage,
          timestamp: new Date(),
        },
      ]);
    }
    // Only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Detect system prompt changes
  useEffect(() => {
    if (systemPrompt !== prevSystemPrompt && messages.length > 0) {
      setPrevSystemPrompt(systemPrompt);
      setToastMessage("Preview will use updated prompt");
    } else {
      setPrevSystemPrompt(systemPrompt);
    }
  }, [systemPrompt, prevSystemPrompt, messages.length]);

  // Detect LLM provider changes
  useEffect(() => {
    if (llmProvider !== prevProvider && messages.length > 0) {
      setPrevProvider(llmProvider);
      setToastMessage(`Provider changed to ${getProviderLabel(llmProvider)}`);
    } else {
      setPrevProvider(llmProvider);
    }
  }, [llmProvider, prevProvider, messages.length]);

  // Detect configVersion increment (external signal)
  useEffect(() => {
    if (configVersion !== prevConfigVersion) {
      setPrevConfigVersion(configVersion);
      if (messages.length > 0) {
        setToastMessage("Preview will use updated prompt");
      }
    }
  }, [configVersion, prevConfigVersion, messages.length]);

  // Auto-scroll on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  function streamText(msgId: string, fullText: string, resolvedToolCalls: ToolCall[]) {
    const chunkSize = 5;
    const chunks: string[] = [];
    for (let i = 0; i < fullText.length; i += chunkSize) {
      chunks.push(fullText.slice(i, i + chunkSize));
    }
    let built = "";
    let chunkIdx = 0;

    function deliverNext() {
      if (chunkIdx >= chunks.length) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId ? { ...m, isStreaming: false, content: fullText, toolCalls: resolvedToolCalls } : m
          )
        );
        setIsTyping(false);
        return;
      }
      built += chunks[chunkIdx];
      chunkIdx += 1;
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, content: built, toolCalls: resolvedToolCalls } : m))
      );
      setTimeout(deliverNext, 18 + Math.random() * 12);
    }
    deliverNext();
  }

  const simulateResponse = useCallback(
    (userText: string) => {
      const { text, toolCalls } = generateMockResponse(userText, systemPrompt, tools);
      const assistantId = generateId();
      const timestamp = new Date();

      if (toolCalls.length > 0) {
        const runningToolCalls = toolCalls.map((tc) => ({ ...tc, status: "running" as const, output: undefined }));
        setMessages((prev) => [
          ...prev,
          { id: assistantId, role: "assistant", content: "", timestamp, isStreaming: true, toolCalls: runningToolCalls },
        ]);
        setTimeout(() => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, toolCalls } : m))
          );
          streamText(assistantId, text, toolCalls);
        }, 700);
      } else {
        setMessages((prev) => [
          ...prev,
          { id: assistantId, role: "assistant", content: "", timestamp, isStreaming: true, toolCalls: [] },
        ]);
        streamText(assistantId, text, []);
      }
    },
    [systemPrompt, tools] // eslint-disable-line react-hooks/exhaustive-deps
  );

  function handleSend() {
    const text = input.trim();
    if (!text || isTyping) return;

    setMessages((prev) => [
      ...prev,
      { id: generateId(), role: "user", content: text, timestamp: new Date() },
    ]);
    setInput("");
    setIsTyping(true);
    setTimeout(() => simulateResponse(text), 350 + Math.random() * 800);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleReset() {
    setMessages(
      greetingMessage
        ? [{ id: generateId(), role: "assistant", content: greetingMessage, timestamp: new Date() }]
        : []
    );
    setIsTyping(false);
    inputRef.current?.focus();
  }

  return (
    <div className="relative flex h-full flex-col overflow-hidden" role="region" aria-label={`Live preview: ${agentName}`}>
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-border bg-muted/20 px-3 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {/* Agent avatar */}
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
            aria-hidden="true"
          >
            {agentInitial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground leading-tight">{agentName}</p>
            {llmModel && (
              <p className="truncate text-[11px] text-muted-foreground leading-tight">{llmModel}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Provider badge */}
          {llmProvider && (
            <span
              className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", getProviderColor(llmProvider))}
              aria-label={`LLM provider: ${getProviderLabel(llmProvider)}`}
            >
              {getProviderLabel(llmProvider)}
            </span>
          )}

          {/* Preview mode badge */}
          <span
            className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
            aria-label="Preview mode — not connected to real API"
          >
            Preview Mode
          </span>

          {/* Reset button */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleReset}
            aria-label="Reset preview conversation"
            className="h-7 px-2 text-xs"
          >
            Reset
          </Button>
        </div>
      </div>

      {/* Message list */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-3 overflow-y-auto px-3 py-3"
        role="log"
        aria-live="polite"
        aria-label="Preview chat messages"
        aria-relevant="additions"
      >
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted">
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-muted-foreground" aria-hidden="true">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">Send a message to preview</p>
              <p className="mt-0.5 max-w-[200px] text-xs text-muted-foreground">
                Responses are simulated using the current configuration.
              </p>
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} agentName={agentName} agentInitial={agentInitial} />
        ))}

        {isTyping && messages.at(-1)?.role === "user" && (
          <div className="flex items-center gap-2" role="status" aria-label="Agent is typing">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted">
              <span className="text-xs font-bold text-muted-foreground">{agentInitial}</span>
            </div>
            <div className="flex gap-1 rounded-2xl rounded-tl-sm border border-border bg-card px-3 py-2.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-1.5 w-1.5 rounded-full bg-muted-foreground"
                  style={{ animation: `lp-bounce 1.2s ease-in-out ${i * 0.2}s infinite` }}
                  aria-hidden="true"
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Inline toast */}
      {toastMessage && (
        <InlineToast message={toastMessage} onDismiss={() => setToastMessage(null)} />
      )}

      {/* Input bar */}
      <div className="shrink-0 border-t border-border bg-background px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Message ${agentName}…`}
            disabled={isTyping}
            aria-label="Type a preview message"
            className="flex-1 h-8 text-sm"
          />
          <Button
            type="button"
            size="sm"
            onClick={handleSend}
            disabled={!input.trim() || isTyping}
            aria-label="Send preview message"
            className="h-8 w-8 p-0 shrink-0"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m22 2-7 20-4-9-9-4Z" />
              <path d="M22 2 11 13" />
            </svg>
            <span className="sr-only">Send</span>
          </Button>
        </div>
      </div>

      <style>{`
        @keyframes lp-bounce {
          0%, 60%, 100% { transform: translateY(0); }
          30% { transform: translateY(-5px); }
        }
      `}</style>
    </div>
  );
}
