/**
 * Memory strategy interfaces and stubs for the ZenAgent SDK.
 *
 * Three strategies are supported:
 *   - sliding-window: keep the N most recent messages.
 *   - summary: summarise older messages into a condensed block.
 *   - full: retain the entire conversation history.
 *
 * TODO: implement in Sprint 1
 */

// ---------------------------------------------------------------------------
// Shared message type
// ---------------------------------------------------------------------------

export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: MessageRole;
  content: string;
  /** ISO-8601 timestamp. */
  createdAt?: string;
}

// ---------------------------------------------------------------------------
// MemoryStrategy interface
// ---------------------------------------------------------------------------

/**
 * A MemoryStrategy controls which messages are kept in the context window
 * before each LLM call.
 */
export interface MemoryStrategy {
  /**
   * Add a new message to the memory buffer.
   *
   * TODO: implement in Sprint 1
   */
  add(message: ChatMessage): void;

  /**
   * Return the messages that should be included in the next LLM call.
   *
   * TODO: implement in Sprint 1
   */
  getMessages(): ChatMessage[];

  /**
   * Clear all stored messages.
   *
   * TODO: implement in Sprint 1
   */
  clear(): void;
}

// ---------------------------------------------------------------------------
// Sliding-window strategy
// ---------------------------------------------------------------------------

/**
 * Keeps only the most recent `windowSize` messages.
 *
 * TODO: implement in Sprint 1
 */
export class SlidingWindowMemory implements MemoryStrategy {
  private readonly windowSize: number;

  constructor(windowSize = 20) {
    this.windowSize = windowSize;
  }

  add(_message: ChatMessage): void {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }

  getMessages(): ChatMessage[] {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }

  clear(): void {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }
}

// ---------------------------------------------------------------------------
// Summary strategy
// ---------------------------------------------------------------------------

/**
 * Summarises older messages to stay within the context limit while preserving
 * the gist of the conversation history.
 *
 * TODO: implement in Sprint 1
 */
export class SummaryMemory implements MemoryStrategy {
  add(_message: ChatMessage): void {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }

  getMessages(): ChatMessage[] {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }

  clear(): void {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }
}

// ---------------------------------------------------------------------------
// Full history strategy
// ---------------------------------------------------------------------------

/**
 * Retains the full conversation history without truncation.
 * Use with caution — context windows are finite.
 *
 * TODO: implement in Sprint 1
 */
export class FullMemory implements MemoryStrategy {
  add(_message: ChatMessage): void {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }

  getMessages(): ChatMessage[] {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }

  clear(): void {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }
}

// ---------------------------------------------------------------------------
// Factory helper
// ---------------------------------------------------------------------------

export type MemoryStrategyName = 'sliding-window' | 'summary' | 'full';

export interface MemoryOptions {
  strategy: MemoryStrategyName;
  /** Used by sliding-window strategy. */
  windowSize?: number;
}

/**
 * Create a MemoryStrategy instance from a plain config object.
 *
 * TODO: implement in Sprint 1
 */
export function createMemoryStrategy(_options: MemoryOptions): MemoryStrategy {
  // TODO: implement in Sprint 1
  throw new Error('Not implemented');
}
