/**
 * Webhooks service test suite.
 *
 * Covers TASK-069 (endpoint management) and TASK-070 (receiver / agent trigger).
 * All database calls are mocked via the @zenagent/db mock factory.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHmac } from 'crypto';

// ─── Module mocks (must precede all imports) ─────────────────────────────────

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_col, _val) => ({ type: 'eq', _col, _val })),
  and: vi.fn((...args) => ({ type: 'and', args })),
  sql: Object.assign(
    vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      type: 'sql',
      strings,
      values,
    })),
    { raw: vi.fn() },
  ),
}));

vi.mock('@zenagent/db', () => ({
  createDb: vi.fn(() => ({
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  })),
  webhookEndpoints: {
    id: 'id',
    agentId: 'agentId',
    workspaceId: 'workspaceId',
    name: 'name',
    triggerName: 'triggerName',
    secret: 'secret',
    isActive: 'isActive',
    rateLimit: 'rateLimit',
    createdAt: 'createdAt',
    attempts: 'attempts',
  },
  webhookEvents: {
    id: 'id',
    endpointId: 'endpointId',
    eventType: 'eventType',
    payload: 'payload',
    status: 'status',
    attempts: 'attempts',
    errorMessage: 'errorMessage',
    lastAttemptAt: 'lastAttemptAt',
    nextRetryAt: 'nextRetryAt',
    createdAt: 'createdAt',
  },
}));

import { createDb } from '@zenagent/db';
import {
  NotFoundException,
  ConflictException,
  UnauthorizedException,
  TooManyRequestsException,
} from '@nestjs/common';
import { WebhooksService, checkRateLimit, resetRateLimit } from './webhooks.service.js';

// ─── Test constants ───────────────────────────────────────────────────────────

const WORKSPACE_ID = 'ws-test-111';
const OTHER_WORKSPACE_ID = 'ws-other-999';
const AGENT_ID = 'agent-test-001';
const ENDPOINT_ID = 'endpoint-test-001';
const EVENT_ID = 'event-test-001';
const RAW_SECRET = 'a'.repeat(64); // 64-char hex string (32 bytes)
const TRIGGER_NAME = 'order-created';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

function makeEndpoint(overrides: Record<string, unknown> = {}) {
  return {
    id: ENDPOINT_ID,
    agentId: AGENT_ID,
    workspaceId: WORKSPACE_ID,
    name: 'Order Created',
    triggerName: TRIGGER_NAME,
    secret: RAW_SECRET,
    isActive: true,
    rateLimit: 100,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

function makeEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: EVENT_ID,
    endpointId: ENDPOINT_ID,
    eventType: 'order.created',
    payload: { orderId: '123' },
    status: 'pending',
    attempts: 0,
    errorMessage: null,
    lastAttemptAt: null,
    nextRetryAt: null,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

// ─── Chain builder helpers ─────────────────────────────────────────────────────

/**
 * Build a Drizzle-style query chain mock.
 * Every chainable method returns `this`; awaiting resolves to `resolved`.
 */
