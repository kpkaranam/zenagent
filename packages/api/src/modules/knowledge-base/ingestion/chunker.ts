/**
 * Text chunker — splits document content into overlapping chunks for embedding.
 *
 * Uses a recursive character splitting strategy that tries to preserve natural
 * text boundaries:
 *   1. Paragraph breaks (\n\n)
 *   2. Single newlines (\n)
 *   3. Sentence endings (". ")
 *   4. Word boundaries (" ")
 *   5. Characters (last resort)
 *
 * Each chunk is annotated with its sequential index and metadata from the
 * source document so it can be stored and retrieved correctly.
 */

/** A single text chunk ready for embedding. */
export interface Chunk {
  /** Extracted text content of this chunk. */
  content: string;
  /** Zero-based sequential position within the source document. */
  index: number;
  /** Metadata carried forward from the document and added during chunking. */
  metadata: Record<string, unknown>;
}

/** Options controlling chunk size and overlap behaviour. */
export interface ChunkOptions {
  /** Target maximum character length for each chunk. */
  chunkSize: number;
  /** Number of characters to overlap between consecutive chunks. */
  chunkOverlap: number;
}

// Ordered list of separator strings to try when splitting.
const SEPARATORS = ['\n\n', '\n', '. ', ' ', ''];

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Split a document's text content into overlapping chunks.
 *
 * @param content - Full plain-text content of the document.
 * @param options - chunkSize and chunkOverlap settings.
 * @returns Ordered array of chunks (may be empty if content is empty).
 */
export function chunkDocument(content: string, options: ChunkOptions): Chunk[] {
  const { chunkSize, chunkOverlap } = options;

  if (!content || content.trim().length === 0) {
    return [];
  }

  // Clamp overlap to be less than chunkSize to avoid infinite loops
  const overlap = Math.min(chunkOverlap, chunkSize - 1);

  // Content fits in a single chunk — no splitting needed
  if (content.length <= chunkSize) {
    return [{ content, index: 0, metadata: { chunkSize: content.length } }];
  }

  const rawChunks = splitRecursive(content, chunkSize, overlap, SEPARATORS);

  return rawChunks.map((text, idx) => ({
    content: text,
    index: idx,
    metadata: { chunkSize: text.length },
  }));
}

// ---------------------------------------------------------------------------
// Core recursive splitting
// ---------------------------------------------------------------------------

/**
 * Recursively split text using the first separator that produces chunks
 * small enough. Falls back to the next separator when a piece is still
 * too large.
 *
 * @param text       - Text to split.
 * @param chunkSize  - Maximum character length per chunk.
 * @param overlap    - Character overlap between consecutive chunks.
 * @param separators - Ordered list of separators to try.
 * @returns Array of text strings each <= chunkSize characters.
 */
function splitRecursive(
  text: string,
  chunkSize: number,
  overlap: number,
  separators: string[],
): string[] {
  const [separator, ...remainingSeparators] = separators;

  // Last resort: hard character split
  if (separator === undefined || separator === '') {
    return hardSplit(text, chunkSize, overlap);
  }

  // Split on this separator; filter out empty segments
  const parts = text.split(separator).filter((p) => p.length > 0);

  if (parts.length <= 1) {
    // This separator doesn't split anything — try the next one
    return splitRecursive(text, chunkSize, overlap, remainingSeparators);
  }

  // Merge small adjacent parts and recursively split large ones
  const merged = mergeParts(parts, separator, chunkSize, overlap);

  // Any piece still too large needs further splitting
  const result: string[] = [];
  for (const piece of merged) {
    if (piece.length <= chunkSize) {
      result.push(piece);
    } else {
      const sub = splitRecursive(piece, chunkSize, overlap, remainingSeparators);
      result.push(...sub);
    }
  }

  return result;
}

/**
 * Merge adjacent split parts back together until adding the next part would
 * exceed chunkSize. When a chunk is emitted its tail is carried forward as
 * the overlap for the next chunk.
 */
function mergeParts(
  parts: string[],
  separator: string,
  chunkSize: number,
  overlap: number,
): string[] {
  const chunks: string[] = [];
  let current = '';

  for (const part of parts) {
    const candidate = current ? current + separator + part : part;

    if (candidate.length <= chunkSize) {
      current = candidate;
    } else {
      if (current) {
        chunks.push(current);
        // Start next chunk with the overlap tail of the previous chunk
        current = buildOverlap(current, overlap) + separator + part;
        // If the new current still exceeds chunkSize we let the caller handle it
      } else {
        // Single part is already too large — emit as-is (caller will re-split)
        chunks.push(part);
        current = '';
      }
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

/**
 * Return the trailing `overlap` characters of a string (the overlap tail).
 * Tries to align to a word boundary to avoid cutting mid-word.
 */
function buildOverlap(text: string, overlap: number): string {
  if (overlap <= 0 || text.length <= overlap) {
    return text;
  }

  const tail = text.slice(-overlap);
  // Find the first space in the tail to align to a word boundary
  const spaceIdx = tail.indexOf(' ');
  return spaceIdx > 0 ? tail.slice(spaceIdx + 1) : tail;
}

/**
 * Hard character split — used when no separator works.
 * Produces chunks of exactly chunkSize with the configured overlap.
 */
function hardSplit(text: string, chunkSize: number, overlap: number): string[] {
  const chunks: string[] = [];
  let start = 0;

  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.slice(start, end));

    if (end === text.length) break;
    start = end - overlap;
    if (start <= 0) start = end; // guard against zero/negative stride
  }

  return chunks;
}
