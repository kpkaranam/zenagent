"use client";

import { useState, use } from "react";
import Link from "next/link";
import type { AgentConfig, LLMConfig, ToolDefinition } from "@zenagent/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  SystemPromptEditor,
  LlmConfigPanel,
  ToolConfigPanel,
  MemorySettingsPanel,
  CodeViewPanel,
  LivePreviewPanel,
  DeployDialog,
  SlackConfigPanel,
} from "@/components/builder";
import type { BehaviorSettings, DeployConfig } from "@/components/builder";
import { MOCK_AGENTS, MOCK_KNOWLEDGE_BASES, getActiveVersionConfig } from "@/lib/mock-data";
import { generateAgentCode, toAgentSlug } from "@/lib/code-generator";

// ---------------------------------------------------------------------------
// Builder section definitions
// ---------------------------------------------------------------------------

type SectionId = "system-prompt" | "llm" | "tools" | "memory" | "channels";

interface Section {
  id: SectionId;
  label: string;
  description: string;
  isComplete: (config: BuilderState) => boolean;
}

const SECTIONS: Section[] = [
  {
    id: "system-prompt",
    label: "System Prompt",
    description: "Define the agent's role and instructions",
    isComplete: (s) => s.systemPrompt.trim().length > 20,
  },
  {
    id: "llm",
    label: "LLM Config",
    description: "Choose provider, model, and parameters",
    isComplete: (s) => !!s.llm.provider && !!s.llm.model,
  },
  {
    id: "tools",
    label: "Tools",
    description: "Add capabilities the agent can invoke",
    isComplete: (s) => s.tools.length > 0,
  },
  {
    id: "memory",
    label: "Memory",
    description: "Configure conversation memory strategy",
    isComplete: (s) => !!s.memory.strategy,
  },
  {
    id: "channels",
    label: "Channels",
    description: "Web widget, Slack, and more",
    isComplete: () => false,
  },
];

// ---------------------------------------------------------------------------
// State shape
// ---------------------------------------------------------------------------

interface BuilderState {
  name: string;
  systemPrompt: string;
  llm: LLMConfig;
  tools: (ToolDefinition & { enabled?: boolean })[];
  memory: { strategy: "sliding-window" | "summary" | "full"; maxMessages?: number };
  behavior: BehaviorSettings;
}

function defaultState(agentName: string): BuilderState {
  return {
    name: agentName,
    systemPrompt: "",
    llm: { provider: "openai", model: "gpt-4o", temperature: 0.7, maxTokens: 1024 },
    tools: [],
    memory: { strategy: "sliding-window", maxMessages: 20 },
    behavior: { maxIterations: 10, responseFormat: "markdown", greetingMessage: "" },
  };
}

function configToBuilderState(config: AgentConfig): BuilderState {
  return {
    name: config.name,
    systemPrompt: config.systemPrompt,
    llm: config.llm,
    tools: (config.tools ?? []) as (ToolDefinition & { enabled?: boolean })[],
    memory: config.memory ?? { strategy: "sliding-window", maxMessages: 20 },
    behavior: { maxIterations: 10, responseFormat: "markdown", greetingMessage: "" },
  };
}

// ---------------------------------------------------------------------------
// Mobile tab ids
// ---------------------------------------------------------------------------

type MobileTab = "nav" | "editor" | "preview";

// ---------------------------------------------------------------------------
// Nav item
// ---------------------------------------------------------------------------

interface NavItemProps {
  section: Section;
  active: boolean;
  complete: boolean;
  onClick: () => void;
}

function NavItem({ section, active, complete, onClick }: NavItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors",
        active
          ? "bg-primary/10 text-primary"
          : "text-foreground hover:bg-muted"
      )}
      aria-current={active ? "page" : undefined}
    >
      {/* Completion indicator */}
      <span
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
          complete
            ? "border-green-500 bg-green-500 text-white"
            : active
            ? "border-primary bg-primary/10 text-primary"
            : "border-muted-foreground/40 bg-transparent text-transparent"
        )}
        aria-hidden="true"
      >
        {complete ? (
          <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 11 3 3L22 4" />
          </svg>
        ) : null}
      </span>

      <div className="min-w-0 flex-1">
        <span className="block text-sm font-medium leading-tight">{section.label}</span>
        <span className="block text-xs text-muted-foreground leading-tight mt-0.5">
          {section.description}
        </span>
      </div>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Channels section — web widget + Slack
