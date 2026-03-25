/**
 * RuntimeModule — NestJS module that provides the server-side agent runtime.
 *
 * Registers and exports:
 *   - AgentExecutor — orchestrates the ReAct execution loop
 *   - ServerToolExecutor — executes server-side tools
 *   - ServerMemoryManager — trims conversation history per memory strategy
 *   - StreamingManager — writes SSE events to HTTP responses
 *
 * Imports KnowledgeBaseModule so that RetrievalService is available for
 * RAG context injection inside AgentExecutor.
 */

import { Module } from '@nestjs/common';
import { LlmGatewayModule } from '../modules/llm-gateway/llm-gateway.module.js';
import { KnowledgeBaseModule } from '../modules/knowledge-base/knowledge-base.module.js';
import { AgentExecutor } from './agent-executor.js';
import { ServerToolExecutor } from './tool-executor.js';
import { ServerMemoryManager } from './memory-manager.js';
import { StreamingManager } from './streaming.js';

/**
 * RuntimeModule wires the runtime services together and imports
 * LlmGatewayModule and KnowledgeBaseModule so AgentExecutor can resolve
 * LlmGatewayService and RetrievalService.
 */
@Module({
  imports: [LlmGatewayModule, KnowledgeBaseModule],
  providers: [
    AgentExecutor,
    ServerToolExecutor,
    ServerMemoryManager,
    StreamingManager,
  ],
  exports: [
    AgentExecutor,
    ServerToolExecutor,
    ServerMemoryManager,
    StreamingManager,
  ],
})
export class RuntimeModule {}
