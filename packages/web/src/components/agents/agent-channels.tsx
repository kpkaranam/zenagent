"use client";

import { useState } from "react";
import type { ChannelConfig } from "@zenagent/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface AgentChannelsProps {
  channels?: ChannelConfig;
  onSave: (channels: ChannelConfig) => void;
  isSaving?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function AgentChannels({ channels = {}, onSave, isSaving = false }: AgentChannelsProps) {
  const [webEnabled, setWebEnabled] = useState(channels.web?.enabled ?? false);
  const [primaryColor, setPrimaryColor] = useState(
    channels.web?.theme?.primaryColor ?? "#6366f1"
  );
  const [greeting, setGreeting] = useState(channels.web?.greeting ?? "");
  const [slackEnabled, setSlackEnabled] = useState(channels.slack?.enabled ?? false);

  function handleSave() {
    const updated: ChannelConfig = {
      web: {
        enabled: webEnabled,
        greeting: greeting.trim() || undefined,
        theme: webEnabled
          ? {
              primaryColor,
              backgroundColor: "#ffffff",
              textColor: "#111827",
              position: "bottom-right",
            }
          : undefined,
      },
      slack: {
        enabled: slackEnabled,
      },
    };
    onSave(updated);
  }

  return (
    <div className="space-y-4">
      {/* Web widget */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect width="20" height="14" x="2" y="3" rx="2" />
                <path d="M8 21h8" />
                <path d="M12 17v4" />
              </svg>
              <CardTitle className="text-base">Web widget</CardTitle>
            </div>
            <div className="flex items-center gap-2">
              <Badge
                className={
                  webEnabled
                    ? "border-transparent bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
                    : "border-transparent bg-muted text-muted-foreground"
                }
              >
                {webEnabled ? "Enabled" : "Disabled"}
              </Badge>
              <button
                type="button"
                role="switch"
                aria-checked={webEnabled}
                aria-label="Toggle web widget"
                onClick={() => setWebEnabled(!webEnabled)}
                className={[
                  "relative inline-flex h-5 w-9 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  webEnabled ? "bg-primary" : "bg-muted",
                ].join(" ")}
              >
                <span
                  className={[
                    "inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform",
                    webEnabled ? "translate-x-4" : "translate-x-0.5",
                  ].join(" ")}
                />
              </button>
            </div>
          </div>
        </CardHeader>
        {webEnabled && (
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="widget-greeting" className="block text-sm font-medium text-foreground">
                Greeting message
              </label>
              <Input
                id="widget-greeting"
                value={greeting}
                onChange={(e) => setGreeting(e.target.value)}
                placeholder="Hi! How can I help you today?"
                maxLength={200}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="widget-color" className="block text-sm font-medium text-foreground">
                Primary color
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="widget-color"
                  type="color"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="h-9 w-14 cursor-pointer rounded-md border border-input bg-background p-1"
                  aria-label="Pick widget primary color"
                />
                <span className="font-mono text-sm text-muted-foreground">{primaryColor}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Used for the widget launcher button and header.
              </p>
            </div>
            <div className="rounded-md border border-dashed border-border bg-muted/30 p-4 text-sm text-muted-foreground">
              Embed code will appear here once the agent is deployed.
            </div>
          </CardContent>
        )}
      </Card>

      {/* Slack */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="13" y="2" width="3" height="8" rx="1.5" />
                <path d="M19 8.5V10h1.5A1.5 1.5 0 1 0 19 8.5" />
                <rect x="8" y="14" width="3" height="8" rx="1.5" />
                <path d="M5 15.5V14H3.5A1.5 1.5 0 1 0 5 15.5" />
                <rect x="14" y="13" width="8" height="3" rx="1.5" />
                <path d="M15.5 19H14v1.5a1.5 1.5 0 1 0 1.5-1.5" />
                <rect x="2" y="8" width="8" height="3" rx="1.5" />
                <path d="M8.5 5H10V3.5A1.5 1.5 0 1 0 8.5 5" />
              </svg>
              <CardTitle className="text-base">Slack</CardTitle>
            </div>
            <div className="flex items-center gap-2">
              <Badge
                className={
                  slackEnabled
                    ? "border-transparent bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
                    : "border-transparent bg-muted text-muted-foreground"
                }
              >
                {slackEnabled ? "Connected" : "Not connected"}
              </Badge>
              <button
                type="button"
                role="switch"
                aria-checked={slackEnabled}
                aria-label="Toggle Slack integration"
                onClick={() => setSlackEnabled(!slackEnabled)}
                className={[
                  "relative inline-flex h-5 w-9 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  slackEnabled ? "bg-primary" : "bg-muted",
                ].join(" ")}
              >
                <span
                  className={[
                    "inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform",
                    slackEnabled ? "translate-x-4" : "translate-x-0.5",
                  ].join(" ")}
                />
              </button>
            </div>
          </div>
        </CardHeader>
        {slackEnabled && (
          <CardContent>
            <div className="rounded-md border border-dashed border-border bg-muted/30 p-4 text-sm text-muted-foreground">
              Slack OAuth integration coming in Sprint 3. Configure your bot token and signing secret
              once the Slack app is connected.
            </div>
          </CardContent>
        )}
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={isSaving}>
          {isSaving ? "Saving..." : "Save channel settings"}
        </Button>
      </div>
    </div>
  );
}
