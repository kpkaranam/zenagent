/**
 * TASK-089: E2E Test Suite — Slack + Webhooks
 *
 * Tests the channel integrations end-to-end:
 *   - Slack: url_verification, message events, signature verification, app_mention
 *   - Webhooks: CRUD, inbound processing, signature verification, rate limiting
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { CanActivate, ExecutionContext } from '@nestjs/common';
import supertest from 'supertest';
import { createHmac, randomUUID } from 'crypto';

import { SlackController } from '../../src/modules/channels/slack/slack.controller.js';
import { SlackAdapter } from '../../src/modules/channels/adapters/slack.adapter.js';
import { WebhooksController } from '../../src/modules/webhooks/webhooks.controller.js';
import { WebhookReceiverController } from '../../src/modules/webhooks/webhook-receiver.controller.js';
import { WebhooksService, resetRateLimit } from '../../src/modules/webhooks/webhooks.service.js';
import { AuthGuard } from '../../src/common/guards/auth.guard.js';
import { Reflector } from '@nestjs/core';

import { authHeader, defaultAuth, TEST_WORKSPACE_ID, TEST_USER_ID } from './helpers/auth.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SLACK_SIGNING_SECRET = 'test-slack-signing-secret-for-e2e-tests';
const AGENT_ID = randomUUID();
const ENDPOINT_ID = randomUUID();
const EVENT_ID = randomUUID();
const WEBHOOK_SECRET = 'a'.repeat(64); // 32-byte hex secret

// ---------------------------------------------------------------------------
// Slack signature helpers
// ---------------------------------------------------------------------------

/**
 * Compute a valid Slack HMAC-SHA256 signature for a given raw body.
 */
function computeSlackSignature(rawBody: string, timestamp: string, secret: string): string {
  const baseString = `v0:${timestamp}:${rawBody}`;
  const hmac = createHmac('sha256', secret);
  hmac.update(baseString, 'utf8');
  return `v0=${hmac.digest('hex')}`;
}

/**
 * Get a fresh timestamp (within the 5-minute Slack replay window).
 */
function freshTimestamp(): string {
  return String(Math.floor(Date.now() / 1000));
}

// ---------------------------------------------------------------------------
// Webhook signature helpers
// ---------------------------------------------------------------------------

/**
 * Compute HMAC-SHA256 for the ZenAgent webhook receiver.
 */
function computeWebhookSignature(rawBody: string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

// ---------------------------------------------------------------------------
// Data factories
// ---------------------------------------------------------------------------

function makeEndpointRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: ENDPOINT_ID,
    agentId: AGENT_ID,
    workspaceId: TEST_WORKSPACE_ID,
    name: 'Order Webhook',
    triggerName: 'order-created',
    url: `https://api.zenagent.dev/hooks/${AGENT_ID}/order-created`,
    isActive: true,
    rateLimit: 100,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeEventRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: EVENT_ID,
    endpointId: ENDPOINT_ID,
    eventType: 'order.created',
    payload: { orderId: 'ord-123', amount: 99.99 },
    status: 'delivered',
    attempts: 1,
    errorMessage: null,
    lastAttemptAt: new Date().toISOString(),
    nextRetryAt: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Guard mock (for authenticated webhook management routes)
// ---------------------------------------------------------------------------

class MockAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Record<string, unknown>>();
    request['auth'] = defaultAuth;
    return true;
  }
}

// ---------------------------------------------------------------------------
// Test setup
// ---------------------------------------------------------------------------

