"use client";

/**
 * OnboardingWizard — 3-step first-time user flow.
 *
 * Step 1: Welcome  — persona selection (developer vs non-technical)
 * Step 2: Create   — start from scratch or pick a template
 * Step 3: Deploy   — choose a deployment channel; confetti on deploy
 *
 * Onboarding state is persisted in localStorage under the key
 * "zenagent_onboarding" so that returning users skip the flow.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// LocalStorage helpers
// ---------------------------------------------------------------------------

export const ONBOARDING_STORAGE_KEY = "zenagent_onboarding";

export interface OnboardingState {
  completed: boolean;
  /** ISO timestamp of completion */
  completedAt?: string;
  /** Whether the user dismissed the completion banner */
  bannerDismissed: boolean;
}

export function getOnboardingState(): OnboardingState {
  if (typeof window === "undefined") {
    return { completed: false, bannerDismissed: false };
  }
  try {
    const raw = window.localStorage.getItem(ONBOARDING_STORAGE_KEY);
    if (!raw) return { completed: false, bannerDismissed: false };
    return JSON.parse(raw) as OnboardingState;
  } catch {
    return { completed: false, bannerDismissed: false };
  }
}

export function saveOnboardingState(state: Partial<OnboardingState>) {
  if (typeof window === "undefined") return;
  try {
    const current = getOnboardingState();
    window.localStorage.setItem(
      ONBOARDING_STORAGE_KEY,
      JSON.stringify({ ...current, ...state })
    );
  } catch {
    // Ignore write errors (private browsing, quota exceeded, etc.)
  }
}

// ---------------------------------------------------------------------------
// Confetti — pure CSS keyframe sprinkle, no external dependency
// ---------------------------------------------------------------------------

function ConfettiPiece({ style }: { style: React.CSSProperties }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute block h-2.5 w-2.5 rounded-sm opacity-0"
      style={style}
    />
  );
}

