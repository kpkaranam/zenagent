/**
 * KnowledgeBase controller.
 *
 * Routes (relative to global /v1 prefix):
 *   POST   /knowledge-bases                                    - Create knowledge base
 *   GET    /knowledge-bases                                    - List KBs (optional ?agentId=)
 *   GET    /knowledge-bases/:id                                - Get knowledge base
 *   PATCH  /knowledge-bases/:id                                - Update knowledge base
 *   DELETE /knowledge-bases/:id                                - Delete KB + documents + chunks
 *
 *   POST   /knowledge-bases/:id/documents                      - Upload document (multipart)
 *   GET    /knowledge-bases/:id/documents                      - List documents in KB
 *   GET    /knowledge-bases/:id/documents/:docId               - Get document metadata
 *   DELETE /knowledge-bases/:id/documents/:docId               - Delete document + chunks
 *   POST   /knowledge-bases/:id/documents/:docId/reindex       - Reindex document
 *   GET    /knowledge-bases/:id/documents/:docId/chunks        - List chunks (paginated)
 *
 *   POST   /knowledge-bases/:id/search                         - Vector similarity search
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
  BadRequestException,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { RequestAuth } from '../../common/decorators/current-user.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { KnowledgeBaseService } from './knowledge-base.service.js';
import { RetrievalService } from './retrieval.service.js';
import {
  UpdateKnowledgeBaseDtoSchema,
  ListKnowledgeBasesQueryDtoSchema,
  CreateKnowledgeBaseWithAgentDtoSchema,
  SearchKnowledgeBaseDtoSchema,
  ListChunksQueryDtoSchema,
} from './knowledge-base.dto.js';
import type {
  CreateKnowledgeBaseWithAgentDto,
  UpdateKnowledgeBaseDto,
  ListKnowledgeBasesQueryDto,
  SearchKnowledgeBaseDto,
  ListChunksQueryDto,
} from './knowledge-base.dto.js';

@Controller('knowledge-bases')
@UseGuards(AuthGuard)
export class KnowledgeBaseController {
  constructor(
    private readonly knowledgeBaseService: KnowledgeBaseService,
    private readonly retrievalService: RetrievalService,
  ) {}

  // -------------------------------------------------------------------------
  // Knowledge base CRUD
  // -------------------------------------------------------------------------

  /**
   * POST /v1/knowledge-bases
   * Create a new knowledge base.
   * Body: { agentId, name, embeddingModel?, chunkSize?, chunkOverlap? }
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(CreateKnowledgeBaseWithAgentDtoSchema))
    body: CreateKnowledgeBaseWithAgentDto,
  ) {
    return this.knowledgeBaseService.createKnowledgeBase(
      body.agentId,
      auth.workspaceId!,
      body,
    );
  }

  /**
   * GET /v1/knowledge-bases
   * List knowledge bases for the authenticated workspace.
   * Optional query: ?agentId=<uuid>
   */
  @Get()
  async list(
    @CurrentUser() auth: RequestAuth,
    @Query(new ZodValidationPipe(ListKnowledgeBasesQueryDtoSchema)) query: ListKnowledgeBasesQueryDto,
  ) {
    const data = await this.knowledgeBaseService.listKnowledgeBases(
      auth.workspaceId!,
      { agentId: query.agentId },
    );
    return { data };
  }

  /**
   * GET /v1/knowledge-bases/:id
   * Get a single knowledge base by ID.
   */
  @Get(':id')
  async getById(@Param('id') id: string, @CurrentUser() auth: RequestAuth) {
    return this.knowledgeBaseService.getKnowledgeBase(id, auth.workspaceId!);
  }

  /**
   * PATCH /v1/knowledge-bases/:id
   * Update name and/or chunking settings of a knowledge base.
   */
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(UpdateKnowledgeBaseDtoSchema)) body: UpdateKnowledgeBaseDto,
  ) {
    return this.knowledgeBaseService.updateKnowledgeBase(id, auth.workspaceId!, body);
  }

  /**
   * DELETE /v1/knowledge-bases/:id
   * Delete a knowledge base and all its documents and chunks.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string, @CurrentUser() auth: RequestAuth): Promise<void> {
    await this.knowledgeBaseService.deleteKnowledgeBase(id, auth.workspaceId!);
  }

  // -------------------------------------------------------------------------
  // Document management
  // -------------------------------------------------------------------------

  /**
   * POST /v1/knowledge-bases/:id/documents
   * Upload a document to the knowledge base (multipart/form-data).
   * Field name: `file` (binary).
   */
  @Post(':id/documents')
  @HttpCode(HttpStatus.ACCEPTED)
  async uploadDocument(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Req() req: FastifyRequest,
  ) {
    // Fastify multipart: iterate parts to find the file field
    if (!req.isMultipart()) {
      throw new BadRequestException('Request must be multipart/form-data');
    }

    const parts = req.parts();
    let filePart: {
      filename: string;
      mimetype: string;
      toBuffer: () => Promise<Buffer>;
    } | null = null;

    for await (const part of parts) {
      if (part.type === 'file' && part.fieldname === 'file') {
        filePart = part as typeof filePart;
        break;
      }
    }

    if (!filePart) {
      throw new BadRequestException('Missing required file field "file" in multipart body');
    }

    const buffer = await filePart.toBuffer();

    return this.knowledgeBaseService.uploadDocument(id, auth.workspaceId!, {
      buffer,
      originalName: filePart.filename,
      mimeType: filePart.mimetype,
      size: buffer.length,
    });
  }

  /**
   * GET /v1/knowledge-bases/:id/documents
   * List all documents in a knowledge base.
   */
  @Get(':id/documents')
  async listDocuments(@Param('id') id: string, @CurrentUser() auth: RequestAuth) {
    const data = await this.knowledgeBaseService.listDocuments(id, auth.workspaceId!);
    return { data };
  }

  /**
   * GET /v1/knowledge-bases/:id/documents/:docId
   * Get metadata for a single document.
   */
  @Get(':id/documents/:docId')
  async getDocument(
    @Param('docId') docId: string,
    @CurrentUser() auth: RequestAuth,
  ) {
    return this.knowledgeBaseService.getDocument(docId, auth.workspaceId!);
  }

  /**
   * DELETE /v1/knowledge-bases/:id/documents/:docId
   * Delete a document, its chunks, and the stored file.
   */
  @Delete(':id/documents/:docId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteDocument(
    @Param('docId') docId: string,
    @CurrentUser() auth: RequestAuth,
  ): Promise<void> {
    await this.knowledgeBaseService.deleteDocument(docId, auth.workspaceId!);
  }

  /**
   * POST /v1/knowledge-bases/:id/documents/:docId/reindex
   * Trigger a reindex of the document: deletes existing chunks and resets
   * document status to 'pending' so the ingestion pipeline re-processes it.
   */
  @Post(':id/documents/:docId/reindex')
  @HttpCode(HttpStatus.ACCEPTED)
  async reindexDocument(
    @Param('docId') docId: string,
    @CurrentUser() auth: RequestAuth,
  ) {
    return this.knowledgeBaseService.reindexDocument(docId, auth.workspaceId!);
  }

  /**
   * GET /v1/knowledge-bases/:id/documents/:docId/chunks
   * List chunks for a document (paginated). Used for debugging the indexing output.
   * Query params: ?page=1&perPage=20
   */
  @Get(':id/documents/:docId/chunks')
  async getDocumentChunks(
    @Param('docId') docId: string,
    @CurrentUser() auth: RequestAuth,
    @Query(new ZodValidationPipe(ListChunksQueryDtoSchema)) query: ListChunksQueryDto,
  ) {
    return this.knowledgeBaseService.getDocumentChunks(docId, auth.workspaceId!, {
      page: query.page,
      perPage: query.perPage,
    });
  }

  /**
   * POST /v1/knowledge-bases/:id/search
   * Vector similarity search within a knowledge base.
   * Body: { query: string, topK?: number, minScore?: number }
   * Returns: array of RetrievalResult sorted by descending similarity score.
   */
  @Post(':id/search')
  async search(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(SearchKnowledgeBaseDtoSchema)) body: SearchKnowledgeBaseDto,
  ) {
    const results = await this.retrievalService.search({
      knowledgeBaseId: id,
      workspaceId: auth.workspaceId!,
      query: body.query,
      topK: body.topK,
      minScore: body.minScore,
    });
    return { data: results };
  }
}