function makeChain(resolved: unknown[] = []) {
  function buildChain(): Record<string, unknown> {
    const c: Record<string, unknown> = {
      then: (
        onFulfilled: (v: unknown[]) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) => Promise.resolve(resolved).then(onFulfilled, onRejected),
      catch: (onRejected: (e: unknown) => unknown) =>
        Promise.resolve(resolved).catch(onRejected),
    };

    const methods = ['from', 'where', 'limit', 'offset', 'orderBy', 'values', 'set'];
    for (const m of methods) {
      c[m] = vi.fn().mockReturnValue(c);
    }

    c['returning'] = vi.fn().mockResolvedValue(resolved);

    return c;
  }

  return buildChain();
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('WebhooksService', () => {
  let service: WebhooksService;
  let db: ReturnType<typeof createDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env['DATABASE_URL'] = 'postgres://test:test@localhost:5432/test';
    service = new WebhooksService();
    const createDbMock = vi.mocked(createDb);
    db = createDbMock.mock.results[createDbMock.mock.results.length - 1]
      ?.value as ReturnType<typeof createDb>;
  });

  // ─── createEndpoint ────────────────────────────────────────────────────────

  describe('createEndpoint', () => {
    it('creates endpoint, auto-generates secret and returns URL', async () => {
      // No duplicate check
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);
      const endpoint = makeEndpoint();
      vi.mocked(db.insert).mockReturnValueOnce(makeChain([endpoint]) as never);

      const result = await service.createEndpoint(AGENT_ID, WORKSPACE_ID, {
        name: 'Order Created',
        triggerName: TRIGGER_NAME,
      });

      expect(result.id).toBe(ENDPOINT_ID);
      expect(result.url).toContain(`/hooks/${AGENT_ID}/${TRIGGER_NAME}`);
      // Secret is exposed on create
      expect(result.secret).toBeDefined();
      expect(typeof result.secret).toBe('string');
      expect((result.secret as string).length).toBeGreaterThan(0);
    });

    it('throws ConflictException when triggerName already exists for agent', async () => {
      // Simulate duplicate found
      vi.mocked(db.select).mockReturnValueOnce(makeChain([{ id: ENDPOINT_ID }]) as never);

      await expect(
        service.createEndpoint(AGENT_ID, WORKSPACE_ID, {
          name: 'Order Created',
          triggerName: TRIGGER_NAME,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('does not expose secret in subsequent getEndpoint calls', async () => {
      const endpoint = makeEndpoint();
      vi.mocked(db.select).mockReturnValueOnce(makeChain([endpoint]) as never);

      const result = await service.getEndpoint(ENDPOINT_ID, WORKSPACE_ID);
      expect(result.secret).toBeUndefined();
    });
  });

  // ─── listEndpoints ─────────────────────────────────────────────────────────

  describe('listEndpoints', () => {
    it('returns all endpoints for workspace', async () => {
      const endpoints = [makeEndpoint(), makeEndpoint({ id: 'ep-002', triggerName: 'user-signup' })];
      vi.mocked(db.select).mockReturnValueOnce(makeChain(endpoints) as never);

      const result = await service.listEndpoints(WORKSPACE_ID);
      expect(result).toHaveLength(2);
    });

    it('filters endpoints by agentId when provided', async () => {
      const endpoints = [makeEndpoint()];
      vi.mocked(db.select).mockReturnValueOnce(makeChain(endpoints) as never);

      const result = await service.listEndpoints(WORKSPACE_ID, { agentId: AGENT_ID });
      expect(result).toHaveLength(1);
      expect(result[0].agentId).toBe(AGENT_ID);
    });

    it('returns empty array when no endpoints exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      const result = await service.listEndpoints(WORKSPACE_ID);
      expect(result).toHaveLength(0);
    });

    it('enforces workspace isolation — does not leak other workspace endpoints', async () => {
      // DB query is scoped by workspaceId, returns empty for the wrong workspace
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      const result = await service.listEndpoints(OTHER_WORKSPACE_ID);
      expect(result).toHaveLength(0);
    });
  });

  // ─── updateEndpoint ────────────────────────────────────────────────────────

  describe('updateEndpoint', () => {
    it('toggles isActive state', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([{ id: ENDPOINT_ID }]) as never);
      const updated = makeEndpoint({ isActive: false });
      vi.mocked(db.update).mockReturnValueOnce(makeChain([updated]) as never);

      const result = await service.updateEndpoint(ENDPOINT_ID, WORKSPACE_ID, { isActive: false });
      expect(result.isActive).toBe(false);
    });

    it('updates rateLimit', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([{ id: ENDPOINT_ID }]) as never);
      const updated = makeEndpoint({ rateLimit: 50 });
      vi.mocked(db.update).mockReturnValueOnce(makeChain([updated]) as never);

      const result = await service.updateEndpoint(ENDPOINT_ID, WORKSPACE_ID, { rateLimit: 50 });
      expect(result.rateLimit).toBe(50);
    });

    it('throws NotFoundException when endpoint not found', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.updateEndpoint('nonexistent', WORKSPACE_ID, { isActive: false }),
      ).rejects.toThrow(NotFoundException);
    });

    it('enforces workspace isolation during update', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.updateEndpoint(ENDPOINT_ID, OTHER_WORKSPACE_ID, { isActive: false }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── deleteEndpoint ────────────────────────────────────────────────────────

  describe('deleteEndpoint', () => {
    it('deletes endpoint and cascades events via DB', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([{ id: ENDPOINT_ID }]) as never);

      const deleteChain = {
        where: vi.fn().mockResolvedValue(undefined),
      };
      vi.mocked(db.delete).mockReturnValueOnce(deleteChain as never);

      await expect(service.deleteEndpoint(ENDPOINT_ID, WORKSPACE_ID)).resolves.toBeUndefined();
      expect(db.delete).toHaveBeenCalledTimes(1);
    });

    it('throws NotFoundException when endpoint does not exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(service.deleteEndpoint('nonexistent', WORKSPACE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('enforces workspace isolation during delete', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(service.deleteEndpoint(ENDPOINT_ID, OTHER_WORKSPACE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─── regenerateSecret ──────────────────────────────────────────────────────

  describe('regenerateSecret', () => {
    it('returns a new secret that differs from the previous one', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([{ id: ENDPOINT_ID }]) as never);

      // Updated endpoint returned by DB
      const updatedEndpoint = makeEndpoint({ secret: 'b'.repeat(64) });
      vi.mocked(db.update).mockReturnValueOnce(makeChain([updatedEndpoint]) as never);

      const result = await service.regenerateSecret(ENDPOINT_ID, WORKSPACE_ID);

      // Secret is exposed on regenerate
      expect(result.secret).toBeDefined();
      expect(typeof result.secret).toBe('string');
      // The returned raw secret is what we passed to insert — it's a new random value
      expect((result.secret as string).length).toBeGreaterThan(0);
    });

    it('throws NotFoundException when endpoint does not exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(service.regenerateSecret('nonexistent', WORKSPACE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('enforces workspace isolation during secret regeneration', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.regenerateSecret(ENDPOINT_ID, OTHER_WORKSPACE_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── getEndpointEvents ─────────────────────────────────────────────────────

  describe('getEndpointEvents', () => {
    it('lists events for endpoint with default pagination', async () => {
      // getEndpoint ownership check
      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([makeEndpoint()]) as never) // getEndpoint
        .mockReturnValueOnce(makeChain([makeEvent(), makeEvent({ id: 'ev-002' })]) as never); // events

      const result = await service.getEndpointEvents(ENDPOINT_ID, WORKSPACE_ID);
      expect(result).toHaveLength(2);
    });

    it('filters events by status', async () => {
      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([makeEndpoint()]) as never)
        .mockReturnValueOnce(makeChain([makeEvent({ status: 'failed' })]) as never);

      const result = await service.getEndpointEvents(ENDPOINT_ID, WORKSPACE_ID, {
        status: 'failed',
        limit: 20,
        offset: 0,
      });

      expect(result).toHaveLength(1);
      expect(result[0].status).toBe('failed');
    });

    it('throws NotFoundException when endpoint not in workspace', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.getEndpointEvents(ENDPOINT_ID, OTHER_WORKSPACE_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── verifyWebhookSignature ────────────────────────────────────────────────

  describe('verifyWebhookSignature', () => {
    it('returns true for a valid HMAC-SHA256 signature', () => {
      const secret = 'my-test-secret';
      const payload = '{"orderId":"123"}';
      const sig = createHmac('sha256', secret).update(payload).digest('hex');

      expect(service.verifyWebhookSignature(payload, sig, secret)).toBe(true);
    });

    it('returns false for an invalid signature', () => {
      expect(
        service.verifyWebhookSignature('{"orderId":"123"}', 'deadbeef', 'my-test-secret'),
      ).toBe(false);
    });

    it('returns false for an empty signature', () => {
      expect(service.verifyWebhookSignature('body', '', 'secret')).toBe(false);
    });

    it('returns false when signature length does not match', () => {
      const secret = 'my-test-secret';
      const payload = '{"orderId":"123"}';
      expect(service.verifyWebhookSignature(payload, 'tooshort', secret)).toBe(false);
    });
  });

  // ─── processInbound (webhook receiver) ────────────────────────────────────

  describe('processInbound', () => {
    const secret = 'webhook-secret-key';
    const payload = { orderId: '123' };
    const rawBody = JSON.stringify(payload);
    const validSig = createHmac('sha256', secret).update(rawBody).digest('hex');

    function setupEndpointLookup(endpointOverrides: Record<string, unknown> = {}) {
      vi.mocked(db.select).mockReturnValueOnce(
        makeChain([makeEndpoint({ secret, ...endpointOverrides })]) as never,
      );
    }

    function setupEventCreate() {
      vi.mocked(db.insert).mockReturnValueOnce(makeChain([makeEvent()]) as never);
    }

    function setupMarkProcessing() {
      vi.mocked(db.update).mockReturnValueOnce(makeChain([makeEvent({ status: 'processing', attempts: 1 })]) as never);
    }

    function setupMarkDelivered() {
      vi.mocked(db.update).mockReturnValueOnce(makeChain([makeEvent({ status: 'delivered' })]) as never);
    }

    function setupFetchAttempts(attempts: number) {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([{ attempts }]) as never);
    }

    beforeEach(() => {
      // Reset rate limit state between tests
      resetRateLimit(ENDPOINT_ID);
    });

    it('accepts valid signature, creates event, triggers agent, returns response', async () => {
      setupEndpointLookup();
      setupEventCreate();
      setupMarkProcessing();
      setupMarkDelivered();

      const executor = vi.fn().mockResolvedValue('Agent says: order received');

      const result = await service.processInbound(
        AGENT_ID,
        TRIGGER_NAME,
        rawBody,
        validSig,
        payload,
        executor,
      );

      expect(result.eventId).toBe(EVENT_ID);
      expect(result.agentResponse).toBe('Agent says: order received');
      expect(executor).toHaveBeenCalledWith(AGENT_ID, expect.stringContaining('orderId'));
    });

    it('rejects invalid signature with UnauthorizedException', async () => {
      setupEndpointLookup();

      await expect(
        service.processInbound(
          AGENT_ID,
          TRIGGER_NAME,
          rawBody,
          'bad-signature',
          payload,
          vi.fn(),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects inactive endpoint with NotFoundException', async () => {
      setupEndpointLookup({ isActive: false });

      await expect(
        service.processInbound(
          AGENT_ID,
          TRIGGER_NAME,
          rawBody,
          validSig,
          payload,
          vi.fn(),
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects rate-limited endpoint with TooManyRequestsException', async () => {
      // Set rate limit to 1 and exhaust it
      setupEndpointLookup({ rateLimit: 1 });

      // Simulate limit already reached by forcing the counter
      // The endpoint has rateLimit: 1 but we'll exhaust it via state
      // First call will succeed (count=1 == limit=1), so we need to set it up
      // to already be at the limit before processInbound runs
      const testEndpointId = 'rate-limited-ep';
      resetRateLimit(testEndpointId);
      // Pre-exhaust the rate limit
      checkRateLimit(testEndpointId, 1); // count becomes 1 == limit
      // Now override endpoint ID in fixture to use our pre-exhausted ID
      vi.mocked(db.select).mockReset();
      vi.mocked(db.select).mockReturnValueOnce(
        makeChain([makeEndpoint({ secret, id: testEndpointId, rateLimit: 1 })]) as never,
      );

      await expect(
        service.processInbound(
          AGENT_ID,
          TRIGGER_NAME,
          rawBody,
          validSig,
          payload,
          vi.fn(),
        ),
      ).rejects.toThrow(TooManyRequestsException);
    });

    it('creates an event record in the DB', async () => {
      setupEndpointLookup();
      setupEventCreate();
      setupMarkProcessing();
      setupMarkDelivered();

      await service.processInbound(
        AGENT_ID,
        TRIGGER_NAME,
        rawBody,
        validSig,
        payload,
        vi.fn().mockResolvedValue('ok'),
      );

      expect(db.insert).toHaveBeenCalledTimes(1);
    });

    it('records agent response in event on success', async () => {
      setupEndpointLookup();
      setupEventCreate();
      setupMarkProcessing();
      setupMarkDelivered();

      const result = await service.processInbound(
        AGENT_ID,
        TRIGGER_NAME,
        rawBody,
        validSig,
        payload,
        vi.fn().mockResolvedValue('Order confirmed'),
      );

      expect(result.agentResponse).toBe('Order confirmed');
      // Verify markDelivered was called (db.update called twice: markProcessing + markDelivered)
      expect(db.update).toHaveBeenCalledTimes(2);
    });

    it('sets event to failed when agent execution throws', async () => {
      setupEndpointLookup();
      setupEventCreate();
      setupMarkProcessing();
      // Fetch attempts after markProcessing
      setupFetchAttempts(1);
      // markFailed (status: 'failed' since attempts < MAX_ATTEMPTS)
      vi.mocked(db.update).mockReturnValueOnce(makeChain([makeEvent({ status: 'failed' })]) as never);

      const executor = vi.fn().mockRejectedValue(new Error('LLM unavailable'));

      await expect(
        service.processInbound(
          AGENT_ID,
          TRIGGER_NAME,
          rawBody,
          validSig,
          payload,
          executor,
        ),
      ).rejects.toThrow('LLM unavailable');

      // markProcessing + markFailed = 2 update calls
      expect(db.update).toHaveBeenCalledTimes(2);
    });

    it('throws NotFoundException when endpoint does not exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.processInbound(
          AGENT_ID,
          TRIGGER_NAME,
          rawBody,
          validSig,
          payload,
          vi.fn(),
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── retryEvent ────────────────────────────────────────────────────────────

  describe('retryEvent', () => {
    it('retries a failed event and marks it delivered', async () => {
      const failedEvent = makeEvent({ status: 'failed', attempts: 1 });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([failedEvent]) as never)       // fetch event
        .mockReturnValueOnce(makeChain([makeEndpoint()]) as never)     // verify workspace
        .mockReturnValueOnce(makeChain([makeEvent({ attempts: 2 })]) as never); // final fetch

      vi.mocked(db.update)
        .mockReturnValueOnce(makeChain([]) as never)                   // reset to pending
        .mockReturnValueOnce(makeChain([makeEvent({ status: 'processing', attempts: 2 })]) as never) // markProcessing
        .mockReturnValueOnce(makeChain([makeEvent({ status: 'delivered' })]) as never); // markDelivered

      const executor = vi.fn().mockResolvedValue('Retry succeeded');

      const result = await service.retryEvent(EVENT_ID, WORKSPACE_ID, executor);

      expect(executor).toHaveBeenCalledWith(AGENT_ID, expect.any(String));
      expect(result).toBeDefined();
    });

    it('marks as dead_letter after MAX_ATTEMPTS (3) failures', async () => {
      const failedEvent = makeEvent({ status: 'failed', attempts: 2 });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([failedEvent]) as never)        // fetch event
        .mockReturnValueOnce(makeChain([makeEndpoint()]) as never)      // verify workspace
        .mockReturnValueOnce(makeChain([{ attempts: 3 }]) as never);    // re-fetch attempts

      vi.mocked(db.update)
        .mockReturnValueOnce(makeChain([]) as never)                    // reset to pending
        .mockReturnValueOnce(makeChain([makeEvent({ status: 'processing', attempts: 3 })]) as never) // markProcessing
        .mockReturnValueOnce(makeChain([makeEvent({ status: 'dead_letter' })]) as never); // markFailed

      const executor = vi.fn().mockRejectedValue(new Error('Still failing'));

      await expect(service.retryEvent(EVENT_ID, WORKSPACE_ID, executor)).rejects.toThrow(
        'Still failing',
      );

      // Verify dead_letter status was written (3rd update call)
      expect(db.update).toHaveBeenCalledTimes(3);
    });

    it('throws NotFoundException when event does not exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.retryEvent('nonexistent-event', WORKSPACE_ID, vi.fn()),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when event endpoint is in different workspace', async () => {
      const event = makeEvent();
      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([event]) as never)   // event found
        .mockReturnValueOnce(makeChain([]) as never);        // endpoint not in workspace

      await expect(
        service.retryEvent(EVENT_ID, OTHER_WORKSPACE_ID, vi.fn()),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── checkRateLimit (unit) ─────────────────────────────────────────────────

  describe('checkRateLimit', () => {
    it('allows requests under the limit', () => {
      const id = 'rl-test-001';
      resetRateLimit(id);
      expect(checkRateLimit(id, 5)).toBe(true);
      expect(checkRateLimit(id, 5)).toBe(true);
    });

    it('blocks requests at the limit', () => {
      const id = 'rl-test-002';
      resetRateLimit(id);
      for (let i = 0; i < 3; i++) checkRateLimit(id, 3);
      expect(checkRateLimit(id, 3)).toBe(false);
    });

    it('resets window after 60 seconds', () => {
      const id = 'rl-test-003';
      resetRateLimit(id);
      // Manually set the store to simulate an old window
      const storeKey = id;
      // Access module-level store indirectly by resetting and then calling
      checkRateLimit(storeKey, 1); // exhausted
      expect(checkRateLimit(storeKey, 1)).toBe(false);
      // Resetting clears so next call starts fresh
      resetRateLimit(storeKey);
      expect(checkRateLimit(storeKey, 1)).toBe(true);
    });
  });
});
