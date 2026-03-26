"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type SlackConnectionStatus = "disconnected" | "connected" | "error";

interface SlackWorkspace {
  workspaceName: string;
  botName: string;
  connectedChannels: string[];
}

export interface SlackConfigPanelProps {
  agentId: string;
  /** Initial connection status — "disconnected" in builder context */
  initialStatus?: SlackConnectionStatus;
}

type ThreadBehavior = "in-thread" | "in-channel";
type ResponseFormat = "text" | "rich-blocks" | "auto";

interface SlackSettings {
  listenChannels: string[];
  threadBehavior: ThreadBehavior;
  responseFormat: ResponseFormat;
  maxResponseLength: number;
  slashCommandName: string;
  slashCommandDescription: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MOCK_WORKSPACE: SlackWorkspace = {
  workspaceName: "Acme Corp",
  botName: "zenagent-bot",
  connectedChannels: ["#support", "#general", "#sales"],
};

const DEFAULT_SETTINGS: SlackSettings = {
  listenChannels: ["#support"],
  threadBehavior: "in-thread",
  responseFormat: "auto",
  maxResponseLength: 4000,
  slashCommandName: "/agent",
  slashCommandDescription: "Ask the AI agent a question",
};

const AVAILABLE_CHANNELS = ["#general", "#support", "#sales", "#engineering", "#product", "#random"];

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: SlackConnectionStatus }) {
  const styles: Record<SlackConnectionStatus, string> = {
    connected: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 border-transparent",
    disconnected: "bg-muted text-muted-foreground border-transparent",
    error: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200 border-transparent",
  };
  const dot: Record<SlackConnectionStatus, string> = {
    connected: "bg-green-500",
    disconnected: "bg-muted-foreground/50",
    error: "bg-red-500",
  };
  const label: Record<SlackConnectionStatus, string> = {
    connected: "Connected",
    disconnected: "Disconnected",
    error: "Error",
  };

  return (
    <Badge className={styles[status]} aria-label={`Slack status: ${label[status]}`}>
      <span className={cn("mr-1.5 h-1.5 w-1.5 rounded-full", dot[status])} aria-hidden="true" />
      {label[status]}
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// Channel multi-select
// ---------------------------------------------------------------------------

function ChannelSelector({
  selected,
  available,
  onChange,
}: {
  selected: string[];
  available: string[];
  onChange: (channels: string[]) => void;
}) {
  function toggle(ch: string) {
    onChange(
      selected.includes(ch) ? selected.filter((c) => c !== ch) : [...selected, ch]
    );
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-foreground">Listen in channels</legend>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Select Slack channels to listen in">
        {available.map((ch) => {
          const checked = selected.includes(ch);
          return (
            <button
              key={ch}
              type="button"
              role="checkbox"
              aria-checked={checked}
              onClick={() => toggle(ch)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                checked
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:border-muted-foreground/50 hover:text-foreground"
              )}
            >
              {ch}
            </button>
          );
        })}
      </div>
      {selected.length === 0 && (
        <p className="text-xs text-amber-600 dark:text-amber-400" role="alert">
          Select at least one channel for the bot to listen in.
        </p>
      )}
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Radio group
// ---------------------------------------------------------------------------

function RadioGroup<T extends string>({
  id,
  label,
  options,
  value,
  onChange,
}: {
  id: string;
  label: string;
  options: { value: T; label: string; description?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-foreground">{label}</legend>
      <div className="space-y-1.5" role="radiogroup" aria-label={label}>
        {options.map((opt) => (
          <label
            key={opt.value}
            className={cn(
              "flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors",
              value === opt.value ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"
            )}
          >
            <input
              type="radio"
              name={id}
              value={opt.value}
              checked={value === opt.value}
              onChange={() => onChange(opt.value)}
              className="mt-0.5 accent-primary"
              aria-describedby={opt.description ? `${id}-${opt.value}-desc` : undefined}
            />
            <div>
              <span className="block text-sm font-medium text-foreground">{opt.label}</span>
              {opt.description && (
                <span id={`${id}-${opt.value}-desc`} className="block text-xs text-muted-foreground">
                  {opt.description}
                </span>
              )}
            </div>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Select dropdown (native)
// ---------------------------------------------------------------------------

function SelectField<T extends string>({
  id,
  label,
  options,
  value,
  onChange,
  description,
}: {
  id: string;
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  description?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        aria-describedby={description ? `${id}-desc` : undefined}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {description && (
        <p id={`${id}-desc`} className="text-xs text-muted-foreground">
          {description}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Disconnect confirmation
// ---------------------------------------------------------------------------

function DisconnectConfirm({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 space-y-3"
      role="alertdialog"
      aria-label="Confirm Slack disconnect"
    >
      <div>
        <p className="text-sm font-medium text-foreground">Disconnect Slack workspace?</p>
        <p className="mt-1 text-xs text-muted-foreground">
          This will remove the Slack integration from this agent. The bot will stop responding in
          connected channels. You can reconnect at any time.
        </p>
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" variant="destructive" size="sm" onClick={onConfirm}>
          Disconnect
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function SlackConfigPanel({ agentId, initialStatus = "disconnected" }: SlackConfigPanelProps) {
  const [status, setStatus] = useState<SlackConnectionStatus>(initialStatus);
  const [workspace, setWorkspace] = useState<SlackWorkspace | null>(
    initialStatus === "connected" ? MOCK_WORKSPACE : null
  );
  const [settings, setSettings] = useState<SlackSettings>(DEFAULT_SETTINGS);
  const [showDisconnectConfirm, setShowDisconnectConfirm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saved" | "error">("idle");

  function patchSettings(patch: Partial<SlackSettings>) {
    setSettings((prev) => ({ ...prev, ...patch }));
    setSaveStatus("idle");
  }

  // Simulate OAuth connect flow
  function handleConnect() {
    // In production: redirect to /v1/channels/slack/install?agentId={agentId}
    // For mock: immediately simulate connection success
    window.open(
      `/v1/channels/slack/install?agentId=${agentId}`,
      "slack-oauth",
      "width=600,height=700,left=200,top=100"
    );
    // Simulate success after 2s (mock)
    setTimeout(() => {
      setStatus("connected");
      setWorkspace(MOCK_WORKSPACE);
    }, 2000);
  }

  function handleDisconnect() {
    setStatus("disconnected");
    setWorkspace(null);
    setShowDisconnectConfirm(false);
    setSettings(DEFAULT_SETTINGS);
    setSaveStatus("idle");
  }

  function handleSave() {
    setIsSaving(true);
    setTimeout(() => {
      setIsSaving(false);
      setSaveStatus("saved");
      setTimeout(() => setSaveStatus("idle"), 2500);
    }, 800);
  }

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          {/* Slack logo (inline SVG) */}
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted-foreground" aria-hidden="true">
            <rect x="13" y="2" width="3" height="8" rx="1.5" />
            <path d="M19 8.5V10h1.5A1.5 1.5 0 1 0 19 8.5" />
            <rect x="8" y="14" width="3" height="8" rx="1.5" />
            <path d="M5 15.5V14H3.5A1.5 1.5 0 1 0 5 15.5" />
            <rect x="14" y="13" width="8" height="3" rx="1.5" />
            <path d="M15.5 19H14v1.5a1.5 1.5 0 1 0 1.5-1.5" />
            <rect x="2" y="8" width="8" height="3" rx="1.5" />
            <path d="M8.5 5H10V3.5A1.5 1.5 0 1 0 8.5 5" />
          </svg>
          <h3 className="text-base font-semibold text-foreground">Slack</h3>
        </div>
        <StatusBadge status={status} />
      </div>

      {/* Disconnected state */}
      {status === "disconnected" && (
        <div className="rounded-lg border border-dashed border-border bg-muted/20 p-6 text-center space-y-3">
          <p className="text-sm text-muted-foreground">
            Connect this agent to a Slack workspace to let users interact with it directly in channels.
          </p>
          <Button type="button" onClick={handleConnect} className="gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
            Connect Slack
          </Button>
          <p className="text-xs text-muted-foreground">
            You will be redirected to Slack to authorize the app.
          </p>
        </div>
      )}

      {/* Error state */}
      {status === "error" && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 space-y-3">
          <p className="text-sm font-medium text-destructive">Connection error</p>
          <p className="text-xs text-muted-foreground">
            The Slack integration encountered an error. Please reconnect to restore functionality.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={handleConnect}>
            Reconnect Slack
          </Button>
        </div>
      )}

      {/* Connected state */}
      {status === "connected" && workspace && (
        <div className="space-y-5">
          {/* Workspace info */}
          <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-foreground">{workspace.workspaceName}</p>
                <p className="text-xs text-muted-foreground">
                  Bot: <code className="font-mono">@{workspace.botName}</code>
                </p>
              </div>
              {!showDisconnectConfirm && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => setShowDisconnectConfirm(true)}
                  aria-label="Disconnect Slack workspace"
                >
                  Disconnect
                </Button>
              )}
            </div>

            {/* Connected channels chips */}
            <div className="flex flex-wrap gap-1.5" aria-label="Workspace channels">
              {workspace.connectedChannels.map((ch) => (
                <span
                  key={ch}
                  className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground"
                >
                  {ch}
                </span>
              ))}
            </div>
          </div>

          {/* Disconnect confirm */}
          {showDisconnectConfirm && (
            <DisconnectConfirm
              onConfirm={handleDisconnect}
              onCancel={() => setShowDisconnectConfirm(false)}
            />
          )}

          {/* Channel selector */}
          <ChannelSelector
            selected={settings.listenChannels}
            available={workspace.connectedChannels.length > 0 ? workspace.connectedChannels : AVAILABLE_CHANNELS}
            onChange={(listenChannels) => patchSettings({ listenChannels })}
          />

          <hr className="border-border" />

          {/* Thread behavior */}
          <RadioGroup
            id="thread-behavior"
            label="Thread behavior"
            value={settings.threadBehavior}
            onChange={(v) => patchSettings({ threadBehavior: v })}
            options={[
              {
                value: "in-thread",
                label: "Reply in thread",
                description: "Keeps conversations organized and avoids noise in the main channel.",
              },
              {
                value: "in-channel",
                label: "Reply in channel",
                description: "Bot replies directly in the channel where the message was sent.",
              },
            ]}
          />

          <hr className="border-border" />

          {/* Slack-specific settings */}
          <div className="space-y-4">
            <h4 className="text-sm font-semibold text-foreground">Slack-specific settings</h4>

            <SelectField
              id="response-format"
              label="Response format"
              value={settings.responseFormat}
              onChange={(v) => patchSettings({ responseFormat: v })}
              options={[
                { value: "auto", label: "Auto (recommended)" },
                { value: "text", label: "Text only" },
                { value: "rich-blocks", label: "Rich blocks" },
              ]}
              description="Auto detects the best format for each response. Rich blocks enable buttons and structured layouts."
            />

            <div className="space-y-1.5">
              <label htmlFor="max-response-length" className="block text-sm font-medium text-foreground">
                Max response length
              </label>
              <div className="flex items-center gap-3">
                <Input
                  id="max-response-length"
                  type="number"
                  min={100}
                  max={40000}
                  value={settings.maxResponseLength}
                  onChange={(e) => {
                    const v = Math.max(100, Math.min(40000, parseInt(e.target.value, 10) || 4000));
                    patchSettings({ maxResponseLength: v });
                  }}
                  className="w-32"
                  aria-describedby="max-response-length-desc"
                />
                <span className="text-sm text-muted-foreground">characters</span>
              </div>
              <p id="max-response-length-desc" className="text-xs text-muted-foreground">
                Slack has a 40,000 character limit per message. Responses exceeding the limit will be
                truncated.
              </p>
            </div>
          </div>

          <hr className="border-border" />

          {/* Slash command */}
          <div className="space-y-4">
            <h4 className="text-sm font-semibold text-foreground">Slash command</h4>

            <div className="space-y-1.5">
              <label htmlFor="slash-command-name" className="block text-sm font-medium text-foreground">
                Command name
              </label>
              <div className="flex items-center gap-2">
                <Input
                  id="slash-command-name"
                  value={settings.slashCommandName}
                  onChange={(e) => {
                    let val = e.target.value;
                    if (!val.startsWith("/")) val = `/${val}`;
                    patchSettings({ slashCommandName: val });
                  }}
                  placeholder="/agent"
                  className="w-40 font-mono"
                  aria-describedby="slash-command-name-desc"
                />
              </div>
              <p id="slash-command-name-desc" className="text-xs text-muted-foreground">
                Users type this command in Slack to invoke the agent directly.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="slash-command-description" className="block text-sm font-medium text-foreground">
                Command description
              </label>
              <Input
                id="slash-command-description"
                value={settings.slashCommandDescription}
                onChange={(e) => patchSettings({ slashCommandDescription: e.target.value })}
                placeholder="Ask the AI agent a question"
                maxLength={150}
                aria-describedby="slash-command-description-desc"
              />
              <p id="slash-command-description-desc" className="text-xs text-muted-foreground">
                Shown in the Slack slash command autocomplete list.
              </p>
            </div>
          </div>

          {/* Save footer */}
          <div className="flex items-center justify-end gap-3 pt-2">
            {saveStatus === "saved" && (
              <span className="flex items-center gap-1 text-xs text-green-600 dark:text-green-400" role="status">
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m9 11 3 3L22 4" />
                </svg>
                Settings saved
              </span>
            )}
            {saveStatus === "error" && (
              <span className="text-xs text-destructive" role="alert">Failed to save. Please try again.</span>
            )}
            <Button type="button" onClick={handleSave} disabled={isSaving} size="sm">
              {isSaving ? "Saving..." : "Save Slack settings"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
