"use client";

/**
 * AgentTestChat — placeholder for the agent test chat panel.
 * Full interactive functionality will be added in Sprint 3.
 */
export function AgentTestChat({ agentName }: { agentName: string }) {
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-border bg-card">
      {/* Chat header */}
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
          className="text-muted-foreground"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M12 16v-4" />
          <path d="M12 8h.01" />
        </svg>
      </div>

      {/* Chat body */}
      <div
        className="flex flex-1 flex-col items-center justify-center gap-4 p-12 text-center"
        role="status"
        aria-label="Test chat panel — coming in Sprint 3"
      >
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="28"
            height="28"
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
          <p className="font-semibold text-foreground">Test chat coming in Sprint 3</p>
          <p className="mt-1 max-w-xs text-sm text-muted-foreground">
            Once the conversation API is live you will be able to test this agent in real-time
            directly from this panel.
          </p>
        </div>
      </div>

      {/* Input bar (disabled placeholder) */}
      <div className="flex items-center gap-2 border-t border-border px-4 py-3">
        <input
          type="text"
          disabled
          placeholder="Test chat coming soon..."
          className="flex-1 rounded-md border border-input bg-muted px-3 py-2 text-sm text-muted-foreground cursor-not-allowed"
          aria-label="Test chat input — disabled"
        />
        <button
          type="button"
          disabled
          aria-label="Send message — disabled"
          className="flex h-9 w-9 items-center justify-center rounded-md bg-muted text-muted-foreground cursor-not-allowed"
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
        </button>
      </div>
    </div>
  );
}
