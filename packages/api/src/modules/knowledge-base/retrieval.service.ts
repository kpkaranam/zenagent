/**
 * RetrievalService — vector similarity search for RAG (Retrieval-Augmented Generation).
 *
 * Uses pgvector cosine distance to find the most relevant document chunks for a
 * given query. Results are ranked by similarity score and filtered by a minimum
 * threshold before being returned to the caller.
 *
 * Typical usage:
 *   1. Call search() to retrieve the top-k chunks relevant to a user query.
 *   2. Pass the results to buildContext() to format them as a numbered reference
 *      string ready for LLM injection.
 */
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { eq, and, sql } from 'drizzle-orm';
import { createDb, knowledgeBases } from '@zenagent/db';
import type { Database } from '@zenagent/db';
import { EmbeddingService } from './ingestion/embedder.js';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** A single retrieved chunk with its similarity score and provenance info. */
export interface RetrievalResult {
  /** The text content of the chunk. */
  content: string;
  /** Cosine similarity score in the range [0, 1]. Higher is more relevant. */
  score: number;
  /** UUID of the parent document. */
  documentId: string;
  /** Original filename of the parent document. */
  documentName: string;
  /** Zero-based index of this chunk within the document. */
  chunkIndex: number;
  /** Optional metadata (page number, section, etc.) stored alongside the chunk. */
  metadata: Record<string, unknown>;
}

/** Parameters accepted by {@link RetrievalService.search}. */
export interface SearchParams {
  /** UUID of the knowledge base to search within. */
  knowledgeBaseId: string;
  /** Natural-language query to embed and search. */
  query: string;
  /** Maximum number of results to return. Defaults to 5. */
  topK?: number;
  /** Minimum similarity score [0, 1] below which results are discarded. Defaults to 0.7. */
  minScore?: number;
  /** Workspace UUID — used to verify the KB belongs to this workspace. */
  workspaceId: string;
}

// ---------------------------------------------------------------------------
// Raw DB row type for the similarity query
// ---------------------------------------------------------------------------

interface RawChunkRow {
  id: string;
  documentId: string;
  content: string;
  chunkIndex: number;
  metadata: Record<string, unknown> | null;
  score: number | string;
  fileName: string;
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

@Injectable()
export class RetrievalService {
  private readonly logger = new Logger(RetrievalService.name);
  private readonly db: Database = createDb(process.env.DATABASE_URL!);

  constructor(private readonly embeddingService: EmbeddingService) {}

  // -------------------------------------------------------------------------
  // Public methods
  // -------------------------------------------------------------------------

  /**
   * Search for the most relevant chunks in a knowledge base using vector
   * cosine similarity.
   *
   * Steps:
   *  1. Verify the knowledge base exists and belongs to the given workspace.
   *  2. Generate an embedding vector for the query text.
   *  3. Execute a pgvector ORDER BY cosine distance query with a LIMIT.
   *  4. Filter results below minScore.
   *  5. Return results sorted by descending score.
   *
   * @param params - Search parameters.
   * @returns Array of {@link RetrievalResult} sorted best-first.
   * @throws NotFoundException if the knowledge base is not found in the workspace.
   */
  async search(params: SearchParams): Promise<RetrievalResult[]> {
    const { knowledgeBaseId, query, workspaceId } = params;
    const topK = params.topK ?? 5;
    const minScore = params.minScore ?? 0.7;

    // 1. Verify KB ownership
    const [kb] = await this.db
      .select({ id: knowledgeBases.id })
      .from(knowledgeBases)
      .where(
        and(
          eq(knowledgeBases.id, knowledgeBaseId),
          eq(knowledgeBases.workspaceId, workspaceId),
        ),
      )
      .limit(1);

    if (!kb) {
      throw new NotFoundException(`Knowledge base ${knowledgeBaseId} not found`);
    }

    // 2. Embed the query (EmbeddingService.embed takes string[] and returns number[][])
    const [queryEmbedding] = await this.embeddingService.embed([query]);

    if (!queryEmbedding || queryEmbedding.length === 0) {
      this.logger.warn(`Empty embedding returned for query; returning no results`);
      return [];
    }

    // 3. Execute pgvector cosine similarity search.
    //    1 - (embedding <=> queryVector) gives cosine similarity (0 = orthogonal, 1 = identical).
    //    We embed the vector inline as a literal for maximum compatibility.
    const vectorLiteral = `'[${queryEmbedding.join(',')}]'::vector`;

    const rawResult = await this.db.execute<RawChunkRow>(
      sql.raw(`
        SELECT
          dc.id,
          dc.document_id        AS "documentId",
          dc.content,
          dc.chunk_index        AS "chunkIndex",
          dc.metadata,
          1 - (dc.embedding <=> ${vectorLiteral}) AS score,
          d.file_name           AS "fileName"
        FROM document_chunks dc
        INNER JOIN documents d ON d.id = dc.document_id
        WHERE dc.knowledge_base_id = '${knowledgeBaseId}'
          AND dc.embedding IS NOT NULL
        ORDER BY dc.embedding <=> ${vectorLiteral}
        LIMIT ${topK}
      `),
    );

    // Drizzle's execute() returns either an array or a { rows } object
    const rows: RawChunkRow[] = Array.isArray(rawResult)
      ? (rawResult as RawChunkRow[])
      : ((rawResult as { rows: RawChunkRow[] }).rows ?? []);

    // 4. Filter by minScore and map to clean response type
    const filtered = rows
      .filter((row) => Number(row.score) >= minScore)
      .map((row): RetrievalResult => ({
        content: row.content,
        score: Number(row.score),
        documentId: row.documentId,
        documentName: row.fileName,
        chunkIndex: row.chunkIndex,
        metadata: (row.metadata as Record<string, unknown>) ?? {},
      }));

    // 5. Sort descending by score (SQL ORDER BY is ascending distance = descending similarity)
    filtered.sort((a, b) => b.score - a.score);

    this.logger.debug(
      `Search in KB ${knowledgeBaseId}: ${filtered.length}/${rows.length} results ` +
        `(topK=${topK}, minScore=${minScore})`,
    );

    return filtered;
  }

  /**
   * Format retrieved chunks into a numbered reference string for LLM injection.
   *
   * Each chunk is wrapped with a source header line:
   * ```
   * [Source 1: document-name.pdf, page 3]
   * <chunk content>
   *
   * [Source 2: faq.md, section 5]
   * <chunk content>
   * ```
   *
   * Uses the `page` or `section` key from metadata when available, otherwise
   * falls back to "chunk N" using the zero-based chunkIndex.
   *
   * @param results - Retrieval results from {@link search}.
   * @returns A formatted multi-line string, or empty string if results is empty.
   */
  buildContext(results: RetrievalResult[]): string {
    if (results.length === 0) return '';

    return results
      .map((result, index) => {
        const metadata = result.metadata as Record<string, unknown>;
        const locationHint = metadata['page']
          ? `page ${String(metadata['page'])}`
          : metadata['section']
            ? `section ${String(metadata['section'])}`
            : `chunk ${result.chunkIndex}`;

        const header = `[Source ${index + 1}: ${result.documentName}, ${locationHint}]`;
        return `${header}\n${result.content}`;
      })
      .join('\n\n');
  }
}
