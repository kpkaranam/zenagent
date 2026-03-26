/**
 * Web Widget Channel Adapter
 *
 * Simple passthrough adapter for the embeddable web chat widget.
 * Messages arrive via the WebSocket gateway already in plain-text form and
 * are delivered back as plain text — no special formatting required.
 */

import { Injectable } from '@nestjs/common';
import type { ChannelAdapter, ChannelMessage, OutgoingOptions } from './base.adapter.js';
import type { ChannelType } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Raw payload types expected from the web widget
// ---------------------------------------------------------------------------

/** Payload shape emitted by the embedded web chat widget. */
export interface WebWidgetPayload {
  /** The user's message text. */
  message: string;
  /** Conversation ID (optional — new conversation when absent). */
  conversationId?: string;
  /** Agent ID targeted by this message. */
  agentId?: string;
  /** Any extra metadata forwarded from the widget. */
  metadata?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// WebAdapter
// ---------------------------------------------------------------------------

/**
 * WebAdapter — channel adapter for the embedded web widget.
 *
 * Incoming messages are plain strings; outgoing messages are returned as-is.
 * Request verification is handled upstream by the JWT/API-key auth guard.
 */
@Injectable()
export class WebAdapter implements ChannelAdapter {
  readonly type: ChannelType = 'web';

  /**
   * Normalise an incoming web widget payload into a ChannelMessage.
   * Accepts either a raw string or a WebWidgetPayload object.
   *
   * @param rawMessage - The raw WebSocket payload.
   * @returns Normalised ChannelMessage.
   * @throws Error when the payload is missing a `message` field.
   */
  normalizeIncoming(rawMessage: unknown): ChannelMessage {
    if (typeof rawMessage === 'string') {
      return {
        content: rawMessage,
        role: 'user',
      };
    }

    if (rawMessage !== null && typeof rawMessage === 'object') {
      const payload = rawMessage as Record<string, unknown>;
      const content = typeof payload['message'] === 'string' ? payload['message'] : undefined;

      if (!content) {
        throw new Error('WebAdapter: rawMessage must contain a non-empty "message" field');
      }

      return {
        content,
        role: 'user',
        metadata: {
          conversationId: payload['conversationId'],
          agentId: payload['agentId'],
          ...(payload['metadata'] as Record<string, unknown> | undefined),
        },
      };
    }

    throw new Error('WebAdapter: unsupported rawMessage type');
  }

  /**
   * Format a ChannelMessage for the web widget.
   * The web widget renders Markdown natively, so the content is returned as-is.
   *
   * @param message - The message to format.
   * @returns The message content string.
   */
  formatOutgoing(message: ChannelMessage, _options?: OutgoingOptions): string {
    return message.content;
  }

  /**
   * Send a message to the web widget.
   * Delivery happens via the ChatWebSocketGateway — this method is a no-op
   * because the gateway handles the actual send.
   *
   * @param _channelConfig - Unused for the web adapter.
   * @param _message       - The message to send.
   */
  async sendMessage(_channelConfig: unknown, _message: ChannelMessage): Promise<void> {
    // Web widget messages are delivered through the WebSocket gateway.
    // The gateway calls broadcastToConversation / sendToClient directly.
  }

  /**
   * Verify a web widget request.
   * Auth is handled by the NestJS AuthGuard — always returns true here.
   *
   * @returns Always `true`.
   */
  verifyRequest(_request: unknown): boolean {
    return true;
  }
}
