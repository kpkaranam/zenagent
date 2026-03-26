"use client";

import { useState } from "react";
import type { ToolDefinition } from "@zenagent/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ParamType = "string" | "number" | "boolean" | "object" | "array";

interface ToolParam {
  id: string;
  name: string;
  type: ParamType;
  description: string;
  required: boolean;
  /** For object type — one-level-deep nested params. */
  properties?: ToolParam[];
}

interface DraftTool {
  name: string;
  description: string;
  handler?: string;
  params: ToolParam[];
  enabled: boolean;
}

// ---------------------------------------------------------------------------
// Pre-built tool definitions
// ---------------------------------------------------------------------------

interface PrebuiltToolTemplate {
  id: string;
  name: string;
  description: string;
  handler: string;
  params: ToolParam[];
  category: string;
}

const PREBUILT_TOOLS: PrebuiltToolTemplate[] = [
  {
    id: "http_request",
    name: "http_request",
    description: "Make an HTTP request to any URL.",
    handler: "builtin:http_request",
    category: "Network",
    params: [
      { id: "p1", name: "url", type: "string", description: "The URL to request.", required: true },
      { id: "p2", name: "method", type: "string", description: "HTTP method (GET, POST, etc.).", required: false },
      { id: "p3", name: "body", type: "string", description: "Request body (for POST/PUT).", required: false },
    ],
  },
  {
    id: "knowledge_base_search",
    name: "knowledge_base_search",
    description: "Search the connected knowledge base for relevant documents.",
    handler: "builtin:knowledge_base_search",
    category: "Knowledge",
    params: [
      { id: "p1", name: "query", type: "string", description: "The search query.", required: true },
      { id: "p2", name: "top_k", type: "number", description: "Number of results to return.", required: false },
    ],
  },
  {
    id: "send_email",
    name: "send_email",
    description: "Send an email message. (Placeholder — configure SMTP in settings.)",
    handler: "builtin:send_email",
    category: "Communication",
    params: [
      { id: "p1", name: "to", type: "string", description: "Recipient email address.", required: true },
      { id: "p2", name: "subject", type: "string", description: "Email subject.", required: true },
      { id: "p3", name: "body", type: "string", description: "Email body (plain text or HTML).", required: true },
    ],
  },
  {
    id: "slack_message",
    name: "slack_message",
    description: "Post a message to a Slack channel. (Placeholder — configure Slack in channels.)",
    handler: "builtin:slack_message",
    category: "Communication",
    params: [
      { id: "p1", name: "channel", type: "string", description: "Slack channel ID or name.", required: true },
      { id: "p2", name: "text", type: "string", description: "Message text.", required: true },
    ],
  },
];

