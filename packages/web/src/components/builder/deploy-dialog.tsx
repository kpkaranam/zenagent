"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DeployConfig {
  agentName: string;
  llmProvider: string;
  llmModel: string;
  toolCount: number;
  enabledChannels: string[];
  hasKnowledgeBase: boolean;
}

export interface DeployDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: DeployConfig;
  agentId: string;
}

type DeployStep = "validating" | "versioning" | "deploying" | "done";
type DeployState = "idle" | "in-progress" | "success" | "error";

const DEPLOY_STEPS: { id: DeployStep; label: string }[] = [
  { id: "validating", label: "Validating configuration..." },
  { id: "versioning", label: "Creating new version..." },
  { id: "deploying", label: "Deploying agent..." },
  { id: "done", label: "Done!" },
];

const STEP_DURATIONS: Record<DeployStep, number> = {
  validating: 900,
  versioning: 1100,
  deploying: 1400,
  done: 0,
};

// ---------------------------------------------------------------------------
// Helper: provider label
// ---------------------------------------------------------------------------

function getProviderLabel(provider: string): string {
  const labels: Record<string, string> = {
    openai: "OpenAI",
    anthropic: "Anthropic",
    google: "Google",
  };
  return labels[provider] ?? provider;
}

// ---------------------------------------------------------------------------
// Summary row
// ---------------------------------------------------------------------------

