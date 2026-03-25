/**
 * Webhook shared TypeScript types and interfaces.
 * Webhooks allow external systems to trigger agent conversations programmatically.
 */

// ---------------------------------------------------------------------------
// Webhook endpoints
// ---------------------------------------------------------------------------

/**
 * A webhook endpoint registered for an agent.
 * Incoming HTTP POST requests to the endpoint URL trigger an agent conversation.
 */
export interface WebhookEndpoint {
  /** UUID primary key. */
  id: string;
  /** UUID of the agent this webhook triggers. */
  agentId: string;
  /** UUID of the workspace that owns this endpoint. */
  workspaceId: string;
  /** Human-readable label for this trigger. */
  name: string;
  /**
   * Generated endpoint URL: `/webhooks/<agentId>/<triggerName>`.
   * Callers POST their payload to this URL.
   */
  url: string;
  /**
   * HMAC signing secret used to verify request authenticity.
   * Stored hashed; the raw value is returned only at creation time.
   */
  secret: string;
  /** Whether this endpoint is currently accepting requests. */
  isActive: boolean;
  /** Maximum number of requests allowed per minute before rate-limiting. */
  rateLimitPerMinute: number;
  /** Optional list of allowed source IP addresses or CIDR ranges. */
  ipAllowlist: string[];
  /** ISO-8601 creation timestamp. */
  createdAt: string;
  /** ISO-8601 last-updated timestamp. */
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Webhook events
// ---------------------------------------------------------------------------

/** Processing status of a single webhook event delivery attempt. */
export type WebhookEventStatus =
  | 'pending'
  | 'processing'
  | 'delivered'
  | 'failed'
  | 'dead_letter';

/**
 * A single inbound event received by a webhook endpoint.
 * The event records the raw payload and tracks delivery/processing state.
 */
export interface WebhookEvent {
  /** UUID primary key. */
  id: string;
  /** UUID of the webhook endpoint that received this event. */
  endpointId: string;
  /** Raw request payload as received. */
  payload: Record<string, unknown>;
  /** HTTP headers from the inbound request (may include HMAC signature header). */
  headers: Record<string, string>;
  /** Current processing status. */
  status: WebhookEventStatus;
  /** Number of processing attempts made so far. */
  attempts: number;
  /** Error message from the most recent failed attempt, if any. */
  lastError?: string;
  /** ISO-8601 timestamp when the event was successfully processed. */
  processedAt?: string;
  /** ISO-8601 creation timestamp (when the request was received). */
  createdAt: string;
}
