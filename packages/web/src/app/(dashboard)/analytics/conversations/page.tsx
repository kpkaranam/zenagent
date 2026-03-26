"use client";

import { useState, useMemo } from "react";
import {
  MOCK_CONVERSATIONS,
  formatDuration,
  formatCost,
  formatTokens,
  formatTimestamp,
  type Conversation,
  type ConversationChannel,
  type ConversationStatus,
  type ConversationMessage,
} from "@/lib/mock-analytics";
import { Badge } from "@/components/ui/badge";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const CHANNEL_LABELS: Record<ConversationChannel, string> = {
  web: "Web",
  slack: "Slack",
  webhook: "Webhook",
};

const STATUS_LABELS: Record<ConversationStatus, string> = {
  completed: "Completed",
  active: "Active",
  error: "Error",
  abandoned: "Abandoned",
};

function statusVariant(
  status: ConversationStatus
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "completed":
      return "secondary";
    case "active":
      return "default";
    case "error":
      return "destructive";
    case "abandoned":
      return "outline";
  }
}

function channelVariant(
  channel: ConversationChannel
): "default" | "secondary" | "destructive" | "outline" {
  switch (channel) {
    case "web":
      return "secondary";
    case "slack":
      return "default";
    case "webhook":
      return "outline";
  }
}

const UNIQUE_AGENTS = Array.from(
  new Map(MOCK_CONVERSATIONS.map((c) => [c.agentId, c.agentName])).entries()
);

// ---------------------------------------------------------------------------
// Message bubble
// ---------------------------------------------------------------------------

