import { describe, it, expect } from 'vitest';
import { MemoryManager, ConversationMessage, MemoryConfig } from './memory-manager.js';

const makeMessages = (count: number): ConversationMessage[] =>
  Array.from({ length: count }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `Message ${i + 1}`,
  }));

describe('MemoryManager', () => {
  const manager = new MemoryManager();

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

    it('returns the most recent messages (tail)', () => {
      const messages = makeMessages(25);
      const config: MemoryConfig = { strategy: 'sliding-window', windowSize: 5 };

      const result = manager.applyStrategy(messages, config);

      expect(result[0].content).toBe('Message 21');
      expect(result[4].content).toBe('Message 25');
    });

    it('defaults windowSize to 20 when not provided', () => {
      const messages = makeMessages(50);
      const config: MemoryConfig = { strategy: 'sliding-window' };

      const result = manager.applyStrategy(messages, config);

      expect(result).toHaveLength(20);
    });
  });

  describe('full strategy', () => {
    it('returns all messages unchanged', () => {
      const messages = makeMessages(100);
      const config: MemoryConfig = { strategy: 'full' };

      const result = manager.applyStrategy(messages, config);

      expect(result).toHaveLength(100);
    });
  });

  describe('estimateTokens', () => {
    it('returns a number', () => {
      const messages = makeMessages(5);
      const result = manager.estimateTokens(messages);

      expect(typeof result).toBe('number');
      expect(result).toBeGreaterThanOrEqual(0);
    });
  });
});
