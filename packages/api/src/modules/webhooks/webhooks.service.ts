/**
 * Webhooks service.
 * Manages webhook endpoint lifecycle and inbound event processing.
 *
 * Secret handling:
 *  - Raw secret (32 random bytes as hex) is returned ONLY at creation / regeneration.
 *  - The secret is stored in plaintext in the DB (used for HMAC verification).
 *    In a production environment this would be encrypted at rest; for now it
 *    matches the schema design where the column is simply `text('secret')`.
 *
 * Signature verification:
 *  - HMAC-SHA256 over the raw request body.
 *  - Expected header: `X-ZenAgent-Signature: <hex-digest>`.
 *  - Compared using `timingSafeEqual` to prevent timing attacks.
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  UnauthorizedException,
  TooManyRequestsException,
} from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { eq, and, sql } from 'drizzle-orm';
import { createDb, webhookEndpoints, webhookEvents } from '@zenagent/db';
import type { Database } from '@zenagent/db';
import type { WebhookEventStatus } from '@zenagent/shared';
import type { CreateEndpointDto, UpdateEndpointDto, ListEventsQueryDto } from './webhooks.dto.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Base URL used when constructing the public webhook receiver URL. */
const WEBHOOK_BASE_URL = process.env.WEBHOOK_BASE_URL ?? 'https://api.zenagent.dev';

/** Maximum number of attempts before an event is moved to dead_letter. */
const MAX_ATTEMPTS = 3;

// ---------------------------------------------------------------------------
// Output interfaces
// ---------------------------------------------------------------------------

export interface WebhookEndpointResponse {
  id: string;
  agentId: string;
  workspaceId: string;
  name: string;
  triggerName: string;
  /** Full receiver URL. */
  url: string;
  /** Raw secret — only populated on create or regenerateSecret calls. */
  secret?: string;
  isActive: boolean;
  rateLimit: number;
  createdAt: string;
}

export interface WebhookEventResponse {
  id: string;
  endpointId: string;
  eventType: string | null;
  payload: unknown;
  status: string;
  attempts: number;
  errorMessage: string | null;
  lastAttemptAt: string | null;
  nextRetryAt: string | null;
  createdAt: string;
}

export interface ProcessResult {
  eventId: string;
  agentResponse: string;
}

// ---------------------------------------------------------------------------
// Rate-limit in-memory store (per endpoint, counts per sliding minute window)
// ---------------------------------------------------------------------------
// NOTE: In production this should use Redis. For now an in-memory Map suffices
// for unit-testability.

const rateLimitStore = new Map<string, { count: number; windowStart: number }>();

/**
 * Check whether the given endpoint's rate limit has been exceeded.
 * Resets the count when the current 60-second window has elapsed.
 *
 * @param endpointId   - UUID of the endpoint.
 * @param limitPerMin  - Maximum allowed requests per minute.
 * @returns true if the request should be allowed, false if rate-limited.
 */
export function checkRateLimit(endpointId: string, limitPerMin: number): boolean {
  const now = Date.now();
  const entry = rateLimitStore.get(endpointId);

  if (!entry || now - entry.windowStart > 60_000) {
    rateLimitStore.set(endpointId, { count: 1, windowStart: now });
    return true;
  }

  if (entry.count >= limitPerMin) {
    return false;
  }

  entry.count += 1;
  return true;
}

/**
 * Reset rate-limit state for an endpoint (used in tests).
 */
