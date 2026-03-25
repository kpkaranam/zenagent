/**
 * ServerMemoryManager — manages conversation memory on the server side.
 *
 * Applies the agent's configured memory strategy to trim the conversation
 * history before it is sent to the LLM context window.
 */

import { Injectable, Logger } from '@nestjs/common';

/**
 * Supported memory strategies.
 */
export type MemoryStrategy = 'sliding-window' | 'summary' | 'full';

/**
 * A single message in the conversation history.
 */
export interface ConversationMessage {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  metadata?: Record<string, unknown>;
}

/**
 * Memory configuration from the agent's config snapshot.
 */
export interface MemoryConfig {
  strategy: MemoryStrategy;
  /** Number of recent turns to keep (sliding-window strategy). */
  windowSize?: number;
  /** Max token budget for context (all strategies). */
  maxTokens?: number;
}

/**
 * MemoryManager applies the configured memory strategy to truncate
 * conversation history before it is passed to the LLM context window.
 *
 * The system message is always preserved regardless of strategy, ensuring
 * the agent's persona and instructions are never lost.
 */
@Injectable()
export class ServerMemoryManager {
  private readonly logger = new Logger(ServerMemoryManager.name);

  /**
   * Apply the memory strategy to a full conversation history.
   *
   * The system message (first message with role === 'system') is always
   * preserved at position 0, even when the strategy trims older messages.
   *
   * @param messages - Full conversation history in chronological order.
   * @param config   - Memory configuration from the agent config.
   * @returns        Trimmed message array ready to send to the LLM.
   */
  applyStrategy(
    messages: ConversationMessage[],
    config: MemoryConfig,
  ): ConversationMessage[] {
    if (messages.length === 0) {
      return [];
    }

    // Extract the system message so it can be preserved.
    const systemMessage =
      messages[0]?.role === 'system' ? messages[0] : undefined;
    const nonSystemMessages = systemMessage ? messages.slice(1) : messages;

    let trimmedNonSystem: ConversationMessage[];

    switch (config.strategy) {
      case 'sliding-window': {
        const windowSize = config.windowSize ?? 20;
        trimmedNonSystem = nonSystemMessages.slice(-windowSize);
        this.logger.debug(
          `sliding-window: kept ${trimmedNonSystem.length}/${nonSystemMessages.length} non-system messages`,
        );
        break;
      }

      case 'full': {
        trimmedNonSystem = nonSystemMessages;
        break;
      }

      case 'summary': {
        // Summary strategy: keep full history for now.
        // A future enhancement will summarise older turns via an LLM call.
        trimmedNonSystem = nonSystemMessages;
        this.logger.debug(
          'summary strategy is not yet implemented — using full history',
        );
        break;
      }

      default: {
        trimmedNonSystem = nonSystemMessages;
      }
    }

    // Apply token budget trimming if configured.
    if (config.maxTokens && config.maxTokens > 0) {
      trimmedNonSystem = this._applyTokenBudget(
        trimmedNonSystem,
        config.maxTokens,
        systemMessage,
      );
    }

    return systemMessage
      ? [systemMessage, ...trimmedNonSystem]
      : trimmedNonSystem;
  }

  /**
   * Estimate the token count for a list of messages.
   *
   * Uses a simple heuristic: ~4 characters per token (reasonable for English
   * prose). A future version should use a proper tokeniser such as tiktoken.
   *
   * @param messages - Messages to estimate tokens for.
   * @returns        Estimated token count (always >= 0).
   */
  estimateTokens(messages: ConversationMessage[]): number {
    let charCount = 0;
    for (const msg of messages) {
      // role overhead ≈ 4 tokens each
      charCount += msg.role.length + msg.content.length + 4;
    }
    // ~4 chars per token
    return Math.ceil(charCount / 4);
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /**
   * Trim non-system messages so that the total estimated token count
   * (including any system message) stays within the budget.
   *
   * Removes the oldest non-system messages first.
   */
  private _applyTokenBudget(
    nonSystemMessages: ConversationMessage[],
    maxTokens: number,
    systemMessage?: ConversationMessage,
  ): ConversationMessage[] {
    const systemTokens = systemMessage
      ? this.estimateTokens([systemMessage])
      : 0;
    let remaining = maxTokens - systemTokens;

    if (remaining <= 0) {
      return [];
    }

    // Walk from newest to oldest, collecting messages that fit.
    const result: ConversationMessage[] = [];
    for (let i = nonSystemMessages.length - 1; i >= 0; i--) {
      const msg = nonSystemMessages[i]!;
      const tokens = this.estimateTokens([msg]);
      if (tokens > remaining) {
        break;
      }
      result.unshift(msg);
      remaining -= tokens;
    }

    return result;
  }
}

/**
 * Legacy export alias — keeps the existing memory-manager.spec.ts working
 * without modification (the spec imports MemoryManager directly).
 */
export { ServerMemoryManager as MemoryManager };
