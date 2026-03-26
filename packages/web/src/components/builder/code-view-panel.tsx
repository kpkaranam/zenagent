"use client";

/**
 * CodeViewPanel — read-only, tabbed code viewer for generated agent source files.
 *
 * Renders the output of `generateAgentCode` with:
 *   - File-tree sidebar
 *   - Tabbed file content view with basic syntax highlighting
 *   - Per-file Copy and Download buttons
 *   - "Download All" button that creates a zip in the browser
 */

import { useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { GeneratedFile } from "@/lib/code-generator";

// ---------------------------------------------------------------------------
// Simple in-browser zip builder (no external dependency)
// ---------------------------------------------------------------------------

/**
 * Minimal CRC-32 table required for the ZIP local file header.
 */
function buildCrc32Table(): Uint32Array {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c;
  }
  return table;
}

const CRC32_TABLE = buildCrc32Table();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint16LE(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value, true);
}

function writeUint32LE(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value, true);
}

/**
 * Build a ZIP archive in memory from an array of (path, content) pairs.
 * Returns a Blob ready for download.
 */
function buildZip(files: Array<{ path: string; content: string }>): Blob {
  const encoder = new TextEncoder();

  interface Entry {
    nameBytes: Uint8Array;
    dataBytes: Uint8Array;
    crc: number;
    localOffset: number;
  }

  const entries: Entry[] = [];
  const parts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);

    // Local file header (30 bytes) + name + data
    const header = new ArrayBuffer(30);
    const dv = new DataView(header);
    writeUint32LE(dv, 0, 0x04034b50); // signature
    writeUint16LE(dv, 4, 20);          // version needed
    writeUint16LE(dv, 6, 0);           // flags
    writeUint16LE(dv, 8, 0);           // compression: stored
    writeUint16LE(dv, 10, 0);          // mod time
    writeUint16LE(dv, 12, 0);          // mod date
    writeUint32LE(dv, 14, crc);        // CRC-32
    writeUint32LE(dv, 18, dataBytes.length); // compressed size
    writeUint32LE(dv, 22, dataBytes.length); // uncompressed size
    writeUint16LE(dv, 26, nameBytes.length); // file name length
    writeUint16LE(dv, 28, 0);          // extra field length

    entries.push({ nameBytes, dataBytes, crc, localOffset: offset });

    const localHeader = new Uint8Array(header);
    parts.push(localHeader, nameBytes, dataBytes);
    offset += 30 + nameBytes.length + dataBytes.length;
  }

  // Central directory
  const cdStart = offset;
  for (const entry of entries) {
    const cd = new ArrayBuffer(46);
    const dv = new DataView(cd);
    writeUint32LE(dv, 0, 0x02014b50);  // CD signature
    writeUint16LE(dv, 4, 20);           // version made by
    writeUint16LE(dv, 6, 20);           // version needed
    writeUint16LE(dv, 8, 0);            // flags
    writeUint16LE(dv, 10, 0);           // compression
    writeUint16LE(dv, 12, 0);           // mod time
    writeUint16LE(dv, 14, 0);           // mod date
    writeUint32LE(dv, 16, entry.crc);
    writeUint32LE(dv, 20, entry.dataBytes.length);
    writeUint32LE(dv, 24, entry.dataBytes.length);
    writeUint16LE(dv, 28, entry.nameBytes.length);
    writeUint16LE(dv, 30, 0);           // extra
    writeUint16LE(dv, 32, 0);           // comment
    writeUint16LE(dv, 34, 0);           // disk start
    writeUint16LE(dv, 36, 0);           // internal attr
    writeUint32LE(dv, 38, 0);           // external attr
    writeUint32LE(dv, 42, entry.localOffset);

    parts.push(new Uint8Array(cd), entry.nameBytes);
    offset += 46 + entry.nameBytes.length;
  }

  // End of central directory
  const eocd = new ArrayBuffer(22);
  const dv2 = new DataView(eocd);
  writeUint32LE(dv2, 0, 0x06054b50);  // EOCD signature
  writeUint16LE(dv2, 4, 0);            // disk number
  writeUint16LE(dv2, 6, 0);            // start disk
  writeUint16LE(dv2, 8, entries.length);
  writeUint16LE(dv2, 10, entries.length);
  writeUint32LE(dv2, 12, offset - cdStart);
  writeUint32LE(dv2, 16, cdStart);
  writeUint16LE(dv2, 20, 0);           // comment length

  parts.push(new Uint8Array(eocd));

  return new Blob(parts, { type: "application/zip" });
}

// ---------------------------------------------------------------------------
// Trigger a browser download
// ---------------------------------------------------------------------------

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Basic syntax highlighting
// ---------------------------------------------------------------------------

/**
 * Apply very basic HTML-based syntax highlighting for TypeScript and JSON.
 * This avoids external highlighting libraries while keeping the output readable.
 */
