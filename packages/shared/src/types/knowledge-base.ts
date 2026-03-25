/**
 * Knowledge base and document shared TypeScript types and interfaces.
 * The knowledge base stores chunked, embedded documents used for RAG retrieval.
 */

// ---------------------------------------------------------------------------
// Knowledge base
// ---------------------------------------------------------------------------

/** A knowledge base attached to an agent, containing indexed documents. */
export interface KnowledgeBase {
  /** UUID primary key. */
  id: string;
  /** UUID of the agent this knowledge base belongs to. */
  agentId: string;
  /** UUID of the workspace that owns this knowledge base. */
  workspaceId: string;
  /** Human-readable name for the knowledge base. */
  name: string;
  /** Embedding model used for vectorising chunks (e.g. "text-embedding-3-small"). */
  embeddingModel: string;
  /** Dimensionality of the embedding vectors produced by the model. */
  embeddingDimensions: number;
  /** Target character length of each chunk. */
  chunkSize: number;
  /** Character overlap between adjacent chunks. */
  chunkOverlap: number;
  /** Running count of successfully indexed documents. */
  totalDocuments: number;
  /** Running count of all chunks stored for this knowledge base. */
  totalChunks: number;
  /** Total storage consumed by original documents, in bytes. */
  totalSizeBytes: number;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
  /** ISO-8601 last-updated timestamp. */
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

/** Processing status of a document within the ingestion pipeline. */
export type DocumentStatus = 'pending' | 'processing' | 'indexed' | 'failed';

/** A document uploaded to a knowledge base and processed for retrieval. */
export interface Document {
  /** UUID primary key. */
  id: string;
  /** UUID of the parent knowledge base. */
  knowledgeBaseId: string;
  /** Original filename as uploaded by the user. */
  fileName: string;
  /** MIME type of the file (e.g. "application/pdf", "text/plain"). */
  fileType: string;
  /** Size of the original file in bytes. */
  fileSize: number;
  /** S3 (or equivalent object storage) key for the raw file. */
  storageKey: string;
  /** Current processing status. */
  status: DocumentStatus;
  /** Human-readable error message when status is "failed". */
  errorMessage?: string;
  /** Number of chunks generated from this document after indexing. */
  chunkCount: number;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
  /** ISO-8601 last-updated timestamp. */
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Chunks (vector store entries)
// ---------------------------------------------------------------------------

/** A single text chunk derived from a document, stored alongside its embedding. */
export interface Chunk {
  /** UUID primary key. */
  id: string;
  /** UUID of the parent document. */
  documentId: string;
  /** UUID of the parent knowledge base (denormalised for query efficiency). */
  knowledgeBaseId: string;
  /** Extracted text content of this chunk. */
  content: string;
  /** Dense vector embedding of the content (stored in pgvector). */
  embedding?: number[];
  /** Zero-based sequential index of this chunk within the source document. */
  chunkIndex: number;
  /** Optional metadata (page number, section heading, etc.). */
  metadata?: Record<string, unknown>;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Retrieval result
// ---------------------------------------------------------------------------

/** A retrieved chunk with its similarity score, returned during RAG queries. */
export interface RetrievalResult {
  /** The matched chunk. */
  chunk: Chunk;
  /** Cosine similarity score between the query embedding and the chunk embedding (0–1). */
  score: number;
}