const PARAM_TYPES: ParamType[] = ["string", "number", "boolean", "object", "array"];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function generateId(): string {
  return `param_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

/** Convert ToolParam[] to a JSON Schema object for preview. */
function paramsToJsonSchema(params: ToolParam[]): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  for (const p of params) {
    let schema: Record<string, unknown> = { type: p.type, description: p.description };

    if (p.type === "object" && p.properties && p.properties.length > 0) {
      const nested: Record<string, unknown> = {};
      const nestedRequired: string[] = [];
      for (const np of p.properties) {
        nested[np.name] = { type: np.type, description: np.description };
        if (np.required) nestedRequired.push(np.name);
      }
      schema = { ...schema, properties: nested, ...(nestedRequired.length ? { required: nestedRequired } : {}) };
    }

    properties[p.name || `param_${p.id}`] = schema;
    if (p.required) required.push(p.name || `param_${p.id}`);
  }

  return {
    type: "object",
    properties,
    ...(required.length ? { required } : {}),
  };
}

/** Convert ToolDefinition to DraftTool for editing. */
function toolDefToDraft(tool: ToolDefinition & { enabled?: boolean }): DraftTool {
  const params: ToolParam[] = [];
  const schema = tool.parameters as Record<string, unknown>;
  const props = (schema?.properties as Record<string, Record<string, string>>) ?? {};
  const reqList = (schema?.required as string[]) ?? [];

  for (const [name, def] of Object.entries(props)) {
    const param: ToolParam = {
      id: generateId(),
      name,
      type: (def.type as ParamType) ?? "string",
      description: def.description ?? "",
      required: reqList.includes(name),
    };

    if (def.type === "object" && def.properties) {
      const nestedProps = (def.properties as unknown) as Record<string, Record<string, string>>;
      const nestedReq = ((def.required as unknown) as string[] | undefined) ?? [];
      param.properties = Object.entries(nestedProps).map(([np, nd]) => ({
        id: generateId(),
        name: np,
        type: (nd.type as ParamType) ?? "string",
        description: nd.description ?? "",
        required: nestedReq.includes(np),
      }));
    }

    params.push(param);
  }

  return {
    name: tool.name,
    description: tool.description,
    handler: tool.handler,
    params,
    enabled: tool.enabled !== false,
  };
}

function draftToToolDef(draft: DraftTool): ToolDefinition & { enabled: boolean } {
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    parameters: paramsToJsonSchema(draft.params),
    handler: draft.handler,
    enabled: draft.enabled,
  };
}

function emptyDraft(): DraftTool {
  return { name: "", description: "", params: [], enabled: true };
}

// ---------------------------------------------------------------------------
// Parameter row
// ---------------------------------------------------------------------------

interface ParamRowProps {
  param: ToolParam;
  onUpdate: (updated: ToolParam) => void;
  onRemove: () => void;
  isNested?: boolean;
}

function ParamRow({ param, onUpdate, onRemove, isNested = false }: ParamRowProps) {
  return (
    <div className={cn("space-y-2 rounded-md border border-border p-3", isNested && "bg-muted/20")}>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={param.name}
          onChange={(e) => onUpdate({ ...param, name: e.target.value })}
          placeholder="param_name"
          aria-label="Parameter name"
          className="h-8 w-36 font-mono text-xs"
        />
        <select
          value={param.type}
          onChange={(e) => onUpdate({ ...param, type: e.target.value as ParamType, properties: e.target.value === "object" ? (param.properties ?? []) : undefined })}
          aria-label="Parameter type"
          className="h-8 rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {PARAM_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-foreground">
          <input
            type="checkbox"
            checked={param.required}
            onChange={(e) => onUpdate({ ...param, required: e.target.checked })}
            className="rounded"
            aria-label="Required"
          />
          Required
        </label>
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove parameter"
          className="ml-auto rounded p-1 text-muted-foreground hover:text-destructive"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      <Input
        value={param.description}
        onChange={(e) => onUpdate({ ...param, description: e.target.value })}
        placeholder="Parameter description"
        aria-label="Parameter description"
        className="h-8 text-xs"
      />

      {/* Nested properties for object type */}
      {param.type === "object" && !isNested && (
        <div className="mt-2 space-y-2 pl-3">
          <p className="text-xs font-medium text-muted-foreground">Nested properties</p>
          {(param.properties ?? []).map((np) => (
            <ParamRow
              key={np.id}
              param={np}
              isNested
              onUpdate={(updated) =>
                onUpdate({
                  ...param,
                  properties: (param.properties ?? []).map((p) => (p.id === np.id ? updated : p)),
                })
              }
              onRemove={() =>
                onUpdate({
                  ...param,
                  properties: (param.properties ?? []).filter((p) => p.id !== np.id),
                })
              }
            />
          ))}
          <button
            type="button"
            onClick={() =>
              onUpdate({
                ...param,
                properties: [
                  ...(param.properties ?? []),
                  { id: generateId(), name: "", type: "string", description: "", required: false },
                ],
              })
            }
            className="text-xs text-primary hover:underline"
          >
            + Add nested property
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tool editor modal content
// ---------------------------------------------------------------------------

type EditorTab = "prebuilt" | "custom";

interface ToolEditorProps {
  initialDraft?: DraftTool;
  isNew: boolean;
  onSave: (draft: DraftTool) => void;
  onCancel: () => void;
}

function ToolEditor({ initialDraft, isNew, onSave, onCancel }: ToolEditorProps) {
  const [tab, setTab] = useState<EditorTab>(isNew ? "prebuilt" : "custom");
  const [draft, setDraft] = useState<DraftTool>(initialDraft ?? emptyDraft());
  const [selectedPrebuilt, setSelectedPrebuilt] = useState<string | null>(null);
  const [showSchema, setShowSchema] = useState(false);

  function selectPrebuilt(template: PrebuiltToolTemplate) {
    setSelectedPrebuilt(template.id);
    setDraft({
      name: template.name,
      description: template.description,
      handler: template.handler,
      params: template.params.map((p) => ({ ...p, id: generateId() })),
      enabled: true,
    });
  }

  function addParam() {
    setDraft((d) => ({
      ...d,
      params: [
        ...d.params,
        { id: generateId(), name: "", type: "string", description: "", required: false },
      ],
    }));
  }

  function updateParam(index: number, updated: ToolParam) {
    setDraft((d) => ({
      ...d,
      params: d.params.map((p, i) => (i === index ? updated : p)),
    }));
  }

  function removeParam(index: number) {
    setDraft((d) => ({ ...d, params: d.params.filter((_, i) => i !== index) }));
  }

  const isValid = draft.name.trim().length > 0 && draft.description.trim().length > 0;
  const schemaPreview = JSON.stringify(paramsToJsonSchema(draft.params), null, 2);

  return (
    <div className="flex flex-col gap-4">
      {/* Tab switcher (only on new tool) */}
      {isNew && (
        <div
          role="tablist"
          aria-label="Tool type"
          className="flex rounded-lg border border-border bg-muted p-1 gap-1"
        >
          {(["prebuilt", "custom"] as EditorTab[]).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                "flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                tab === t ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t === "prebuilt" ? "Pre-built tools" : "Custom tool"}
            </button>
          ))}
        </div>
      )}

      {/* Pre-built tools grid */}
      {isNew && tab === "prebuilt" && (
        <div
          role="tabpanel"
          aria-label="Pre-built tools"
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          {PREBUILT_TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => selectPrebuilt(t)}
              className={cn(
                "flex flex-col gap-1 rounded-lg border-2 p-3 text-left transition-colors",
                selectedPrebuilt === t.id
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/50"
              )}
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-medium text-foreground">{t.name}</span>
                <span className="ml-auto rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                  {t.category}
                </span>
              </div>
              <span className="text-xs text-muted-foreground">{t.description}</span>
              <span className="text-xs text-muted-foreground">{t.params.length} parameter(s)</span>
            </button>
          ))}
        </div>
      )}

      {/* Custom tool / edit form */}
      {(tab === "custom" || !isNew) && (
        <div role={isNew ? "tabpanel" : undefined} aria-label={isNew ? "Custom tool" : undefined} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="tool-name" className="text-sm font-medium text-foreground">
                Name
              </label>
              <Input
                id="tool-name"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="tool_name"
                className="font-mono"
                required
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="tool-description" className="text-sm font-medium text-foreground">
                Description
              </label>
              <Textarea
                id="tool-description"
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                rows={2}
                placeholder="What does this tool do? (shown to the LLM)"
                required
              />
            </div>
          </div>

          {/* Parameters */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h5 className="text-sm font-medium text-foreground">Parameters</h5>
              <Button type="button" variant="outline" size="sm" onClick={addParam}>
                + Add parameter
              </Button>
            </div>

            {draft.params.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border py-3 text-center text-xs text-muted-foreground">
                No parameters yet.
              </p>
            ) : (
              <div className="space-y-2">
                {draft.params.map((param, i) => (
                  <ParamRow
                    key={param.id}
                    param={param}
                    onUpdate={(updated) => updateParam(i, updated)}
                    onRemove={() => removeParam(i)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* JSON Schema preview */}
          <div>
            <button
              type="button"
              onClick={() => setShowSchema((v) => !v)}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              aria-expanded={showSchema}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${showSchema ? "rotate-90" : ""}`} aria-hidden="true">
                <path d="m9 18 6-6-6-6" />
              </svg>
              {showSchema ? "Hide" : "Show"} JSON Schema preview
            </button>
            {showSchema && (
              <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-muted p-3 font-mono text-xs text-foreground/80 whitespace-pre-wrap max-h-48">
                {schemaPreview}
              </pre>
            )}
          </div>
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          onClick={() => isValid && onSave(draft)}
          disabled={!isValid}
        >
          {isNew ? "Add Tool" : "Save Changes"}
        </Button>
      </DialogFooter>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tool card
