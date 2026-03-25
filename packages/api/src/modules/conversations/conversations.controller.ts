/**
 * Conversations controller.
 *
 * Routes (relative to global /v1 prefix):
 *   POST   /conversations                     - Create conversation
 *   GET    /conversations                     - List conversations (filterable, paginated)
 *   GET    /conversations/:id                 - Get conversation with message count
 *   GET    /conversations/:id/messages        - Get messages with cursor pagination
 *   POST   /conversations/:id/messages        - Send message (triggers agent execution)
 *   POST   /conversations/:id/stream          - Send message with SSE streaming response
 *   PATCH  /conversations/:id/end             - End conversation
 *   DELETE /conversations/:id                 - Hard-delete conversation and messages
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
  Res,
  Header,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { RequestAuth } from '../../common/decorators/current-user.decorator.js';
import { ConversationsService } from './conversations.service.js';

@Controller('conversations')
@UseGuards(AuthGuard)
export class ConversationsController {
  constructor(
    private readonly conversationsService: ConversationsService,
  ) {}

  // -------------------------------------------------------------------------
  // Conversations
  // -------------------------------------------------------------------------

  /**
   * POST /v1/conversations
   * Create a new conversation.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createConversation(
    @CurrentUser() auth: RequestAuth,
    @Body()
    body: {
      agentId: string;
      channel: string;
      endUserId?: string;
      metadata?: Record<string, unknown>;
    },
  ) {
    if (!body.agentId) {
      throw new BadRequestException('agentId is required');
    }
    if (!body.channel) {
      throw new BadRequestException('channel is required');
    }

    return this.conversationsService.createConversation(
      body.agentId,
      auth.workspaceId!,
      {
        channel: body.channel,
        endUserId: body.endUserId,
        metadata: body.metadata,
      },
    );
  }

  /**
   * GET /v1/conversations
   * List conversations for the current workspace with optional filters.
   */
  @Get()
  async listConversations(
    @CurrentUser() auth: RequestAuth,
    @Query('agentId') agentId?: string,
    @Query('channel') channel?: string,
    @Query('status') status?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('page') page?: string,
    @Query('perPage') perPage?: string,
  ) {
    return this.conversationsService.listConversations(auth.workspaceId!, {
      agentId,
      channel,
      status,
      startDate,
      endDate,
      page: page ? Number(page) : undefined,
      perPage: perPage ? Number(perPage) : undefined,
    });
  }

  /**
   * GET /v1/conversations/:id
   * Get a single conversation including its message count.
   */
  @Get(':id')
  async getConversation(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
  ) {
    return this.conversationsService.getConversation(id, auth.workspaceId!);
  }

  // -------------------------------------------------------------------------
  // Messages
  // -------------------------------------------------------------------------

  /**
   * GET /v1/conversations/:id/messages
   * Get messages with cursor-based pagination.
   */
  @Get(':id/messages')
  async getMessages(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Query('limit') limit?: string,
    @Query('before') before?: string,
  ) {
    return this.conversationsService.getMessages(id, auth.workspaceId!, {
      limit: limit ? Number(limit) : undefined,
      before,
    });
  }

  /**
   * POST /v1/conversations/:id/messages
   * Send a user message and receive the full assistant response.
   *
   * Workflow:
   *  1. Save user message
   *  2. Load agent config + conversation history
   *  3. Call LLM gateway
   *  4. Save assistant message
   *  5. Return assistant message
   */
  @Post(':id/messages')
  @HttpCode(HttpStatus.OK)
  async sendMessage(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body() body: { content: string },
  ) {
    if (!body.content) {
      throw new BadRequestException('content is required');
    }

    return this.conversationsService.sendMessage(
      id,
      auth.workspaceId!,
      body.content,
    );
  }

  // -------------------------------------------------------------------------
  // Streaming
  // -------------------------------------------------------------------------

  /**
   * POST /v1/conversations/:id/stream
   * Send a user message and receive the assistant response as a Server-Sent
   * Events stream.
   *
   * SSE event format:
   *   data: {"type":"text","content":"Hello"}
   *   data: {"type":"tool_call","name":"search","input":{}}
   *   data: {"type":"tool_result","name":"search","output":"..."}
   *   data: {"type":"done","usage":{"promptTokens":100,"completionTokens":50}}
   *   data: [DONE]
   */
  @Post(':id/stream')
  @Header('Content-Type', 'text/event-stream')
  @Header('Cache-Control', 'no-cache')
  @Header('Connection', 'keep-alive')
  async streamMessage(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body() body: { content: string },
    @Res() response: FastifyReply,
  ) {
    if (!body.content) {
      await response.status(HttpStatus.BAD_REQUEST).send({
        statusCode: 400,
        message: 'content is required',
      });
      return;
    }

    // Write SSE headers — Fastify requires raw response for streaming
    response.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    let totalUsage: { promptTokens?: number; completionTokens?: number } = {};

    try {
      for await (const chunk of this.conversationsService.streamMessage(
        id,
        auth.workspaceId!,
        body.content,
      )) {
        if (chunk.done) {
          // Capture usage from final chunk
          if (chunk.usage) {
            totalUsage = {
              promptTokens: chunk.usage.promptTokens,
              completionTokens: chunk.usage.completionTokens,
            };
          }
          break;
        }

        if (chunk.delta) {
          const event = JSON.stringify({ type: 'text', content: chunk.delta });
          response.raw.write(`data: ${event}\n\n`);
        }
      }

      // Send done event with usage stats
      const doneEvent = JSON.stringify({ type: 'done', usage: totalUsage });
      response.raw.write(`data: ${doneEvent}\n\n`);
      response.raw.write('data: [DONE]\n\n');
    } catch (err) {
      const errorEvent = JSON.stringify({
        type: 'error',
        message: String(err),
      });
      response.raw.write(`data: ${errorEvent}\n\n`);
    } finally {
      response.raw.end();
    }
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /**
   * PATCH /v1/conversations/:id/end
   * Mark a conversation as ended with a terminal status.
   */
  @Patch(':id/end')
  async endConversation(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body() body: { status?: 'completed' | 'failed' | 'abandoned' },
  ) {
    const status = body.status ?? 'completed';
    const validStatuses = ['completed', 'failed', 'abandoned'];

    if (!validStatuses.includes(status)) {
      throw new BadRequestException(
        `status must be one of: ${validStatuses.join(', ')}`,
      );
    }

    return this.conversationsService.endConversation(
      id,
      auth.workspaceId!,
      status,
    );
  }

  /**
   * DELETE /v1/conversations/:id
   * Hard-delete a conversation and all its messages.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteConversation(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
  ) {
    await this.conversationsService.deleteConversation(id, auth.workspaceId!);
  }
}
