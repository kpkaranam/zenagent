"use client";

import Link from "next/link";
import { useState, useMemo } from "react";
import type { Metadata } from "next";
import type { Agent, AgentStatus } from "@zenagent/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MOCK_AGENTS,
  getActiveVersionConfig,
  getEnabledChannels,
  formatDate,
  MOCK_AGENT_VERSIONS,
} from "@/lib/mock-data";
import { OnboardingBanner } from "@/components/onboarding/onboarding-banner";

// ---------------------------------------------------------------------------
// Status badge helpers
// ---------------------------------------------------------------------------

const STATUS_LABEL: Record<AgentStatus, string> = {
  draft: "Draft",
  active: "Active",
  inactive: "Inactive",
  archived: "Archived",
};

const STATUS_CLASS: Record<AgentStatus, string> = {
  draft: "border-transparent bg-muted text-muted-foreground",
  active: "border-transparent bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
  inactive:
    "border-transparent bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
  archived: "border-transparent bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
};

function AgentStatusBadge({ status }: { status: AgentStatus }) {
  return (
    <Badge className={STATUS_CLASS[status]} aria-label={`Status: ${STATUS_LABEL[status]}`}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// Channel pill
// ---------------------------------------------------------------------------

function ChannelPill({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">
      {label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

function EmptyState({ filtered }: { filtered: boolean }) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card p-12 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-muted">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-muted-foreground"
          aria-hidden="true"
        >
          <path d="M12 8V4H8" />
          <rect width="16" height="12" x="4" y="8" rx="2" />
          <path d="M2 14h2" />
          <path d="M20 14h2" />
          <path d="M15 13v2" />
          <path d="M9 13v2" />
        </svg>
      </div>
      {filtered ? (
        <>
          <h2 className="mb-1 text-base font-semibold text-foreground">No agents match your filters</h2>
          <p className="text-sm text-muted-foreground">Try adjusting your search or status filter.</p>
        </>
      ) : (
        <>
          <h2 className="mb-1 text-base font-semibold text-foreground">No agents yet</h2>
          <p className="mb-6 max-w-sm text-sm text-muted-foreground">
            Create your first AI agent to get started. Choose from a template in the Marketplace or
            build from scratch.
          </p>
          <div className="flex gap-3">
            <Button asChild>
              <Link href="/agents/new">Create Agent</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/marketplace">Browse Templates</Link>
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Agent card
// ---------------------------------------------------------------------------

function AgentCard({ agent }: { agent: Agent }) {
  const activeConfig = getActiveVersionConfig(agent.id);
  const channels = getEnabledChannels(activeConfig);
  const versions = MOCK_AGENT_VERSIONS[agent.id] ?? [];
  const activeVersion = versions.find((v) => v.status === "active");
  const latestVersion = versions[0];

  return (
    <Card className="flex flex-col transition-shadow hover:shadow-md">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <Link
              href={`/agents/${agent.id}`}
              className="block truncate font-semibold text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {agent.name}
            </Link>
            {agent.description && (
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                {agent.description}
              </p>
            )}
          </div>
          <AgentStatusBadge status={agent.status} />
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-3">
        {/* Channels */}
        {channels.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {channels.map((ch) => (
              <ChannelPill key={ch} label={ch} />
            ))}
          </div>
        )}

        {/* Footer meta */}
        <div className="mt-auto flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {activeVersion
              ? `v${activeVersion.version} deployed ${formatDate(agent.updatedAt)}`
              : latestVersion
              ? `v${latestVersion.version} — not deployed`
              : "No versions yet"}
          </span>
          <Link
            href={`/agents/${agent.id}`}
            className="font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Open ${agent.name}`}
          >
            Open
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Status filter options
// ---------------------------------------------------------------------------

const STATUS_FILTERS: { value: AgentStatus | "all"; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "archived", label: "Archived" },
];

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function AgentsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AgentStatus | "all">("all");

  const filtered = useMemo(() => {
    return MOCK_AGENTS.filter((agent) => {
      const matchesSearch =
        search.trim() === "" ||
        agent.name.toLowerCase().includes(search.toLowerCase()) ||
        (agent.description ?? "").toLowerCase().includes(search.toLowerCase());

      const matchesStatus = statusFilter === "all" || agent.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [search, statusFilter]);

  const currentFilterLabel =
    STATUS_FILTERS.find((f) => f.value === statusFilter)?.label ?? "All statuses";

  const isFiltered = search.trim() !== "" || statusFilter !== "all";

  return (
    <div className="space-y-6">
      {/* Onboarding banner — shown for new users with 0 agents */}
      <OnboardingBanner agentCount={MOCK_AGENTS.length} />

      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Agents</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Build, deploy, and manage your AI agents.
          </p>
        </div>
        <Button asChild>
          <Link href="/agents/new">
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
              <path d="M5 12h14" />
              <path d="M12 5v14" />
            </svg>
            New Agent
          </Link>
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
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
          <Input
            type="search"
            placeholder="Search agents..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            aria-label="Search agents by name"
          />
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="gap-2 sm:w-48">
              <span className="flex-1 text-left">{currentFilterLabel}</span>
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
                <path d="m6 9 6 6 6-6" />
              </svg>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {STATUS_FILTERS.map((f) => (
              <DropdownMenuItem
                key={f.value}
                onSelect={() => setStatusFilter(f.value)}
                aria-current={statusFilter === f.value ? "true" : undefined}
                className={statusFilter === f.value ? "font-medium text-foreground" : ""}
              >
                {f.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Agent grid or empty state */}
      {filtered.length === 0 ? (
        <EmptyState filtered={isFiltered} />
      ) : (
        <div
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
          aria-label="Agent list"
        >
          {filtered.map((agent) => (
            <AgentCard key={agent.id} agent={agent} />
          ))}
        </div>
      )}
    </div>
  );
}
