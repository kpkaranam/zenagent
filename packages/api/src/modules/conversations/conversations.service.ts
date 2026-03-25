/**
 * Conversations service.
 *
 * Manages conversation lifecycle, message persistence, and LLM-backed agent
 * responses.  All DB operations are workspace-scoped to enforce tenant isolation.
 *
 * Injected dependencies:
 *  - Database (Drizzle) via DATABASE_URL environment variable
 *  - LlmGatewayService for chat and streaming completions
 */

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { createDb, conversations, messages } from '@zenagent/db';
import type { Database } from '@zenagent/db';
import { and, eq, lt, desc, sql } from 'drizzle-orm';
import type { LLMStreamChunk } from '@zenagent/sdk';
import { LlmGatewayService } from '../llm-gateway/llm-gateway.service.js';

// ---------------------------------------------------------------------------
// Input / output interfaces
// ---------------------------------------------------------------------------

export interface CreateConversationData {
  channel: string;
  endUserId?: string;
  metadata?: Record<string, unknown>;
}

export interface AddMessageData {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  toolCalls?: unknown[];
  toolResults?: unknown[];
  metadata?: Record<string, unknown>;
}

export interface GetMessagesOptions {
  limit?: number;
  /** ISO-8601 timestamp — return messages created before this cursor. */
  before?: string;
}

export interface ListConversationsFilters {
  agentId?: string;
  channel?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  perPage?: number;
}

export interface ConversationWithCount {
  id: string;
  agentId: string;
  workspaceId: string;
  channel: string;
  channelConversationId: string | null;
  endUserId: string | null;
  status: string;
  metadata: unknown;
  startedAt: Date;
  endedAt: Date | null;
  createdAt: Date;
  messageCount: number;
}

