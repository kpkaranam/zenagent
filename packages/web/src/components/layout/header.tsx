"use client";

interface HeaderProps {
  workspaceName?: string;
}

/**
 * Top header bar shown in the dashboard layout.
 *
 * TASK-010 will add:
 * - Clerk <OrganizationSwitcher /> for workspace switching
 * - Clerk <UserButton /> for the user avatar/menu
 * - Clerk <useOrganization /> hook to display the active workspace name
 */
export function Header({ workspaceName = "My Workspace" }: HeaderProps) {
  return (
    <header
      className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-background px-6"
      role="banner"
    >
      {/* Workspace name */}
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium text-foreground">{workspaceName}</span>
      </div>

      {/* Right side actions */}
      <div className="flex items-center gap-3">
        {/* Notification bell placeholder */}
        <button
          type="button"
          className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Notifications"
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
            aria-hidden="true"
          >
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </svg>
        </button>

        {/*
          TASK-010: Replace this div with Clerk UserButton:
            import { UserButton } from "@clerk/nextjs";
            <UserButton afterSignOutUrl="/sign-in" />
        */}
        <div
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
          role="button"
          tabIndex={0}
          aria-label="User menu"
        >
          U
        </div>
      </div>
    </header>
  );
}
