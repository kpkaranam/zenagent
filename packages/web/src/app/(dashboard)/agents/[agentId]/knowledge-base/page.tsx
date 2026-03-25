"use client";

import { useState, useRef, useCallback, use } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  MOCK_AGENTS,
  MOCK_KNOWLEDGE_BASES,
  MOCK_KB_DOCUMENTS,
  MOCK_KB_CHUNKS,
  formatDate,
  formatFileSize,
  type KbDocument,
  type KbDocumentType,
  type KnowledgeBase,
  type KbChunk,
} from "@/lib/mock-data";

// ---------------------------------------------------------------------------
// Icons (inline SVG, no external icon lib dependency)
// ---------------------------------------------------------------------------

function FileIcon({ type }: { type: KbDocumentType }) {
  const colors: Record<KbDocumentType, string> = {
    pdf: "text-red-500",
    txt: "text-muted-foreground",
    md: "text-blue-500",
    docx: "text-blue-700",
    csv: "text-green-600",
    json: "text-amber-500",
  };
  return (
    <span className={`font-mono text-xs font-bold uppercase ${colors[type]}`} aria-hidden="true">
      {type}
    </span>
  );
}

function SpinnerIcon() {
  return (
    <svg
      className="h-3 w-3 animate-spin text-blue-500"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
      />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

const STATUS_CLASS: Record<string, string> = {
  pending:
    "border-transparent bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
  processing: "border-transparent bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  indexed: "border-transparent bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
  failed: "border-transparent bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
};

function StatusBadge({ status }: { status: KbDocument["status"] }) {
  return (
    <Badge className={STATUS_CLASS[status]}>
      {status === "processing" && (
        <span className="mr-1 inline-flex">
          <SpinnerIcon />
        </span>
      )}
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// KB Settings Dialog
// ---------------------------------------------------------------------------

interface KbSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kb: KnowledgeBase;
  onSave: (chunkSize: number, chunkOverlap: number) => void;
}

function KbSettingsDialog({ open, onOpenChange, kb, onSave }: KbSettingsDialogProps) {
  const [chunkSize, setChunkSize] = useState(String(kb.chunkSize));
  const [chunkOverlap, setChunkOverlap] = useState(String(kb.chunkOverlap));
  const [errors, setErrors] = useState<{ chunkSize?: string; chunkOverlap?: string }>({});

  function handleSave() {
    const newErrors: typeof errors = {};
    const cs = parseInt(chunkSize, 10);
    const co = parseInt(chunkOverlap, 10);
    if (isNaN(cs) || cs < 64 || cs > 4096) {
      newErrors.chunkSize = "Chunk size must be between 64 and 4096 tokens.";
    }
    if (isNaN(co) || co < 0 || co >= cs) {
      newErrors.chunkOverlap = "Overlap must be >= 0 and less than chunk size.";
    }
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }
    setErrors({});
    onSave(cs, co);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Knowledge Base Settings</DialogTitle>
          <DialogDescription>
            Configure chunking parameters. Changes apply to newly indexed documents.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground" htmlFor="kb-model">
              Embedding model
            </label>
            <Input id="kb-model" value={kb.embeddingModel} disabled aria-readonly="true" />
            <p className="mt-1 text-xs text-muted-foreground">
              Contact support to change the embedding model.
            </p>
          </div>

          <div>
            <label
              className="mb-1.5 block text-sm font-medium text-foreground"
              htmlFor="kb-chunk-size"
            >
              Chunk size (tokens)
            </label>
            <Input
              id="kb-chunk-size"
              type="number"
              min={64}
              max={4096}
              value={chunkSize}
              onChange={(e) => setChunkSize(e.target.value)}
              hasError={!!errors.chunkSize}
              aria-describedby={errors.chunkSize ? "kb-chunk-size-error" : undefined}
            />
            {errors.chunkSize && (
              <p id="kb-chunk-size-error" className="mt-1 text-xs text-destructive" role="alert">
                {errors.chunkSize}
              </p>
            )}
          </div>

          <div>
            <label
              className="mb-1.5 block text-sm font-medium text-foreground"
              htmlFor="kb-chunk-overlap"
            >
              Chunk overlap (tokens)
            </label>
            <Input
              id="kb-chunk-overlap"
              type="number"
              min={0}
              value={chunkOverlap}
              onChange={(e) => setChunkOverlap(e.target.value)}
              hasError={!!errors.chunkOverlap}
              aria-describedby={errors.chunkOverlap ? "kb-chunk-overlap-error" : undefined}
            />
            {errors.chunkOverlap && (
              <p
                id="kb-chunk-overlap-error"
                className="mt-1 text-xs text-destructive"
                role="alert"
              >
                {errors.chunkOverlap}
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save settings</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Chunk Preview Dialog
// ---------------------------------------------------------------------------

interface ChunkPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: KbDocument | null;
  chunks: KbChunk[];
}

function ChunkPreviewDialog({ open, onOpenChange, document: doc, chunks }: ChunkPreviewDialogProps) {
  if (!doc) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Chunks — {doc.fileName}</DialogTitle>
          <DialogDescription>
            {chunks.length} chunk{chunks.length !== 1 ? "s" : ""} indexed from this document.
          </DialogDescription>
        </DialogHeader>
        <div
          className="max-h-96 space-y-3 overflow-y-auto pr-1"
          role="list"
          aria-label="Document chunks"
        >
          {chunks.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No chunks available for this document.
            </p>
          ) : (
            chunks.map((chunk) => (
              <article
                key={chunk.id}
                role="listitem"
                className="rounded-md border border-border bg-muted/40 p-3"
              >
                <div className="mb-1 flex items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">
                    Chunk #{chunk.index + 1}
                  </span>
                  <span className="text-xs text-muted-foreground">{chunk.tokenCount} tokens</span>
                </div>
                <p className="text-sm text-foreground">{chunk.content}</p>
              </article>
            ))
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Delete Confirm Dialog
// ---------------------------------------------------------------------------

interface DeleteConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: KbDocument | null;
  onConfirm: () => void;
}

function DeleteConfirmDialog({ open, onOpenChange, document: doc, onConfirm }: DeleteConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete document</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete{" "}
            <strong className="text-foreground">{doc?.fileName}</strong>? This will remove all
            associated chunks from the knowledge base. This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Upload Zone
// ---------------------------------------------------------------------------

const ACCEPTED_TYPES = ["PDF", "TXT", "MD", "DOCX", "CSV", "JSON"];
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

interface UploadZoneProps {
  onUpload: (files: File[]) => void;
}

function UploadZone({ onUpload }: UploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function validateAndUpload(files: FileList | File[]) {
    const arr = Array.from(files);
    const oversized = arr.filter((f) => f.size > MAX_FILE_SIZE);
    if (oversized.length > 0) {
      setUploadError(
        `${oversized.map((f) => f.name).join(", ")} exceed${oversized.length === 1 ? "s" : ""} the 50 MB limit.`
      );
      return;
    }
    setUploadError(null);
    setUploadProgress(0);
    // Simulate upload progress
    const interval = setInterval(() => {
      setUploadProgress((prev) => {
        if (prev === null || prev >= 100) {
          clearInterval(interval);
          setUploadProgress(null);
          onUpload(arr);
          return null;
        }
        return prev + 20;
      });
    }, 200);
  }

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      if (e.dataTransfer.files.length) {
        validateAndUpload(e.dataTransfer.files);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  return (
    <div className="space-y-3">
      {/* Drop zone */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload files — drag and drop or click to browse"
        className={[
          "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-10 text-center transition-colors",
          isDragging
            ? "border-primary bg-primary/5"
            : "border-border bg-muted/30 hover:border-primary/50 hover:bg-muted/50",
        ].join(" ")}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="36"
          height="36"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-muted-foreground"
          aria-hidden="true"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
        <div>
          <p className="text-sm font-medium text-foreground">
            Drag and drop files here, or click to browse
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Accepted: {ACCEPTED_TYPES.join(", ")} — max 50 MB per file
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.txt,.md,.docx,.csv,.json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            if (e.target.files?.length) {
              validateAndUpload(e.target.files);
              e.target.value = "";
            }
          }}
        />
      </div>

      {/* Progress bar */}
      {uploadProgress !== null && (
        <div
          className="space-y-1"
          role="progressbar"
          aria-valuenow={uploadProgress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Upload progress"
        >
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Uploading…</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all duration-200"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Error toast */}
      {uploadError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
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
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>{uploadError}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            className="ml-auto shrink-0 opacity-70 hover:opacity-100"
            onClick={() => setUploadError(null)}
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
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Test Retrieval Panel
// ---------------------------------------------------------------------------

interface RetrievalResult {
  chunk: KbChunk;
  documentName: string;
  score: number;
}

interface TestRetrievalPanelProps {
  kbId: string;
  documents: KbDocument[];
}

const MOCK_RETRIEVAL_RESULTS: RetrievalResult[] = [
  {
    chunk: {
      id: "chunk_01_001",
      documentId: "doc_01",
      index: 0,
      content:
        "Acme Corp accepts returns within 30 days of purchase for most items. Items must be in original condition with all packaging intact. To initiate a return, customers should contact support@acme.com or use the online returns portal at returns.acme.com.",
      tokenCount: 52,
    },
    documentName: "return-policy-2026.pdf",
    score: 0.94,
  },
  {
    chunk: {
      id: "chunk_01_003",
      documentId: "doc_01",
      index: 2,
      content:
        "Refunds are processed within 5-7 business days after the returned item is received at our warehouse. The refund will be issued to the original payment method. Shipping costs are non-refundable unless the return is due to our error.",
      tokenCount: 49,
    },
    documentName: "return-policy-2026.pdf",
    score: 0.87,
  },
  {
    chunk: {
      id: "chunk_02_001",
      documentId: "doc_02",
      index: 0,
      content:
        "Standard shipping takes 3-5 business days within the continental US. Expedited shipping (1-2 business days) is available for an additional fee. Free standard shipping is offered on orders over $50.",
      tokenCount: 44,
    },
    documentName: "faq-shipping-v3.md",
    score: 0.71,
  },
];

function TestRetrievalPanel({ kbId: _kbId, documents: _documents }: TestRetrievalPanelProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<RetrievalResult[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setIsSearching(true);
    setResults(null);
    // Simulate async retrieval
    setTimeout(() => {
      setResults(MOCK_RETRIEVAL_RESULTS);
      setIsSearching(false);
    }, 800);
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleSearch} className="flex gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Enter a query to test retrieval, e.g. 'What is the return policy?'"
          aria-label="Retrieval test query"
          className="flex-1"
        />
        <Button type="submit" disabled={!query.trim() || isSearching}>
          {isSearching ? "Searching…" : "Test Retrieval"}
        </Button>
      </form>

      {isSearching && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <SpinnerIcon />
          <span>Retrieving relevant chunks…</span>
        </div>
      )}

      {results && (
        <div className="space-y-3" role="list" aria-label="Retrieval results">
          {results.map((result, i) => (
            <article
              key={result.chunk.id}
              role="listitem"
              className="rounded-lg border border-border bg-card p-4"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">#{i + 1}</span>
                  <span className="text-xs font-medium text-foreground">
                    {result.documentName}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    chunk {result.chunk.index + 1}
                  </span>
                </div>
                <span className="font-mono text-xs font-semibold text-foreground">
                  {(result.score * 100).toFixed(0)}%
                </span>
              </div>

              {/* Score bar */}
              <div
                className="mb-2 h-1 w-full overflow-hidden rounded-full bg-muted"
                role="img"
                aria-label={`Similarity score: ${(result.score * 100).toFixed(0)}%`}
              >
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${result.score * 100}%` }}
                />
              </div>

              <p className="line-clamp-3 text-sm text-foreground/80">{result.chunk.content}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Document table row
// ---------------------------------------------------------------------------

interface DocumentRowProps {
  doc: KbDocument;
  onPreviewChunks: (doc: KbDocument) => void;
  onReindex: (docId: string) => void;
  onDelete: (doc: KbDocument) => void;
}

function DocumentRow({ doc, onPreviewChunks, onReindex, onDelete }: DocumentRowProps) {
  return (
    <tr className="border-b border-border last:border-0 hover:bg-muted/30">
      <td className="py-3 pl-4 pr-2">
        <div className="flex items-center gap-2">
          <FileIcon type={doc.fileType} />
          <span className="max-w-[200px] truncate text-sm font-medium text-foreground">
            {doc.fileName}
          </span>
        </div>
      </td>
      <td className="px-2 py-3 text-sm text-muted-foreground">
        {formatFileSize(doc.fileSizeBytes)}
      </td>
      <td className="px-2 py-3">
        <StatusBadge status={doc.status} />
        {doc.error && (
          <p className="mt-0.5 max-w-[180px] truncate text-xs text-destructive" title={doc.error}>
            {doc.error}
          </p>
        )}
      </td>
      <td className="px-2 py-3 text-sm text-muted-foreground tabular-nums">
        {doc.status === "indexed" ? doc.chunkCount : "—"}
      </td>
      <td className="px-2 py-3 text-sm text-muted-foreground">{formatDate(doc.uploadedAt)}</td>
      <td className="py-3 pl-2 pr-4">
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            disabled={doc.status !== "indexed"}
            onClick={() => onPreviewChunks(doc)}
            aria-label={`Preview chunks for ${doc.fileName}`}
          >
            Preview
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={doc.status === "processing"}
            onClick={() => onReindex(doc.id)}
            aria-label={`Reindex ${doc.fileName}`}
          >
            Reindex
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => onDelete(doc)}
            aria-label={`Delete ${doc.fileName}`}
          >
            Delete
          </Button>
        </div>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

interface PageProps {
  params: Promise<{ agentId: string }>;
}

export default function KnowledgeBasePage({ params }: PageProps) {
  const { agentId } = use(params);
  const agent = MOCK_AGENTS.find((a) => a.id === agentId);
  const kb = MOCK_KNOWLEDGE_BASES[agentId];

  const [documents, setDocuments] = useState<KbDocument[]>(MOCK_KB_DOCUMENTS[kb?.id ?? ""] ?? []);
  const [kbSettings, setKbSettings] = useState(kb);

  // Dialog state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chunkPreviewDoc, setChunkPreviewDoc] = useState<KbDocument | null>(null);
  const [deleteDoc, setDeleteDoc] = useState<KbDocument | null>(null);

  if (!agent) {
    return (
      <div className="space-y-4">
        <Link
          href="/agents"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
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
            aria-hidden="true"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
          Back to Agents
        </Link>
        <div
          className="flex min-h-48 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground"
          role="alert"
        >
          Agent &quot;{agentId}&quot; was not found.
        </div>
      </div>
    );
  }

  if (!kbSettings) {
    return (
      <div className="space-y-4">
        <Link
          href={`/agents/${agentId}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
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
            aria-hidden="true"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
          Back to {agent.name}
        </Link>
        <div
          className="flex min-h-48 flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border text-sm text-muted-foreground"
          role="status"
        >
          <p>No knowledge base configured for this agent.</p>
          <Button>Create Knowledge Base</Button>
        </div>
      </div>
    );
  }

  function handleSaveSettings(chunkSize: number, chunkOverlap: number) {
    setKbSettings((prev) => prev && { ...prev, chunkSize, chunkOverlap });
  }

  function handleUpload(files: File[]) {
    const newDocs: KbDocument[] = files.map((file, i) => {
      const ext = file.name.split(".").pop()?.toLowerCase() as KbDocumentType;
      return {
        id: `doc_new_${Date.now()}_${i}`,
        kbId: kbSettings!.id,
        fileName: file.name,
        fileType: ext,
        fileSizeBytes: file.size,
        status: "pending",
        chunkCount: 0,
        uploadedAt: new Date().toISOString(),
      };
    });
    setDocuments((prev) => [...newDocs, ...prev]);
  }

  function handleReindex(docId: string) {
    setDocuments((prev) =>
      prev.map((d) => (d.id === docId ? { ...d, status: "processing" as const } : d))
    );
    // Simulate reindex completing
    setTimeout(() => {
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === docId
            ? {
                ...d,
                status: "indexed" as const,
                chunkCount: Math.floor(Math.random() * 50) + 10,
                indexedAt: new Date().toISOString(),
                error: undefined,
              }
            : d
        )
      );
    }, 2000);
  }

  function handleDelete(doc: KbDocument) {
    setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
  }

  const chunkPreviewChunks = chunkPreviewDoc ? MOCK_KB_CHUNKS[chunkPreviewDoc.id] ?? [] : [];

  return (
    <div className="space-y-6">
      {/* Back link */}
      <Link
        href={`/agents/${agentId}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          aria-hidden="true"
        >
          <path d="m15 18-6-6 6-6" />
        </svg>
        Back to {agent.name}
      </Link>

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{kbSettings.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Knowledge Base for {agent.name}</p>
        </div>
        <Button variant="outline" onClick={() => setSettingsOpen(true)}>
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
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          Edit Settings
        </Button>
      </div>

      {/* Stats overview */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Total Documents</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{documents.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Total Chunks</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {documents.reduce((sum, d) => sum + d.chunkCount, 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Embedding Model</p>
            <p
              className="mt-1 truncate font-mono text-sm font-semibold text-foreground"
              title={kbSettings.embeddingModel}
            >
              {kbSettings.embeddingModel}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Last Updated</p>
            <p className="mt-1 text-sm font-semibold text-foreground">
              {formatDate(kbSettings.lastUpdatedAt)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* KB Settings info strip */}
      <Card>
        <CardContent className="flex flex-wrap gap-6 py-4">
          <div>
            <span className="text-xs text-muted-foreground">Chunk size</span>
            <p className="font-mono text-sm font-medium text-foreground">
              {kbSettings.chunkSize} tokens
            </p>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Chunk overlap</span>
            <p className="font-mono text-sm font-medium text-foreground">
              {kbSettings.chunkOverlap} tokens
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Upload section */}
      <Card>
        <CardHeader>
          <CardTitle>Upload Documents</CardTitle>
          <CardDescription>
            Add files to this knowledge base. Supported: {ACCEPTED_TYPES.join(", ")} — max 50 MB.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UploadZone onUpload={handleUpload} />
        </CardContent>
      </Card>

      {/* Document list */}
      <Card>
        <CardHeader>
          <CardTitle>Documents</CardTitle>
          <CardDescription>{documents.length} document(s) in this knowledge base</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {documents.length === 0 ? (
            <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">
              No documents yet. Upload files above to get started.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px]" aria-label="Knowledge base documents">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="py-3 pl-4 pr-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      File
                    </th>
                    <th className="px-2 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Size
                    </th>
                    <th className="px-2 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Status
                    </th>
                    <th className="px-2 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Chunks
                    </th>
                    <th className="px-2 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Uploaded
                    </th>
                    <th className="py-3 pl-2 pr-4">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {documents.map((doc) => (
                    <DocumentRow
                      key={doc.id}
                      doc={doc}
                      onPreviewChunks={setChunkPreviewDoc}
                      onReindex={handleReindex}
                      onDelete={setDeleteDoc}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Test Retrieval */}
      <Card>
        <CardHeader>
          <CardTitle>Test Retrieval</CardTitle>
          <CardDescription>
            Enter a natural language query to see which chunks are retrieved and their similarity
            scores.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TestRetrievalPanel kbId={kbSettings.id} documents={documents} />
        </CardContent>
      </Card>

      {/* Dialogs */}
      <KbSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        kb={kbSettings}
        onSave={handleSaveSettings}
      />
      <ChunkPreviewDialog
        open={!!chunkPreviewDoc}
        onOpenChange={(open) => {
          if (!open) setChunkPreviewDoc(null);
        }}
        document={chunkPreviewDoc}
        chunks={chunkPreviewChunks}
      />
      <DeleteConfirmDialog
        open={!!deleteDoc}
        onOpenChange={(open) => {
          if (!open) setDeleteDoc(null);
        }}
        document={deleteDoc}
        onConfirm={() => deleteDoc && handleDelete(deleteDoc)}
      />
    </div>
  );
}
