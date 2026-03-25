/**
 * StorageService — MVP local filesystem storage for uploaded documents.
 *
 * In production this would be replaced with an S3 / GCS / Azure Blob adapter.
 * The interface is intentionally kept storage-agnostic so the swap is minimal.
 *
 * Files are stored under:
 *   {UPLOADS_DIR}/{workspaceId}/{kbId}/{sanitised-fileName}
 *
 * UPLOADS_DIR defaults to ./uploads and can be overridden via the
 * UPLOADS_DIR environment variable.
 */
import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

/** Maximum allowed upload size: 50 MB */
export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024;

/** MIME types accepted for document upload. */
export const ALLOWED_MIME_TYPES: ReadonlySet<string> = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/csv',
  'application/json',
  'application/octet-stream', // generic fallback; validated via extension below
]);

/** File extensions accepted for document upload. */
export const ALLOWED_EXTENSIONS: ReadonlySet<string> = new Set([
  '.pdf',
  '.txt',
  '.md',
  '.docx',
  '.csv',
  '.json',
]);

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly uploadsDir: string;

  constructor() {
    this.uploadsDir = process.env.UPLOADS_DIR ?? path.resolve(process.cwd(), 'uploads');
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Persist a file buffer to the local filesystem.
   *
   * @param key - Relative storage key (from generateKey).
   * @param buffer - Raw file bytes.
   * @param _contentType - MIME type (reserved for future S3 Content-Type header).
   * @returns The absolute path of the stored file (serves as the storage URL).
   */
  async store(key: string, buffer: Buffer, _contentType: string): Promise<string> {
    const absolutePath = this.absolutePath(key);
    const dir = path.dirname(absolutePath);

    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(absolutePath, buffer);

    this.logger.debug(`Stored file: ${absolutePath} (${buffer.length} bytes)`);
    return absolutePath;
  }

  /**
   * Read a previously stored file back into a Buffer.
   *
   * @param key - Relative storage key (from generateKey).
   * @returns File contents as a Buffer.
   * @throws Error if the file does not exist.
   */
  async retrieve(key: string): Promise<Buffer> {
    const absolutePath = this.absolutePath(key);
    const data = await fs.promises.readFile(absolutePath);
    return data;
  }

  /**
   * Delete a stored file.  No-ops silently if the file does not exist.
   *
   * @param key - Relative storage key (from generateKey).
   */
  async delete(key: string): Promise<void> {
    const absolutePath = this.absolutePath(key);
    try {
      await fs.promises.unlink(absolutePath);
      this.logger.debug(`Deleted file: ${absolutePath}`);
    } catch (err: unknown) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code !== 'ENOENT') {
        throw err;
      }
      // File already gone — treat as success
    }
  }

  /**
   * Generate a deterministic, filesystem-safe storage key for a document.
   *
   * @param workspaceId - Workspace UUID.
   * @param kbId - Knowledge base UUID.
   * @param fileName - Original filename (will be sanitised).
   * @returns Relative key in the form `{workspaceId}/{kbId}/{sanitisedFileName}`.
   */
  generateKey(workspaceId: string, kbId: string, fileName: string): string {
    const sanitised = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    return `${workspaceId}/${kbId}/${sanitised}`;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private absolutePath(key: string): string {
    return path.join(this.uploadsDir, key);
  }
}
