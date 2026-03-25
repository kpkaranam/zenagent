import { Module } from '@nestjs/common';
import { KnowledgeBaseController } from './knowledge-base.controller.js';
import { KnowledgeBaseService } from './knowledge-base.service.js';
import { StorageService } from './storage.service.js';
import { EmbeddingService } from './ingestion/embedder.js';
import { IngestionPipeline } from './ingestion/pipeline.js';
import { RetrievalService } from './retrieval.service.js';

/**
 * KnowledgeBase module.
 *
 * Handles knowledge base CRUD, document upload/storage, the full
 * ingestion pipeline (parse → chunk → embed → store), and RAG retrieval.
 *
 * Providers:
 *   StorageService      — MVP local-filesystem adapter; swap for S3 in production.
 *   EmbeddingService    — calls OpenAI /v1/embeddings; batches large inputs.
 *   IngestionPipeline   — orchestrates parse → chunk → embed → DB store.
 *   RetrievalService    — pgvector cosine similarity search for RAG.
 *   KnowledgeBaseService — KB/document CRUD and upload, triggers ingestion.
 */
@Module({
  controllers: [KnowledgeBaseController],
  providers: [KnowledgeBaseService, StorageService, EmbeddingService, IngestionPipeline, RetrievalService],
  exports: [KnowledgeBaseService, StorageService, EmbeddingService, IngestionPipeline, RetrievalService],
})
export class KnowledgeBaseModule {}
