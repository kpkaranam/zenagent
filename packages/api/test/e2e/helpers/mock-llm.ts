/**
 * Mock LLM gateway for E2E tests.
 *
 * Returns canned responses so tests are deterministic and never hit external APIs.
 * The mock exposes the same interface as LlmGatewayService.
 */

import { vi } from 'vitest';
import type { LLMStreamChunk } from '@zenagent/sdk';

// ---------------------------------------------------------------------------
// Canned response text
// ---------------------------------------------------------------------------

export const CANNED_RESPONSE = 'Hello! I am a helpful AI assistant. How can I help you today?';
export const CANNED_STREAM_CHUNKS = ['Hello', '! I', ' am', ' a helpful', ' AI', ' assistant.'];

// ---------------------------------------------------------------------------
// Mock factory
// ---------------------------------------------------------------------------

export function makeMockLlmGatewayService() {
  return {
    chat: vi.fn().mockResolvedValue({
      content: CANNED_RESPONSE,
      model: 'gpt-4o',
      provider: 'openai',
      usage: { promptTokens: 50, completionTokens: 20 },
    }),

    stream: vi.fn().mockImplementation(async function* (): AsyncGenerator<LLMStreamChunk> {
      for (const chunk of CANNED_STREAM_CHUNKS) {
        yield { delta: chunk, done: false };
      }
      yield {
        delta: '',
        done: true,
        usage: { promptTokens: 50, completionTokens: 20 },
      };
    }),

    getHealth: vi.fn().mockResolvedValue([
      { provider: 'openai', status: 'healthy', latencyMs: 100 },
    ]),

    onModuleInit: vi.fn().mockResolvedValue(undefined),
  };
}

export type MockLlmGatewayService = ReturnType<typeof makeMockLlmGatewayService>;
