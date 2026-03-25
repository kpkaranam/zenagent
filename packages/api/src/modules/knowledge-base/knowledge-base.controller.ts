import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser, AuthenticatedUser } from '../../common/decorators/current-user.decorator.js';
import { KnowledgeBaseService } from './knowledge-base.service.js';

/**
 * KnowledgeBase controller.
 *
 * Routes (relative to global /v1 prefix):
 *   POST   /agents/:agentId/knowledge-base               - Create knowledge base
 *   GET    /agents/:agentId/knowledge-base               - Get knowledge base details
 *   POST   /knowledge-bases/:id/documents                - Upload document (multipart)
 *   GET    /knowledge-bases/:id/documents                - List documents
 *   DELETE /knowledge-bases/:id/documents/:docId         - Delete document and chunks
 *   POST   /knowledge-bases/:id/documents/:docId/reindex - Re-index a document
 *   POST   /knowledge-bases/:id/query                    - Semantic search
 */
@Controller()
@UseGuards(AuthGuard)
export class KnowledgeBaseController {
  constructor(private readonly knowledgeBaseService: KnowledgeBaseService) {}

  /** POST /v1/agents/:agentId/knowledge-base */
  @Post('agents/:agentId/knowledge-base')
  @HttpCode(HttpStatus.CREATED)
  async createKnowledgeBase(
    @Param('agentId') agentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { name: string; embeddingModel?: string },
  ) {
    // TODO: implement
    return {
      id: 'stub-kb-id',
      agentId,
      workspaceId: user.workspaceId,
      name: body.name,
      embeddingModel: body.embeddingModel ?? 'text-embedding-3-small',
      totalDocuments: 0,
      totalChunks: 0,
      createdAt: new Date().toISOString(),
    };
  }

  /** GET /v1/agents/:agentId/knowledge-base */
  @Get('agents/:agentId/knowledge-base')
  async getKnowledgeBase(@Param('agentId') agentId: string) {
    // TODO: implement
    return { agentId };
  }

  /** POST /v1/knowledge-bases/:id/documents */
  @Post('knowledge-bases/:id/documents')
  @HttpCode(HttpStatus.ACCEPTED)
  async uploadDocument(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    // TODO: implement — parse multipart, upload to S3, enqueue ingestion job
    void body;
    return {
      id: 'stub-doc-id',
      knowledgeBaseId: id,
      name: 'stub-document.pdf',
      status: 'processing',
      createdAt: new Date().toISOString(),
    };
  }

  /** GET /v1/knowledge-bases/:id/documents */
  @Get('knowledge-bases/:id/documents')
  async listDocuments(@Param('id') id: string) {
    // TODO: implement
    return { data: [], knowledgeBaseId: id };
  }

  /** DELETE /v1/knowledge-bases/:id/documents/:docId */
  @Delete('knowledge-bases/:id/documents/:docId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteDocument(
    @Param('id') _id: string,
    @Param('docId') _docId: string,
  ) {
    // TODO: implement — delete document, chunks, and S3 object
  }

  /** POST /v1/knowledge-bases/:id/documents/:docId/reindex */
  @Post('knowledge-bases/:id/documents/:docId/reindex')
  @HttpCode(HttpStatus.ACCEPTED)
  async reindexDocument(
    @Param('id') id: string,
    @Param('docId') docId: string,
  ) {
    // TODO: implement — re-enqueue the document for chunking and embedding
    return { knowledgeBaseId: id, documentId: docId, status: 'processing' };
  }

  /** POST /v1/knowledge-bases/:id/query */
  @Post('knowledge-bases/:id/query')
  async query(
    @Param('id') id: string,
    @Body() body: { query: string; topK?: number },
  ) {
    // TODO: implement — embed query, perform pgvector cosine similarity search
    return { knowledgeBaseId: id, query: body.query, results: [] };
  }
}