describe('Channels E2E: Slack', () => {
  let app: INestApplication;
  let mockSlackAdapter: Record<string, ReturnType<typeof vi.fn>>;
  let request: supertest.SuperTest<supertest.Test>;

  beforeEach(async () => {
    vi.clearAllMocks();
    process.env['SLACK_SIGNING_SECRET'] = SLACK_SIGNING_SECRET;

    mockSlackAdapter = {
      verifyRequest: vi.fn().mockReturnValue(true),
      normalizeIncoming: vi.fn().mockReturnValue({
        content: 'Hello!',
        role: 'user',
        metadata: { userId: 'U123', channel: 'C456' },
      }),
      formatOutgoing: vi.fn().mockReturnValue([]),
      sendMessage: vi.fn().mockResolvedValue(undefined),
      type: 'slack',
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [SlackController],
      providers: [
        { provide: SlackAdapter, useValue: mockSlackAdapter },
        { provide: AuthGuard, useClass: MockAuthGuard },
        Reflector,
      ],
    })
      .overrideGuard(AuthGuard)
      .useClass(MockAuthGuard)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    await app.init();

    request = supertest(app.getHttpServer());
  });

  afterEach(async () => {
    delete process.env['SLACK_SIGNING_SECRET'];
    await app.close();
  });

  // ─── 1. url_verification challenge ──────────────────────────────────────

  it('responds to Slack url_verification challenge with the challenge value', async () => {
    const challengeToken = 'slack-challenge-abc123xyz';
    const rawBody = JSON.stringify({
      type: 'url_verification',
      challenge: challengeToken,
    });
    const timestamp = freshTimestamp();
    const signature = computeSlackSignature(rawBody, timestamp, SLACK_SIGNING_SECRET);

    const response = await request
      .post('/v1/channels/slack/events')
      .set('x-slack-signature', signature)
      .set('x-slack-request-timestamp', timestamp)
      .send({ type: 'url_verification', challenge: challengeToken });

    expect(response.status).toBe(200);
    expect(response.body.challenge).toBe(challengeToken);
  });

  // ─── 2. valid message event → triggers agent response ───────────────────

  it('processes a valid Slack message event and returns ok', async () => {
    const rawBody = JSON.stringify({
      type: 'event_callback',
      team_id: 'T123',
      event: {
        type: 'message',
        text: 'Hello from Slack',
        user: 'U123',
        channel: 'C456',
        ts: '1234567890.123456',
      },
    });

    const response = await request
      .post('/v1/channels/slack/events')
      .set('x-slack-signature', 'valid-sig')
      .set('x-slack-request-timestamp', freshTimestamp())
      .send(JSON.parse(rawBody));

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
  });

  // ─── 3. invalid signature → returns error payload ───────────────────────

  it('rejects Slack events with an invalid signature', async () => {
    // Override the adapter mock to return invalid for this test
    mockSlackAdapter.verifyRequest.mockReturnValue(false);

    const response = await request
      .post('/v1/channels/slack/events')
      .set('x-slack-signature', 'v0=invalidsignature')
      .set('x-slack-request-timestamp', freshTimestamp())
      .send({
        type: 'event_callback',
        event: { type: 'message', text: 'Hacked!', user: 'U_BAD' },
      });

    expect(response.status).toBe(200); // Slack controllers ack with 200 but include error
    expect(response.body.ok).toBe(false);
    expect(response.body.error).toBe('invalid_signature');
  });

  // ─── 4. app_mention event → triggers response ───────────────────────────

  it('processes a Slack app_mention event and returns ok', async () => {
    mockSlackAdapter.normalizeIncoming.mockReturnValue({
      content: 'help me with my order',
      role: 'user',
      metadata: { type: 'app_mention', userId: 'U789', channel: 'C001' },
    });

    const response = await request
      .post('/v1/channels/slack/events')
      .set('x-slack-signature', 'valid-sig')
      .set('x-slack-request-timestamp', freshTimestamp())
      .send({
        type: 'event_callback',
        team_id: 'T123',
        event: {
          type: 'app_mention',
          text: '<@UBOT> help me with my order',
          user: 'U789',
          channel: 'C001',
          ts: '1234567890.000001',
        },
      });

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    expect(mockSlackAdapter.normalizeIncoming).toHaveBeenCalled();
  });

  it('ignores bot messages to prevent response loops', async () => {
    const response = await request
      .post('/v1/channels/slack/events')
      .set('x-slack-signature', 'valid-sig')
      .set('x-slack-request-timestamp', freshTimestamp())
      .send({
        type: 'event_callback',
        event: {
          type: 'message',
          text: 'Bot auto-reply',
          bot_id: 'B_BOT123',
          channel: 'C456',
        },
      });

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    // normalizeIncoming should not be called for bot messages
    expect(mockSlackAdapter.normalizeIncoming).not.toHaveBeenCalled();
  });

  it('acknowledges unknown event types without processing', async () => {
    const response = await request
      .post('/v1/channels/slack/events')
      .set('x-slack-signature', 'valid-sig')
      .set('x-slack-request-timestamp', freshTimestamp())
      .send({
        type: 'event_callback',
        event: {
          type: 'reaction_added',
          user: 'U123',
          reaction: 'thumbsup',
        },
      });

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    expect(mockSlackAdapter.normalizeIncoming).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Webhook management tests
// ---------------------------------------------------------------------------

describe('Channels E2E: Webhooks', () => {
  let app: INestApplication;
  let mockWebhooksService: Record<string, ReturnType<typeof vi.fn>>;
  let request: supertest.SuperTest<supertest.Test>;

  beforeEach(async () => {
    vi.clearAllMocks();

    // Clear any rate limit state from prior tests
    resetRateLimit(ENDPOINT_ID);

    mockWebhooksService = {
      createEndpoint: vi.fn(),
      getEndpoint: vi.fn(),
      listEndpoints: vi.fn(),
      updateEndpoint: vi.fn(),
      deleteEndpoint: vi.fn(),
      regenerateSecret: vi.fn(),
      getEndpointEvents: vi.fn(),
      retryEvent: vi.fn(),
      findEndpointByTrigger: vi.fn(),
      verifyWebhookSignature: vi.fn(),
      processInbound: vi.fn(),
      createEvent: vi.fn(),
      markProcessing: vi.fn(),
      markDelivered: vi.fn(),
      markFailed: vi.fn(),
      buildEndpointUrl: vi.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [WebhooksController, WebhookReceiverController],
      providers: [
        { provide: WebhooksService, useValue: mockWebhooksService },
        { provide: AuthGuard, useClass: MockAuthGuard },
        Reflector,
      ],
    })
      .overrideGuard(AuthGuard)
      .useClass(MockAuthGuard)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    await app.init();

    request = supertest(app.getHttpServer());
  });

  afterEach(async () => {
    await app.close();
  });

  // ─── 5. Webhook: create endpoint → verify URL and secret ────────────────

  it('creates a webhook endpoint and returns URL and raw secret', async () => {
    const endpoint = makeEndpointRecord({ secret: WEBHOOK_SECRET });
    mockWebhooksService.createEndpoint.mockResolvedValue(endpoint);

    const response = await request
      .post('/v1/webhooks')
      .set('Authorization', authHeader())
      .send({
        agentId: AGENT_ID,
        name: 'Order Webhook',
        triggerName: 'order-created',
      });

    expect(response.status).toBe(201);
    expect(response.body.id).toBe(ENDPOINT_ID);
    expect(response.body.url).toContain('/hooks/');
    expect(response.body.url).toContain('order-created');
    expect(response.body.secret).toBe(WEBHOOK_SECRET);
    expect(response.body.isActive).toBe(true);
    expect(mockWebhooksService.createEndpoint).toHaveBeenCalledWith(
      AGENT_ID,
      TEST_WORKSPACE_ID,
      expect.objectContaining({ name: 'Order Webhook', triggerName: 'order-created' }),
    );
  });

  it('returns 400 when creating webhook without agentId', async () => {
    const response = await request
      .post('/v1/webhooks')
      .set('Authorization', authHeader())
      .send({ name: 'Bad Webhook', triggerName: 'test' });

    expect(response.status).toBe(400);
  });

  // ─── 6. Webhook: receive with valid signature → processes payload ─────────

  it('receives a webhook with a valid signature and processes the payload', async () => {
    const payload = { orderId: 'ord-456', amount: 149.99, currency: 'USD' };
    const rawBody = JSON.stringify(payload);
    const signature = computeWebhookSignature(rawBody, WEBHOOK_SECRET);

    mockWebhooksService.processInbound.mockResolvedValue({
      eventId: EVENT_ID,
      agentResponse: 'Agent processed webhook: Order received.',
    });

    const response = await request
      .post(`/v1/hooks/${AGENT_ID}/order-created`)
      .set('x-zenagent-signature', signature)
      .send(payload);

    expect(response.status).toBe(202);
    expect(response.body.received).toBe(true);
    expect(response.body.eventId).toBe(EVENT_ID);
    expect(response.body.agentResponse).toContain('Agent processed');
    expect(mockWebhooksService.processInbound).toHaveBeenCalledWith(
      AGENT_ID,
      'order-created',
      expect.any(String),
      signature,
      payload,
      expect.any(Function),
    );
  });

  // ─── 7. Webhook: receive with invalid signature → returns 401 ───────────

  it('rejects inbound webhook with an invalid signature', async () => {
    const { UnauthorizedException } = await import('@nestjs/common');
    mockWebhooksService.processInbound.mockRejectedValue(
      new UnauthorizedException('Invalid webhook signature'),
    );

    const payload = { orderId: 'ord-789' };

    const response = await request
      .post(`/v1/hooks/${AGENT_ID}/order-created`)
      .set('x-zenagent-signature', 'invalid-sig')
      .send(payload);

    expect(response.status).toBe(401);
  });

  // ─── 8. Webhook: inactive endpoint → returns 404 ────────────────────────

  it('returns 404 when the webhook endpoint is inactive', async () => {
    const { NotFoundException } = await import('@nestjs/common');
    mockWebhooksService.processInbound.mockRejectedValue(
      new NotFoundException('Webhook endpoint is not active'),
    );

    const payload = { data: 'test' };
    const rawBody = JSON.stringify(payload);
    const signature = computeWebhookSignature(rawBody, WEBHOOK_SECRET);

    const response = await request
      .post(`/v1/hooks/${AGENT_ID}/disabled-trigger`)
      .set('x-zenagent-signature', signature)
      .send(payload);

    expect(response.status).toBe(404);
  });

  // ─── 9. Webhook: rate limited → returns 429 ─────────────────────────────

  it('returns 429 when webhook endpoint is rate limited', async () => {
    const { HttpException, HttpStatus } = await import('@nestjs/common');
    mockWebhooksService.processInbound.mockRejectedValue(
      new HttpException('Rate limit exceeded for this endpoint', HttpStatus.TOO_MANY_REQUESTS),
    );

    const payload = { data: 'flood' };
    const rawBody = JSON.stringify(payload);
    const signature = computeWebhookSignature(rawBody, WEBHOOK_SECRET);

    const response = await request
      .post(`/v1/hooks/${AGENT_ID}/order-created`)
      .set('x-zenagent-signature', signature)
      .send(payload);

    expect(response.status).toBe(429);
  });

  // ─── 10. Webhook: event recorded with status ─────────────────────────────

  it('returns the event ID after processing so callers can track status', async () => {
    const payload = { userId: 'u-001', action: 'signup' };
    const rawBody = JSON.stringify(payload);
    const signature = computeWebhookSignature(rawBody, WEBHOOK_SECRET);

    mockWebhooksService.processInbound.mockResolvedValue({
      eventId: EVENT_ID,
      agentResponse: 'Welcome message sent.',
    });

    const response = await request
      .post(`/v1/hooks/${AGENT_ID}/user-signup`)
      .set('x-zenagent-signature', signature)
      .send(payload);

    expect(response.status).toBe(202);
    expect(response.body.received).toBe(true);
    expect(response.body.eventId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  // ─── Webhook management: list, get, update, delete ──────────────────────

  it('lists webhook endpoints for the workspace', async () => {
    const endpoints = [makeEndpointRecord(), makeEndpointRecord({ id: randomUUID() })];
    mockWebhooksService.listEndpoints.mockResolvedValue(endpoints);

    const response = await request
      .get('/v1/webhooks')
      .set('Authorization', authHeader());

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(2);
  });

  it('gets a specific webhook endpoint by ID', async () => {
    const endpoint = makeEndpointRecord();
    mockWebhooksService.getEndpoint.mockResolvedValue(endpoint);

    const response = await request
      .get(`/v1/webhooks/${ENDPOINT_ID}`)
      .set('Authorization', authHeader());

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(ENDPOINT_ID);
    expect(response.body.triggerName).toBe('order-created');
  });

  it('updates a webhook endpoint name and active state', async () => {
    const updatedEndpoint = makeEndpointRecord({ name: 'Updated Webhook', isActive: false });
    mockWebhooksService.updateEndpoint.mockResolvedValue(updatedEndpoint);

    const response = await request
      .patch(`/v1/webhooks/${ENDPOINT_ID}`)
      .set('Authorization', authHeader())
      .send({ name: 'Updated Webhook', isActive: false });

    expect(response.status).toBe(200);
    expect(response.body.name).toBe('Updated Webhook');
    expect(response.body.isActive).toBe(false);
  });

  it('deletes a webhook endpoint and returns 204', async () => {
    mockWebhooksService.deleteEndpoint.mockResolvedValue(undefined);

    const response = await request
      .delete(`/v1/webhooks/${ENDPOINT_ID}`)
      .set('Authorization', authHeader());

    expect(response.status).toBe(204);
    expect(mockWebhooksService.deleteEndpoint).toHaveBeenCalledWith(
      ENDPOINT_ID,
      TEST_WORKSPACE_ID,
    );
  });

  it('lists events for a webhook endpoint', async () => {
    const events = [makeEventRecord(), makeEventRecord({ id: randomUUID(), status: 'failed' })];
    mockWebhooksService.getEndpointEvents.mockResolvedValue(events);

    const response = await request
      .get(`/v1/webhooks/${ENDPOINT_ID}/events`)
      .set('Authorization', authHeader());

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(2);
    expect(response.body[0]).toHaveProperty('status');
    expect(response.body[0]).toHaveProperty('attempts');
    expect(response.body[0]).toHaveProperty('payload');
  });

  it('returns 404 for a webhook endpoint that does not exist', async () => {
    const { NotFoundException } = await import('@nestjs/common');
    const nonExistentId = randomUUID();
    mockWebhooksService.getEndpoint.mockRejectedValue(
      new NotFoundException(`Webhook endpoint ${nonExistentId} not found`),
    );

    const response = await request
      .get(`/v1/webhooks/${nonExistentId}`)
      .set('Authorization', authHeader());

    expect(response.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// SlackAdapter unit-level integration: verifyRequest with real HMAC
// ---------------------------------------------------------------------------

describe('Channels E2E: SlackAdapter signature verification', () => {
  let adapter: SlackAdapter;

  beforeEach(() => {
    adapter = new SlackAdapter();
  });

  it('accepts a request with a valid HMAC-SHA256 signature within the 5-minute window', () => {
    const rawBody = JSON.stringify({ type: 'event_callback', event: { type: 'message' } });
    const timestamp = freshTimestamp();
    const signature = computeSlackSignature(rawBody, timestamp, SLACK_SIGNING_SECRET);

    const result = adapter.verifyRequest({
      rawBody,
      signature,
      timestamp,
      signingSecret: SLACK_SIGNING_SECRET,
    });

    expect(result).toBe(true);
  });

  it('rejects a request with a tampered body', () => {
    const rawBody = JSON.stringify({ type: 'event_callback', event: { type: 'message' } });
    const timestamp = freshTimestamp();
    // Sign the original body, then tamper it
    const signature = computeSlackSignature(rawBody, timestamp, SLACK_SIGNING_SECRET);
    const tamperedBody = JSON.stringify({ type: 'event_callback', event: { type: 'message_hacked' } });

    const result = adapter.verifyRequest({
      rawBody: tamperedBody,
      signature,
      timestamp,
      signingSecret: SLACK_SIGNING_SECRET,
    });

    expect(result).toBe(false);
  });

  it('rejects a request older than 5 minutes (replay attack)', () => {
    const rawBody = JSON.stringify({ type: 'url_verification', challenge: 'abc' });
    // Timestamp 10 minutes in the past
    const staleTimestamp = String(Math.floor(Date.now() / 1000) - 600);
    const signature = computeSlackSignature(rawBody, staleTimestamp, SLACK_SIGNING_SECRET);

    const result = adapter.verifyRequest({
      rawBody,
      signature,
      timestamp: staleTimestamp,
      signingSecret: SLACK_SIGNING_SECRET,
    });

    expect(result).toBe(false);
  });

  it('rejects a request with an incorrect signing secret', () => {
    const rawBody = JSON.stringify({ type: 'url_verification', challenge: 'test' });
    const timestamp = freshTimestamp();
    // Sign with the correct secret
    const signature = computeSlackSignature(rawBody, timestamp, SLACK_SIGNING_SECRET);

    // Verify with a different secret
    const result = adapter.verifyRequest({
      rawBody,
      signature,
      timestamp,
      signingSecret: 'wrong-secret',
    });

    expect(result).toBe(false);
  });
});
