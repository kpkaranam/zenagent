/**
 * Slack Web API Client
 *
 * Thin wrapper around the Slack Web API using the built-in fetch.
 * Handles rate limiting (HTTP 429 + Retry-After header).
 */

import type { SlackBlock } from './block-kit.js';

// ---------------------------------------------------------------------------
// Response shapes
// ---------------------------------------------------------------------------

/** Slack API base response. */
interface SlackApiResponse {
  ok: boolean;
  error?: string;
}

/** Shape of a Slack channel object returned by conversations.info. */
export interface SlackChannel {
  id: string;
  name: string;
  is_channel: boolean;
  is_private: boolean;
}

/** Shape of a Slack user object returned by users.info. */
export interface SlackUser {
  id: string;
  name: string;
  real_name?: string;
  profile?: {
    display_name?: string;
    email?: string;
  };
}

/** Response from chat.postMessage. */
interface PostMessageResponse extends SlackApiResponse {
  ts?: string;
  channel?: string;
}

/** Response from conversations.info. */
interface ConversationsInfoResponse extends SlackApiResponse {
  channel?: SlackChannel;
}

/** Response from users.info. */
interface UsersInfoResponse extends SlackApiResponse {
  user?: SlackUser;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SLACK_API_BASE = 'https://slack.com/api';
const MAX_RETRY_ATTEMPTS = 3;

// ---------------------------------------------------------------------------
// Error
// ---------------------------------------------------------------------------

/**
 * Thrown when the Slack API returns an error response or a non-OK HTTP status.
 */
export class SlackApiError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
    public readonly httpStatus?: number,
  ) {
    super(message);
    this.name = 'SlackApiError';
  }
}

// ---------------------------------------------------------------------------
// SlackApiClient
// ---------------------------------------------------------------------------

/**
 * SlackApiClient — wraps the Slack Web API with rate-limit handling.
 *
 * All methods throw SlackApiError on failure.
 */
export class SlackApiClient {
  private readonly botToken: string;

  /**
   * @param botToken - Slack bot OAuth token (xoxb-…).
   */
  constructor(botToken: string) {
    if (!botToken) {
      throw new Error('SlackApiClient: botToken is required');
    }
    this.botToken = botToken;
  }

  // -------------------------------------------------------------------------
  // Public methods
  // -------------------------------------------------------------------------

  /**
   * Send a message to a Slack channel.
   *
   * @param channel   - The channel ID or name to post to.
   * @param text      - Fallback plain text (required by Slack even when blocks present).
   * @param blocks    - Optional Block Kit blocks to use instead of plain text.
   * @param threadTs  - Optional thread timestamp to reply within a thread.
   */
  async postMessage(
    channel: string,
    text: string,
    blocks?: SlackBlock[],
    threadTs?: string,
  ): Promise<void> {
    const body: Record<string, unknown> = { channel, text };
    if (blocks && blocks.length > 0) {
      body['blocks'] = blocks;
    }
    if (threadTs) {
      body['thread_ts'] = threadTs;
    }

    const response = await this._callWithRetry<PostMessageResponse>('chat.postMessage', body);

    if (!response.ok) {
      throw new SlackApiError(
        `chat.postMessage failed: ${response.error ?? 'unknown error'}`,
        response.error,
      );
    }
  }

  /**
   * Retrieve information about a Slack channel.
   *
   * @param channelId - The channel ID.
   * @returns SlackChannel object.
   */
  async getChannelInfo(channelId: string): Promise<SlackChannel> {
    const response = await this._callWithRetry<ConversationsInfoResponse>(
      'conversations.info',
      { channel: channelId },
    );

    if (!response.ok || !response.channel) {
      throw new SlackApiError(
        `conversations.info failed: ${response.error ?? 'unknown error'}`,
        response.error,
      );
    }

    return response.channel;
  }

  /**
   * Retrieve information about a Slack user.
   *
   * @param userId - The user ID (e.g. U01234ABCD).
   * @returns SlackUser object.
   */
  async getUserInfo(userId: string): Promise<SlackUser> {
    const response = await this._callWithRetry<UsersInfoResponse>(
      'users.info',
      { user: userId },
    );

    if (!response.ok || !response.user) {
      throw new SlackApiError(
        `users.info failed: ${response.error ?? 'unknown error'}`,
        response.error,
      );
    }

    return response.user;
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /**
   * Call a Slack API method, automatically retrying on HTTP 429 rate-limit
   * responses up to MAX_RETRY_ATTEMPTS times.
   *
   * @param method  - Slack API method name (e.g. "chat.postMessage").
   * @param payload - JSON body to POST.
   * @returns Parsed JSON response.
   */
  private async _callWithRetry<T extends SlackApiResponse>(
    method: string,
    payload: Record<string, unknown>,
    attempt = 0,
  ): Promise<T> {
    const url = `${SLACK_API_BASE}/${method}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.botToken}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    if (response.status === 429) {
      if (attempt >= MAX_RETRY_ATTEMPTS) {
        throw new SlackApiError(
          `Rate limit exceeded after ${MAX_RETRY_ATTEMPTS} retries for ${method}`,
          'ratelimited',
          429,
        );
      }

      const retryAfter = parseInt(response.headers.get('Retry-After') ?? '1', 10);
      const waitMs = (isNaN(retryAfter) ? 1 : retryAfter) * 1000;
      await this._sleep(waitMs);
      return this._callWithRetry<T>(method, payload, attempt + 1);
    }

    if (!response.ok) {
      throw new SlackApiError(
        `HTTP ${response.status} from Slack API ${method}`,
        undefined,
        response.status,
      );
    }

    return (await response.json()) as T;
  }

  /**
   * Sleep for the given number of milliseconds.
   * Extracted for testability.
   */
  protected _sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