export interface PaginatedConversations {
  data: ConversationWithCount[];
  total: number;
  page: number;
  perPage: number;
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);
  private readonly db: Database;

  constructor(private readonly llmGatewayService: LlmGatewayService) {
    const databaseUrl = process.env['DATABASE_URL'];
    if (!databaseUrl) {
      throw new Error('DATABASE_URL environment variable is not set');
    }
    this.db = createDb(databaseUrl);
  }

  // -------------------------------------------------------------------------
  // Conversations
  // -------------------------------------------------------------------------

  /**
   * Create a new conversation for an agent within a workspace.
   *
   * @param agentId     - UUID of the agent that will handle the conversation.
   * @param workspaceId - UUID of the owning workspace (used for isolation).
   * @param data        - Channel, optional end-user ID and metadata.
   * @returns           The newly created conversation row.
   */
  async createConversation(
    agentId: string,
    workspaceId: string,
    data: CreateConversationData,
  ) {
    const { channel, endUserId, metadata } = data;

    if (!channel) {
      throw new BadRequestException('channel is required');
    }

    const [created] = await this.db
      .insert(conversations)
      .values({
        agentId,
        workspaceId,
        channel,
        endUserId: endUserId ?? null,
        metadata: metadata ?? {},
        status: 'active',
      })
      .returning();

    this.logger.debug(
      `Created conversation id=${created!.id} agentId=${agentId} workspaceId=${workspaceId}`,
    );

    return created!;
  }

  /**
   * Retrieve a single conversation, including its message count.
   * Throws NotFoundException when the conversation does not exist or belongs to
   * a different workspace.
   *
   * @param conversationId - UUID of the conversation.
   * @param workspaceId    - UUID of the requesting workspace.
   */
  async getConversation(
    conversationId: string,
    workspaceId: string,
  ): Promise<ConversationWithCount> {
    const rows = await this.db
      .select({
        id: conversations.id,
        agentId: conversations.agentId,
        workspaceId: conversations.workspaceId,
        channel: conversations.channel,
        channelConversationId: conversations.channelConversationId,
        endUserId: conversations.endUserId,
        status: conversations.status,
        metadata: conversations.metadata,
        startedAt: conversations.startedAt,
        endedAt: conversations.endedAt,
        createdAt: conversations.createdAt,
        messageCount: sql<number>`cast(count(${messages.id}) as int)`,
      })
      .from(conversations)
      .leftJoin(messages, eq(messages.conversationId, conversations.id))
      .where(
        and(
          eq(conversations.id, conversationId),
          eq(conversations.workspaceId, workspaceId),
        ),
      )
      .groupBy(conversations.id)
      .limit(1);

    if (!rows[0]) {
      throw new NotFoundException(
        `Conversation ${conversationId} not found in workspace ${workspaceId}`,
      );
    }

    return rows[0] as ConversationWithCount;
  }

  /**
   * Return a paginated list of conversations for a workspace with optional
   * filters.
   *
   * @param workspaceId - UUID of the workspace.
   * @param filters     - Optional filter and pagination parameters.
   */
  async listConversations(
    workspaceId: string,
    filters: ListConversationsFilters = {},
  ): Promise<PaginatedConversations> {
    const {
      agentId,
      channel,
      status,
      startDate,
      endDate,
      page = 1,
      perPage = 20,
    } = filters;

    // Build WHERE conditions
    const conditions = [eq(conversations.workspaceId, workspaceId)];

    if (agentId) {
      conditions.push(eq(conversations.agentId, agentId));
    }
    if (channel) {
      conditions.push(eq(conversations.channel, channel));
    }
    if (status) {
      conditions.push(eq(conversations.status, status));
    }
    if (startDate) {
      conditions.push(
        sql`${conversations.startedAt} >= ${new Date(startDate)}`,
      );
    }
    if (endDate) {
      conditions.push(
        sql`${conversations.startedAt} <= ${new Date(endDate)}`,
      );
    }

    const whereClause = and(...conditions);

    // Count total
    const [countRow] = await this.db
      .select({ total: sql<number>`cast(count(*) as int)` })
      .from(conversations)
      .where(whereClause);

    const total = countRow?.total ?? 0;

    const offset = (page - 1) * perPage;

    // Fetch page with message counts
    const rows = await this.db
      .select({
        id: conversations.id,
        agentId: conversations.agentId,
        workspaceId: conversations.workspaceId,
        channel: conversations.channel,
        channelConversationId: conversations.channelConversationId,
        endUserId: conversations.endUserId,
        status: conversations.status,
        metadata: conversations.metadata,
        startedAt: conversations.startedAt,
        endedAt: conversations.endedAt,
        createdAt: conversations.createdAt,
        messageCount: sql<number>`cast(count(${messages.id}) as int)`,
      })
      .from(conversations)
      .leftJoin(messages, eq(messages.conversationId, conversations.id))
      .where(whereClause)
      .groupBy(conversations.id)
      .orderBy(desc(conversations.startedAt))
      .limit(perPage)
      .offset(offset);

    return {
      data: rows as ConversationWithCount[],
      total,
      page,
      perPage,
    };
  }

  // -------------------------------------------------------------------------
  // Messages
  // -------------------------------------------------------------------------

  /**
   * Append a message to an existing conversation.
   * Does NOT enforce workspace isolation — call getConversation first when
   * accepting external input.
   *
   * @param conversationId - UUID of the target conversation.
   * @param data           - Message payload.
   * @returns              The newly inserted message row.
   */
  async addMessage(conversationId: string, data: AddMessageData) {
    const { role, content, toolCalls, toolResults, metadata } = data;

    const [inserted] = await this.db
      .insert(messages)
      .values({
        conversationId,
        role,
        content,
        toolCalls: toolCalls ?? null,
        toolResults: toolResults ?? null,
        metadata: metadata ?? {},
      })
      .returning();

    return inserted!;
  }

  /**
   * Retrieve messages for a conversation using cursor-based pagination.
   *
   * @param conversationId - UUID of the conversation.
   * @param workspaceId    - UUID of the workspace (for isolation check).
   * @param options        - limit and before cursor.
   * @returns              Array of messages in ascending creation order.
   */
  async getMessages(
    conversationId: string,
    workspaceId: string,
    options: GetMessagesOptions = {},
  ) {
    // Verify ownership
    await this.getConversation(conversationId, workspaceId);

    const { limit = 50, before } = options;

    const conditions = [eq(messages.conversationId, conversationId)];

    if (before) {
      conditions.push(lt(messages.createdAt, new Date(before)));
    }

    const rows = await this.db
      .select()
      .from(messages)
      .where(and(...conditions))
      .orderBy(desc(messages.createdAt))
      .limit(limit);

    // Return in ascending order (oldest first)
    return rows.reverse();
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /**
   * Mark a conversation as ended by setting endedAt and updating status.
   *
   * @param conversationId - UUID of the conversation.
   * @param workspaceId    - UUID of the workspace.
   * @param status         - Terminal status: completed | failed | abandoned.
   */
  async endConversation(
    conversationId: string,
    workspaceId: string,
    status: 'completed' | 'failed' | 'abandoned',
  ) {
    // Verify ownership
    await this.getConversation(conversationId, workspaceId);

    const [updated] = await this.db
      .update(conversations)
      .set({
        status,
        endedAt: new Date(),
      })
      .where(
        and(
          eq(conversations.id, conversationId),
          eq(conversations.workspaceId, workspaceId),
        ),
      )
      .returning();

    return updated!;
  }

  /**
   * Hard-delete a conversation and all associated messages (cascade).
   *
   * @param conversationId - UUID of the conversation.
   * @param workspaceId    - UUID of the workspace.
   */
  async deleteConversation(
    conversationId: string,
    workspaceId: string,
  ): Promise<void> {
    // Verify ownership
    await this.getConversation(conversationId, workspaceId);

    await this.db
      .delete(conversations)
      .where(
        and(
          eq(conversations.id, conversationId),
          eq(conversations.workspaceId, workspaceId),
        ),
      );

    this.logger.debug(
      `Deleted conversation id=${conversationId} workspaceId=${workspaceId}`,
    );
  }

  // -------------------------------------------------------------------------
  // Agent execution
  // -------------------------------------------------------------------------

  /**
   * Send a user message and invoke the LLM gateway to produce an assistant
   * response.  The user message and assistant response are both persisted.
   *
   * @param conversationId - UUID of the conversation.
   * @param workspaceId    - UUID of the workspace (used for key resolution).
   * @param content        - User message text.
   * @returns              The assistant message row.
   */
  async sendMessage(
    conversationId: string,
    workspaceId: string,
    content: string,
  ) {
    // Verify conversation exists and belongs to workspace
    await this.getConversation(conversationId, workspaceId);

    // Persist user message
    await this.addMessage(conversationId, { role: 'user', content });

    // Load conversation history for context
    const history = await this.db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(messages.createdAt);

    const llmMessages = history.map((m) => ({
      role: m.role as 'user' | 'assistant' | 'system',
      content: m.content,
    }));

    const start = Date.now();
    let assistantContent = '';
    let usage: { promptTokens?: number; completionTokens?: number } = {};

    try {
      const response = await this.llmGatewayService.chat(workspaceId, {
        model: 'gpt-4o',
        messages: llmMessages,
      });
      assistantContent = response.content;
      usage = {
        promptTokens: response.usage?.promptTokens,
        completionTokens: response.usage?.completionTokens,
      };
    } catch (err) {
      this.logger.error(
        `LLM call failed for conversation=${conversationId}: ${String(err)}`,
      );
      assistantContent = 'I was unable to process your message at this time.';
    }

    const latencyMs = Date.now() - start;

    // Persist assistant response
    const assistantMessage = await this.addMessage(conversationId, {
      role: 'assistant',
      content: assistantContent,
      metadata: {
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        latencyMs,
      },
    });

    return assistantMessage;
  }

  /**
   * Stream an LLM response for a conversation using Server-Sent Events.
   * Yields raw LLMStreamChunk objects from the gateway.
   * After the stream completes, the full assistant message is persisted.
   *
   * @param conversationId - UUID of the conversation.
   * @param workspaceId    - UUID of the workspace.
   * @param content        - User message text.
   * @yields               LLMStreamChunk events.
   */
  async *streamMessage(
    conversationId: string,
    workspaceId: string,
    content: string,
  ): AsyncGenerator<LLMStreamChunk> {
    // Verify conversation exists and belongs to workspace
    await this.getConversation(conversationId, workspaceId);

    // Persist user message
    await this.addMessage(conversationId, { role: 'user', content });

    // Load conversation history for context
    const history = await this.db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(messages.createdAt);

    const llmMessages = history.map((m) => ({
      role: m.role as 'user' | 'assistant' | 'system',
      content: m.content,
    }));

    let accumulated = '';
    let finalUsage: { promptTokens?: number; completionTokens?: number } = {};
    const start = Date.now();

    try {
      for await (const chunk of this.llmGatewayService.stream(workspaceId, {
        model: 'gpt-4o',
        messages: llmMessages,
      })) {
        if (chunk.delta) {
          accumulated += chunk.delta;
        }
        if (chunk.usage) {
          finalUsage = {
            promptTokens: chunk.usage.promptTokens,
            completionTokens: chunk.usage.completionTokens,
          };
        }
        yield chunk;
      }
    } catch (err) {
      this.logger.error(
        `LLM stream failed for conversation=${conversationId}: ${String(err)}`,
      );
      const errorMessage = 'I was unable to process your message at this time.';
      const errorChunk: LLMStreamChunk = {
        delta: errorMessage,
        done: true,
      };
      accumulated = errorMessage;
      yield errorChunk;
    }

    const latencyMs = Date.now() - start;

    // Persist final assistant message
    await this.addMessage(conversationId, {
      role: 'assistant',
      content: accumulated,
      metadata: {
        promptTokens: finalUsage.promptTokens,
        completionTokens: finalUsage.completionTokens,
        latencyMs,
      },
    });
  }
}
