/**
 * Tests for Memory strategies (TASK-019).
 */

import { describe, it, expect, vi } from 'vitest';
import {
  SlidingWindowMemory,
  SummaryMemory,
  FullMemory,
  createMemoryStrategy,
  type ChatMessage,
} from '../memory.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function msg(role: ChatMessage['role'], content: string): ChatMessage {
  return { role, content };
}

const system = msg('system', 'You are a helpful assistant.');
const u1 = msg('user', 'Hello');
const a1 = msg('assistant', 'Hi there!');
const u2 = msg('user', 'What can you do?');
const a2 = msg('assistant', 'I can help with many things.');
const u3 = msg('user', 'Tell me a joke.');
const a3 = msg('assistant', 'Why did the chicken cross the road?');

// ---------------------------------------------------------------------------
// SlidingWindowMemory
// ---------------------------------------------------------------------------

describe('SlidingWindowMemory', () => {
  it('keeps messages when under the limit', () => {
    const mem = new SlidingWindowMemory(10);
    mem.addMessage(u1);
    mem.addMessage(a1);
    expect(mem.getMessages()).toHaveLength(2);
  });

  it('trims to maxMessages when over the limit', () => {
    const mem = new SlidingWindowMemory(3);
    mem.addMessage(u1);
    mem.addMessage(a1);
    mem.addMessage(u2);
    mem.addMessage(a2); // now 4 messages, should trim to 3
    expect(mem.getMessages()).toHaveLength(3);
  });

  it('preserves the system message across trims', () => {
    const mem = new SlidingWindowMemory(3);
    mem.addMessage(system);
    mem.addMessage(u1);
    mem.addMessage(a1);
    mem.addMessage(u2); // total 4, trim to 3; system must stay
    const messages = mem.getMessages();
    expect(messages[0].role).toBe('system');
    expect(messages[0].content).toBe(system.content);
  });

  it('removes oldest non-system messages when trimming', () => {
    const mem = new SlidingWindowMemory(3);
    mem.addMessage(system);
    mem.addMessage(u1);   // oldest non-system
    mem.addMessage(a1);
    mem.addMessage(u2);   // 4 items => trim u1 (oldest non-system)
    const messages = mem.getMessages();
    const contents = messages.map((m) => m.content);
    expect(contents).not.toContain(u1.content);
    expect(contents).toContain(a1.content);
    expect(contents).toContain(u2.content);
  });

  it('returns a copy so mutations do not affect internal state', () => {
    const mem = new SlidingWindowMemory(5);
    mem.addMessage(u1);
    const snapshot = mem.getMessages();
    snapshot.push(a1);
    expect(mem.getMessages()).toHaveLength(1);
  });

  it('clear removes all messages', () => {
    const mem = new SlidingWindowMemory(5);
    mem.addMessage(u1);
    mem.addMessage(a1);
    mem.clear();
    expect(mem.getMessages()).toHaveLength(0);
  });

  it('getTokenEstimate returns a non-negative number', () => {
    const mem = new SlidingWindowMemory(10);
    mem.addMessage(u1);
    mem.addMessage(a1);
    expect(mem.getTokenEstimate()).toBeGreaterThan(0);
  });

  it('token estimate is roughly chars/4', () => {
    const mem = new SlidingWindowMemory(10);
    const content = 'a'.repeat(400); // 400 chars => ~100 tokens
    mem.addMessage(msg('user', content));
    expect(mem.getTokenEstimate()).toBe(100);
  });

  it('throws if maxMessages < 1', () => {
    expect(() => new SlidingWindowMemory(0)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// SummaryMemory
// ---------------------------------------------------------------------------

describe('SummaryMemory', () => {
  it('keeps messages when under the limit', () => {
    const mem = new SummaryMemory(5);
    mem.addMessage(u1);
    mem.addMessage(a1);
    expect(mem.getMessages()).toHaveLength(2);
  });

  it('marks older messages for summarisation when over the limit', () => {
    const mem = new SummaryMemory(4);
    mem.addMessage(system);
    mem.addMessage(u1);
    mem.addMessage(a1);
    mem.addMessage(u2);
    mem.addMessage(a2); // 5 messages, over limit of 4
    const request = mem.getSummaryRequest();
    expect(request).not.toBeNull();
    expect(typeof request).toBe('string');
  });

  it('getSummaryRequest returns null when nothing to summarise', () => {
    const mem = new SummaryMemory(10);
    mem.addMessage(u1);
    expect(mem.getSummaryRequest()).toBeNull();
  });

  it('getSummaryRequest includes the configured summary prompt', () => {
    const mem = new SummaryMemory(2, 'Summarise this:');
    mem.addMessage(u1);
    mem.addMessage(a1);
    mem.addMessage(u2); // over limit
    const request = mem.getSummaryRequest();
    expect(request).toContain('Summarise this:');
  });

  it('applySummary replaces pending messages with a summary message', () => {
    const mem = new SummaryMemory(3);
    mem.addMessage(system);
    mem.addMessage(u1);
    mem.addMessage(a1);
    mem.addMessage(u2); // triggers pending marking

    mem.applySummary('User greeted the assistant and asked what it could do.');
    const messages = mem.getMessages();
    const summaryMsg = messages.find((m) => m.content.includes('Summary'));
    expect(summaryMsg).toBeDefined();
  });

  it('applySummary preserves the system message', () => {
    const mem = new SummaryMemory(3);
    mem.addMessage(system);
    mem.addMessage(u1);
    mem.addMessage(a1);
    mem.addMessage(u2);

    mem.applySummary('Brief summary.');
    const messages = mem.getMessages();
    expect(messages[0].role).toBe('system');
  });

  it('getMessages does not expose _pendingSummary flag', () => {
    const mem = new SummaryMemory(2);
    mem.addMessage(u1);
    mem.addMessage(a1);
    mem.addMessage(u2);

    const messages = mem.getMessages();
    for (const m of messages) {
      expect(Object.keys(m)).not.toContain('_pendingSummary');
    }
  });

  it('clear removes all messages', () => {
    const mem = new SummaryMemory(5);
    mem.addMessage(u1);
    mem.clear();
    expect(mem.getMessages()).toHaveLength(0);
    expect(mem.getSummaryRequest()).toBeNull();
  });

  it('getTokenEstimate returns non-negative value', () => {
    const mem = new SummaryMemory(10);
    mem.addMessage(msg('user', 'Hello world'));
    expect(mem.getTokenEstimate()).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// FullMemory
// ---------------------------------------------------------------------------

describe('FullMemory', () => {
  it('keeps all messages without truncation', () => {
    const mem = new FullMemory();
    for (let i = 0; i < 50; i++) {
      mem.addMessage(msg('user', `message ${i}`));
    }
    expect(mem.getMessages()).toHaveLength(50);
  });

  it('returns messages in insertion order', () => {
    const mem = new FullMemory();
    mem.addMessage(u1);
    mem.addMessage(a1);
    mem.addMessage(u2);
    const messages = mem.getMessages();
    expect(messages[0].content).toBe(u1.content);
    expect(messages[1].content).toBe(a1.content);
    expect(messages[2].content).toBe(u2.content);
  });

  it('clear removes all messages', () => {
    const mem = new FullMemory();
    mem.addMessage(u1);
    mem.clear();
    expect(mem.getMessages()).toHaveLength(0);
  });

  it('getTokenEstimate grows proportionally to content', () => {
    const mem = new FullMemory();
    mem.addMessage(msg('user', 'a'.repeat(400)));
    expect(mem.getTokenEstimate()).toBe(100);
  });

  it('emits a console.warn when token estimate exceeds threshold', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const mem = new FullMemory(10); // very low threshold
    mem.addMessage(msg('user', 'a'.repeat(100))); // 25 tokens > 10
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('does not warn twice for the same instance', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const mem = new FullMemory(10);
    mem.addMessage(msg('user', 'a'.repeat(100)));
    mem.addMessage(msg('user', 'b'.repeat(100)));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// createMemoryStrategy factory
// ---------------------------------------------------------------------------

describe('createMemoryStrategy', () => {
  it('creates a SlidingWindowMemory for strategy "sliding-window"', () => {
    const mem = createMemoryStrategy({ strategy: 'sliding-window', maxMessages: 15 });
    expect(mem).toBeInstanceOf(SlidingWindowMemory);
  });

  it('creates a SummaryMemory for strategy "summary"', () => {
    const mem = createMemoryStrategy({ strategy: 'summary', maxMessages: 8 });
    expect(mem).toBeInstanceOf(SummaryMemory);
  });

  it('creates a FullMemory for strategy "full"', () => {
    const mem = createMemoryStrategy({ strategy: 'full' });
    expect(mem).toBeInstanceOf(FullMemory);
  });

  it('created strategy is functional (add and retrieve messages)', () => {
    const mem = createMemoryStrategy({ strategy: 'sliding-window', maxMessages: 5 });
    mem.addMessage(u1);
    const messages = mem.getMessages();
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toBe(u1.content);
  });

  it('passes maxMessages to SlidingWindowMemory', () => {
    const mem = createMemoryStrategy({ strategy: 'sliding-window', maxMessages: 2 });
    mem.addMessage(u1);
    mem.addMessage(a1);
    mem.addMessage(u2); // should trim to 2
    expect(mem.getMessages()).toHaveLength(2);
  });
});
