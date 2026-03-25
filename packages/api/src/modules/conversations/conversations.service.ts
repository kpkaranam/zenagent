import { Injectable } from '@nestjs/common';

/**
 * Conversations service.
 * Manages conversation creation, message handling, and status updates.
 *
 * TODO: Inject Drizzle DB client and AgentExecutor.
 * TODO: Implement SSE streaming for message responses.
 */
@Injectable()
export class ConversationsService {
  /**
   * Start a new conversation for an agent in a given channel.
   */
  async startConversation(
    _agentId: string,
    _workspaceId: string,
    _opts: { channel?: string; endUserId?: string; metadata?: Record<string, unknown> },
  ): Promise<Record<string, unknown>> {
    // TODO: implement
    return {};
  }

  /**
   * Send a user message to a conversation and invoke the agent executor.
   * Returns either the full response or an async iterator for SSE streaming.
   */
  async sendMessage(
    _conversationId: string,
    _content: string,
    _stream?: boolean,
  ): Promise<Record<string, unknown>> {
    // TODO: implement — invoke AgentExecutor, persist messages, stream response
    return {};
  }

  /**
   * List conversations for a workspace with optional filters.
   */
  async listConversations(
    _workspaceId: string,
    _filters?: {
      agentId?: string;
      channel?: string;
      from?: Date;
      to?: Date;
      limit?: number;
      offset?: number;
    },
  ): Promise<Record<string, unknown>[]> {
    // TODO: implement
    return [];
  }

  /**
   * Get a single conversation by ID, including its messages.
   */
  async getConversationById(
    _id: string,
    _workspaceId: string,
  ): Promise<Record<string, unknown>> {
    // TODO: implement
    return {};
  }

  /**
   * Update conversation metadata or status.
   */
  async updateConversation(
    _id: string,
    _workspaceId: string,
    _data: { status?: string },
  ): Promise<Record<string, unknown>> {
    // TODO: implement
    return {};
  }
}
