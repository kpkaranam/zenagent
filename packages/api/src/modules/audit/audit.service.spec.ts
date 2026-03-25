import { describe, it, expect, beforeEach } from 'vitest';
import { AuditService } from './audit.service.js';
import type { AuditLogEvent } from './audit.service.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeEvent(overrides: Partial<AuditLogEvent> = {}): AuditLogEvent {
  return {
    workspaceId: 'ws-001',
    userId: 'user-001',
    action: 'agent.created',
    resourceType: 'agent',
    resourceId: 'agent-001',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// AuditService unit tests
// ---------------------------------------------------------------------------

describe('AuditService', () => {
  let service: AuditService;

  beforeEach(() => {
    service = new AuditService();
  });

  // 1. log() creates an audit entry
  it('log() creates a persisted audit entry', async () => {
    await service.log(makeEvent());
    const { logs, total } = await service.query('ws-001');
    expect(total).toBe(1);
    expect(logs[0].action).toBe('agent.created');
    expect(logs[0].resourceType).toBe('agent');
    expect(logs[0].workspaceId).toBe('ws-001');
  });

  // 2. log() assigns a UUID id and a createdAt timestamp
  it('log() assigns an id and createdAt', async () => {
    await service.log(makeEvent());
    const { logs } = await service.query('ws-001');
    expect(logs[0].id).toBeTruthy();
    expect(logs[0].createdAt).toBeInstanceOf(Date);
  });

  // 3. metadata is stored correctly
  it('log() stores metadata payload verbatim', async () => {
    const metadata = { previousStatus: 'draft', newStatus: 'active', version: 2 };
    await service.log(makeEvent({ metadata }));
    const { logs } = await service.query('ws-001');
    expect(logs[0].metadata).toEqual(metadata);
  });

  // 4. metadata defaults to empty object when not supplied
  it('log() defaults metadata to empty object when omitted', async () => {
    await service.log(makeEvent());
    const { logs } = await service.query('ws-001');
    expect(logs[0].metadata).toEqual({});
  });

  // 5. query() filters by action
  it('query() filters by action', async () => {
    await service.log(makeEvent({ action: 'agent.created' }));
    await service.log(makeEvent({ action: 'agent.deployed' }));
    await service.log(makeEvent({ action: 'member.invited' }));

    const { logs, total } = await service.query('ws-001', { action: 'agent.deployed' });
    expect(total).toBe(1);
    expect(logs[0].action).toBe('agent.deployed');
  });

  // 6. query() filters by resourceType
  it('query() filters by resourceType', async () => {
    await service.log(makeEvent({ resourceType: 'agent' }));
    await service.log(makeEvent({ resourceType: 'workspace' }));
    await service.log(makeEvent({ resourceType: 'api_key' }));

    const { logs, total } = await service.query('ws-001', { resourceType: 'workspace' });
    expect(total).toBe(1);
    expect(logs[0].resourceType).toBe('workspace');
  });

  // 7. query() filters by userId
  it('query() filters by userId', async () => {
    await service.log(makeEvent({ userId: 'user-001' }));
    await service.log(makeEvent({ userId: 'user-002' }));

    const { logs, total } = await service.query('ws-001', { userId: 'user-002' });
    expect(total).toBe(1);
    expect(logs[0].userId).toBe('user-002');
  });

  // 8. query() filters by date range
  it('query() filters by startDate and endDate', async () => {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 86_400_000);
    const lastWeek = new Date(now.getTime() - 7 * 86_400_000);

    // Manually insert entries at controlled timestamps.
    const svc = service as unknown as { store: Array<{ createdAt: Date; action: string; workspaceId: string; userId: string; resourceType: string; resourceId: string; metadata: Record<string, unknown>; ipAddress: null; id: string }> };
    svc.store.push({
      id: crypto.randomUUID(),
      workspaceId: 'ws-001',
      userId: 'user-001',
      action: 'old.action',
      resourceType: 'agent',
      resourceId: 'r-1',
      metadata: {},
      ipAddress: null,
      createdAt: lastWeek,
    });
    svc.store.push({
      id: crypto.randomUUID(),
      workspaceId: 'ws-001',
      userId: 'user-001',
      action: 'recent.action',
      resourceType: 'agent',
      resourceId: 'r-2',
      metadata: {},
      ipAddress: null,
      createdAt: yesterday,
    });

    const { logs, total } = await service.query('ws-001', {
      startDate: new Date(now.getTime() - 3 * 86_400_000), // 3 days ago
      endDate: now,
    });

    expect(total).toBe(1);
    expect(logs[0].action).toBe('recent.action');
  });

  // 9. query() pagination — limit and offset
  it('query() pagination respects limit and offset', async () => {
    for (let i = 0; i < 10; i++) {
      await service.log(makeEvent({ action: `action.${i}` }));
    }

    const page1 = await service.query('ws-001', { limit: 3, offset: 0 });
    expect(page1.logs).toHaveLength(3);
    expect(page1.total).toBe(10);

    const page2 = await service.query('ws-001', { limit: 3, offset: 3 });
    expect(page2.logs).toHaveLength(3);

    // Pages should not overlap (ids are unique).
    const page1Ids = new Set(page1.logs.map((l) => l.id));
    const page2Ids = new Set(page2.logs.map((l) => l.id));
    for (const id of page2Ids) {
      expect(page1Ids.has(id)).toBe(false);
    }
  });

  // 10. getRecentActivity() returns newest-first order
  it('getRecentActivity() returns logs sorted newest-first', async () => {
    const svc = service as unknown as { store: Array<{ createdAt: Date; action: string; workspaceId: string; userId: string; resourceType: string; resourceId: string; metadata: Record<string, unknown>; ipAddress: null; id: string }> };
    const base = new Date('2025-01-01T00:00:00Z');
    for (let i = 0; i < 5; i++) {
      svc.store.push({
        id: crypto.randomUUID(),
        workspaceId: 'ws-001',
        userId: 'user-001',
        action: `action.${i}`,
        resourceType: 'agent',
        resourceId: `r-${i}`,
        metadata: {},
        ipAddress: null,
        createdAt: new Date(base.getTime() + i * 1000),
      });
    }

    const logs = await service.getRecentActivity('ws-001', 5);
    expect(logs).toHaveLength(5);
    // action.4 was most recent, so it should be first.
    expect(logs[0].action).toBe('action.4');
    expect(logs[4].action).toBe('action.0');
  });

  // 11. getRecentActivity() honours the limit parameter
  it('getRecentActivity() respects the limit argument', async () => {
    for (let i = 0; i < 15; i++) {
      await service.log(makeEvent({ action: `action.${i}` }));
    }

    const logs = await service.getRecentActivity('ws-001', 5);
    expect(logs).toHaveLength(5);
  });

  // 12. Logs from different workspaces do not bleed through
  it('query() isolates results by workspaceId', async () => {
    await service.log(makeEvent({ workspaceId: 'ws-001' }));
    await service.log(makeEvent({ workspaceId: 'ws-002' }));

    const { total: total1 } = await service.query('ws-001');
    const { total: total2 } = await service.query('ws-002');
    expect(total1).toBe(1);
    expect(total2).toBe(1);
  });

  // 13. ipAddress is stored when provided
  it('log() stores the ipAddress field', async () => {
    await service.log(makeEvent({ ipAddress: '192.168.1.1' }));
    const { logs } = await service.query('ws-001');
    expect(logs[0].ipAddress).toBe('192.168.1.1');
  });

  // 14. ipAddress is null when not provided
  it('log() sets ipAddress to null when omitted', async () => {
    await service.log(makeEvent());
    const { logs } = await service.query('ws-001');
    expect(logs[0].ipAddress).toBeNull();
  });
});
