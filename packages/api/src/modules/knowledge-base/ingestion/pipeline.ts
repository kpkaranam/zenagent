/**
 * IngestionPipeline — orchestrates the full document ingestion flow.
 *
 * Steps:
 *   1. Load document record from DB
 *   2. Retrieve raw file buffer from storage
 *   3. Parse document → extract plain text
 *   4. Chunk text → array of overlapping chunks
 *   5. Generate embeddings for all chunks (auto-batched)
 *   6. Store chunks + embeddings in document_chunks table
 *   7. Update document status to 'indexed', set chunkCount
 *   8. Increment knowledge base totalChunks counter
 *
 * Error handling:
 *   Any failure during steps 2-8 sets the document status to 'failed'
 *   with a human-readable errorMessage.
 *
 * TODO (BullMQ): For production, replace the synchronous invocation in
 * KnowledgeBaseService.uploadDocument with a BullMQ job that calls
 * IngestionPipeline.ingestDocument(documentId, workspaceId) in a worker
 * process. This decouples upload latency from ingestion time and allows
 * retries, concurrency limits, and progress tracking.
 */
import { Injectable, Logger } from '@nestjs/common';
import { eq, and, sql } from 'drizzle-orm';
import { createDb, documents, documentChunks, knowledgeBases } from '@zenagent/db';
import type { Database } from '@zenagent/db';
import { StorageService } from '../storage.service.js';
import { parseDocument } from './parser.js';
import { chunkDocument } from './chunker.js';
import { EmbeddingService } from './embedder.js';
import * as path from 'path';

@Injectable()
export class IngestionPipeline {
  private readonly logger = new Logger(IngestionPipeline.name);
  private readonly db: Database = createDb(process.env.DATABASE_URL!);

  constructor(
    private readonly storageService: StorageService,
    private readonly embeddingService: EmbeddingService,
  ) {}

  /**
   * Run the full ingestion pipeline for a single document.
   *
   * The document must already exist in the DB with status 'pending'.
   * On success its status is set to 'indexed'; on any error to 'failed'.
   *
   * @param documentId  - UUID of the document to ingest.
   * @param workspaceId - UUID of the owning workspace (for logging/scoping).
   */
  async ingestDocument(documentId: string, workspaceId: string): Promise<void> {
    this.logger.log(`Starting ingestion for document ${documentId} (workspace ${workspaceId})`);

    // ── Step 1: Load document record ─────────────────────────────────────────
    const [doc] = await this.db
      .select()
      .from(documents)
      .where(eq(documents.id, documentId))
      .limit(1);

    if (!doc) {
      this.logger.error(`Document ${documentId} not found — cannot ingest`);
      return;
    }

    // Mark as processing
    await this.db
      .update(documents)
      .set({ status: 'processing' })
      .where(eq(documents.id, documentId));

    try {
      // ── Step 2: Retrieve file from storage ─────────────────────────────────
      const buffer = await this.storageService.retrieve(doc.storageKey);

      // ── Step 3: Parse document ─────────────────────────────────────────────
      const fileExt = path.extname(doc.fileName).toLowerCase();
      const parsed = await parseDocument(buffer, fileExt);

      this.logger.debug(
        `Parsed document ${documentId}: ${parsed.content.length} chars (ext: ${fileExt})`,
      );

      // ── Step 4: Load KB settings and chunk text ────────────────────────────
      const [kb] = await this.db
        .select({
          id: knowledgeBases.id,
          chunkSize: knowledgeBases.chunkSize,
          chunkOverlap: knowledgeBases.chunkOverlap,
          embeddingModel: knowledgeBases.embeddingModel,
        })
        .from(knowledgeBases)
        .where(eq(knowledgeBases.id, doc.knowledgeBaseId))
        .limit(1);

      if (!kb) {
        throw new Error(`Knowledge base ${doc.knowledgeBaseId} not found for document ${documentId}`);
      }

      const chunks = chunkDocument(parsed.content, {
        chunkSize: kb.chunkSize,
        chunkOverlap: kb.chunkOverlap,
      });

      this.logger.debug(`Chunked document ${documentId} into ${chunks.length} chunk(s)`);

      if (chunks.length === 0) {
        // Empty content — mark as indexed with zero chunks
        await this.finaliseDocument(documentId, doc.knowledgeBaseId, 0);
        return;
      }

      // ── Step 5: Generate embeddings ────────────────────────────────────────
      const texts = chunks.map((c) => c.content);
      const embeddings = await this.embeddingService.embed(texts, kb.embeddingModel);

      this.logger.debug(`Generated ${embeddings.length} embeddings for document ${documentId}`);

      // ── Step 6: Store chunks + embeddings ─────────────────────────────────
      const chunkRows = chunks.map((chunk, i) => ({
        documentId,
        knowledgeBaseId: doc.knowledgeBaseId,
        content: chunk.content,
        embedding: embeddings[i] ?? null,
        chunkIndex: chunk.index,
        metadata: {
          ...chunk.metadata,
          ...parsed.metadata,
        },
      }));

      // Insert in batches of 500 to avoid query size limits
      const INSERT_BATCH = 500;
      for (let i = 0; i < chunkRows.length; i += INSERT_BATCH) {
        await this.db.insert(documentChunks).values(chunkRows.slice(i, i + INSERT_BATCH));
      }

      // ── Steps 7 & 8: Update document + KB counters ─────────────────────────
      await this.finaliseDocument(documentId, doc.knowledgeBaseId, chunks.length);

      this.logger.log(
        `Ingestion complete for document ${documentId}: ${chunks.length} chunk(s) stored`,
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Ingestion failed for document ${documentId}: ${message}`);

      await this.db
        .update(documents)
        .set({ status: 'failed', errorMessage: message })
        .where(eq(documents.id, documentId));
    }
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Mark a document as indexed, update its chunkCount, and increment the
   * knowledge base totalChunks counter.
   *
   * @param documentId      - Document UUID.
   * @param knowledgeBaseId - Knowledge base UUID.
   * @param chunkCount      - Number of chunks stored.
   */
  private async finaliseDocument(
    documentId: string,
    knowledgeBaseId: string,
    chunkCount: number,
  ): Promise<void> {
    await this.db
      .update(documents)
      .set({ status: 'indexed', chunkCount })
      .where(eq(documents.id, documentId));

    await this.db
      .update(knowledgeBases)
      .set({
        totalChunks: sql`${knowledgeBases.totalChunks} + ${chunkCount}`,
        updatedAt: new Date(),
      })
      .where(eq(knowledgeBases.id, knowledgeBaseId));
  }
}
