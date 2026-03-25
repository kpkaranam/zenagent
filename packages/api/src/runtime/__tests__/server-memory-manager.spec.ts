/**
 * Unit tests for ServerMemoryManager.
 *
 * These tests cover the full implementation: sliding-window, full, summary
 * strategies, system-message preservation, and token budget trimming.
 */

import { describe, it, expect } from 'vitest';
import {
  ServerMemoryManager,
  type ConversationMessage,
  type MemoryConfig,
} from '../memory-manager.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeMessages(
  count: number,
  startRole: 'user' | 'assistant' = 'user',
): ConversationMessage[] {
  return Array.from({ length: count }, (_, i) => ({
    role: (i % 2 === 0 ? startRole : startRole === 'user' ? 'assistant' : 'user') as
      | 'user'
      | 'assistant',
    content: `Message ${i + 1}`,
  }));
}

function makeMessagesWithSystem(count: number): ConversationMessage[] {
  return [
    { role: 'system', content: 'System instructions' },
    ...makeMessages(count),
  ];
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ServerMemoryManager', () => {
  const manager = new ServerMemoryManager();

  describe('sliding-window strategy', () => {
    it('returns all messages when count <= windowSize', () => {
      const messages = makeMessages(5);
      const config: MemoryConfig = { strategy: 'sliding-window', windowSize: 10 };

      const result = manager.applyStrategy(messages, config);

      expect(result).toHaveLength(5);
    });

    it('truncates to windowSize when count > windowSize', () => {
      const messages = makeMessages(30);
      const config: MemoryConfig = { strategy: 'sliding-window', windowSize: 10 };

      const result = manager.applyStrategy(messages, config);

      expect(result).toHaveLength(10);
    });

    it('returns the most recent messages (tail of the array)', () => {
      const messages = makeMessages(25);
      const config: MemoryConfig = { strategy: 'sliding-window', windowSize: 5 };

      const result = manager.applyStrategy(messages, config);

      expect(result[0]!.content).toBe('Message 21');
      expect(result[4]!.content).toBe('Message 25');
    });

    it('defaults windowSize to 20 when not provided', () => {
      const messages = makeMessages(50);
      const config: MemoryConfig = { strategy: 'sliding-window' };

      const result = manager.applyStrategy(messages, config);

      expect(result).toHaveLength(20);
    });
  });

  describe('system message preservation', () => {
    it('always keeps the system message at position 0', () => {
      const messages = makeMessagesWithSystem(30);
      const config: MemoryConfig = { strategy: 'sliding-window', windowSize: 5 };

      const result = manager.applyStrategy(messages, config);

      expect(result[0]!.role).toBe('system');
      expect(result[0]!.content).toBe('System instructions');
    });

    it('non-system messages after sliding-window are the most recent non-system ones', () => {
      const messages = makeMessagesWithSystem(10);
      const config: MemoryConfig = { strategy: 'sliding-window', windowSize: 3 };

      const result = manager.applyStrategy(messages, config);

      // System + 3 non-system messages
      expect(result).toHaveLength(4);
      expect(result[0]!.role).toBe('system');
    });

    it('handles messages with no system message', () => {
      const messages = makeMessages(5);
      const config: MemoryConfig = { strategy: 'full' };

      const result = manager.applyStrategy(messages, config);

      expect(result).toHaveLength(5);
      expect(result[0]!.role).not.toBe('system');
    });
  });

  describe('full strategy', () => {
    it('returns all messages unchanged', () => {
      const messages = makeMessages(100);
      const config: MemoryConfig = { strategy: 'full' };

      const result = manager.applyStrategy(messages, config);

      expect(result).toHaveLength(100);
    });

    it('preserves message order', () => {
      const messages = makeMessages(5);
      const config: MemoryConfig = { strategy: 'full' };

      const result = manager.applyStrategy(messages, config);

      for (let i = 0; i < messages.length; i++) {
        expect(result[i]!.content).toBe(messages[i]!.content);
      }
    });
  });

  describe('summary strategy', () => {
    it('returns messages (falls back to full history until summarisation is implemented)', () => {
      const messages = makeMessages(10);
      const config: MemoryConfig = { strategy: 'summary' };

      const result = manager.applyStrategy(messages, config);

      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe('empty input', () => {
    it('returns an empty array when given empty messages', () => {
      const config: MemoryConfig = { strategy: 'sliding-window', windowSize: 10 };

      const result = manager.applyStrategy([], config);

      expect(result).toHaveLength(0);
    });
  });

  describe('estimateTokens()', () => {
    it('returns a non-negative number', () => {
      const messages = makeMessages(5);

      const result = manager.estimateTokens(messages);

      expect(typeof result).toBe('number');
      expect(result).toBeGreaterThanOrEqual(0);
    });

    it('returns 0 for empty messages', () => {
      const result = manager.estimateTokens([]);

      expect(result).toBe(0);
    });

    it('returns more tokens for longer messages', () => {
      const short = [{ role: 'user' as const, content: 'Hi' }];
      const long = [
        {
          role: 'user' as const,
          content:
            'This is a much longer message with lots of words to ensure a higher token count.',
        },
      ];

      const shortTokens = manager.estimateTokens(short);
      const longTokens = manager.estimateTokens(long);

      expect(longTokens).toBeGreaterThan(shortTokens);
    });
  });

  describe('maxTokens budget', () => {
    it('trims messages to stay within the token budget', () => {
      // Each message is "Message N" ≈ 9 chars ≈ 3 tokens + 4 overhead ≈ 7 tokens
      const messages = makeMessages(20);
      const config: MemoryConfig = {
        strategy: 'full',
        maxTokens: 50, // Very tight budget
      };

      const result = manager.applyStrategy(messages, config);

      // Should have fewer messages than the full 20
      expect(result.length).toBeLessThan(20);
    });

    it('preserves system message even under tight token budget', () => {
      const messages = makeMessagesWithSystem(20);
      const config: MemoryConfig = {
        strategy: 'full',
        maxTokens: 30,
      };

      const result = manager.applyStrategy(messages, config);

      expect(result[0]!.role).toBe('system');
    });
  });
});
