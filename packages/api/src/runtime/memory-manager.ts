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
 * Stub MemoryManager class.
 * Applies the configured memory strategy to truncate conversation history
 * before it is passed to the LLM context window.
 *
 * TODO: Implement sliding-window truncation.
 * TODO: Implement summarisation strategy using an LLM call for old turns.
 * TODO: Integrate token counting (tiktoken or equivalent).
 */
export class MemoryManager {
  /**
   * Apply the memory strategy to a full conversation history.
   * Returns the subset of messages that should be sent to the LLM.
   */
  applyStrategy(
    messages: ConversationMessage[],
    config: MemoryConfig,
  ): ConversationMessage[] {
    // TODO: implement proper strategy application
    switch (config.strategy) {
      case 'sliding-window': {
        const windowSize = config.windowSize ?? 20;
        return messages.slice(-windowSize);
      }
      case 'full':
        return messages;
      case 'summary':
        // TODO: implement summarisation of old turns
        return messages;
      default:
        return messages;
    }
  }

  /**
   * Estimate token count for a list of messages.
   * Used to enforce maxTokens budget before LLM submission.
   */
  estimateTokens(_messages: ConversationMessage[]): number {
    // TODO: implement proper token counting with tiktoken
    return 0;
  }
}