function highlight(code: string, language: string): string {
  // Escape HTML entities first
  const escaped = code
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  if (language === "json") {
    return escaped
      // String values and keys
      .replace(/("(?:[^"\\]|\\.)*")/g, '<span class="text-green-400">$1</span>')
      // Numbers
      .replace(/:\s*(-?\d+\.?\d*)/g, ': <span class="text-blue-400">$1</span>')
      // Booleans/null
      .replace(/:\s*(true|false|null)/g, ': <span class="text-yellow-400">$1</span>');
  }

  if (language === "typescript") {
    return escaped
      // Template literals (before other replacements)
      .replace(/(`(?:[^`\\]|\\.)*`)/g, '<span class="text-green-400">$1</span>')
      // Double-quoted strings
      .replace(/("(?:[^"\\]|\\.)*")/g, '<span class="text-green-400">$1</span>')
      // Single-quoted strings
      .replace(/('(?:[^'\\]|\\.)*')/g, '<span class="text-green-400">$1</span>')
      // Keywords
      .replace(
        /\b(import|export|from|const|let|var|function|async|await|return|default|throw|new|if|else|for|of|in|true|false|null|undefined|type|interface)\b/g,
        '<span class="text-purple-400">$1</span>',
      )
      // Comments
      .replace(/(\/\/[^\n]*)/g, '<span class="text-gray-500">$1</span>');
  }

  return escaped;
}

// ---------------------------------------------------------------------------
// File icon
// ---------------------------------------------------------------------------

function FileIcon({ path }: { path: string }) {
  const ext = path.split(".").pop() ?? "";
  const isTs = ext === "ts" || ext === "tsx";
  const isJson = ext === "json";

  return (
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
      className={cn(
        "shrink-0",
        isTs ? "text-blue-400" : isJson ? "text-yellow-400" : "text-muted-foreground",
      )}
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Copy button with "Copied!" feedback
// ---------------------------------------------------------------------------

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {
      // Clipboard API unavailable; silently ignore
    });
  }, [text]);

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={handleCopy}
      aria-label={copied ? "Copied to clipboard" : "Copy to clipboard"}
      className="h-7 gap-1.5 px-2 text-xs"
    >
      {copied ? (
        <>
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 11 3 3L22 4" />
          </svg>
          Copied
        </>
      ) : (
        <>
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
          </svg>
          Copy
        </>
      )}
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export interface CodeViewPanelProps {
  files: GeneratedFile[];
  agentSlug?: string;
}

export function CodeViewPanel({ files, agentSlug = "agent" }: CodeViewPanelProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  const activeFile = files[activeIndex] ?? files[0];

  function handleDownloadFile(file: GeneratedFile) {
    const blob = new Blob([file.content], { type: "text/plain;charset=utf-8" });
    const filename = file.path.replace(/^.*\//, ""); // basename
    triggerDownload(blob, filename);
  }

  function handleDownloadAll() {
    const zipBlob = buildZip(files.map((f) => ({ path: f.path, content: f.content })));
    triggerDownload(zipBlob, `${agentSlug}-agent.zip`);
  }

  if (files.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
        <p className="text-sm">No files generated yet.</p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 overflow-hidden rounded-lg border border-border bg-[#1e1e2e]">
      {/* ------------------------------------------------------------------ */}
      {/* Left: file tree sidebar                                             */}
      {/* ------------------------------------------------------------------ */}
      <aside className="flex w-44 shrink-0 flex-col border-r border-border/40 bg-[#181825] py-2">
        <div className="flex items-center justify-between px-3 pb-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/60">
            Files
          </span>
        </div>

        <nav className="flex flex-col gap-0.5 px-1.5">
          {files.map((file, index) => (
            <button
              key={file.path}
              type="button"
              onClick={() => setActiveIndex(index)}
              className={cn(
                "flex items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors",
                activeIndex === index
                  ? "bg-primary/20 text-primary"
                  : "text-muted-foreground hover:bg-muted/20 hover:text-foreground",
              )}
              aria-current={activeIndex === index ? "true" : undefined}
            >
              <FileIcon path={file.path} />
              <span className="truncate font-mono">{file.path.replace(/^src\//, "")}</span>
            </button>
          ))}
        </nav>

        <div className="mt-auto border-t border-border/40 p-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDownloadAll}
            className="w-full gap-1.5 text-xs"
            aria-label="Download all files as zip archive"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" x2="12" y1="15" y2="3" />
            </svg>
            Download All
          </Button>
        </div>
      </aside>

      {/* ------------------------------------------------------------------ */}
      {/* Right: code viewer                                                  */}
      {/* ------------------------------------------------------------------ */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Tab bar + actions */}
        <div className="flex shrink-0 items-center gap-0 border-b border-border/40 bg-[#181825]">
          {/* Tabs (scrollable) */}
          <div className="flex min-w-0 flex-1 items-end overflow-x-auto" role="tablist" aria-label="Generated files">
            {files.map((file, index) => (
              <button
                key={file.path}
                role="tab"
                aria-selected={activeIndex === index}
                type="button"
                onClick={() => setActiveIndex(index)}
                className={cn(
                  "shrink-0 border-b-2 px-3 py-2 font-mono text-xs transition-colors",
                  activeIndex === index
                    ? "border-primary bg-[#1e1e2e] text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {file.path.split("/").pop()}
              </button>
            ))}
          </div>

          {/* Per-file actions */}
          {activeFile && (
            <div className="flex shrink-0 items-center gap-1 pr-2">
              <CopyButton text={activeFile.content} />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleDownloadFile(activeFile)}
                className="h-7 gap-1.5 px-2 text-xs"
                aria-label={`Download ${activeFile.path}`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" x2="12" y1="15" y2="3" />
                </svg>
                Download
              </Button>
            </div>
          )}
        </div>

        {/* Code content */}
        {activeFile && (
          <div
            role="tabpanel"
            aria-label={`Contents of ${activeFile.path}`}
            className="flex-1 overflow-auto"
          >
            <pre className="min-h-full p-4 font-mono text-xs leading-relaxed text-foreground/90">
              <code
                // eslint-disable-next-line react/no-danger
                dangerouslySetInnerHTML={{
                  __html: highlight(activeFile.content, activeFile.language),
                }}
              />
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
