/**
 * RuntimeModule — NestJS module that provides the server-side agent runtime.
 *
 * Registers and exports:
 *   - AgentExecutor — orchestrates the ReAct execution loop
 *   - ServerToolExecutor — executes server-side tools
 *   - ServerMemoryManager — trims conversation history per memory strategy
 *   - StreamingManager — writes SSE events to HTTP responses
 */

import { Module } from '@nestjs/common';
import { LlmGatewayModule } from '../modules/llm-gateway/llm-gateway.module.js';
import { AgentExecutor } from './agent-executor.js';
import { ServerToolExecutor } from './tool-executor.js';
import { ServerMemoryManager } from './memory-manager.js';
import { StreamingManager } from './streaming.js';

/**
 * RuntimeModule wires the four runtime services together and imports
 * LlmGatewayModule so AgentExecutor can resolve the LlmGatewayService.
 */
@Module({
  imports: [LlmGatewayModule],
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
