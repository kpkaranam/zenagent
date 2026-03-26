/**
 * Slack Channel Adapter (TASK-065)
 *
 * Implements the ChannelAdapter interface for Slack.
 * - Normalises Slack event payloads (message, app_mention) to ChannelMessage.
 * - Formats outgoing ChannelMessages as Slack Block Kit blocks.
 * - Sends messages via the Slack Web API (chat.postMessage).
 * - Verifies Slack request signatures (HMAC-SHA256).
 */

import { createHmac, timingSafeEqual } from 'crypto';
import { Injectable } from '@nestjs/common';
import type { ChannelAdapter, ChannelMessage, OutgoingOptions } from './base.adapter.js';
import type { ChannelType, SlackChannelConfig } from '@zenagent/shared';
import { SlackApiClient } from '../slack/slack-api.js';
import { createRichResponse, type SlackBlock } from '../slack/block-kit.js';

// ---------------------------------------------------------------------------
// Slack event payload types
// ---------------------------------------------------------------------------

/** Slack message / app_mention event inner object. */
export interface SlackEventInner {
  type: 'message' | 'app_mention';
  text?: string;
  user?: string;
  channel?: string;
  ts?: string;
  thread_ts?: string;
  bot_id?: string;
}

/** Top-level Slack Events API payload (event_callback). */
export interface SlackEventPayload {
  type: 'event_callback' | 'url_verification';
  /** Present on event_callback. */
  event?: SlackEventInner;
  /** Present on url_verification. */
  challenge?: string;
  team_id?: string;
  api_app_id?: string;
}

/** Request verification bundle passed to verifyRequest. */
export interface SlackVerifyBundle {
  /** Raw UTF-8 request body (before any JSON parsing). */
  rawBody: string;
  /** Value of the `X-Slack-Signature` header. */
  signature: string;
  /** Value of the `X-Slack-Request-Timestamp` header. */
  timestamp: string;
  /** Slack signing secret for this app. */
  signingSecret: string;
}

// ---------------------------------------------------------------------------
// SlackAdapter
// ---------------------------------------------------------------------------

/**
 * SlackAdapter — handles all Slack-specific message normalisation, formatting,
 * sending, and request verification.
 */
@Injectable()
export class SlackAdapter implements ChannelAdapter {
  readonly type: ChannelType = 'slack';

  // -------------------------------------------------------------------------
  // normalizeIncoming
  // -------------------------------------------------------------------------

  /**
   * Parse a Slack event payload and return a normalised ChannelMessage.
   *
   * Supported events: `message`, `app_mention`.
   * Bot messages (those with a `bot_id` field) are ignored by returning a
   * placeholder with role `assistant` so callers can filter them out.
   *
   * @param rawMessage - The parsed Slack event payload object.
   * @returns Normalised ChannelMessage.
   * @throws Error when the payload is missing required fields.
   */
  normalizeIncoming(rawMessage: unknown): ChannelMessage {
    if (!rawMessage || typeof rawMessage !== 'object') {
      throw new Error('SlackAdapter: rawMessage must be a non-null object');
    }

    const payload = rawMessage as SlackEventPayload;

    if (payload.type === 'url_verification') {
      // Not a real message — callers should handle this at the HTTP layer.
      return {
        content: payload.challenge ?? '',
        role: 'user',
        metadata: { type: 'url_verification', challenge: payload.challenge },
      };
    }

    if (payload.type !== 'event_callback' || !payload.event) {
      throw new Error(
        `SlackAdapter: unsupported payload type "${(payload as Record<string, unknown>)['type']}"`,
      );
    }

    const event = payload.event;

    if (event.type !== 'message' && event.type !== 'app_mention') {
      throw new Error(`SlackAdapter: unsupported event type "${event.type}"`);
    }

    // Ignore bot messages to avoid infinite loops.
    if (event.bot_id) {
      return {
        content: event.text ?? '',
        role: 'assistant',
        metadata: {
          type: event.type,
          isBot: true,
          botId: event.bot_id,
          channel: event.channel,
          ts: event.ts,
          thread_ts: event.thread_ts,
        },
      };
    }

    if (!event.text) {
      throw new Error('SlackAdapter: event is missing text content');
    }

    // Strip the bot mention prefix from app_mention events (<@UXXXXX> …).
    const content =
      event.type === 'app_mention'
        ? event.text.replace(/^<@[A-Z0-9_]+>\s*/i, '').trim()
        : event.text.trim();

    return {
      content,
      role: 'user',
      metadata: {
        type: event.type,
        userId: event.user,
        channel: event.channel,
        ts: event.ts,
        thread_ts: event.thread_ts ?? event.ts,
        teamId: payload.team_id,
      },
    };
  }

