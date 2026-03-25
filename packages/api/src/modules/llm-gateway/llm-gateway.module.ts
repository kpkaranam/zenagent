import { Module } from '@nestjs/common';
import { LlmGatewayService } from './llm-gateway.service.js';

/**
 * LLM Gateway module.
 * Routes LLM requests across providers with fallback, health checks, and observability.
 */
@Module({
  providers: [LlmGatewayService],
  exports: [LlmGatewayService],
})
export class LlmGatewayModule {}
