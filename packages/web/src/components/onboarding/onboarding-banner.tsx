"use client";

/**
 * OnboardingBanner — dismissible "Complete your setup" banner.
 *
 * Shown at the top of the agents page when:
 *   1. The workspace has 0 agents (passed as a prop), AND
 *   2. The user has not already dismissed the banner (tracked in localStorage)
 *
 * Usage:
 * ```tsx
 * <OnboardingBanner agentCount={agents.length} />
 * ```
 */

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getOnboardingState, saveOnboardingState } from "./onboarding-wizard";
import { cn } from "@/lib/utils";

interface OnboardingBannerProps {
  /** Number of agents in the current workspace. Banner hides when > 0. */
  agentCount: number;
  className?: string;
}

export function OnboardingBanner({ agentCount, className }: OnboardingBannerProps) {
  // Track visibility in state so the dismiss animation works without a full
  // re-render / navigation.
  const [visible, setVisible] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);

  React.useEffect(() => {
    const state = getOnboardingState();
    // Show banner only if onboarding incomplete + banner not yet dismissed
    if (!state.completed && !state.bannerDismissed && agentCount === 0) {
      setVisible(true);
    }
  }, [agentCount]);

  const handleDismiss = () => {
    setDismissed(true);
    saveOnboardingState({ bannerDismissed: true });
    // Wait for the fade-out animation before removing from DOM
    setTimeout(() => setVisible(false), 300);
  };

  if (!visible) return null;

  return (
    <div
      role="banner"
      aria-label="Onboarding setup banner"
      className={cn(
        "relative flex items-start gap-4 rounded-lg border border-primary/30 bg-primary/5 p-4 transition-opacity duration-300",
        dismissed ? "opacity-0" : "opacity-100",
        className
      )}
    >
      {/* Icon */}
      <div
        className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground"
        aria-hidden="true"
      >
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
        >
          <path d="M12 8V4H8" />
          <rect width="16" height="12" x="4" y="8" rx="2" />
          <path d="M2 14h2" />
          <path d="M20 14h2" />
          <path d="M15 13v2" />
          <path d="M9 13v2" />
        </svg>
      </div>

      {/* Text + CTA */}
      <div className="flex-1">
        <p className="font-semibold text-foreground">Complete your setup</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Follow our quick 3-step guide to create and deploy your first AI agent.
        </p>
        <Button asChild size="sm" className="mt-3">
          <Link href="/onboarding">Get started</Link>
        </Button>
      </div>

      {/* Dismiss button */}
      <button
        type="button"
        aria-label="Dismiss setup banner"
        onClick={handleDismiss}
        className={cn(
          "absolute right-3 top-3 rounded-md p-1 text-muted-foreground transition-colors",
          "hover:bg-accent hover:text-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        )}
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
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      </button>
    </div>
  );
}