  // -------------------------------------------------------------------------
  // formatOutgoing
  // -------------------------------------------------------------------------

  /**
   * Convert a ChannelMessage into Slack Block Kit blocks.
   *
   * @param message - The internal message to format.
   * @param options - Optional: `{ sources: Source[] }` for citation blocks.
   * @returns Array of SlackBlock objects.
   */
  formatOutgoing(message: ChannelMessage, options?: OutgoingOptions): SlackBlock[] {
    const sources = options?.['sources'] as
      | Array<{ documentName: string; chunkIndex: number; score: number }>
      | undefined;

    return createRichResponse(message.content, sources);
  }

  // -------------------------------------------------------------------------
  // sendMessage
  // -------------------------------------------------------------------------

  /**
   * Send a ChannelMessage to Slack via chat.postMessage.
   *
   * The target channel and thread_ts are read from message.metadata.
   * When thread_ts is present, the reply is posted in-thread.
   *
   * @param channelConfig - SlackChannelConfig containing the botToken.
   * @param message       - The message to send.
   * @throws Error when channelConfig lacks a botToken.
   */
  async sendMessage(channelConfig: unknown, message: ChannelMessage): Promise<void> {
    const config = channelConfig as SlackChannelConfig;

    if (!config?.botToken) {
      throw new Error('SlackAdapter.sendMessage: channelConfig must contain a botToken');
    }

    const metadata = message.metadata ?? {};
    const channel = (metadata['channel'] as string | undefined) ?? '';

    if (!channel) {
      throw new Error('SlackAdapter.sendMessage: message.metadata must contain a "channel" field');
    }

    const threadTs = metadata['thread_ts'] as string | undefined;
    const blocks = this.formatOutgoing(message);
    const client = this._buildClient(config.botToken);

    await client.postMessage(channel, message.content, blocks, threadTs);
  }

  // -------------------------------------------------------------------------
  // verifyRequest
  // -------------------------------------------------------------------------

  /**
   * Verify a Slack request using the HMAC-SHA256 signing secret.
   *
   * Algorithm:
   *   1. Build the base string: `v0:{timestamp}:{rawBody}`
   *   2. Compute HMAC-SHA256 of the base string using the signing secret.
   *   3. Compare `v0=<hex>` against the provided signature using timing-safe
   *      comparison.
   *
   * Also rejects requests older than 5 minutes to prevent replay attacks.
   *
   * @param request - A SlackVerifyBundle.
   * @returns `true` if the signature is valid and the request is fresh.
   */
  verifyRequest(request: unknown): boolean {
    try {
      const bundle = request as SlackVerifyBundle;

      if (!bundle.rawBody || !bundle.signature || !bundle.timestamp || !bundle.signingSecret) {
        return false;
      }

      // Reject stale requests (> 5 minutes).
      const nowSeconds = Math.floor(Date.now() / 1000);
      const requestTime = parseInt(bundle.timestamp, 10);
      if (isNaN(requestTime) || Math.abs(nowSeconds - requestTime) > 300) {
        return false;
      }

      const baseString = `v0:${bundle.timestamp}:${bundle.rawBody}`;
      const hmac = createHmac('sha256', bundle.signingSecret);
      hmac.update(baseString, 'utf8');
      const expectedSignature = `v0=${hmac.digest('hex')}`;

      // Timing-safe comparison.
      const expected = Buffer.from(expectedSignature, 'utf8');
      const provided = Buffer.from(bundle.signature, 'utf8');

      if (expected.length !== provided.length) {
        return false;
      }

      return timingSafeEqual(expected, provided);
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Protected factory (overrideable in tests)
  // -------------------------------------------------------------------------

  /**
   * Build a SlackApiClient instance.
   * Exposed as `protected` so unit tests can override it.
   */
  protected _buildClient(botToken: string): SlackApiClient {
    return new SlackApiClient(botToken);
  }
}