function Confetti() {
  const pieces = React.useMemo(() => {
    return Array.from({ length: 36 }, (_, i) => ({
      id: i,
      left: `${Math.random() * 100}%`,
      color: ["#a78bfa", "#34d399", "#60a5fa", "#f472b6", "#fbbf24", "#f87171"][i % 6],
      delay: `${(Math.random() * 0.5).toFixed(2)}s`,
      duration: `${(0.8 + Math.random() * 0.8).toFixed(2)}s`,
      size: `${8 + Math.floor(Math.random() * 8)}px`,
    }));
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {pieces.map((p) => (
        <ConfettiPiece
          key={p.id}
          style={{
            left: p.left,
            top: "-10px",
            width: p.size,
            height: p.size,
            background: p.color,
            animation: `confettiFall ${p.duration} ${p.delay} ease-in forwards`,
          }}
        />
      ))}
      <style>{`
        @keyframes confettiFall {
          0%   { transform: translateY(0) rotate(0deg);   opacity: 1; }
          100% { transform: translateY(400px) rotate(720deg); opacity: 0; }
        }
      `}</style>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step indicator
// ---------------------------------------------------------------------------

function StepIndicator({
  total,
  current,
}: {
  total: number;
  current: number;
}) {
  return (
    <nav aria-label="Onboarding progress" className="flex items-center gap-2">
      {Array.from({ length: total }, (_, i) => (
        <React.Fragment key={i}>
          <div
            role="listitem"
            aria-current={i === current ? "step" : undefined}
            aria-label={`Step ${i + 1}${i === current ? " (current)" : i < current ? " (completed)" : ""}`}
            className={cn(
              "h-2 rounded-full transition-all duration-300",
              i < current
                ? "w-6 bg-primary"
                : i === current
                ? "w-8 bg-primary"
                : "w-6 bg-muted"
            )}
          />
          {i < total - 1 && (
            <div
              aria-hidden="true"
              className={cn(
                "h-px w-4 transition-colors duration-300",
                i < current ? "bg-primary" : "bg-muted"
              )}
            />
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Recommended templates (top 3 for onboarding)
// ---------------------------------------------------------------------------

const RECOMMENDED_TEMPLATES = [
  {
    id: "tpl_01",
    name: "Tier-1 Customer Support Bot",
    description: "Handle common queries, order tracking, returns, and escalate to humans.",
    icon: "💬",
  },
  {
    id: "tpl_02",
    name: "Inbound Sales Qualifier",
    description: "Qualify leads conversationally and book demo calls with your sales team.",
    icon: "📈",
  },
  {
    id: "tpl_03",
    name: "Internal HR Assistant",
    description: "Answer employee policy questions and help with onboarding tasks.",
    icon: "🏢",
  },
];

// ---------------------------------------------------------------------------
// Step 1: Welcome
// ---------------------------------------------------------------------------

type Persona = "developer" | "non-technical" | null;

function StepWelcome({
  persona,
  onPersonaChange,
  onNext,
}: {
  persona: Persona;
  onPersonaChange: (p: Persona) => void;
  onNext: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <div
        className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-2xl font-bold text-primary-foreground shadow-lg"
        aria-hidden="true"
      >
        Z
      </div>

      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Welcome to ZenAgent!
        </h1>
        <p className="mt-2 max-w-sm text-muted-foreground">
          Build, deploy, and manage enterprise-grade AI agents — without writing
          a single line of server code.
        </p>
      </div>

      <fieldset className="w-full max-w-sm space-y-3">
        <legend className="mb-1 text-sm font-medium text-foreground">
          How would you describe yourself?
        </legend>

        <PersonaCard
          id="persona-developer"
          selected={persona === "developer"}
          onClick={() => onPersonaChange("developer")}
          icon={
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="16 18 22 12 16 6" />
              <polyline points="8 6 2 12 8 18" />
            </svg>
          }
          title="I'm a developer"
          description="I want SDK access, webhooks, and API integrations."
        />

        <PersonaCard
          id="persona-nontechnical"
          selected={persona === "non-technical"}
          onClick={() => onPersonaChange("non-technical")}
          icon={
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect width="18" height="18" x="3" y="3" rx="2" />
              <path d="M3 9h18" />
              <path d="M9 21V9" />
            </svg>
          }
          title="I'm not technical"
          description="I want to build agents visually, without writing code."
        />
      </fieldset>

      <Button
        size="lg"
        disabled={!persona}
        onClick={onNext}
        className="w-full max-w-sm"
        aria-disabled={!persona}
      >
        Get Started
      </Button>
    </div>
  );
}

function PersonaCard({
  id,
  selected,
  onClick,
  icon,
  title,
  description,
}: {
  id: string;
  selected: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-3 rounded-lg border p-4 text-left transition-all",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        selected
          ? "border-primary bg-primary/5 text-foreground shadow-sm"
          : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-accent"
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex-shrink-0 rounded-md p-1.5",
          selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
        )}
      >
        {icon}
      </span>
      <span>
        <span className="block font-semibold leading-tight">{title}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{description}</span>
      </span>
      {selected && (
        <span className="ml-auto mt-0.5 flex-shrink-0" aria-hidden="true">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-primary"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </span>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Step 2: Create First Agent
// ---------------------------------------------------------------------------

type CreateMode = "scratch" | "template" | null;

interface AgentDraft {
  name: string;
  systemPrompt: string;
  selectedTemplateId: string | null;
}

function StepCreateAgent({
  mode,
  draft,
  onModeChange,
  onDraftChange,
  onNext,
  onBack,
}: {
  mode: CreateMode;
  draft: AgentDraft;
  onModeChange: (m: CreateMode) => void;
  onDraftChange: (d: Partial<AgentDraft>) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const canProceed =
    mode === "template"
      ? draft.selectedTemplateId !== null
      : mode === "scratch"
      ? draft.name.trim().length > 0
      : false;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-foreground">
          Create your first agent
        </h2>
        <p className="mt-1 text-muted-foreground">
          Start from scratch or pick a ready-made template.
        </p>
      </div>

      {/* Mode selector */}
      <div
        className="grid grid-cols-2 gap-3"
        role="radiogroup"
        aria-label="Agent creation mode"
      >
        <ModeCard
          id="mode-scratch"
          selected={mode === "scratch"}
          onClick={() => onModeChange("scratch")}
          icon={
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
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
          }
          label="Start from scratch"
        />
        <ModeCard
          id="mode-template"
          selected={mode === "template"}
          onClick={() => onModeChange("template")}
          icon={
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect width="18" height="18" x="3" y="3" rx="2" />
              <path d="M3 9h18" />
              <path d="M9 21V9" />
            </svg>
          }
          label="Use a template"
        />
      </div>

      {/* Template picker */}
      {mode === "template" && (
        <div
          className="space-y-3"
          role="radiogroup"
          aria-label="Choose a template"
        >
          <p className="text-sm font-medium text-foreground">Recommended templates</p>
          {RECOMMENDED_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              role="radio"
              aria-checked={draft.selectedTemplateId === tpl.id}
              onClick={() => onDraftChange({ selectedTemplateId: tpl.id })}
              className={cn(
                "flex w-full items-start gap-3 rounded-lg border p-4 text-left transition-all",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                draft.selectedTemplateId === tpl.id
                  ? "border-primary bg-primary/5"
                  : "border-border bg-card hover:border-primary/50 hover:bg-accent"
              )}
            >
              <span className="mt-0.5 text-2xl" aria-hidden="true">
                {tpl.icon}
              </span>
              <span className="flex-1">
                <span className="block font-semibold text-foreground leading-tight">
                  {tpl.name}
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">
                  {tpl.description}
                </span>
              </span>
              {draft.selectedTemplateId === tpl.id && (
                <span
                  className="ml-auto mt-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary"
                  aria-hidden="true"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="white"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Scratch form */}
      {mode === "scratch" && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="agent-name"
              className="text-sm font-medium text-foreground"
            >
              Agent name
            </label>
            <Input
              id="agent-name"
              placeholder="e.g. Customer Support Bot"
              value={draft.name}
              onChange={(e) => onDraftChange({ name: e.target.value })}
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="system-prompt"
              className="text-sm font-medium text-foreground"
            >
              System prompt{" "}
              <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Textarea
              id="system-prompt"
              placeholder="You are a helpful assistant that..."
              value={draft.systemPrompt}
              onChange={(e) => onDraftChange({ systemPrompt: e.target.value })}
              rows={4}
            />
          </div>
        </div>
      )}

      <div className="flex gap-3 pt-2">
        <Button variant="outline" onClick={onBack} className="flex-1">
          Back
        </Button>
        <Button
          onClick={onNext}
          disabled={!canProceed}
          aria-disabled={!canProceed}
          className="flex-1"
        >
          Create Agent
        </Button>
      </div>
    </div>
  );
}

function ModeCard({
  id,
  selected,
  onClick,
  icon,
  label,
}: {
  id: string;
  selected: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-2 rounded-lg border p-4 text-sm font-medium transition-all",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        selected
          ? "border-primary bg-primary/5 text-foreground shadow-sm"
          : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:bg-accent hover:text-foreground"
      )}
    >
      <span
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-md",
          selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
        )}
      >
        {icon}
      </span>
      {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Step 3: Deploy
// ---------------------------------------------------------------------------

type DeployChannel = "web-widget" | "slack" | "webhook" | null;

function StepDeploy({
  channel,
  onChannelChange,
  onDeploy,
  onSkip,
  onBack,
  deployed,
}: {
  channel: DeployChannel;
  onChannelChange: (c: DeployChannel) => void;
  onDeploy: () => void;
  onSkip: () => void;
  onBack: () => void;
  deployed: boolean;
}) {
  const [copied, setCopied] = React.useState(false);

  const embedCode = `<script src="https://cdn.zenagent.io/widget.js"
  data-agent-id="YOUR_AGENT_ID"
  data-primary-color="#6d28d9">
</script>`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(embedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for browsers that block clipboard
    }
  };

  return (
    <div className="relative flex flex-col gap-6 overflow-hidden">
      {deployed && <Confetti />}

      {deployed ? (
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <div
            className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-3xl dark:bg-green-900"
            aria-label="Success"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-green-600 dark:text-green-300"
              aria-hidden="true"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </div>
          <div>
            <h3 className="text-xl font-bold text-foreground">Your agent is live!</h3>
            <p className="mt-1 text-muted-foreground">
              You can manage it anytime from the Agents page.
            </p>
          </div>
          <Button size="lg" onClick={onSkip} className="mt-2 w-full max-w-xs">
            Go to Agents
          </Button>
        </div>
      ) : (
        <>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              Deploy your agent
            </h2>
            <p className="mt-1 text-muted-foreground">
              Choose how you want users to interact with your agent.
            </p>
          </div>

          {/* Channel selector */}
          <div
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
            role="radiogroup"
            aria-label="Deployment channel"
          >
            <ChannelCard
              id="channel-web-widget"
              selected={channel === "web-widget"}
              onClick={() => onChannelChange("web-widget")}
              icon={
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M2 12h20" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
              }
              label="Web Widget"
            />
            <ChannelCard
              id="channel-slack"
              selected={channel === "slack"}
              onClick={() => onChannelChange("slack")}
              icon={
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect width="3" height="8" x="13" y="2" rx="1.5" />
                  <path d="M19 8.5V10h1.5A1.5 1.5 0 1 0 19 8.5" />
                  <rect width="3" height="8" x="8" y="14" rx="1.5" />
                  <path d="M5 15.5V14H3.5A1.5 1.5 0 1 0 5 15.5" />
                  <rect width="8" height="3" x="14" y="13" rx="1.5" />
                  <path d="M15.5 19H14v1.5a1.5 1.5 0 1 0 1.5-1.5" />
                  <rect width="8" height="3" x="2" y="8" rx="1.5" />
                  <path d="M8.5 5H10V3.5A1.5 1.5 0 1 0 8.5 5" />
                </svg>
              }
              label="Slack"
            />
            <ChannelCard
              id="channel-webhook"
              selected={channel === "webhook"}
              onClick={() => onChannelChange("webhook")}
              icon={
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 16.98h-5.99c-1.1 0-1.95.68-2.48 1.61A4 4 0 0 1 2 17c.01-.68.2-1.35.54-1.94" />
                  <path d="m7 6 4-4 4 4" />
                  <path d="M11 2v14" />
                  <path d="M15 12H9.1c-1.1 0-1.96.68-2.48 1.61A4 4 0 0 1 2 12c0-2.21 1.79-4 4-4h14" />
                  <path d="M18 8a4 4 0 0 1 0 8" />
                </svg>
              }
              label="Webhook"
            />
          </div>

          {/* Web widget code snippet */}
          {channel === "web-widget" && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                Embed code
              </p>
              <div className="relative rounded-lg border border-border bg-muted/50">
                <pre className="overflow-x-auto p-4 text-xs text-foreground">
                  <code>{embedCode}</code>
                </pre>
                <button
                  type="button"
                  onClick={handleCopy}
                  className={cn(
                    "absolute right-2 top-2 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium transition-colors",
                    "hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    copied ? "text-green-600" : "text-muted-foreground"
                  )}
                  aria-label="Copy embed code to clipboard"
                >
                  {copied ? "Copied!" : "Copy"}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Paste this snippet before the closing{" "}
                <code className="rounded bg-muted px-1">&lt;/body&gt;</code> tag
                on your site.
              </p>
            </div>
          )}

          {channel === "slack" && (
            <p className="rounded-lg border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
              Connect your Slack workspace in{" "}
              <strong className="text-foreground">Settings &rarr; Integrations</strong> to
              enable the Slack channel for this agent.
            </p>
          )}

          {channel === "webhook" && (
            <p className="rounded-lg border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
              Your agent webhook URL will be available in the agent settings after
              creation. You can call it from any HTTP-capable service.
            </p>
          )}

          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <Button variant="outline" onClick={onBack} className="sm:flex-1">
              Back
            </Button>
            <Button
              onClick={onDeploy}
              disabled={!channel}
              aria-disabled={!channel}
              className="sm:flex-1"
            >
              Deploy
            </Button>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="text-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Skip for now
          </button>
        </>
      )}
    </div>
  );
}

function ChannelCard({
  id,
  selected,
  onClick,
  icon,
  label,
}: {
  id: string;
  selected: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-2 rounded-lg border p-4 text-sm font-medium transition-all",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        selected
          ? "border-primary bg-primary/5 text-foreground shadow-sm"
          : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:bg-accent hover:text-foreground"
      )}
    >
      <span
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-md",
          selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
        )}
      >
        {icon}
      </span>
      {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Wizard shell
// ---------------------------------------------------------------------------

const TOTAL_STEPS = 3;

export interface OnboardingWizardProps {
  /** Called when the user fully completes or skips the wizard. */
  onComplete?: () => void;
}

export function OnboardingWizard({ onComplete }: OnboardingWizardProps) {
  const router = useRouter();

  // --- wizard state ---
  const [step, setStep] = React.useState(0);
  const [persona, setPersona] = React.useState<Persona>(null);
  const [createMode, setCreateMode] = React.useState<CreateMode>(null);
  const [agentDraft, setAgentDraft] = React.useState<AgentDraft>({
    name: "",
    systemPrompt: "",
    selectedTemplateId: null,
  });
  const [deployChannel, setDeployChannel] = React.useState<DeployChannel>(null);
  const [deployed, setDeployed] = React.useState(false);

  // --- handlers ---
  const handleComplete = React.useCallback(() => {
    saveOnboardingState({ completed: true, completedAt: new Date().toISOString() });
    if (onComplete) {
      onComplete();
    } else {
      router.push(persona === "developer" ? "/settings/api-keys" : "/agents");
    }
  }, [onComplete, persona, router]);

  const handleDeploy = () => {
    setDeployed(true);
    saveOnboardingState({ completed: true, completedAt: new Date().toISOString() });
    // Auto-navigate after a short celebration pause
    setTimeout(handleComplete, 3500);
  };

  return (
    <Card className="mx-auto w-full max-w-lg shadow-xl">
      <CardHeader className="space-y-4 pb-2">
        {/* Step indicator */}
        <div className="flex items-center justify-between">
          <StepIndicator total={TOTAL_STEPS} current={step} />
          <span
            className="text-xs text-muted-foreground"
            aria-live="polite"
            aria-atomic="true"
          >
            Step {step + 1} of {TOTAL_STEPS}
          </span>
        </div>
      </CardHeader>

      <CardContent className="pb-8 pt-4">
        {step === 0 && (
          <StepWelcome
            persona={persona}
            onPersonaChange={setPersona}
            onNext={() => setStep(1)}
          />
        )}

        {step === 1 && (
          <StepCreateAgent
            mode={createMode}
            draft={agentDraft}
            onModeChange={setCreateMode}
            onDraftChange={(patch) => setAgentDraft((d) => ({ ...d, ...patch }))}
            onNext={() => setStep(2)}
            onBack={() => setStep(0)}
          />
        )}

        {step === 2 && (
          <StepDeploy
            channel={deployChannel}
            onChannelChange={setDeployChannel}
            onDeploy={handleDeploy}
            onSkip={handleComplete}
            onBack={() => setStep(1)}
            deployed={deployed}
          />
        )}
      </CardContent>
    </Card>
  );
}
