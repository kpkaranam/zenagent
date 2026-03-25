/**
 * Knowledge bases, documents, and document chunks table schemas.
 * Documents are chunked and embedded for RAG (Retrieval-Augmented Generation).
 * Embeddings are stored in pgvector for efficient similarity search.
 */
import { index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { vector } from 'drizzle-orm/pg-core';

import { agents } from './agents.js';
import { workspaces } from './workspaces.js';

export const knowledgeBases = pgTable('knowledge_bases', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentId: uuid('agent_id')
    .notNull()
    .references(() => agents.id, { onDelete: 'cascade' }),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  /** Embedding model identifier (e.g. "text-embedding-3-small"). */
  embeddingModel: text('embedding_model').notNull().default('text-embedding-3-small'),
  /** Dimensionality of vectors produced by the embedding model. */
  embeddingDimensions: integer('embedding_dimensions').notNull().default(1536),
  /** Target character length of each chunk. */
  chunkSize: integer('chunk_size').notNull().default(1000),
  /** Character overlap between adjacent chunks to preserve context. */
  chunkOverlap: integer('chunk_overlap').notNull().default(200),
  /** Running count of successfully indexed documents. */
  totalDocuments: integer('total_documents').notNull().default(0),
  /** Running count of all chunks stored for this knowledge base. */
  totalChunks: integer('total_chunks').notNull().default(0),
  /** Total storage consumed by original documents, in bytes. */
  totalSizeBytes: integer('total_size_bytes').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable(
  'documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    knowledgeBaseId: uuid('knowledge_base_id')
      .notNull()
      .references(() => knowledgeBases.id, { onDelete: 'cascade' }),
    /** Original filename as uploaded by the user. */
    fileName: text('file_name').notNull(),
    /** MIME type of the file (e.g. "application/pdf", "text/plain"). */
    fileType: text('file_type').notNull(),
    /** Size of the original file in bytes. */
    fileSize: integer('file_size').notNull(),
    /** S3 object storage key for the raw file. */
    storageKey: text('storage_key').notNull(),
    /** Processing status: pending | processing | indexed | failed */
    status: text('status').notNull().default('pending'),
    /** Number of chunks generated after indexing. */
    chunkCount: integer('chunk_count').notNull().default(0),
    /** Human-readable error message when status is "failed". */
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    kbIdx: index('idx_documents_kb').on(table.knowledgeBaseId),
  }),
);

export const documentChunks = pgTable(
  'document_chunks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    /** Denormalised for query efficiency — avoids a join on every similarity search. */
    knowledgeBaseId: uuid('knowledge_base_id')
      .notNull()
      .references(() => knowledgeBases.id, { onDelete: 'cascade' }),
    /** Extracted text content of this chunk. */
    content: text('content').notNull(),
    /** Dense vector embedding of the content stored in pgvector. */
    embedding: vector('embedding', { dimensions: 1536 }),
    /** Zero-based sequential index of this chunk within the source document. */
    chunkIndex: integer('chunk_index').notNull(),
    /** Optional metadata (page number, section heading, etc.). */
    metadata: jsonb('metadata').default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    kbIdx: index('idx_chunks_kb').on(table.knowledgeBaseId),
    documentIdx: index('idx_chunks_document').on(table.documentId),
    /**
     * HNSW index for approximate nearest-neighbour vector similarity search.
     * Uses cosine distance operator which is standard for normalised embeddings.
     */
    embeddingIdx: index('idx_chunks_embedding').using(
      'hnsw',
      table.embedding.op('vector_cosine_ops'),
    ),
  }),
);

export type KnowledgeBase = typeof knowledgeBases.$inferSelect;
export type NewKnowledgeBase = typeof knowledgeBases.$inferInsert;
export type Document = typeof documents.$inferSelect;
export type NewDocument = typeof documents.$inferInsert;
export type DocumentChunk = typeof documentChunks.$inferSelect;
export type NewDocumentChunk = typeof documentChunks.$inferInsert;
