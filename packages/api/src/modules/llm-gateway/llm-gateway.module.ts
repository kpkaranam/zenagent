import { Module } from '@nestjs/common';
import { LlmGatewayService } from './llm-gateway.service.js';
import { LlmKeysService } from './llm-keys.service.js';
import { LlmKeysController } from './llm-keys.controller.js';

/**
 * LLM Gateway module.
 * Routes LLM requests across providers with fallback, health checks, and observability.
 * Also manages encrypted storage of workspace-scoped LLM provider API keys.
 */
@Module({
  controllers: [LlmKeysController],
  providers: [LlmGatewayService, LlmKeysService],
  exports: [LlmGatewayService, LlmKeysService],
})
export class LlmGatewayModule {}
