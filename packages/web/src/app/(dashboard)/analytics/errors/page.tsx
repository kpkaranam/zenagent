"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  MOCK_ERRORS,
  MOCK_ERROR_SUMMARY,
  ERROR_TYPE_LABELS,
  formatTimestamp,
  type AgentError,
  type ErrorType,
} from "@/lib/mock-analytics";
import { Badge } from "@/components/ui/badge";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const UNIQUE_AGENTS = Array.from(
  new Map(MOCK_ERRORS.map((e) => [e.agentId, e.agentName])).entries()
);

const ERROR_TYPE_OPTIONS: ErrorType[] = [
  "tool_call_failed",
  "llm_timeout",
  "context_window_exceeded",
  "rate_limit",
  "validation_error",
  "unknown",
];

function errorTypeBadgeClass(type: ErrorType): string {
  switch (type) {
    case "tool_call_failed":
      return "border-orange-300 bg-orange-50 text-orange-700 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-300";
    case "llm_timeout":
      return "border-yellow-300 bg-yellow-50 text-yellow-700 dark:border-yellow-700 dark:bg-yellow-950 dark:text-yellow-300";
    case "rate_limit":
      return "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-300";
    case "context_window_exceeded":
      return "border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-700 dark:bg-purple-950 dark:text-purple-300";
    case "validation_error":
      return "border-pink-300 bg-pink-50 text-pink-700 dark:border-pink-700 dark:bg-pink-950 dark:text-pink-300";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

// ---------------------------------------------------------------------------
// Summary cards
// ---------------------------------------------------------------------------

function SummaryCards() {
  const s = MOCK_ERROR_SUMMARY;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Error summary">
      <div className="rounded-lg border border-border bg-card p-5" role="region" aria-label="Total errors">
        <p className="text-xs font-medium text-muted-foreground">Total Errors (7d)</p>
        <p className="mt-2 text-2xl font-bold text-foreground tabular-nums">
          {s.totalErrors.toLocaleString()}
        </p>
      </div>
      <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-5" role="region" aria-label="Errors today">
        <p className="text-xs font-medium text-muted-foreground">Errors Today</p>
        <p className="mt-2 text-2xl font-bold text-destructive tabular-nums">
          {s.errorsToday.toLocaleString()}
        </p>
      </div>
      <div className="rounded-lg border border-border bg-card p-5" role="region" aria-label="Most common error type">
        <p className="text-xs font-medium text-muted-foreground">Most Common Type</p>
        <p className="mt-2 text-lg font-bold text-foreground leading-tight">
          {ERROR_TYPE_LABELS[s.mostCommonType]}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {s.mostCommonTypeCount} occurrences
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Error detail panel
// ---------------------------------------------------------------------------

function ErrorDetail({ error }: { error: AgentError }) {
  const [stackExpanded, setStackExpanded] = useState(false);

  return (
    <div className="mt-2 space-y-4 rounded-lg border border-border bg-muted/30 p-4 text-sm">
      {/* Full message */}
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Error Message
        </p>
        <p className="font-mono text-sm text-foreground">{error.message}</p>
      </div>

      {/* Stack trace */}
      {error.stackTrace && (
        <div>
          <button
            type="button"
            onClick={() => setStackExpanded((prev) => !prev)}
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
            aria-expanded={stackExpanded}
          >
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
              className={`transition-transform ${stackExpanded ? "rotate-90" : ""}`}
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
            Stack Trace
          </button>
          {stackExpanded && (
            <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-muted p-3 text-xs font-mono text-foreground">
              {error.stackTrace}
            </pre>
          )}
        </div>
      )}

      {/* Conversation context */}
      {error.contextMessages.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Conversation Context (messages before error)
          </p>
          <div className="space-y-2">
            {error.contextMessages.map((msg) => (
              <div
                key={msg.id}
                className="rounded-md border border-border bg-background px-3 py-2 text-xs"
              >
                <span
                  className={`mr-2 font-semibold ${
                    msg.role === "user"
                      ? "text-primary"
                      : msg.role === "tool"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-foreground"
                  }`}
                >
                  {msg.role === "tool" ? msg.toolName ?? "tool" : msg.role}:
                </span>
                <span className="text-foreground">
                  {msg.role === "tool"
                    ? msg.toolOutput
                      ? `Output: ${msg.toolOutput}`
                      : "(no output)"
                    : msg.content}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Conversation link */}
      {error.conversationId && (
        <Link
          href={`/analytics/conversations?id=${error.conversationId}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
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
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          View conversation {error.conversationId}
        </Link>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function ErrorsPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [agentFilter, setAgentFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState<ErrorType | "">("");
  const [sortNewest, setSortNewest] = useState(true);

  const filtered = useMemo(() => {
    let list = [...MOCK_ERRORS];
    if (agentFilter) list = list.filter((e) => e.agentId === agentFilter);
    if (typeFilter) list = list.filter((e) => e.errorType === typeFilter);
    list.sort((a, b) => {
      const diff = new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
      return sortNewest ? diff : -diff;
    });
    return list;
  }, [agentFilter, typeFilter, sortNewest]);

  function toggleSelected(id: string) {
    setSelectedId((prev) => (prev === id ? null : id));
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Error Tracking</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Investigate agent errors and conversation failures.
        </p>
      </div>

      {/* Summary cards */}
      <SummaryCards />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={agentFilter}
          onChange={(e) => setAgentFilter(e.target.value)}
          className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as ErrorType | "")}
          className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Filter by error type"
        >
          <option value="">All error types</option>
          {ERROR_TYPE_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {ERROR_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setSortNewest((prev) => !prev)}
          className="flex items-center gap-1.5 h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground hover:bg-muted transition-colors"
          aria-label={`Sort by timestamp: currently ${sortNewest ? "newest first" : "oldest first"}`}
        >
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
            aria-hidden="true"
          >
            <path d="m3 16 4 4 4-4" />
            <path d="M7 20V4" />
            <path d="m21 8-4-4-4 4" />
            <path d="M17 4v16" />
          </svg>
          {sortNewest ? "Newest first" : "Oldest first"}
        </button>
        <span className="ml-auto text-sm text-muted-foreground">
          {filtered.length} error{filtered.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Error table */}
      <div className="rounded-lg border border-border bg-card">
        <table className="w-full text-sm" aria-label="Error log table">
          <thead>
            <tr className="border-b border-border text-left">
              <th className="px-4 py-3 text-xs font-medium text-muted-foreground w-40">
                Timestamp
              </th>
              <th className="px-4 py-3 text-xs font-medium text-muted-foreground">Agent</th>
              <th className="px-4 py-3 text-xs font-medium text-muted-foreground">Error Type</th>
              <th className="px-4 py-3 text-xs font-medium text-muted-foreground">Message</th>
              <th className="px-4 py-3 text-xs font-medium text-muted-foreground w-32">
                Conversation
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-sm text-muted-foreground">
                  No errors match your filters.
                </td>
              </tr>
            ) : (
              filtered.map((err, i) => (
                <>
                  <tr
                    key={err.id}
                    className={[
                      "cursor-pointer transition-colors hover:bg-muted/50",
                      selectedId === err.id ? "bg-muted/60" : "",
                      i < filtered.length - 1 || selectedId === err.id ? "border-b border-border" : "",
                    ].join(" ")}
                    onClick={() => toggleSelected(err.id)}
                    aria-expanded={selectedId === err.id}
                  >
                    <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                      {formatTimestamp(err.timestamp)}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground whitespace-nowrap">
                      {err.agentName}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${errorTypeBadgeClass(err.errorType)}`}
                      >
                        {ERROR_TYPE_LABELS[err.errorType]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground max-w-xs truncate">
                      {err.message}
                    </td>
                    <td className="px-4 py-3">
                      {err.conversationId ? (
                        <Link
                          href={`/analytics/conversations?id=${err.conversationId}`}
                          className="text-xs font-mono text-primary hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {err.conversationId}
                        </Link>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                  {selectedId === err.id && (
                    <tr key={`${err.id}-detail`} className={i < filtered.length - 1 ? "border-b border-border" : ""}>
                      <td colSpan={5} className="px-4 pb-4">
                        <ErrorDetail error={err} />
                      </td>
                    </tr>
                  )}
                </>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