// ---------------------------------------------------------------------------

interface ToolCardProps {
  tool: ToolDefinition & { enabled: boolean };
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}

function ToolCard({ tool, onEdit, onToggle, onDelete }: ToolCardProps) {
  const schema = tool.parameters as Record<string, unknown>;
  const props = schema?.properties ?? {};
  const paramCount = Object.keys(props).length;

  return (
    <article
      className={cn(
        "flex items-start gap-3 rounded-lg border p-4 transition-colors",
        tool.enabled ? "border-border bg-card" : "border-border bg-muted/20 opacity-70"
      )}
      aria-label={`Tool: ${tool.name}`}
    >
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold text-foreground">{tool.name}</span>
          {tool.handler?.startsWith("builtin:") && (
            <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
              Built-in
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{tool.description}</p>
        <p className="mt-1 text-xs text-muted-foreground">{paramCount} parameter{paramCount !== 1 ? "s" : ""}</p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {/* Toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={tool.enabled}
          aria-label={`${tool.enabled ? "Disable" : "Enable"} ${tool.name}`}
          onClick={onToggle}
          className={cn(
            "relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            tool.enabled ? "bg-primary" : "bg-muted-foreground/40"
          )}
        >
          <span
            className={cn(
              "inline-block h-4 w-4 rounded-full bg-white shadow transition-transform",
              tool.enabled ? "translate-x-4" : "translate-x-0.5"
            )}
          />
        </button>

        {/* Edit */}
        <Button type="button" variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${tool.name}`}>
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
          </svg>
        </Button>

        {/* Delete */}
        <Button type="button" variant="ghost" size="sm" onClick={onDelete} aria-label={`Delete ${tool.name}`} className="text-muted-foreground hover:text-destructive">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
          </svg>
        </Button>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface ToolConfigPanelProps {
  value: (ToolDefinition & { enabled?: boolean })[];
  onChange: (tools: (ToolDefinition & { enabled?: boolean })[]) => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ToolConfigPanel({ value, onChange }: ToolConfigPanelProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const tools = value as (ToolDefinition & { enabled: boolean })[];

  function openAdd() {
    setEditingIndex(null);
    setDialogOpen(true);
  }

  function openEdit(index: number) {
    setEditingIndex(index);
    setDialogOpen(true);
  }

  function handleSave(draft: DraftTool) {
    const toolDef = draftToToolDef(draft);
    if (editingIndex === null) {
      onChange([...tools, toolDef]);
    } else {
      onChange(tools.map((t, i) => (i === editingIndex ? toolDef : t)));
    }
    setDialogOpen(false);
    setEditingIndex(null);
  }

  function handleToggle(index: number) {
    onChange(tools.map((t, i) => (i === index ? { ...t, enabled: !t.enabled } : t)));
  }

  function confirmDelete() {
    if (deleteIndex === null) return;
    onChange(tools.filter((_, i) => i !== deleteIndex));
    setDeleteIndex(null);
  }

  const editingTool = editingIndex !== null ? tools[editingIndex] : undefined;
  const editingDraft = editingTool ? toolDefToDraft(editingTool) : undefined;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {tools.length === 0
            ? "No tools configured. Add tools to give the agent capabilities."
            : `${tools.filter((t) => t.enabled).length} of ${tools.length} tool${tools.length !== 1 ? "s" : ""} enabled.`}
        </p>
        <Button type="button" onClick={openAdd}>
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-1.5" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Add Tool
        </Button>
      </div>

      {/* Tool list */}
      {tools.length === 0 ? (
        <div
          className="flex min-h-32 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground"
          role="status"
        >
          No tools yet. Click "Add Tool" to get started.
        </div>
      ) : (
        <div className="space-y-3" role="list" aria-label="Configured tools">
          {tools.map((tool, i) => (
            <ToolCard
              key={`${tool.name}_${i}`}
              tool={tool}
              onEdit={() => openEdit(i)}
              onToggle={() => handleToggle(i)}
              onDelete={() => setDeleteIndex(i)}
            />
          ))}
        </div>
      )}

      {/* Add / Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) { setDialogOpen(false); setEditingIndex(null); } }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingIndex === null ? "Add Tool" : "Edit Tool"}</DialogTitle>
            <DialogDescription>
              {editingIndex === null
                ? "Choose a pre-built tool or define a custom one."
                : "Update the tool's name, description, and parameters."}
            </DialogDescription>
          </DialogHeader>
          <ToolEditor
            initialDraft={editingDraft}
            isNew={editingIndex === null}
            onSave={handleSave}
            onCancel={() => { setDialogOpen(false); setEditingIndex(null); }}
          />
        </DialogContent>
      </Dialog>

      {/* Delete confirmation dialog */}
      <Dialog open={deleteIndex !== null} onOpenChange={(open) => { if (!open) setDeleteIndex(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Tool</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{" "}
              <span className="font-mono font-medium text-foreground">
                {deleteIndex !== null ? tools[deleteIndex]?.name : ""}
              </span>
              ? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteIndex(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={confirmDelete}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
