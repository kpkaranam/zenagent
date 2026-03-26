"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TEMPLATE_VARIABLES = [
  { key: "{{agent_name}}", label: "Agent Name", description: "The name of this agent" },
  { key: "{{date}}", label: "Current Date", description: "Today's date in ISO format" },
  { key: "{{user_name}}", label: "User Name", description: "The name of the end user" },
] as const;

const PROMPT_TIPS = [
  {
    title: "Be specific about the agent's role",
    body: "Start with a clear role definition: \"You are a customer support agent for Acme Corp...\"",
  },
  {
    title: "Define boundaries",
    body: "Explicitly state what the agent should and should not do. For example: \"Do not discuss competitor products.\"",
  },
  {
    title: "Set the tone",
    body: "Specify whether the agent should be formal, casual, concise, or detailed.",
  },
  {
    title: "Use template variables",
    body: "Personalise responses using {{agent_name}}, {{user_name}}, and {{date}} — they are resolved at runtime.",
  },
  {
    title: "Include example phrasing",
    body: "Show the agent how to respond in difficult situations with a short example.",
  },
] as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Resolve variables in a prompt string for preview purposes. */
function resolveVariables(prompt: string): string {
  const now = new Date();
  return prompt
    .replace(/\{\{agent_name\}\}/g, "My Agent")
    .replace(/\{\{date\}\}/g, now.toISOString().split("T")[0])
    .replace(/\{\{user_name\}\}/g, "Jane Doe");
}

/** Split prompt into text + variable chip segments for highlighted display. */
function splitPromptSegments(prompt: string): Array<{ type: "text" | "var"; value: string }> {
  const varPattern = /(\{\{[a-z_]+\}\})/g;
  const parts = prompt.split(varPattern);
  return parts.map((p) => ({
    type: varPattern.test(p) ? ("var" as const) : ("text" as const),
    value: p,
  }));
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface SystemPromptEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Called after the user stops typing (debounced auto-save). */
  onBlurSave?: (value: string) => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function SystemPromptEditor({ value, onChange, onBlurSave }: SystemPromptEditorProps) {
  const [showPreview, setShowPreview] = useState(false);
  const [tipsOpen, setTipsOpen] = useState(false);
  const [varDropdownOpen, setVarDropdownOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounced auto-save on blur
  const handleBlur = useCallback(() => {
    if (!onBlurSave) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      onBlurSave(value);
    }, 500);
  }, [value, onBlurSave]);

  useEffect(() => {
    return () => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    };
  }, []);

  function insertVariable(varKey: string) {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart ?? value.length;
    const end = textarea.selectionEnd ?? value.length;
    const newValue = value.slice(0, start) + varKey + value.slice(end);
    onChange(newValue);
    setVarDropdownOpen(false);

    // Restore focus and cursor position after React re-render
    requestAnimationFrame(() => {
      textarea.focus();
      const cursorPos = start + varKey.length;
      textarea.setSelectionRange(cursorPos, cursorPos);
    });
  }

  const charCount = value.length;
  const MAX_CHARS = 8000;
  const charOverLimit = charCount > MAX_CHARS;

  const segments = splitPromptSegments(value);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Insert variable dropdown */}
        <div className="relative">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setVarDropdownOpen((v) => !v)}
            aria-haspopup="listbox"
            aria-expanded={varDropdownOpen}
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
              className="mr-1.5"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Insert Variable
          </Button>

          {varDropdownOpen && (
            <div
              role="listbox"
              aria-label="Template variables"
              className="absolute left-0 top-full z-20 mt-1 w-64 rounded-md border border-border bg-popover shadow-md"
            >
              {TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v.key}
                  role="option"
                  aria-selected={false}
                  type="button"
                  className="flex w-full flex-col gap-0.5 px-3 py-2.5 text-left hover:bg-accent"
                  onClick={() => insertVariable(v.key)}
                >
                  <span className="font-mono text-xs font-medium text-primary">{v.key}</span>
                  <span className="text-xs text-muted-foreground">{v.description}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Preview toggle */}
        <Button
          type="button"
          variant={showPreview ? "secondary" : "outline"}
          size="sm"
          onClick={() => setShowPreview((v) => !v)}
          aria-pressed={showPreview}
        >
          {showPreview ? "Hide Preview" : "Show Preview"}
        </Button>

        {/* Tips toggle */}
        <Button
          type="button"
          variant={tipsOpen ? "secondary" : "ghost"}
          size="sm"
          onClick={() => setTipsOpen((v) => !v)}
          aria-expanded={tipsOpen}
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
            className="mr-1.5"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4M12 8h.01" />
          </svg>
          Prompt Tips
        </Button>

        {/* Character count */}
        <span
          className={[
            "ml-auto text-xs",
            charOverLimit ? "text-destructive font-semibold" : "text-muted-foreground",
          ].join(" ")}
          aria-live="polite"
          aria-label={`${charCount} of ${MAX_CHARS} characters used`}
        >
          {charCount.toLocaleString()} / {MAX_CHARS.toLocaleString()}
        </span>
      </div>

      {/* Variable chips preview strip */}
      {value && (
        <div
          className="rounded-md border border-border bg-muted/30 px-3 py-2 font-mono text-xs leading-relaxed text-foreground/80 whitespace-pre-wrap break-words"
          aria-label="Prompt with highlighted variables"
        >
          {segments.map((seg, i) =>
            seg.type === "var" ? (
              <span
                key={i}
                className="mx-0.5 inline-block rounded bg-primary/15 px-1.5 py-0.5 font-mono text-xs font-medium text-primary"
              >
                {seg.value}
              </span>
            ) : (
              <span key={i}>{seg.value}</span>
            )
          )}
        </div>
      )}

      {/* Main textarea */}
      <div>
        <Textarea
          ref={textareaRef}
          id="system-prompt"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={handleBlur}
          rows={12}
          placeholder="You are a helpful assistant for {{agent_name}}. Today is {{date}}. You are speaking with {{user_name}}."
          className="font-mono text-sm"
          aria-label="System prompt"
          aria-describedby="system-prompt-hint"
          aria-invalid={charOverLimit}
        />
        <p id="system-prompt-hint" className="mt-1.5 text-xs text-muted-foreground">
          This prompt is injected at the start of every conversation. Use{" "}
          <span className="font-mono text-primary">{"{{variable}}"}</span> syntax for dynamic values.
        </p>
      </div>

      {/* Resolved preview */}
      {showPreview && (
        <section aria-labelledby="prompt-preview-heading">
          <h4
            id="prompt-preview-heading"
            className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            Preview (variables resolved)
          </h4>
          <pre className="overflow-y-auto rounded-md border border-border bg-muted p-3 font-mono text-xs text-foreground/80 whitespace-pre-wrap max-h-48">
            {value ? resolveVariables(value) : "(empty)"}
          </pre>
        </section>
      )}

      {/* Collapsible tips panel */}
      {tipsOpen && (
        <section
          aria-labelledby="prompt-tips-heading"
          className="rounded-lg border border-border bg-muted/30 p-4"
        >
          <h4
            id="prompt-tips-heading"
            className="mb-3 text-sm font-semibold text-foreground"
          >
            Prompt Best Practices
          </h4>
          <ul className="space-y-3" role="list">
            {PROMPT_TIPS.map((tip) => (
              <li key={tip.title} className="flex gap-2">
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
                  className="mt-0.5 shrink-0 text-primary"
                  aria-hidden="true"
                >
                  <path d="m9 11 3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                <div>
                  <p className="text-sm font-medium text-foreground">{tip.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{tip.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
