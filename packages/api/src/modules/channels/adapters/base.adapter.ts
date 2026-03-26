/**
 * Channel Adapter Abstraction Layer
 *
 * Defines the contract every channel adapter must fulfil.
 * All channels (web, Slack, email, WhatsApp, …) implement ChannelAdapter so
 * that the ChannelRouterService can route messages uniformly.
 */

import type { ChannelType } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Core message types
// ---------------------------------------------------------------------------

/**
 * Normalised representation of a single conversation message that flows
 * between the channel surface and the agent executor.
 */
export interface ChannelMessage {
  /** Plain-text (or mrkdwn) content of the message. */
  content: string;
  /** Who authored the message. */
  role: 'user' | 'assistant';
  /**
   * Channel-specific metadata preserved through the pipeline.
   * Examples: slack channel id, thread_ts, user id, workspace id.
   */
  metadata?: Record<string, unknown>;
}

/**
 * Options passed to formatOutgoing — each adapter may define its own
 * options type, so this is kept intentionally open.
 */
export type OutgoingOptions = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Adapter interface
// ---------------------------------------------------------------------------

/**
 * ChannelAdapter — every supported channel surface implements this interface.
 *
 * Responsibilities:
 *   - Normalise incoming raw payloads into ChannelMessage objects.
 *   - Format ChannelMessage objects into channel-specific outgoing formats.
 *   - Send outgoing messages via the channel's API.
 *   - Verify the authenticity of incoming requests.
 */
export interface ChannelAdapter {
  /** The channel type this adapter handles. */
  readonly type: ChannelType;

  /**
   * Parse a raw inbound payload (e.g. Slack event JSON) and return a
   * normalised ChannelMessage.
   *
   * @param rawMessage - The raw payload received from the channel.
   * @returns Normalised ChannelMessage.
   * @throws Error when the payload cannot be parsed.
   */
  normalizeIncoming(rawMessage: unknown): ChannelMessage;

  /**
   * Convert a ChannelMessage into the format expected by the channel.
   *
   * @param message  - The internal message to format.
   * @param options  - Optional adapter-specific formatting hints.
   * @returns The channel-native payload (e.g. Slack Block Kit blocks array).
   */
  formatOutgoing(message: ChannelMessage, options?: OutgoingOptions): unknown;

  /**
   * Send a message to the channel.
   *
   * @param channelConfig - Channel-specific configuration (tokens, secrets, …).
   * @param message       - The message to send.
   */
  sendMessage(channelConfig: unknown, message: ChannelMessage): Promise<void>;

  /**
   * Verify that an incoming request was genuinely sent by the channel provider.
   *
   * @param request - The raw HTTP request or equivalent verification bundle.
   * @returns `true` if the request is authentic, `false` otherwise.
   */
  verifyRequest(request: unknown): boolean;
}
