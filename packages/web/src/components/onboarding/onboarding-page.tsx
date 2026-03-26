"use client";

/**
 * OnboardingPage — full-page wrapper rendered by /onboarding route.
 *
 * Centers the OnboardingWizard vertically and horizontally on the page.
 * Redirects to /agents once the wizard is complete.
 */

import { useRouter } from "next/navigation";
import { OnboardingWizard } from "./onboarding-wizard";

export function OnboardingPage() {
  const router = useRouter();

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center p-4">
      <OnboardingWizard onComplete={() => router.push("/agents")} />
    </div>
  );
}
