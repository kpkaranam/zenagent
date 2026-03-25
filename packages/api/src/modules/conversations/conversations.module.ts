import { Module } from '@nestjs/common';
import { ConversationsController } from './conversations.controller.js';
import { ConversationsService } from './conversations.service.js';
import { LlmGatewayModule } from '../llm-gateway/llm-gateway.module.js';

/**
 * Conversations module.
 *
 * Handles conversation lifecycle management and message handling, including
 * non-streaming and SSE streaming agent responses backed by the LLM gateway.
 */
@Module({
  imports: [LlmGatewayModule],
  controllers: [ConversationsController],
  providers: [ConversationsService],
  exports: [ConversationsService],
})
export class ConversationsModule {}
