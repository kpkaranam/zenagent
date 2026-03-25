"use client";

import { use } from "react";
import Link from "next/link";
import { AgentTestChat } from "@/components/agents/agent-test-chat";
import { MOCK_AGENTS } from "@/lib/mock-data";

interface PageProps {
  params: Promise<{ agentId: string }>;
}

export default function AgentTestPage({ params }: PageProps) {
  const { agentId } = use(params);
  const agent = MOCK_AGENTS.find((a) => a.id === agentId);

  if (!agent) {
    return (
      <div className="space-y-4">
        <Link
          href="/agents"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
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
            <path d="m15 18-6-6 6-6" />
          </svg>
          Back to Agents
        </Link>
        <div
          className="flex min-h-48 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground"
          role="alert"
        >
          Agent &quot;{agentId}&quot; was not found.
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-80px)] flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href={`/agents/${agentId}`}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              <path d="m15 18-6-6 6-6" />
            </svg>
            Back
          </Link>
          <span className="text-muted-foreground" aria-hidden="true">/</span>
          <h1 className="text-lg font-semibold text-foreground">
            Test — {agent.name}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-border bg-muted px-3 py-1 text-xs text-muted-foreground">
            Sandbox environment — responses are simulated
          </span>
        </div>
      </div>

      {/* Full-height chat panel */}
      <div className="flex-1 overflow-hidden">
        <AgentTestChat agentName={agent.name} compact={false} />
      </div>
    </div>
  );
}
