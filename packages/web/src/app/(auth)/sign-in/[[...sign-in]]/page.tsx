/**
 * Sign-in page.
 *
 * In TASK-010 this will be replaced with the Clerk <SignIn /> component:
 *
 *   import { SignIn } from "@clerk/nextjs";
 *   export default function SignInPage() {
 *     return (
 *       <main className="flex min-h-screen items-center justify-center">
 *         <SignIn />
 *       </main>
 *     );
 *   }
 *
 * The [[...sign-in]] catch-all route is required by Clerk for OAuth callback
 * handling (e.g. /sign-in/sso-callback).
 */
export default function SignInPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-8 shadow-sm">
        <h1 className="mb-2 text-2xl font-bold text-foreground">Sign in to ZenAgent</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          Authentication powered by Clerk — coming in TASK-010.
        </p>
        <div
          className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground"
          role="status"
          aria-label="Sign-in form placeholder"
        >
          Sign-in form placeholder
        </div>
      </div>
    </main>
  );
}