export function resetRateLimit(endpointId: string): void {
  rateLimitStore.delete(endpointId);
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

/**
 * WebhooksService — business logic for webhook endpoint management and event
 * processing.
 */
@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);
  private readonly db: Database;

  constructor() {
    const databaseUrl = process.env['DATABASE_URL'];
    if (!databaseUrl) {
      throw new Error('DATABASE_URL environment variable is not set');
    }
    this.db = createDb(databaseUrl);
  }

  // ─── Endpoint management ───────────────────────────────────────────────────

  /**
   * Create a new webhook endpoint for an agent trigger.
   * Generates a cryptographically random 32-byte HMAC secret and stores it.
   * The raw secret is returned only in this response.
   *
   * @param agentId     - UUID of the agent that will be triggered.
   * @param workspaceId - UUID of the owning workspace.
   * @param data        - Endpoint name and trigger name slug.
   * @returns Endpoint record including the raw secret and full URL.
   * @throws ConflictException if triggerName is already used for this agent.
   */
  async createEndpoint(
    agentId: string,
    workspaceId: string,
    data: CreateEndpointDto,
  ): Promise<WebhookEndpointResponse> {
    // Check for duplicate trigger name on this agent
    const existing = await this.db
      .select({ id: webhookEndpoints.id })
      .from(webhookEndpoints)
      .where(
        and(
          eq(webhookEndpoints.agentId, agentId),
          eq(webhookEndpoints.triggerName, data.triggerName),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictException(
        `Trigger name "${data.triggerName}" is already used for this agent`,
      );
    }

    const rawSecret = this.generateSecret();

    const [endpoint] = await this.db
      .insert(webhookEndpoints)
      .values({
        agentId,
        workspaceId,
        name: data.name,
        triggerName: data.triggerName,
        secret: rawSecret,
        isActive: true,
        rateLimit: 100,
      })
      .returning();

    this.logger.log(
      `Created webhook endpoint ${endpoint!.id} for agent ${agentId} in workspace ${workspaceId}`,
    );

    return this.formatEndpoint(endpoint!, rawSecret);
  }

  /**
   * Get a single webhook endpoint by ID, scoped to the workspace.
   *
   * @param endpointId  - UUID of the endpoint.
   * @param workspaceId - UUID of the workspace for isolation.
   * @returns Endpoint record (secret NOT included).
   * @throws NotFoundException if the endpoint does not exist in this workspace.
   */
  async getEndpoint(endpointId: string, workspaceId: string): Promise<WebhookEndpointResponse> {
    const [endpoint] = await this.db
      .select()
      .from(webhookEndpoints)
      .where(
        and(
          eq(webhookEndpoints.id, endpointId),
          eq(webhookEndpoints.workspaceId, workspaceId),
        ),
      )
      .limit(1);

    if (!endpoint) {
      throw new NotFoundException(`Webhook endpoint ${endpointId} not found`);
    }

    return this.formatEndpoint(endpoint);
  }

  /**
   * List webhook endpoints for a workspace with optional agentId filter.
   *
   * @param workspaceId - UUID of the workspace.
   * @param filters     - Optional agentId filter.
   * @returns Array of endpoint records (secrets NOT included).
   */
  async listEndpoints(
    workspaceId: string,
    filters?: { agentId?: string },
  ): Promise<WebhookEndpointResponse[]> {
    const conditions = [eq(webhookEndpoints.workspaceId, workspaceId)];

    if (filters?.agentId) {
      conditions.push(eq(webhookEndpoints.agentId, filters.agentId));
    }

    const rows = await this.db
      .select()
      .from(webhookEndpoints)
      .where(and(...conditions))
      .orderBy(webhookEndpoints.createdAt);

    return rows.map((row) => this.formatEndpoint(row));
  }

  /**
   * Update webhook endpoint configuration.
   *
   * @param endpointId  - UUID of the endpoint.
   * @param workspaceId - UUID of the workspace for isolation.
   * @param data        - Fields to update: name, isActive, rateLimit.
   * @returns Updated endpoint record.
   * @throws NotFoundException if the endpoint does not exist in this workspace.
   */
  async updateEndpoint(
    endpointId: string,
    workspaceId: string,
    data: UpdateEndpointDto,
  ): Promise<WebhookEndpointResponse> {
    const [existing] = await this.db
      .select({ id: webhookEndpoints.id })
      .from(webhookEndpoints)
      .where(
        and(
          eq(webhookEndpoints.id, endpointId),
          eq(webhookEndpoints.workspaceId, workspaceId),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundException(`Webhook endpoint ${endpointId} not found`);
    }

    const updateValues: Partial<typeof webhookEndpoints.$inferInsert> = {};

    if (data.name !== undefined) updateValues.name = data.name;
    if (data.isActive !== undefined) updateValues.isActive = data.isActive;
    if (data.rateLimit !== undefined) updateValues.rateLimit = data.rateLimit;

    const [updated] = await this.db
      .update(webhookEndpoints)
      .set(updateValues)
      .where(
        and(
          eq(webhookEndpoints.id, endpointId),
          eq(webhookEndpoints.workspaceId, workspaceId),
        ),
      )
      .returning();

    this.logger.log(`Updated webhook endpoint ${endpointId} in workspace ${workspaceId}`);

    return this.formatEndpoint(updated!);
  }

  /**
   * Delete a webhook endpoint and all associated events (cascaded by DB).
   *
   * @param endpointId  - UUID of the endpoint.
   * @param workspaceId - UUID of the workspace for isolation.
   * @throws NotFoundException if the endpoint does not exist in this workspace.
   */
  async deleteEndpoint(endpointId: string, workspaceId: string): Promise<void> {
    const [existing] = await this.db
      .select({ id: webhookEndpoints.id })
      .from(webhookEndpoints)
      .where(
        and(
          eq(webhookEndpoints.id, endpointId),
          eq(webhookEndpoints.workspaceId, workspaceId),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundException(`Webhook endpoint ${endpointId} not found`);
    }

    // Events are deleted by DB cascade (onDelete: 'cascade')
    await this.db
      .delete(webhookEndpoints)
      .where(
        and(
          eq(webhookEndpoints.id, endpointId),
          eq(webhookEndpoints.workspaceId, workspaceId),
        ),
      );

    this.logger.log(`Deleted webhook endpoint ${endpointId} in workspace ${workspaceId}`);
  }

  /**
   * Regenerate the HMAC secret for an endpoint.
   * The new raw secret is returned in the response and is the ONLY time it is
   * visible; the previous secret is immediately invalidated.
   *
   * @param endpointId  - UUID of the endpoint.
   * @param workspaceId - UUID of the workspace for isolation.
   * @returns Updated endpoint record including the new raw secret.
   * @throws NotFoundException if the endpoint does not exist in this workspace.
   */
  async regenerateSecret(
    endpointId: string,
    workspaceId: string,
  ): Promise<WebhookEndpointResponse> {
    const [existing] = await this.db
      .select({ id: webhookEndpoints.id })
      .from(webhookEndpoints)
      .where(
        and(
          eq(webhookEndpoints.id, endpointId),
          eq(webhookEndpoints.workspaceId, workspaceId),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundException(`Webhook endpoint ${endpointId} not found`);
    }

    const newRawSecret = this.generateSecret();

    const [updated] = await this.db
      .update(webhookEndpoints)
      .set({ secret: newRawSecret })
      .where(
        and(
          eq(webhookEndpoints.id, endpointId),
          eq(webhookEndpoints.workspaceId, workspaceId),
        ),
      )
      .returning();

    this.logger.log(`Regenerated secret for endpoint ${endpointId} in workspace ${workspaceId}`);

    return this.formatEndpoint(updated!, newRawSecret);
  }

  /**
   * List events for an endpoint with optional status filter and pagination.
   *
   * @param endpointId  - UUID of the endpoint.
   * @param workspaceId - UUID of the workspace (validates endpoint ownership).
   * @param options     - Optional status filter, limit, and offset.
   * @returns Array of event records.
   * @throws NotFoundException if the endpoint does not belong to this workspace.
   */
  async getEndpointEvents(
    endpointId: string,
    workspaceId: string,
    options?: ListEventsQueryDto,
  ): Promise<WebhookEventResponse[]> {
    // Verify ownership
    await this.getEndpoint(endpointId, workspaceId);

    const conditions = [eq(webhookEvents.endpointId, endpointId)];

    if (options?.status) {
      conditions.push(eq(webhookEvents.status, options.status));
    }

    const limit = options?.limit ?? 20;
    const offset = options?.offset ?? 0;

    const rows = await this.db
      .select()
      .from(webhookEvents)
      .where(and(...conditions))
      .orderBy(webhookEvents.createdAt)
      .limit(limit)
      .offset(offset);

    return rows.map((row) => this.formatEvent(row));
  }

  // ─── Webhook receiver helpers ──────────────────────────────────────────────

  /**
   * Look up an endpoint by agentId + triggerName.
   * Used by the public webhook receiver endpoint.
   *
   * @param agentId     - Agent UUID from the URL path.
   * @param triggerName - Trigger name slug from the URL path.
   * @returns The raw endpoint row including the stored secret.
   * @throws NotFoundException if no matching endpoint exists or it belongs to
   *         no workspace (which should not happen in practice).
   */
  async findEndpointByTrigger(
    agentId: string,
    triggerName: string,
  ): Promise<typeof webhookEndpoints.$inferSelect> {
    const [endpoint] = await this.db
      .select()
      .from(webhookEndpoints)
      .where(
        and(
          eq(webhookEndpoints.agentId, agentId),
          eq(webhookEndpoints.triggerName, triggerName),
        ),
      )
      .limit(1);

    if (!endpoint) {
      throw new NotFoundException(
        `No webhook endpoint found for agent ${agentId} trigger "${triggerName}"`,
      );
    }

    return endpoint;
  }

  /**
   * Verify an HMAC-SHA256 webhook signature.
   * Compares using a timing-safe comparison to prevent timing attacks.
   *
   * @param payload   - Raw request body string.
   * @param signature - Hex-encoded HMAC digest from `X-ZenAgent-Signature`.
   * @param secret    - Raw HMAC secret stored for the endpoint.
   * @returns true if the signature is valid, false otherwise.
   */
  verifyWebhookSignature(payload: string, signature: string, secret: string): boolean {
    try {
      const expected = createHmac('sha256', secret).update(payload).digest('hex');
      const sigBuf = Buffer.from(signature);
      const expBuf = Buffer.from(expected);

      if (sigBuf.length !== expBuf.length) {
        return false;
      }

      return timingSafeEqual(sigBuf, expBuf);
    } catch {
      return false;
    }
  }

  /**
   * Record a new inbound webhook event with status 'pending'.
   *
   * @param endpointId - UUID of the endpoint.
   * @param payload    - Parsed JSON payload.
   * @param eventType  - Optional event type string.
   * @returns The newly created event row.
   */
  async createEvent(
    endpointId: string,
    payload: Record<string, unknown>,
    eventType?: string,
  ): Promise<typeof webhookEvents.$inferSelect> {
    const [event] = await this.db
      .insert(webhookEvents)
      .values({
        endpointId,
        payload,
        eventType: eventType ?? null,
        status: 'pending',
        attempts: 0,
      })
      .returning();

    return event!;
  }

  /**
   * Mark an event as 'processing' and increment its attempt counter.
   *
   * @param eventId - UUID of the event.
   * @returns Updated event row.
   */
  async markProcessing(eventId: string): Promise<typeof webhookEvents.$inferSelect> {
    const [updated] = await this.db
      .update(webhookEvents)
      .set({
        status: 'processing',
        attempts: sql`${webhookEvents.attempts} + 1`,
        lastAttemptAt: new Date(),
        errorMessage: null,
      })
      .where(eq(webhookEvents.id, eventId))
      .returning();

    return updated!;
  }

  /**
   * Mark an event as 'delivered' after successful agent execution.
   *
   * @param eventId  - UUID of the event.
   * @param response - Agent response text.
   */
  async markDelivered(eventId: string, response: string): Promise<void> {
    await this.db
      .update(webhookEvents)
      .set({
        status: 'delivered',
        errorMessage: null,
      })
      .where(eq(webhookEvents.id, eventId));

    this.logger.debug(`Event ${eventId} delivered. Agent response: ${response.slice(0, 200)}`);
  }

  /**
   * Mark an event as 'failed' or 'dead_letter' (after MAX_ATTEMPTS failures).
   *
   * @param eventId      - UUID of the event.
   * @param errorMessage - Error description.
   * @param attempts     - Current attempt count (used to determine dead_letter).
   */
  async markFailed(eventId: string, errorMessage: string, attempts: number): Promise<void> {
    const newStatus: WebhookEventStatus = attempts >= MAX_ATTEMPTS ? 'dead_letter' : 'failed';

    await this.db
      .update(webhookEvents)
      .set({
        status: newStatus,
        errorMessage,
      })
      .where(eq(webhookEvents.id, eventId));

    this.logger.warn(
      `Event ${eventId} set to ${newStatus} after ${attempts} attempt(s): ${errorMessage}`,
    );
  }

  /**
   * Process an inbound webhook: verify the signature, check rate limit,
   * create an event record, invoke the agent, and record the result.
   *
   * This method is the orchestration layer called by WebhookReceiverController.
   * Agent execution is delegated to an injected AgentExecutor (not yet wired
   * here; the method accepts a callback to keep the service testable).
   *
   * @param agentId     - Agent UUID.
   * @param triggerName - Trigger name slug.
   * @param rawBody     - Raw request body string (for signature verification).
   * @param signature   - Value of the `X-ZenAgent-Signature` header.
   * @param payload     - Parsed JSON body.
   * @param executeAgent - Async callback that invokes the agent and returns
   *                       its response string.
   * @returns ProcessResult containing eventId and agentResponse.
   * @throws UnauthorizedException — invalid signature.
   * @throws NotFoundException     — endpoint not found or inactive.
   * @throws TooManyRequestsException — rate limit exceeded.
   */
  async processInbound(
    agentId: string,
    triggerName: string,
    rawBody: string,
    signature: string,
    payload: Record<string, unknown>,
    executeAgent: (agentId: string, message: string) => Promise<string>,
  ): Promise<ProcessResult> {
    // 1. Look up endpoint
    const endpoint = await this.findEndpointByTrigger(agentId, triggerName);

    // 2. Verify HMAC signature
    if (!this.verifyWebhookSignature(rawBody, signature, endpoint.secret)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    // 3. Check rate limit
    if (!checkRateLimit(endpoint.id, endpoint.rateLimit)) {
      throw new TooManyRequestsException('Rate limit exceeded for this endpoint');
    }

    // 4. Check endpoint is active
    if (!endpoint.isActive) {
      throw new NotFoundException('Webhook endpoint is not active');
    }

    // 5. Record event
    const event = await this.createEvent(endpoint.id, payload);

    // 6. Process event
    await this.markProcessing(event.id);

    let agentResponse = '';

    try {
      const message = `Webhook triggered. Payload:\n${JSON.stringify(payload, null, 2)}`;
      agentResponse = await executeAgent(agentId, message);

      await this.markDelivered(event.id, agentResponse);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const updatedEvent = await this.db
        .select({ attempts: webhookEvents.attempts })
        .from(webhookEvents)
        .where(eq(webhookEvents.id, event.id))
        .limit(1);

      const attempts = updatedEvent[0]?.attempts ?? 1;
      await this.markFailed(event.id, errorMessage, attempts);
      throw err;
    }

    return { eventId: event.id, agentResponse };
  }

  /**
   * Manually retry a failed webhook event.
   * Resets the event status to 'pending' and re-processes it.
   *
   * @param eventId     - UUID of the event to retry.
   * @param workspaceId - UUID of the workspace (validates endpoint ownership).
   * @param executeAgent - Agent execution callback.
   * @returns Updated event response.
   * @throws NotFoundException if the event or its endpoint is not found/accessible.
   */
  async retryEvent(
    eventId: string,
    workspaceId: string,
    executeAgent: (agentId: string, message: string) => Promise<string>,
  ): Promise<WebhookEventResponse> {
    // Fetch event and verify workspace ownership via the endpoint
    const [eventRow] = await this.db
      .select()
      .from(webhookEvents)
      .where(eq(webhookEvents.id, eventId))
      .limit(1);

    if (!eventRow) {
      throw new NotFoundException(`Webhook event ${eventId} not found`);
    }

    // Verify the endpoint belongs to this workspace
    const [endpoint] = await this.db
      .select()
      .from(webhookEndpoints)
      .where(
        and(
          eq(webhookEndpoints.id, eventRow.endpointId),
          eq(webhookEndpoints.workspaceId, workspaceId),
        ),
      )
      .limit(1);

    if (!endpoint) {
      throw new NotFoundException(`Webhook event ${eventId} not found in workspace`);
    }

    // Reset to pending, then mark processing
    await this.db
      .update(webhookEvents)
      .set({ status: 'pending', errorMessage: null, nextRetryAt: null })
      .where(eq(webhookEvents.id, eventId));

    await this.markProcessing(eventId);

    let agentResponse = '';

    try {
      const message = `Webhook retry. Payload:\n${JSON.stringify(eventRow.payload, null, 2)}`;
      agentResponse = await executeAgent(endpoint.agentId, message);
      await this.markDelivered(eventId, agentResponse);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);

      // Re-fetch attempts after markProcessing incremented it
      const [refreshed] = await this.db
        .select({ attempts: webhookEvents.attempts })
        .from(webhookEvents)
        .where(eq(webhookEvents.id, eventId))
        .limit(1);

      const attempts = refreshed?.attempts ?? MAX_ATTEMPTS;
      await this.markFailed(eventId, errorMessage, attempts);
      throw err;
    }

    const [finalEvent] = await this.db
      .select()
      .from(webhookEvents)
      .where(eq(webhookEvents.id, eventId))
      .limit(1);

    return this.formatEvent(finalEvent!);
  }

  // ─── Formatting helpers ────────────────────────────────────────────────────

  /**
   * Build the public receiver URL for an endpoint.
   *
   * @param agentId     - Agent UUID.
   * @param triggerName - Trigger name slug.
   * @returns Full URL string.
   */
  buildEndpointUrl(agentId: string, triggerName: string): string {
    return `${WEBHOOK_BASE_URL}/hooks/${agentId}/${triggerName}`;
  }

  /**
   * Convert a raw DB endpoint row into the API response shape.
   * Pass `rawSecret` only when the secret should be included (create/regenerate).
   */
  private formatEndpoint(
    row: typeof webhookEndpoints.$inferSelect,
    rawSecret?: string,
  ): WebhookEndpointResponse {
    const response: WebhookEndpointResponse = {
      id: row.id,
      agentId: row.agentId,
      workspaceId: row.workspaceId,
      name: row.name,
      triggerName: row.triggerName,
      url: this.buildEndpointUrl(row.agentId, row.triggerName),
      isActive: row.isActive,
      rateLimit: row.rateLimit,
      createdAt: row.createdAt.toISOString(),
    };

    if (rawSecret !== undefined) {
      response.secret = rawSecret;
    }

    return response;
  }

  /**
   * Convert a raw DB event row into the API response shape.
   */
  private formatEvent(row: typeof webhookEvents.$inferSelect): WebhookEventResponse {
    return {
      id: row.id,
      endpointId: row.endpointId,
      eventType: row.eventType ?? null,
      payload: row.payload,
      status: row.status,
      attempts: row.attempts,
      errorMessage: row.errorMessage ?? null,
      lastAttemptAt: row.lastAttemptAt ? row.lastAttemptAt.toISOString() : null,
      nextRetryAt: row.nextRetryAt ? row.nextRetryAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /**
   * Generate a cryptographically secure 32-byte random hex string for use as
   * an HMAC signing secret.
   */
  private generateSecret(): string {
    return randomBytes(32).toString('hex');
  }
}