function MessageBubble({ msg }: { msg: ConversationMessage }) {
  const [toolExpanded, setToolExpanded] = useState(false);

  if (msg.role === "tool") {
    return (
      <div className="rounded-md border border-border bg-muted/40 px-4 py-3 text-xs">
        <button
          type="button"
          onClick={() => setToolExpanded((prev) => !prev)}
          className="flex w-full items-center gap-2 text-left font-medium text-muted-foreground hover:text-foreground"
          aria-expanded={toolExpanded}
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
            aria-hidden="true"
          >
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
          </svg>
          Tool call: <span className="font-mono text-foreground">{msg.toolName}</span>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="10"
            height="10"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`ml-auto transition-transform ${toolExpanded ? "rotate-180" : ""}`}
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {toolExpanded && (
          <div className="mt-3 space-y-2">
            {msg.toolInput && (
              <div>
                <p className="mb-1 text-muted-foreground">Input</p>
                <pre className="overflow-x-auto rounded bg-muted p-2 text-xs font-mono text-foreground">
                  {JSON.stringify(JSON.parse(msg.toolInput), null, 2)}
                </pre>
              </div>
            )}
            {msg.toolOutput && (
              <div>
                <p className="mb-1 text-muted-foreground">Output</p>
                <pre className="overflow-x-auto rounded bg-muted p-2 text-xs font-mono text-foreground">
                  {JSON.stringify(JSON.parse(msg.toolOutput), null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  const isUser = msg.role === "user";

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={[
          "max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
          isUser
            ? "rounded-tr-sm bg-primary text-primary-foreground"
            : "rounded-tl-sm border border-border bg-card text-foreground",
        ].join(" ")}
      >
        {msg.content}
        <p className={`mt-1 text-[10px] ${isUser ? "text-primary-foreground/60" : "text-muted-foreground"}`}>
          {formatTimestamp(msg.timestamp)}
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Conversation detail panel
// ---------------------------------------------------------------------------

function ConversationDetail({ conv }: { conv: Conversation }) {
  const handleExport = () => {
    const blob = new Blob([JSON.stringify(conv, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `conversation-${conv.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Detail header */}
      <div className="flex items-start justify-between border-b border-border px-6 py-4">
        <div>
          <p className="text-xs text-muted-foreground">{conv.id}</p>
          <h2 className="mt-0.5 text-sm font-semibold text-foreground">{conv.agentName}</h2>
          <p className="text-xs text-muted-foreground">User: {conv.userId}</p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
          aria-label="Export conversation as JSON"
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
            aria-hidden="true"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" x2="12" y1="15" y2="3" />
          </svg>
          Export JSON
        </button>
      </div>

      {/* Metadata */}
      <div className="grid grid-cols-2 gap-3 border-b border-border px-6 py-4 sm:grid-cols-4">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Channel
          </p>
          <Badge variant={channelVariant(conv.channel)} className="mt-1 text-xs">
            {CHANNEL_LABELS[conv.channel]}
          </Badge>
        </div>
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Status
          </p>
          <Badge variant={statusVariant(conv.status)} className="mt-1 text-xs">
            {STATUS_LABELS[conv.status]}
          </Badge>
        </div>
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Duration
          </p>
          <p className="mt-1 text-sm font-medium text-foreground tabular-nums">
            {formatDuration(conv.durationSec)}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Est. Cost
          </p>
          <p className="mt-1 text-sm font-medium text-foreground tabular-nums">
            {formatCost(conv.costUsd)}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Input Tokens
          </p>
          <p className="mt-1 text-sm font-medium text-foreground tabular-nums">
            {formatTokens(conv.inputTokens)}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Output Tokens
          </p>
          <p className="mt-1 text-sm font-medium text-foreground tabular-nums">
            {formatTokens(conv.outputTokens)}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Started
          </p>
          <p className="mt-1 text-xs text-foreground">{formatTimestamp(conv.startedAt)}</p>
        </div>
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Messages
          </p>
          <p className="mt-1 text-sm font-medium text-foreground tabular-nums">
            {conv.messageCount}
          </p>
        </div>
      </div>

      {/* Transcript */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        <div className="space-y-3">
          {conv.messages.map((msg) => (
            <MessageBubble key={msg.id} msg={msg} />
          ))}
        </div>

        {/* Citations */}
        {conv.citations && conv.citations.length > 0 && (
          <div className="mt-6">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Source Citations
            </h3>
            <div className="space-y-2">
              {conv.citations.map((cite, i) => (
                <div key={i} className="rounded-md border border-border bg-muted/30 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">{cite.documentName}</span>
                    <span className="text-muted-foreground">
                      Score: {(cite.score * 100).toFixed(0)}%
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground italic">&ldquo;{cite.excerpt}&rdquo;</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function ConversationsPage() {
  const [search, setSearch] = useState("");
  const [agentFilter, setAgentFilter] = useState("");
  const [channelFilter, setChannelFilter] = useState<ConversationChannel | "">("");
  const [statusFilter, setStatusFilter] = useState<ConversationStatus | "">("");
  const [selected, setSelected] = useState<Conversation | null>(null);

  const filtered = useMemo(() => {
    return MOCK_CONVERSATIONS.filter((c) => {
      if (agentFilter && c.agentId !== agentFilter) return false;
      if (channelFilter && c.channel !== channelFilter) return false;
      if (statusFilter && c.status !== statusFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        if (
          !c.id.toLowerCase().includes(q) &&
          !c.agentName.toLowerCase().includes(q) &&
          !c.userId.toLowerCase().includes(q) &&
          !c.messages.some((m) => m.content.toLowerCase().includes(q))
        )
          return false;
      }
      return true;
    });
  }, [search, agentFilter, channelFilter, statusFilter]);

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col">
      {/* Page header */}
      <div className="shrink-0 border-b border-border px-6 py-4">
        <h1 className="text-2xl font-bold text-foreground">Conversations</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Search and review all agent conversations in your workspace.
        </p>
      </div>

      {/* Main split layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left panel: list */}
        <div className="flex w-full flex-col border-r border-border lg:w-[40%]">
          {/* Filters */}
          <div className="shrink-0 space-y-3 border-b border-border p-4">
            {/* Search */}
            <div className="relative">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                type="search"
                placeholder="Search conversations..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Search conversations"
              />
            </div>
            {/* Dropdowns */}
            <div className="flex gap-2">
              <select
                value={agentFilter}
                onChange={(e) => setAgentFilter(e.target.value)}
                className="h-8 flex-1 rounded-md border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Filter by agent"
              >
                <option value="">All agents</option>
                {UNIQUE_AGENTS.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value as ConversationChannel | "")}
                className="h-8 flex-1 rounded-md border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Filter by channel"
              >
                <option value="">All channels</option>
                <option value="web">Web</option>
                <option value="slack">Slack</option>
                <option value="webhook">Webhook</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as ConversationStatus | "")}
                className="h-8 flex-1 rounded-md border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Filter by status"
              >
                <option value="">All statuses</option>
                <option value="completed">Completed</option>
                <option value="active">Active</option>
                <option value="error">Error</option>
                <option value="abandoned">Abandoned</option>
              </select>
            </div>
            <p className="text-xs text-muted-foreground">
              {filtered.length} conversation{filtered.length !== 1 ? "s" : ""}
            </p>
          </div>

          {/* List */}
          <ul
            className="flex-1 overflow-y-auto"
            role="list"
            aria-label="Conversation list"
          >
            {filtered.length === 0 ? (
              <li className="flex flex-col items-center justify-center py-16 text-center">
                <p className="text-sm text-muted-foreground">No conversations match your filters.</p>
              </li>
            ) : (
              filtered.map((conv) => (
                <li key={conv.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(conv)}
                    aria-current={selected?.id === conv.id ? "true" : undefined}
                    className={[
                      "w-full border-b border-border px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      selected?.id === conv.id ? "bg-muted/60" : "bg-background",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-foreground">
                        {conv.agentName}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {formatTimestamp(conv.startedAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      User: <span className="font-mono">{conv.userId}</span>
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                      <Badge variant={channelVariant(conv.channel)} className="text-[10px] py-0 px-1.5">
                        {CHANNEL_LABELS[conv.channel]}
                      </Badge>
                      <Badge variant={statusVariant(conv.status)} className="text-[10px] py-0 px-1.5">
                        {STATUS_LABELS[conv.status]}
                      </Badge>
                      <span className="ml-auto text-[10px] text-muted-foreground tabular-nums">
                        {conv.messageCount} msgs &middot; {formatDuration(conv.durationSec)}
                      </span>
                    </div>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>

        {/* Right panel: detail */}
        <div className="hidden flex-1 overflow-hidden lg:flex">
          {selected ? (
            <div className="flex h-full w-full flex-col overflow-hidden">
              <ConversationDetail conv={selected} />
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center text-center p-12">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="40"
                height="40"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mb-4 text-muted-foreground/40"
                aria-hidden="true"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              <p className="text-sm text-muted-foreground">
                Select a conversation to view the transcript.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
