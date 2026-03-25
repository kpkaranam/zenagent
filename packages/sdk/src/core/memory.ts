/**
 * Memory strategy implementations for the ZenAgent SDK.
 *
 * Three strategies are supported:
 *   - sliding-window : Keep the N most recent messages, always preserving the system message.
 *   - summary        : Summarise older messages; actual LLM call is handled externally.
 *   - full           : Retain the entire conversation history, warn on large token estimates.
 *
 * The `Message` type imported from @zenagent/shared is the canonical message shape.
 * A lightweight `ChatMessage` alias is also exported for SDK-internal use.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';

/**
 * A lightweight message shape used internally by memory strategies.
 * When integrated with the full API, use the shared `Message` type instead.
 */
export interface ChatMessage {
  role: MessageRole;
  content: string;
  /** ISO-8601 timestamp. */
  createdAt?: string;
  /** Internal flag used by SummaryMemory to mark messages pending summarisation. */
  _pendingSummary?: boolean;
}

// ---------------------------------------------------------------------------
// MemoryStrategy interface
// ---------------------------------------------------------------------------

/**
 * A MemoryStrategy controls which messages are kept in the context window
 * before each LLM call.
 */
export interface MemoryStrategy {
  /** Add a new message to the memory buffer. */
  addMessage(message: ChatMessage): void;
  /** Return the messages that should be included in the next LLM call. */
  getMessages(): ChatMessage[];
  /** Clear all stored messages. */
  clear(): void;
  /** Rough token estimate: chars / 4. */
  getTokenEstimate(): number;
}

// ---------------------------------------------------------------------------
// Token estimation helper
// ---------------------------------------------------------------------------

function estimateTokens(messages: ChatMessage[]): number {
  return Math.ceil(
    messages.reduce((sum, m) => sum + m.content.length, 0) / 4,
  );
}

// ---------------------------------------------------------------------------
// SlidingWindowMemory
// ---------------------------------------------------------------------------

/**
 * Keeps only the most recent `maxMessages` messages, always preserving the
 * first system message so the agent retains its persona.
 */
export class SlidingWindowMemory implements MemoryStrategy {
  private messages: ChatMessage[] = [];
  private readonly maxMessages: number;

  constructor(maxMessages = 20) {
    if (maxMessages < 1) {
      throw new Error('SlidingWindowMemory: maxMessages must be at least 1.');
    }
    this.maxMessages = maxMessages;
  }

  addMessage(message: ChatMessage): void {
    this.messages.push(message);
    this._trim();
  }

  private _trim(): void {
    if (this.messages.length <= this.maxMessages) return;

    // Find the first system message (if any) to preserve it
    const systemIndex = this.messages.findIndex((m) => m.role === 'system');
    const systemMessage =
      systemIndex !== -1 ? this.messages[systemIndex] : undefined;

    // Build the non-system list, most recent first
    const nonSystem = this.messages.filter((m) => m.role !== 'system');

    // How many non-system messages fit?
    const slots = systemMessage ? this.maxMessages - 1 : this.maxMessages;
    const kept = nonSystem.slice(Math.max(0, nonSystem.length - slots));

    this.messages = systemMessage ? [systemMessage, ...kept] : kept;
  }

  getMessages(): ChatMessage[] {
    return [...this.messages];
  }

  clear(): void {
    this.messages = [];
  }

  getTokenEstimate(): number {
    return estimateTokens(this.messages);
  }
}

// ---------------------------------------------------------------------------
// SummaryMemory
// ---------------------------------------------------------------------------

const DEFAULT_SUMMARY_PROMPT =
  'Please summarise the following conversation in a concise paragraph, preserving key facts and decisions:';

/**
 * When the message buffer exceeds `maxMessages`, older non-system messages are
 * marked as pending summarisation.  The caller is responsible for making the
 * actual LLM call; this class only coordinates what to summarise and how to
 * apply the resulting summary string.
 */
export class SummaryMemory implements MemoryStrategy {
  private messages: ChatMessage[] = [];
  private readonly maxMessages: number;
  private readonly summaryPrompt: string;

  constructor(maxMessages = 10, summaryPrompt?: string) {
    if (maxMessages < 1) {
      throw new Error('SummaryMemory: maxMessages must be at least 1.');
    }
    this.maxMessages = maxMessages;
    this.summaryPrompt = summaryPrompt ?? DEFAULT_SUMMARY_PROMPT;
  }

