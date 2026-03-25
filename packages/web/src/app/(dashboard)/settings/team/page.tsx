"use client";

import { useState } from "react";
import type { MemberRole } from "@zenagent/shared";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MOCK_MEMBERS, CURRENT_USER_ID, type MockMember } from "@/lib/mock-data";

// ---------------------------------------------------------------------------
// Role helpers
// ---------------------------------------------------------------------------

const ROLE_CLASS: Record<MemberRole, string> = {
  owner:
    "border-transparent bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
  editor: "border-transparent bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  viewer: "border-transparent bg-muted text-muted-foreground",
};

const ROLES: { value: MemberRole; label: string }[] = [
  { value: "owner", label: "Owner" },
  { value: "editor", label: "Editor" },
  { value: "viewer", label: "Viewer" },
];

// ---------------------------------------------------------------------------
// Initials helper
// ---------------------------------------------------------------------------

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

// ---------------------------------------------------------------------------
// Remove member dialog
// ---------------------------------------------------------------------------

function RemoveMemberDialog({
  member,
  onConfirm,
}: {
  member: MockMember;
  onConfirm: (memberId: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          aria-label={`Remove ${member.user.name}`}
        >
          Remove
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {member.user.name}?</DialogTitle>
          <DialogDescription>
            {member.user.name} will lose access to this workspace immediately. This action cannot
            be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm(member.id);
              setOpen(false);
            }}
          >
            Remove member
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Invite member dialog
// ---------------------------------------------------------------------------

function InviteMemberDialog({ onInvite }: { onInvite: (email: string, role: MemberRole) => void }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("editor");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    onInvite(email.trim(), role);
    setEmail("");
    setRole("editor");
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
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
          Invite member
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite team member</DialogTitle>
          <DialogDescription>
            Send an invitation email to a new workspace member.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="invite-email" className="block text-sm font-medium text-foreground">
              Email address
            </label>
            <Input
              id="invite-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="colleague@company.com"
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="invite-role" className="block text-sm font-medium text-foreground">
              Role
            </label>
            <select
              id="invite-role"
              value={role}
              onChange={(e) => setRole(e.target.value as MemberRole)}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Send invitation</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function TeamSettingsPage() {
  const [members, setMembers] = useState<MockMember[]>(MOCK_MEMBERS);

  function handleRoleChange(memberId: string, newRole: MemberRole) {
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, role: newRole } : m))
    );
  }

  function handleRemove(memberId: string) {
    setMembers((prev) => prev.filter((m) => m.id !== memberId));
  }

  function handleInvite(email: string, role: MemberRole) {
    // In production this would send an API request
    const newMember: MockMember = {
      id: `mem_${Date.now()}`,
      userId: `usr_${Date.now()}`,
      workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
      role,
      createdAt: new Date().toISOString(),
      user: {
        id: `usr_${Date.now()}`,
        name: email.split("@")[0],
        email,
      },
    };
    setMembers((prev) => [...prev, newMember]);
  }

  return (
    <div className="max-w-3xl space-y-6">
      {/* Page header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Team members</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage who has access to your workspace.
          </p>
        </div>
        <InviteMemberDialog onInvite={handleInvite} />
      </div>

      {/* Members table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Members{" "}
            <span className="ml-1 font-normal text-muted-foreground">({members.length})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {members.length === 0 ? (
            <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">
              No members yet.
            </div>
          ) : (
            <ul role="list" aria-label="Team members">
              {members.map((member, idx) => {
                const isCurrentUser = member.userId === CURRENT_USER_ID;
                const isOwner = member.role === "owner";

                return (
                  <li
                    key={member.id}
                    className={[
                      "flex items-center gap-4 px-6 py-4",
                      idx < members.length - 1 ? "border-b border-border" : "",
                    ].join(" ")}
                  >
                    <Avatar className="h-9 w-9 shrink-0">
                      <AvatarFallback>{getInitials(member.user.name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-medium text-foreground">
                          {member.user.name}
                        </span>
                        {isCurrentUser && (
                          <span className="text-xs text-muted-foreground">(you)</span>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{member.user.email}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {/* Role selector */}
                      {isOwner || isCurrentUser ? (
                        <Badge className={ROLE_CLASS[member.role]}>
                          {member.role.charAt(0).toUpperCase() + member.role.slice(1)}
                        </Badge>
                      ) : (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 rounded-md border border-transparent px-2 py-0.5 text-xs font-semibold transition-colors hover:border-border hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              aria-label={`Change role for ${member.user.name}`}
                            >
                              <Badge className={ROLE_CLASS[member.role]}>
                                {member.role.charAt(0).toUpperCase() + member.role.slice(1)}
                              </Badge>
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <path d="m6 9 6 6 6-6" />
                              </svg>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {ROLES.filter((r) => r.value !== "owner").map((r) => (
                              <DropdownMenuItem
                                key={r.value}
                                onSelect={() => handleRoleChange(member.id, r.value)}
                                className={member.role === r.value ? "font-medium" : ""}
                              >
                                {r.label}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}

                      {/* Remove */}
                      {!isCurrentUser && !isOwner && (
                        <RemoveMemberDialog member={member} onConfirm={handleRemove} />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
