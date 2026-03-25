"use client";

import { useState } from "react";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MOCK_WORKSPACE } from "@/lib/mock-data";
import type { WorkspacePlan } from "@zenagent/shared";

// ---------------------------------------------------------------------------
// Plan badge
// ---------------------------------------------------------------------------

const PLAN_CLASS: Record<WorkspacePlan, string> = {
  free: "border-transparent bg-muted text-muted-foreground",
  pro: "border-transparent bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  team: "border-transparent bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
  enterprise:
    "border-transparent bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
};

const PLAN_LABEL: Record<WorkspacePlan, string> = {
  free: "Free",
  pro: "Pro",
  team: "Team",
  enterprise: "Enterprise",
};

// ---------------------------------------------------------------------------
// Delete workspace dialog
// ---------------------------------------------------------------------------

function DeleteWorkspaceDialog({ workspaceName }: { workspaceName: string }) {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const canDelete = confirmText === workspaceName;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive" size="sm">
          Delete workspace
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete workspace</DialogTitle>
          <DialogDescription>
            This action is irreversible. All agents, versions, API keys, and conversation history
            will be permanently deleted.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Type <strong className="text-foreground">{workspaceName}</strong> to confirm.
          </p>
          <Input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={workspaceName}
            aria-label="Type workspace name to confirm deletion"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={!canDelete}
            onClick={() => {
              // Deletion handled by backend — placeholder
              setOpen(false);
            }}
          >
            Delete workspace
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function SettingsPage() {
  const [name, setName] = useState(MOCK_WORKSPACE.name);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setSaveSuccess(false);
    // Simulate async save
    setTimeout(() => {
      setIsSaving(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    }, 600);
  }

  return (
    <div className="space-y-8 max-w-2xl">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Workspace settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your workspace configuration and billing plan.
        </p>
      </div>

      {/* General settings */}
      <Card>
        <CardHeader>
          <CardTitle>General</CardTitle>
          <CardDescription>Basic information about your workspace.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="ws-name" className="block text-sm font-medium text-foreground">
                Workspace name
              </label>
              <Input
                id="ws-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={100}
                placeholder="My Workspace"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ws-slug" className="block text-sm font-medium text-foreground">
                Workspace slug
              </label>
              <Input
                id="ws-slug"
                value={MOCK_WORKSPACE.slug}
                readOnly
                disabled
                aria-describedby="ws-slug-hint"
                className="font-mono"
              />
              <p id="ws-slug-hint" className="text-xs text-muted-foreground">
                Used in API paths and URLs. Contact support to change it.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-foreground">Plan</p>
              <div className="flex items-center gap-2">
                <Badge className={PLAN_CLASS[MOCK_WORKSPACE.plan]}>
                  {PLAN_LABEL[MOCK_WORKSPACE.plan]}
                </Badge>
                <button
                  type="button"
                  className="text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Upgrade plan
                </button>
              </div>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? "Saving..." : "Save changes"}
              </Button>
              {saveSuccess && (
                <span className="text-sm text-green-700 dark:text-green-400" role="status">
                  Changes saved.
                </span>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Danger zone */}
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">Danger zone</CardTitle>
          <CardDescription>
            Irreversible actions that permanently affect your workspace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between rounded-md border border-destructive/30 p-4">
            <div>
              <p className="text-sm font-medium text-foreground">Delete this workspace</p>
              <p className="text-xs text-muted-foreground">
                All agents, data, and members will be permanently removed.
              </p>
            </div>
            <DeleteWorkspaceDialog workspaceName={MOCK_WORKSPACE.name} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
