import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser, AuthenticatedUser } from '../../common/decorators/current-user.decorator.js';
import { ConversationsService } from './conversations.service.js';

/**
 * Conversations controller.
 *
 * Routes (relative to global /v1 prefix):
 *   POST  /agents/:agentId/conversations         - Start a new conversation
 *   POST  /conversations/:id/messages             - Send a message (streaming SSE)
 *   GET   /conversations                          - List conversations (filterable)
 *   GET   /conversations/:id                      - Get conversation with messages
 *   PATCH /conversations/:id                      - Update conversation status
 */
@Controller()
@UseGuards(AuthGuard)
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  /** POST /v1/agents/:agentId/conversations */
  @Post('agents/:agentId/conversations')
  @HttpCode(HttpStatus.CREATED)
  async startConversation(
    @Param('agentId') agentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { channel?: string; endUserId?: string; metadata?: Record<string, unknown> },
  ) {
    // TODO: implement
    return {
      id: 'stub-conversation-id',
      agentId,
      workspaceId: user.workspaceId,
      channel: body.channel ?? 'web',
      status: 'active',
      startedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
  }

  /** POST /v1/conversations/:id/messages */
  @Post('conversations/:id/messages')
  @HttpCode(HttpStatus.OK)
  async sendMessage(
    @Param('id') id: string,
    @Body() body: { content: string; stream?: boolean },
  ) {
    // TODO: implement — when stream=true return SSE via response headers
    // TODO: integrate AgentExecutor and StreamingManager
    return {
      conversationId: id,
      messageId: 'stub-message-id',
      role: 'assistant',
      content: 'This is a stub response.',
      createdAt: new Date().toISOString(),
    };
  }

  /** GET /v1/conversations */
  @Get('conversations')
  async listConversations(
    @CurrentUser() user: AuthenticatedUser,
    @Query('agentId') agentId?: string,
    @Query('channel') channel?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    // TODO: implement
    void agentId; void channel; void from; void to; void limit; void offset;
    return { data: [], workspaceId: user.workspaceId };
  }

  /** GET /v1/conversations/:id */
  @Get('conversations/:id')
  async getConversation(@Param('id') id: string) {
    // TODO: implement — include messages
    return { id, messages: [] };
  }

  /** PATCH /v1/conversations/:id */
  @Patch('conversations/:id')
  async updateConversation(
    @Param('id') id: string,
    @Body() body: { status?: string },
  ) {
    // TODO: implement
    return { id, ...body, updatedAt: new Date().toISOString() };
  }
}
