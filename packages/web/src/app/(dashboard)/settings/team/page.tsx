import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Team Members — ZenAgent Settings",
  description: "Invite and manage your workspace team members.",
};

/**
 * Team Management settings page.
 *
 * Allows workspace admins to invite members, assign roles (Admin, Member,
 * Viewer), and remove members. Will integrate with Clerk Organizations
 * in TASK-010.
 */
export default function TeamSettingsPage() {
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Team Members</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage who has access to your workspace.
          </p>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <line x1="19" x2="19" y1="8" y2="14" />
            <line x1="22" x2="16" y1="11" y2="11" />
          </svg>
          Invite Member
        </button>
      </div>

      {/* Members list placeholder */}
      <div className="rounded-lg border border-border bg-card">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-sm font-semibold text-foreground">Members</h2>
        </div>
        <div
          className="flex min-h-40 items-center justify-center p-8 text-sm text-muted-foreground"
          role="status"
        >
          Team member list will appear here once Clerk Organizations is integrated (TASK-010).
        </div>
      </div>
    </div>
  );
}
