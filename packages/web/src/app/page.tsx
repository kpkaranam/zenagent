import { redirect } from "next/navigation";

/**
 * Root landing page.
 *
 * Authentication check will be performed by Clerk middleware once TASK-010
 * is complete. For now this redirects directly to /agents so the dashboard
 * is accessible during development.
 *
 * When Clerk is integrated, replace this redirect with:
 *   - auth() from @clerk/nextjs/server to detect the session
 *   - redirect to /agents if authenticated
 *   - render the public marketing landing page if unauthenticated
 */
export default function HomePage() {
  // TODO (TASK-010): Implement real auth check via Clerk before redirecting.
  // If !userId then render the landing page; otherwise redirect to dashboard.
  redirect("/agents");
}