// ---------------------------------------------------------------------------

function ChannelsSection({ agentId }: { agentId: string }) {
  const [webEnabled, setWebEnabled] = useState(false);
  const [greeting, setGreeting] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#6366f1");

  return (
    <div className="space-y-6">
      {/* Web Widget */}
      <div className="rounded-lg border border-border">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted-foreground" aria-hidden="true">
              <rect width="20" height="14" x="2" y="3" rx="2" />
              <path d="M8 21h8" />
              <path d="M12 17v4" />
            </svg>
            <span className="text-sm font-semibold text-foreground">Web Widget</span>
          </div>
          <div className="flex items-center gap-2">
            <span className={cn(
              "rounded-full border px-2 py-0.5 text-xs font-medium",
              webEnabled
                ? "border-transparent bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
                : "border-transparent bg-muted text-muted-foreground"
            )}>
              {webEnabled ? "Enabled" : "Disabled"}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={webEnabled}
              aria-label="Toggle web widget"
              onClick={() => setWebEnabled((v) => !v)}
              className={cn(
                "relative inline-flex h-5 w-9 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                webEnabled ? "bg-primary" : "bg-muted"
              )}
            >
              <span className={cn("inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform", webEnabled ? "translate-x-4" : "translate-x-0.5")} />
            </button>
          </div>
        </div>

        {webEnabled && (
          <div className="space-y-4 p-4">
            <div className="space-y-1.5">
              <label htmlFor="widget-greeting-builder" className="block text-sm font-medium text-foreground">
                Greeting message
              </label>
              <Input
                id="widget-greeting-builder"
                value={greeting}
                onChange={(e) => setGreeting(e.target.value)}
                placeholder="Hi! How can I help you today?"
                maxLength={200}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="widget-color-builder" className="block text-sm font-medium text-foreground">
                Primary color
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="widget-color-builder"
                  type="color"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="h-9 w-14 cursor-pointer rounded-md border border-input bg-background p-1"
                  aria-label="Pick widget primary color"
                />
                <span className="font-mono text-sm text-muted-foreground">{primaryColor}</span>
              </div>
            </div>
            <div className="rounded-md border border-dashed border-border bg-muted/30 p-4 text-sm text-muted-foreground">
              Embed code will be available after deployment.
            </div>
          </div>
        )}
      </div>

      {/* Slack */}
      <div className="rounded-lg border border-border p-4">
        <SlackConfigPanel agentId={agentId} initialStatus="disconnected" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Center panel per section
// ---------------------------------------------------------------------------

interface CenterPanelProps {
  section: SectionId;
  state: BuilderState;
  agentId: string;
  onStateChange: (patch: Partial<BuilderState>) => void;
}

function CenterPanel({ section, state, agentId, onStateChange }: CenterPanelProps) {
  const sectionDef = SECTIONS.find((s) => s.id === section);

  return (
    <div className="flex flex-col gap-6">
      {/* Section heading */}
      <div>
        <h2 className="text-xl font-bold text-foreground">{sectionDef?.label}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{sectionDef?.description}</p>
      </div>

      {section === "system-prompt" && (
        <SystemPromptEditor
          value={state.systemPrompt}
          onChange={(systemPrompt) => onStateChange({ systemPrompt })}
          onBlurSave={(systemPrompt) => onStateChange({ systemPrompt })}
        />
      )}

      {section === "llm" && (
        <LlmConfigPanel
          value={state.llm}
          onChange={(llm) => onStateChange({ llm })}
        />
      )}

      {section === "tools" && (
        <ToolConfigPanel
          value={state.tools}
          onChange={(tools) => onStateChange({ tools })}
        />
      )}

      {section === "memory" && (
        <MemorySettingsPanel
          memory={state.memory}
          behavior={state.behavior}
          onMemoryChange={(memory) => onStateChange({ memory })}
          onBehaviorChange={(behavior) => onStateChange({ behavior })}
        />
      )}

      {section === "channels" && (
        <ChannelsSection agentId={agentId} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

interface BuilderPageProps {
  params: Promise<{ agentId: string }>;
}

export default function BuilderPage({ params }: BuilderPageProps) {
  const { agentId } = use(params);
  const agent = MOCK_AGENTS.find((a) => a.id === agentId);
  const existingConfig = getActiveVersionConfig(agentId);
  const hasKnowledgeBase = !!MOCK_KNOWLEDGE_BASES[agentId];

  const [state, setState] = useState<BuilderState>(() =>
    existingConfig ? configToBuilderState(existingConfig) : defaultState(agent?.name ?? "New Agent")
  );
  const [activeSection, setActiveSection] = useState<SectionId>("system-prompt");
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saved" | "error">("idle");
  const [isEditingName, setIsEditingName] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("editor");
  const [showCode, setShowCode] = useState(false);
  const [deployDialogOpen, setDeployDialogOpen] = useState(false);

  function patchState(patch: Partial<BuilderState>) {
    setState((prev) => ({ ...prev, ...patch }));
  }

  function handleSave() {
    setIsSaving(true);
    setTimeout(() => {
      setIsSaving(false);
      setSaveStatus("saved");
      setTimeout(() => setSaveStatus("idle"), 2000);
    }, 800);
  }

  const completionMap = Object.fromEntries(
    SECTIONS.map((s) => [s.id, s.isComplete(state)])
  ) as Record<SectionId, boolean>;

  const completedCount = Object.values(completionMap).filter(Boolean).length;

  const configPreview: AgentConfig = {
    name: state.name,
    systemPrompt: state.systemPrompt,
    llm: state.llm,
    tools: state.tools.length > 0 ? state.tools : undefined,
    memory: state.memory,
  };

  // Build DeployConfig for the dialog
  const deployConfig: DeployConfig = {
    agentName: state.name,
    llmProvider: state.llm.provider,
    llmModel: state.llm.model,
    toolCount: state.tools.filter((t) => t.enabled !== false).length,
    enabledChannels: [], // channels section not yet persisted to state
    hasKnowledgeBase,
  };

  const MOBILE_TABS: { id: MobileTab; label: string }[] = [
    { id: "nav", label: "Sections" },
    { id: "editor", label: "Editor" },
    { id: "preview", label: "Preview" },
  ];

  return (
    <div className="flex h-[calc(100vh-64px)] flex-col overflow-hidden bg-background">
      {/* Deploy dialog */}
      <DeployDialog
        open={deployDialogOpen}
        onOpenChange={setDeployDialogOpen}
        config={deployConfig}
        agentId={agentId}
      />

      {/* ------------------------------------------------------------------ */}
      {/* Top bar                                                             */}
      {/* ------------------------------------------------------------------ */}
      <header className="flex shrink-0 items-center gap-3 border-b border-border bg-background px-4 py-2.5">
        {/* Back link */}
        <Link
          href={`/agents/${agentId}`}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          aria-label="Back to agent detail"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
          <span className="hidden sm:inline">Back</span>
        </Link>

        <span className="text-muted-foreground/40" aria-hidden="true">/</span>

        {/* Editable agent name */}
        {isEditingName ? (
          <Input
            autoFocus
            value={state.name}
            onChange={(e) => patchState({ name: e.target.value })}
            onBlur={() => setIsEditingName(false)}
            onKeyDown={(e) => e.key === "Enter" && setIsEditingName(false)}
            className="h-8 w-48 text-sm font-semibold"
            aria-label="Agent name"
          />
        ) : (
          <button
            type="button"
            onClick={() => setIsEditingName(true)}
            className="flex items-center gap-1.5 rounded px-1 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Edit agent name: ${state.name}`}
          >
            {state.name}
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted-foreground" aria-hidden="true">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
          </button>
        )}

        {/* Progress badge */}
        <span className="hidden rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground sm:inline">
          {completedCount}/{SECTIONS.length} complete
        </span>

        {/* Spacer */}
        <div className="flex-1" />

        {/* View Code toggle */}
        <Button
          type="button"
          variant={showCode ? "secondary" : "ghost"}
          size="sm"
          onClick={() => setShowCode((v) => !v)}
          aria-pressed={showCode}
          className="hidden sm:inline-flex"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-1.5" aria-hidden="true">
            <polyline points="16 18 22 12 16 6" />
            <polyline points="8 6 2 12 8 18" />
          </svg>
          {showCode ? "Hide Code" : "View Code"}
        </Button>

        {/* Save */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleSave}
          disabled={isSaving}
          aria-label="Save configuration"
        >
          {isSaving ? (
            <svg className="mr-1.5 h-4 w-4 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
          ) : saveStatus === "saved" ? (
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-1.5 text-green-500" aria-hidden="true">
              <path d="m9 11 3 3L22 4" />
            </svg>
          ) : null}
          {isSaving ? "Saving..." : saveStatus === "saved" ? "Saved" : "Save"}
        </Button>

        {/* Deploy — opens dialog */}
        <Button
          type="button"
          size="sm"
          onClick={() => setDeployDialogOpen(true)}
          disabled={isSaving}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-1.5" aria-hidden="true">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <path d="m9 11 3 3L22 4" />
          </svg>
          Deploy
        </Button>
      </header>

      {/* ------------------------------------------------------------------ */}
      {/* Mobile tab switcher                                                 */}
      {/* ------------------------------------------------------------------ */}
      <div
        className="flex shrink-0 border-b border-border md:hidden"
        role="tablist"
        aria-label="Builder panels"
      >
        {MOBILE_TABS.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={mobileTab === tab.id}
            type="button"
            onClick={() => setMobileTab(tab.id)}
            className={cn(
              "flex-1 py-2.5 text-xs font-medium transition-colors",
              mobileTab === tab.id
                ? "border-b-2 border-primary text-primary"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Three-panel layout                                                  */}
      {/* ------------------------------------------------------------------ */}
      <div className="flex flex-1 overflow-hidden">

        {/* ---------- Left sidebar ---------- */}
        <aside
          className={cn(
            "flex shrink-0 flex-col border-r border-border bg-muted/20 overflow-y-auto",
            "w-60",
            "hidden md:flex",
            mobileTab === "nav" && "flex w-full md:w-60"
          )}
          aria-label="Builder navigation"
        >
          <nav className="p-3 space-y-1">
            <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Configuration
            </p>
            {SECTIONS.map((section) => (
              <NavItem
                key={section.id}
                section={section}
                active={activeSection === section.id}
                complete={completionMap[section.id]}
                onClick={() => {
                  setActiveSection(section.id);
                  setMobileTab("editor");
                }}
              />
            ))}
          </nav>

          {/* Overall progress */}
          <div className="mt-auto border-t border-border p-4">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs text-muted-foreground">Setup progress</span>
              <span className="text-xs font-medium text-foreground">
                {Math.round((completedCount / SECTIONS.length) * 100)}%
              </span>
            </div>
            <div
              className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={completedCount}
              aria-valuemin={0}
              aria-valuemax={SECTIONS.length}
              aria-label="Setup progress"
            >
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${(completedCount / SECTIONS.length) * 100}%` }}
              />
            </div>
          </div>
        </aside>

        {/* ---------- Center panel (editor) ---------- */}
        <main
          className={cn(
            "flex-1 overflow-y-auto p-6",
            mobileTab !== "editor" ? "hidden md:block" : "block"
          )}
          role="region"
          aria-label="Configuration editor"
        >
          {showCode ? (
            <div className="flex h-[calc(100vh-180px)] flex-col gap-3">
              <div className="flex shrink-0 items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-foreground">Generated Code</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Read-only export of your visual configuration as TypeScript.
                  </p>
                </div>
              </div>
              <div className="min-h-0 flex-1">
                <CodeViewPanel
                  files={generateAgentCode({ agentConfig: configPreview }).files}
                  agentSlug={toAgentSlug(state.name)}
                />
              </div>
            </div>
          ) : (
            <CenterPanel
              section={activeSection}
              state={state}
              agentId={agentId}
              onStateChange={patchState}
            />
          )}
        </main>

        {/* ---------- Right panel (live preview) ---------- */}
        <aside
          className={cn(
            "flex shrink-0 flex-col border-l border-border",
            "w-96",
            mobileTab !== "preview" ? "hidden md:flex" : "flex w-full md:w-96"
          )}
          aria-label="Live preview"
        >
          <LivePreviewPanel
            agentName={state.name}
            systemPrompt={state.systemPrompt}
            greetingMessage={state.behavior.greetingMessage}
            llmProvider={state.llm.provider}
            llmModel={state.llm.model}
            tools={state.tools}
          />
        </aside>
      </div>
    </div>
  );
}