  addMessage(message: ChatMessage): void {
    this.messages.push(message);
    this._markForSummaryIfNeeded();
  }

  private _markForSummaryIfNeeded(): void {
    if (this.messages.length <= this.maxMessages) return;

    // Mark oldest non-system messages for summarisation, keeping the most recent half
    const nonSystemIndexes = this.messages
      .map((m, i) => (m.role !== 'system' ? i : -1))
      .filter((i) => i !== -1);

    const keepCount = Math.floor(this.maxMessages / 2);
    const toMark = nonSystemIndexes.slice(
      0,
      Math.max(0, nonSystemIndexes.length - keepCount),
    );

    for (const idx of toMark) {
      this.messages[idx] = { ...this.messages[idx], _pendingSummary: true };
    }
  }

  /**
   * Returns the prompt to send to an LLM to summarise the pending messages.
   * Returns `null` if there is nothing to summarise.
   */
  getSummaryRequest(): string | null {
    const pending = this.messages.filter((m) => m._pendingSummary);
    if (pending.length === 0) return null;

    const transcript = pending
      .map((m) => `${m.role}: ${m.content}`)
      .join('\n');

    return `${this.summaryPrompt}\n\n${transcript}`;
  }

  /**
   * Replace all pending-summary messages with a single assistant summary message.
   */
  applySummary(summary: string): void {
    const remaining = this.messages.filter((m) => !m._pendingSummary);
    const summaryMessage: ChatMessage = {
      role: 'assistant',
      content: `[Summary of earlier conversation]\n${summary}`,
      createdAt: new Date().toISOString(),
    };
    // Insert the summary right after the system message (if present)
    const systemIndex = remaining.findIndex((m) => m.role === 'system');
    if (systemIndex !== -1) {
      remaining.splice(systemIndex + 1, 0, summaryMessage);
    } else {
      remaining.unshift(summaryMessage);
    }
    this.messages = remaining;
  }

  getMessages(): ChatMessage[] {
    return this.messages.map(({ _pendingSummary: _p, ...rest }) => rest);
  }

  clear(): void {
    this.messages = [];
  }

  getTokenEstimate(): number {
    return estimateTokens(this.messages);
  }
}

// ---------------------------------------------------------------------------
// FullMemory
// ---------------------------------------------------------------------------

const DEFAULT_WARN_THRESHOLD = 32_000;

/**
 * Retains the entire conversation history without truncation.
 * Emits a console.warn when the token estimate exceeds `warnThreshold`.
 */
export class FullMemory implements MemoryStrategy {
  private messages: ChatMessage[] = [];
  private readonly warnThreshold: number;
  private _warnFired = false;

  constructor(warnThreshold = DEFAULT_WARN_THRESHOLD) {
    this.warnThreshold = warnThreshold;
  }

  addMessage(message: ChatMessage): void {
    this.messages.push(message);
    const tokens = this.getTokenEstimate();
    if (tokens > this.warnThreshold && !this._warnFired) {
      this._warnFired = true;
      console.warn(
        `[FullMemory] Token estimate (${tokens}) exceeds threshold (${this.warnThreshold}). ` +
          'Consider switching to a sliding-window or summary strategy.',
      );
    }
  }

  getMessages(): ChatMessage[] {
    return [...this.messages];
  }

  clear(): void {
    this.messages = [];
    this._warnFired = false;
  }

  getTokenEstimate(): number {
    return estimateTokens(this.messages);
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export type MemoryStrategyName = 'sliding-window' | 'summary' | 'full';

export interface MemoryOptions {
  strategy: MemoryStrategyName;
  /** Maximum messages to retain. Used by sliding-window and summary strategies. */
  maxMessages?: number;
  /** Custom summary prompt. Used by summary strategy. */
  summaryPrompt?: string;
  /** Token warning threshold. Used by full strategy. */
  warnThreshold?: number;
}

/**
 * Create a MemoryStrategy instance from a plain config object.
 */
export function createMemoryStrategy(options: MemoryOptions): MemoryStrategy {
  switch (options.strategy) {
    case 'sliding-window':
      return new SlidingWindowMemory(options.maxMessages);
    case 'summary':
      return new SummaryMemory(options.maxMessages, options.summaryPrompt);
    case 'full':
      return new FullMemory(options.warnThreshold);
    default: {
      const _exhaustive: never = options.strategy;
      throw new Error(`Unknown memory strategy: ${String(_exhaustive)}`);
    }
  }
}
