import type { Metadata } from "next";
import { OnboardingPage } from "@/components/onboarding/onboarding-page";

export const metadata: Metadata = {
  title: "Get started — ZenAgent",
  description: "Set up your first AI agent in minutes.",
};

/**
 * /onboarding route
 *
 * Renders the full-page onboarding wizard. Users with 0 agents are
 * redirected here from the dashboard; they can also reach it via the
 * "Complete your setup" banner on the agents page.
 */
export default function OnboardingRoute() {
  return <OnboardingPage />;
}