function SummaryRow({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={cn("text-sm font-medium", highlight ? "text-primary" : "text-foreground")}>{value}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Deploy progress
// ---------------------------------------------------------------------------

function DeployProgress({
  currentStep,
  state,
}: {
  currentStep: DeployStep | null;
  state: DeployState;
}) {
  const currentIdx = currentStep ? DEPLOY_STEPS.findIndex((s) => s.id === currentStep) : -1;

  return (
    <div className="space-y-3 py-2" role="status" aria-label="Deploy progress">
      {DEPLOY_STEPS.map((step, idx) => {
        const isComplete = state === "success" || (currentStep !== null && idx < currentIdx);
        const isActive = step.id === currentStep && state === "in-progress";

        return (
          <div key={step.id} className="flex items-center gap-3">
            {/* Step indicator */}
            <div
              className={cn(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-300",
                isComplete
                  ? "border-green-500 bg-green-500 text-white"
                  : isActive
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-muted-foreground/30 bg-transparent text-transparent"
              )}
              aria-hidden="true"
            >
              {isActive ? (
                <svg className="h-3 w-3 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : isComplete ? (
                <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m9 11 3 3L22 4" />
                </svg>
              ) : null}
            </div>

            {/* Step label */}
            <span
              className={cn(
                "text-sm transition-colors",
                isComplete ? "text-foreground" : isActive ? "font-medium text-foreground" : "text-muted-foreground"
              )}
            >
              {step.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function DeployDialog({ open, onOpenChange, config, agentId }: DeployDialogProps) {
  const [commitMessage, setCommitMessage] = useState("");
  const [deployState, setDeployState] = useState<DeployState>("idle");
  const [currentStep, setCurrentStep] = useState<DeployStep | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function resetDialog() {
    setDeployState("idle");
    setCurrentStep(null);
    setErrorMessage(null);
    setCommitMessage("");
  }

  function handleClose() {
    if (deployState === "in-progress") return; // prevent close during deploy
    resetDialog();
    onOpenChange(false);
  }

  async function runDeploySteps() {
    const steps: DeployStep[] = ["validating", "versioning", "deploying", "done"];

    for (const step of steps) {
      setCurrentStep(step);
      const duration = STEP_DURATIONS[step];
      if (duration > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, duration));
      }
    }
  }

  async function handleDeploy() {
    setDeployState("in-progress");
    setErrorMessage(null);

    try {
      await runDeploySteps();
      setDeployState("success");
    } catch {
      setDeployState("error");
      setErrorMessage("Deployment failed. Please check your configuration and try again.");
      setCurrentStep(null);
    }
  }

  function handleRetry() {
    setDeployState("idle");
    setCurrentStep(null);
    setErrorMessage(null);
  }

  const agentUrl = `https://app.zenagent.io/agents/${agentId}`;
  const isDeploying = deployState === "in-progress";
  const isSuccess = deployState === "success";
  const isError = deployState === "error";

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[480px]" aria-describedby="deploy-dialog-description">
        <DialogHeader>
          <DialogTitle>
            {isSuccess ? "Deployed successfully!" : isError ? "Deployment failed" : "Deploy Agent"}
          </DialogTitle>
          <DialogDescription id="deploy-dialog-description">
            {isSuccess
              ? "Your agent is live and ready to handle requests."
              : isError
              ? "An error occurred during deployment."
              : "Review the configuration before deploying."}
          </DialogDescription>
        </DialogHeader>

        {/* ---- Idle / pre-deploy summary ---- */}
        {deployState === "idle" && (
          <div className="space-y-4">
            {/* Summary */}
            <div className="rounded-lg border border-border bg-muted/30 px-4 py-2 divide-y divide-border">
              <SummaryRow label="Agent" value={config.agentName} highlight />
              <SummaryRow
                label="Model"
                value={`${getProviderLabel(config.llmProvider)} / ${config.llmModel}`}
              />
              <SummaryRow
                label="Tools"
                value={config.toolCount === 0 ? "None configured" : `${config.toolCount} tool${config.toolCount !== 1 ? "s" : ""}`}
              />
              <SummaryRow
                label="Channels"
                value={config.enabledChannels.length === 0 ? "None enabled" : config.enabledChannels.join(", ")}
              />
              <SummaryRow
                label="Knowledge Base"
                value={config.hasKnowledgeBase ? "Attached" : "Not attached"}
              />
            </div>

            {/* Commit message */}
            <div className="space-y-1.5">
              <label htmlFor="deploy-commit-msg" className="block text-sm font-medium text-foreground">
                Commit message
                <span className="ml-1 text-xs font-normal text-muted-foreground">(optional)</span>
              </label>
              <Input
                id="deploy-commit-msg"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder="e.g. Update system prompt for better tone"
                maxLength={200}
              />
            </div>
          </div>
        )}

        {/* ---- In progress ---- */}
        {(deployState === "in-progress" || (isSuccess && currentStep)) && (
          <DeployProgress currentStep={currentStep} state={deployState} />
        )}

        {/* ---- Success ---- */}
        {isSuccess && (
          <div className="space-y-4">
            <DeployProgress currentStep="done" state="success" />
            <div className="rounded-lg border border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950 p-3">
              <p className="text-sm font-medium text-green-800 dark:text-green-200">Agent is live</p>
              <a
                href={agentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 block truncate text-xs text-green-700 dark:text-green-300 underline underline-offset-2 hover:no-underline"
                aria-label="View deployed agent (opens in new tab)"
              >
                {agentUrl}
              </a>
            </div>
          </div>
        )}

        {/* ---- Error ---- */}
        {isError && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
            <p className="text-sm font-medium text-destructive">
              {errorMessage ?? "An unexpected error occurred."}
            </p>
          </div>
        )}

        {/* Footer */}
        <DialogFooter className="gap-2">
          {deployState === "idle" && (
            <>
              <Button type="button" variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button type="button" onClick={handleDeploy}>
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-1.5" aria-hidden="true">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                  <path d="m9 11 3 3L22 4" />
                </svg>
                Deploy
              </Button>
            </>
          )}

          {isDeploying && (
            <Button type="button" variant="outline" disabled>
              Deploying...
            </Button>
          )}

          {isSuccess && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => { resetDialog(); onOpenChange(false); }}
              >
                Close
              </Button>
              <Button
                type="button"
                asChild
              >
                <a href={agentUrl} target="_blank" rel="noopener noreferrer">
                  View Agent
                </a>
              </Button>
            </>
          )}

          {isError && (
            <>
              <Button type="button" variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button type="button" variant="destructive" onClick={handleRetry}>
                Retry
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
