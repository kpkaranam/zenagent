/**
 * KnowledgeBase service.
 *
 * Manages knowledge base CRUD and document upload/storage.
 * Document chunking and embedding are handled by a separate async pipeline
 * (not implemented here — documents are created with status 'pending').
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { eq, and, sql } from 'drizzle-orm';
import { createDb, knowledgeBases, documents, documentChunks } from '@zenagent/db';
import type { Database } from '@zenagent/db';
import * as path from 'path';
import {
  StorageService,
  MAX_FILE_SIZE_BYTES,
  ALLOWED_EXTENSIONS,
} from './storage.service.js';
import type { CreateKnowledgeBaseDto, UpdateKnowledgeBaseDto } from './knowledge-base.dto.js';

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

export interface KnowledgeBaseResponse {
  id: string;
  agentId: string;
  workspaceId: string;
  name: string;
  embeddingModel: string;
  embeddingDimensions: number;
  chunkSize: number;
  chunkOverlap: number;
  totalDocuments: number;
  totalChunks: number;
  totalSizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentResponse {
  id: string;
  knowledgeBaseId: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  storageKey: string;
  status: string;
  chunkCount: number;
  errorMessage: string | null;
  createdAt: string;
}

export interface UploadFileInput {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  size: number;
}

@Injectable()
export class KnowledgeBaseService {
  private readonly logger = new Logger(KnowledgeBaseService.name);
  private readonly db: Database = createDb(process.env.DATABASE_URL!);

  constructor(private readonly storageService: StorageService) {}

  // -------------------------------------------------------------------------
  // Knowledge base CRUD
  // -------------------------------------------------------------------------

  /**
   * Create a new knowledge base attached to an agent.
   *
   * Defaults: embeddingModel = text-embedding-3-small, chunkSize = 1000, chunkOverlap = 200.
   *
   * @param agentId - Agent UUID this KB is attached to.
   * @param workspaceId - Workspace UUID (ownership scope).
   * @param data - Name and optional configuration overrides.
   * @returns The created knowledge base record.
   */
  async createKnowledgeBase(
    agentId: string,
    workspaceId: string,
    data: CreateKnowledgeBaseDto,
  ): Promise<KnowledgeBaseResponse> {
    const [kb] = await this.db
      .insert(knowledgeBases)
      .values({
        agentId,
        workspaceId,
        name: data.name,
        embeddingModel: data.embeddingModel ?? 'text-embedding-3-small',
        chunkSize: data.chunkSize ?? 1000,
        chunkOverlap: data.chunkOverlap ?? 200,
      })
      .returning();

    this.logger.log(`Created knowledge base ${kb.id} for agent ${agentId} in workspace ${workspaceId}`);
    return this.formatKb(kb);
  }

  /**
   * Get a knowledge base by ID, scoped to the workspace.
   *
   * @param kbId - Knowledge base UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @returns Knowledge base record.
   * @throws NotFoundException if not found or workspace mismatch.
   */
  async getKnowledgeBase(kbId: string, workspaceId: string): Promise<KnowledgeBaseResponse> {
    const [kb] = await this.db
      .select()
      .from(knowledgeBases)
      .where(and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.workspaceId, workspaceId)))
      .limit(1);

    if (!kb) {
      throw new NotFoundException(`Knowledge base ${kbId} not found`);
    }

    return this.formatKb(kb);
  }

  /**
   * List knowledge bases for a workspace with optional agentId filter.
   *
   * @param workspaceId - Workspace UUID.
   * @param filters - Optional agentId to narrow results.
   * @returns Array of knowledge base records.
   */
  async listKnowledgeBases(
    workspaceId: string,
    filters?: { agentId?: string },
  ): Promise<KnowledgeBaseResponse[]> {
    const conditions = [eq(knowledgeBases.workspaceId, workspaceId)];

    if (filters?.agentId) {
      conditions.push(eq(knowledgeBases.agentId, filters.agentId));
    }

    const rows = await this.db
      .select()
      .from(knowledgeBases)
      .where(and(...conditions))
      .orderBy(knowledgeBases.createdAt);

    return rows.map((row) => this.formatKb(row));
  }

  /**
   * Update a knowledge base's name and/or chunking settings.
   *
   * @param kbId - Knowledge base UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @param data - Fields to update.
   * @returns Updated knowledge base record.
   * @throws NotFoundException if not found.
   */
  async updateKnowledgeBase(
    kbId: string,
    workspaceId: string,
    data: UpdateKnowledgeBaseDto,
  ): Promise<KnowledgeBaseResponse> {
    const [existing] = await this.db
      .select({ id: knowledgeBases.id })
      .from(knowledgeBases)
      .where(and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.workspaceId, workspaceId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundException(`Knowledge base ${kbId} not found`);
    }

    const updateValues: Partial<typeof knowledgeBases.$inferInsert> & { updatedAt: Date } = {
      updatedAt: new Date(),
    };

    if (data.name !== undefined) updateValues.name = data.name;
    if (data.chunkSize !== undefined) updateValues.chunkSize = data.chunkSize;
    if (data.chunkOverlap !== undefined) updateValues.chunkOverlap = data.chunkOverlap;

    const [updated] = await this.db
      .update(knowledgeBases)
      .set(updateValues)
      .where(and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.workspaceId, workspaceId)))
      .returning();

    this.logger.log(`Updated knowledge base ${kbId} in workspace ${workspaceId}`);
    return this.formatKb(updated);
  }

  /**
   * Delete a knowledge base and all its documents and chunks.
   *
   * Cascading deletes are handled by DB foreign key constraints (onDelete: cascade).
   * Physical files stored on disk/S3 are deleted explicitly before the DB record.
   *
   * @param kbId - Knowledge base UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @throws NotFoundException if not found.
   */
  async deleteKnowledgeBase(kbId: string, workspaceId: string): Promise<void> {
    const [existing] = await this.db
      .select({ id: knowledgeBases.id })
      .from(knowledgeBases)
      .where(and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.workspaceId, workspaceId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundException(`Knowledge base ${kbId} not found`);
    }

    // Fetch all document storage keys so we can delete the physical files
    const docs = await this.db
      .select({ id: documents.id, storageKey: documents.storageKey })
      .from(documents)
      .where(eq(documents.knowledgeBaseId, kbId));

    // Delete physical files (best-effort; DB cascade handles the records)
    await Promise.allSettled(
      docs.map((doc) => this.storageService.delete(doc.storageKey)),
    );

    // The DB cascade (onDelete: cascade) will remove documents + document_chunks
    await this.db
      .delete(knowledgeBases)
      .where(and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.workspaceId, workspaceId)));

    this.logger.log(`Deleted knowledge base ${kbId} (${docs.length} documents removed)`);
  }

  // -------------------------------------------------------------------------
  // Document management
  // -------------------------------------------------------------------------

  /**
   * Upload a document to a knowledge base.
   *
   * Validates file type and size, stores the file, and creates a document
   * record with status 'pending' (ready for the async ingestion pipeline).
   *
   * @param kbId - Knowledge base UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @param file - File metadata and raw buffer.
   * @returns The created document record.
   * @throws NotFoundException if the KB is not found.
   * @throws BadRequestException if the file type or size is invalid.
   */
  async uploadDocument(
    kbId: string,
    workspaceId: string,
    file: UploadFileInput,
  ): Promise<DocumentResponse> {
    // Verify KB ownership
    const [kb] = await this.db
      .select({ id: knowledgeBases.id })
      .from(knowledgeBases)
      .where(and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.workspaceId, workspaceId)))
      .limit(1);

    if (!kb) {
      throw new NotFoundException(`Knowledge base ${kbId} not found`);
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException(
        `File size ${file.size} bytes exceeds the maximum allowed ${MAX_FILE_SIZE_BYTES} bytes (50 MB)`,
      );
    }

    // Validate file extension
    const ext = path.extname(file.originalName).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      throw new BadRequestException(
        `File extension "${ext}" is not allowed. Permitted extensions: ${[...ALLOWED_EXTENSIONS].join(', ')}`,
      );
    }

    // Store the file
    const storageKey = this.storageService.generateKey(workspaceId, kbId, file.originalName);
    await this.storageService.store(storageKey, file.buffer, file.mimeType);

    // Create the document record
    const [doc] = await this.db
      .insert(documents)
      .values({
        knowledgeBaseId: kbId,
        fileName: file.originalName,
        fileType: file.mimeType,
        fileSize: file.size,
        storageKey,
        status: 'pending',
      })
      .returning();

    // Update running totals on the knowledge base
    await this.db
      .update(knowledgeBases)
      .set({
        totalDocuments: sql`${knowledgeBases.totalDocuments} + 1`,
        totalSizeBytes: sql`${knowledgeBases.totalSizeBytes} + ${file.size}`,
        updatedAt: new Date(),
      })
      .where(eq(knowledgeBases.id, kbId));

    this.logger.log(`Uploaded document "${file.originalName}" (${file.size} bytes) to KB ${kbId}`);
    return this.formatDocument(doc);
  }

  /**
   * Get a document's metadata, verifying workspace ownership via the KB.
   *
   * @param documentId - Document UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @returns Document record.
   * @throws NotFoundException if the document or its KB is not found in this workspace.
   */
  async getDocument(documentId: string, workspaceId: string): Promise<DocumentResponse> {
    const rows = await this.db
      .select({
        doc: documents,
      })
      .from(documents)
      .innerJoin(
        knowledgeBases,
        and(
          eq(documents.knowledgeBaseId, knowledgeBases.id),
          eq(knowledgeBases.workspaceId, workspaceId),
        ),
      )
      .where(eq(documents.id, documentId))
      .limit(1);

    if (!rows[0]) {
      throw new NotFoundException(`Document ${documentId} not found`);
    }

    return this.formatDocument(rows[0].doc);
  }

  /**
   * List all documents in a knowledge base.
   *
   * @param kbId - Knowledge base UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @returns Array of document records.
   * @throws NotFoundException if the KB is not found.
   */
  async listDocuments(kbId: string, workspaceId: string): Promise<DocumentResponse[]> {
    // Verify KB ownership first
    const [kb] = await this.db
      .select({ id: knowledgeBases.id })
      .from(knowledgeBases)
      .where(and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.workspaceId, workspaceId)))
      .limit(1);

    if (!kb) {
      throw new NotFoundException(`Knowledge base ${kbId} not found`);
    }

    const rows = await this.db
      .select()
      .from(documents)
      .where(eq(documents.knowledgeBaseId, kbId))
      .orderBy(documents.createdAt);

    return rows.map((row) => this.formatDocument(row));
  }

  /**
   * Delete a document, its chunks, and the stored physical file.
   *
   * Chunk rows are removed by DB cascade (documents.onDelete: cascade on documentChunks).
   * The knowledge base totals are decremented accordingly.
   *
   * @param documentId - Document UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @throws NotFoundException if the document is not found.
   */
  async deleteDocument(documentId: string, workspaceId: string): Promise<void> {
    // Verify document exists within this workspace
    const rows = await this.db
      .select({ doc: documents })
      .from(documents)
      .innerJoin(
        knowledgeBases,
        and(
          eq(documents.knowledgeBaseId, knowledgeBases.id),
          eq(knowledgeBases.workspaceId, workspaceId),
        ),
      )
      .where(eq(documents.id, documentId))
      .limit(1);

    if (!rows[0]) {
      throw new NotFoundException(`Document ${documentId} not found`);
    }

    const doc = rows[0].doc;

    // Count chunks before deletion for the counter update
    const chunkCountResult = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(documentChunks)
      .where(eq(documentChunks.documentId, documentId));

    const chunkCount = Number(chunkCountResult[0]?.count ?? 0);

    // Delete physical file (best-effort)
    await this.storageService.delete(doc.storageKey).catch((err: unknown) => {
      this.logger.warn(`Failed to delete file ${doc.storageKey}: ${String(err)}`);
    });

    // Delete the document record (cascade removes document_chunks)
    await this.db
      .delete(documents)
      .where(eq(documents.id, documentId));

    // Decrement KB totals
    await this.db
      .update(knowledgeBases)
      .set({
        totalDocuments: sql`greatest(${knowledgeBases.totalDocuments} - 1, 0)`,
        totalChunks: sql`greatest(${knowledgeBases.totalChunks} - ${chunkCount}, 0)`,
        totalSizeBytes: sql`greatest(${knowledgeBases.totalSizeBytes} - ${doc.fileSize}, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(knowledgeBases.id, doc.knowledgeBaseId));

    this.logger.log(`Deleted document ${documentId} and ${chunkCount} chunks from KB ${doc.knowledgeBaseId}`);
  }

  // -------------------------------------------------------------------------
  // Formatting helpers
  // -------------------------------------------------------------------------

  private formatKb(kb: typeof knowledgeBases.$inferSelect): KnowledgeBaseResponse {
    return {
      id: kb.id,
      agentId: kb.agentId,
      workspaceId: kb.workspaceId,
      name: kb.name,
      embeddingModel: kb.embeddingModel,
      embeddingDimensions: kb.embeddingDimensions,
      chunkSize: kb.chunkSize,
      chunkOverlap: kb.chunkOverlap,
      totalDocuments: kb.totalDocuments,
      totalChunks: kb.totalChunks,
      totalSizeBytes: kb.totalSizeBytes,
      createdAt: kb.createdAt.toISOString(),
      updatedAt: kb.updatedAt.toISOString(),
    };
  }

  private formatDocument(doc: typeof documents.$inferSelect): DocumentResponse {
    return {
      id: doc.id,
      knowledgeBaseId: doc.knowledgeBaseId,
      fileName: doc.fileName,
      fileType: doc.fileType,
      fileSize: doc.fileSize,
      storageKey: doc.storageKey,
      status: doc.status,
      chunkCount: doc.chunkCount,
      errorMessage: doc.errorMessage ?? null,
      createdAt: doc.createdAt.toISOString(),
    };
  }
}
