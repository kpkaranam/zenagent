import { Module } from '@nestjs/common';
import { KnowledgeBaseController } from './knowledge-base.controller.js';
import { KnowledgeBaseService } from './knowledge-base.service.js';
import { StorageService } from './storage.service.js';

/**
 * KnowledgeBase module.
 *
 * Handles knowledge base CRUD, document upload/storage, and exposes the service
 * for use by other modules (e.g., the RAG retrieval pipeline).
 *
 * The StorageService is provided here as an MVP local-filesystem adapter;
 * swap it for an S3-backed implementation without changing the service interface.
 */
@Module({
  controllers: [KnowledgeBaseController],
  providers: [KnowledgeBaseService, StorageService],
  exports: [KnowledgeBaseService, StorageService],
})
export class KnowledgeBaseModule {}
