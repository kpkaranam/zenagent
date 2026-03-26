"use client";

import { useState, use } from "react";
import Link from "next/link";
import type { AgentConfig, AgentStatus } from "@zenagent/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AgentConfigForm } from "@/components/agents/agent-config-form";
import { AgentVersionList } from "@/components/agents/agent-version-list";
import { AgentChannels } from "@/components/agents/agent-channels";
import { AgentTestChat } from "@/components/agents/agent-test-chat";
import {
  MOCK_AGENTS,
  MOCK_AGENT_VERSIONS,
  MOCK_KNOWLEDGE_BASES,
  getActiveVersionConfig,
  formatDate,
} from "@/lib/mock-data";

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

const STATUS_CLASS: Record<AgentStatus, string> = {
  draft: "border-transparent bg-muted text-muted-foreground",
  active: "border-transparent bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
  inactive:
    "border-transparent bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
  archived: "border-transparent bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
};

const STATUS_LABEL: Record<AgentStatus, string> = {
  draft: "Draft",
  active: "Active",
  inactive: "Inactive",
  archived: "Archived",
};

// ---------------------------------------------------------------------------
// Overview tab
// ---------------------------------------------------------------------------

function OverviewTab({ agentId }: { agentId: string }) {
  const agent = MOCK_AGENTS.find((a) => a.id === agentId);
  const versions = MOCK_AGENT_VERSIONS[agentId] ?? [];
  const activeVersion = versions.find((v) => v.status === "active");
  const config = activeVersion?.config ?? getActiveVersionConfig(agentId);

  if (!agent) {
    return <p className="text-sm text-muted-foreground">Agent not found.</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Left column */}
      <div className="space-y-6">
        {/* Basic info */}
        <section aria-labelledby="overview-identity">
          <h3
            id="overview-identity"
            className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            Identity
          </h3>
          <dl className="space-y-2">
            <div className="flex items-start gap-2">
              <dt className="w-28 shrink-0 text-sm text-muted-foreground">Name</dt>
              <dd className="text-sm font-medium text-foreground">{agent.name}</dd>
            </div>
            <div className="flex items-start gap-2">
              <dt className="w-28 shrink-0 text-sm text-muted-foreground">Slug</dt>
              <dd className="font-mono text-sm text-foreground">{agent.slug}</dd>
            </div>
            <div className="flex items-start gap-2">
              <dt className="w-28 shrink-0 text-sm text-muted-foreground">Status</dt>
              <dd>
                <Badge className={STATUS_CLASS[agent.status]}>{STATUS_LABEL[agent.status]}</Badge>
              </dd>
            </div>
            <div className="flex items-start gap-2">
              <dt className="w-28 shrink-0 text-sm text-muted-foreground">Created</dt>
              <dd className="text-sm text-foreground">{formatDate(agent.createdAt)}</dd>
            </div>
            <div className="flex items-start gap-2">
              <dt className="w-28 shrink-0 text-sm text-muted-foreground">Updated</dt>
              <dd className="text-sm text-foreground">{formatDate(agent.updatedAt)}</dd>
            </div>
          </dl>
        </section>

        {/* Description */}
        {agent.description && (
          <section aria-labelledby="overview-description">
            <h3
              id="overview-description"
              className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            >
              Description
            </h3>
            <p className="text-sm text-foreground">{agent.description}</p>
          </section>
        )}

        {/* Active version */}
        {activeVersion && (
          <section aria-labelledby="overview-version">
            <h3
              id="overview-version"
              className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            >
              Active version
            </h3>
            <dl className="space-y-2">
              <div className="flex items-start gap-2">
                <dt className="w-28 shrink-0 text-sm text-muted-foreground">Version</dt>
                <dd className="font-mono text-sm font-semibold text-foreground">
                  v{activeVersion.version}
                </dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="w-28 shrink-0 text-sm text-muted-foreground">Deployed</dt>
                <dd className="text-sm text-foreground">
                  {formatDate(activeVersion.createdAt)}
                </dd>
              </div>
              {activeVersion.commitMessage && (
                <div className="flex items-start gap-2">
                  <dt className="w-28 shrink-0 text-sm text-muted-foreground">Summary</dt>
                  <dd className="text-sm text-foreground">{activeVersion.commitMessage}</dd>
                </div>
              )}
            </dl>
          </section>
        )}
      </div>

      {/* Right column — LLM config & system prompt preview */}
      <div className="space-y-6">
        {config && (
          <>
            <section aria-labelledby="overview-llm">
              <h3
                id="overview-llm"
                className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
              >
                Language model
              </h3>
              <dl className="space-y-2">
                <div className="flex items-start gap-2">
                  <dt className="w-28 shrink-0 text-sm text-muted-foreground">Provider</dt>
                  <dd className="text-sm font-medium capitalize text-foreground">
                    {config.llm.provider}
                  </dd>
                </div>
                <div className="flex items-start gap-2">
                  <dt className="w-28 shrink-0 text-sm text-muted-foreground">Model</dt>
                  <dd className="font-mono text-sm text-foreground">{config.llm.model}</dd>
                </div>
                {config.llm.temperature !== undefined && (
                  <div className="flex items-start gap-2">
                    <dt className="w-28 shrink-0 text-sm text-muted-foreground">Temperature</dt>
                    <dd className="text-sm text-foreground">{config.llm.temperature}</dd>
                  </div>
                )}
                {config.llm.maxTokens !== undefined && (
                  <div className="flex items-start gap-2">
                    <dt className="w-28 shrink-0 text-sm text-muted-foreground">Max tokens</dt>
                    <dd className="text-sm text-foreground">{config.llm.maxTokens}</dd>
                  </div>
                )}
                {config.memory && (
                  <div className="flex items-start gap-2">
                    <dt className="w-28 shrink-0 text-sm text-muted-foreground">Memory</dt>
                    <dd className="text-sm text-foreground">
                      {config.memory.strategy}
                      {config.memory.maxMessages
                        ? ` (${config.memory.maxMessages} msgs)`
                        : ""}
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            <section aria-labelledby="overview-prompt">
              <h3
                id="overview-prompt"
                className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
              >
                System prompt preview
              </h3>
              <pre className="max-h-48 overflow-y-auto rounded-md border border-border bg-muted p-3 font-mono text-xs text-foreground/80 whitespace-pre-wrap">
                {config.systemPrompt}
              </pre>
            </section>
          </>
        )}

        {!config && (
          <div
            className="flex min-h-40 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground"
            role="status"
          >
            No deployed version yet. Configure and deploy the agent to see details here.
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

interface AgentDetailPageProps {
  params: Promise<{ agentId: string }>;
}

export default function AgentDetailPage({ params }: AgentDetailPageProps) {
  const { agentId } = use(params);
  const agent = MOCK_AGENTS.find((a) => a.id === agentId);
  const versions = MOCK_AGENT_VERSIONS[agentId] ?? [];
  const activeVersion = versions.find((v) => v.status === "active");
  const latestConfig = versions[0]?.config;

  // Local state for demo interactivity
  const [currentVersions, setCurrentVersions] = useState(versions);
  const [isSaving, setIsSaving] = useState(false);
  const hasKnowledgeBase = !!MOCK_KNOWLEDGE_BASES[agentId];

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

  function handleSaveConfig(config: AgentConfig, commitMessage: string) {
    setIsSaving(true);
    // Simulate async save
    setTimeout(() => {
      const newVersion = {
        id: `ver_${agentId}_v${currentVersions.length + 1}`,
        agentId,
        version: (currentVersions[0]?.version ?? 0) + 1,
        config,
        status: "inactive" as const,
        deployedBy: "usr_01",
        commitMessage,
        createdAt: new Date().toISOString(),
      };
      setCurrentVersions([newVersion, ...currentVersions]);
      setIsSaving(false);
    }, 800);
  }

  function handleActivateVersion(versionId: string) {
    setCurrentVersions((prev) =>
      prev.map((v) => ({
        ...v,
        status: v.id === versionId ? ("active" as const) : ("inactive" as const),
      }))
    );
  }

  function handleRollback(versionId: string) {
    handleActivateVersion(versionId);
  }

  const currentActiveVersion = currentVersions.find((v) => v.status === "active");

  return (
    <div className="space-y-6">
      {/* Back link */}
      <Link
        href="/agents"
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
        Back to Agents
      </Link>

      {/* Agent header */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-foreground">{agent.name}</h1>
            <Badge className={STATUS_CLASS[agent.status]}>{STATUS_LABEL[agent.status]}</Badge>
            {currentActiveVersion && (
              <span className="font-mono text-xs text-muted-foreground">
                v{currentActiveVersion.version}
              </span>
            )}
          </div>
          {agent.description && (
            <p className="mt-1 text-sm text-muted-foreground">{agent.description}</p>
          )}
        </div>

        {/* Header actions */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Visual Builder link */}
          <Button variant="outline" asChild aria-label="Open Visual Builder">
            <Link href={`/agents/${agentId}/builder`}>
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
                className="mr-1.5"
                aria-hidden="true"
              >
                <rect width="7" height="7" x="3" y="3" rx="1" />
                <rect width="7" height="7" x="14" y="3" rx="1" />
                <rect width="7" height="7" x="14" y="14" rx="1" />
                <rect width="7" height="7" x="3" y="14" rx="1" />
              </svg>
              Visual Builder
            </Link>
          </Button>
          <Button aria-label="Deploy agent">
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
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <path d="m9 11 3 3L22 4" />
            </svg>
            Deploy
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="More actions">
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
                  <circle cx="12" cy="12" r="1" />
                  <circle cx="12" cy="5" r="1" />
                  <circle cx="12" cy="19" r="1" />
                </svg>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>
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
                  <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                  <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
                </svg>
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive focus:text-destructive">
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
                  <path d="M3 6h18" />
                  <path d="M8 6V4h8v2" />
                  <path d="M19 6l-1 14H6L5 6" />
                </svg>
                Archive agent
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Tabbed content */}
      <Tabs defaultValue="overview">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="configuration">Configuration</TabsTrigger>
          <TabsTrigger value="channels">Channels</TabsTrigger>
          <TabsTrigger value="versions">Versions</TabsTrigger>
          <TabsTrigger value="test">Test</TabsTrigger>
          <TabsTrigger value="knowledge-base" asChild>
            <Link href={`/agents/${agentId}/knowledge-base`}>
              Knowledge Base
              {hasKnowledgeBase && (
                <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                  Active
                </span>
              )}
            </Link>
          </TabsTrigger>
        </TabsList>

        {/* Overview */}
        <TabsContent value="overview" className="mt-6">
          <OverviewTab agentId={agentId} />
        </TabsContent>

        {/* Configuration */}
        <TabsContent value="configuration" className="mt-6">
          {latestConfig ? (
            <AgentConfigForm
              initialConfig={latestConfig}
              onSave={handleSaveConfig}
              isSaving={isSaving}
            />
          ) : (
            <AgentConfigForm
              initialConfig={{
                name: agent.name,
                description: agent.description,
                systemPrompt: "",
                llm: { provider: "openai", model: "gpt-4o", temperature: 0.7, maxTokens: 1024 },
                memory: { strategy: "sliding-window", maxMessages: 20 },
              }}
              onSave={handleSaveConfig}
              isSaving={isSaving}
            />
          )}
        </TabsContent>

        {/* Channels */}
        <TabsContent value="channels" className="mt-6">
          <AgentChannels
            channels={latestConfig?.channels}
            onSave={(channels) => {
              if (latestConfig) {
                handleSaveConfig(
                  { ...latestConfig, channels },
                  "Updated channel configuration"
                );
              }
            }}
            isSaving={isSaving}
          />
        </TabsContent>

        {/* Versions */}
        <TabsContent value="versions" className="mt-6">
          <AgentVersionList
            versions={currentVersions}
            onActivate={handleActivateVersion}
            onRollback={handleRollback}
          />
        </TabsContent>

        {/* Test */}
        <TabsContent value="test" className="mt-6">
          <AgentTestChat agentName={agent.name} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
