import { describe, it, expect, vi, beforeEach } from 'vitest';
import { of } from 'rxjs';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext, CallHandler } from '@nestjs/common';
import { AuditInterceptor } from './audit.interceptor.js';
import { AuditService } from './audit.service.js';
import { AUDIT_ACTION_KEY } from './audit.decorator.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface MockRequest {
  method: string;
  url: string;
  ip?: string;
  auth?: { userId: string; workspaceId: string };
  params?: Record<string, string>;
}

function buildContext(
  request: MockRequest,
  auditMeta: { action: string; resourceType?: string } | undefined = undefined,
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
    getHandler: () => ({}),
  } as unknown as ExecutionContext;
}

function buildHandler(response: unknown = { id: 'res-1' }): CallHandler {
  return { handle: () => of(response) };
}

// ---------------------------------------------------------------------------
// AuditInterceptor tests
// ---------------------------------------------------------------------------

describe('AuditInterceptor', () => {
  let service: AuditService;
  let reflector: Reflector;
  let interceptor: AuditInterceptor;

  beforeEach(() => {
    service = new AuditService();
    reflector = new Reflector();
    interceptor = new AuditInterceptor(service, reflector);
    vi.spyOn(service, 'log');
  });

  // 1. Skips GET requests
  it('does not call log() for GET requests', async () => {
    vi.spyOn(reflector, 'get').mockReturnValue({ action: 'agent.read', resourceType: 'agent' });
    const ctx = buildContext({ method: 'GET', url: '/v1/agents', auth: { userId: 'u1', workspaceId: 'ws1' } });

    await new Promise<void>((resolve, reject) =>
      interceptor.intercept(ctx, buildHandler()).subscribe({ next: () => resolve(), error: reject }),
    );

    expect(service.log).not.toHaveBeenCalled();
  });

  // 2. Skips when no @AuditAction decorator is present
  it('does not call log() when @AuditAction is not set', async () => {
    vi.spyOn(reflector, 'get').mockReturnValue(undefined);
    const ctx = buildContext({ method: 'POST', url: '/v1/agents', auth: { userId: 'u1', workspaceId: 'ws1' } });

    await new Promise<void>((resolve, reject) =>
      interceptor.intercept(ctx, buildHandler()).subscribe({ next: () => resolve(), error: reject }),
    );

    expect(service.log).not.toHaveBeenCalled();
  });

  // 3. Logs on POST with @AuditAction
  it('calls log() for POST requests with @AuditAction', async () => {
    vi.spyOn(reflector, 'get').mockReturnValue({ action: 'agent.created', resourceType: 'agent' });
    const ctx = buildContext({
      method: 'POST',
      url: '/v1/agents',
      auth: { userId: 'u1', workspaceId: 'ws1' },
      ip: '10.0.0.1',
    });

    await new Promise<void>((resolve, reject) =>
      interceptor.intercept(ctx, buildHandler({ id: 'agent-42' })).subscribe({ next: () => resolve(), error: reject }),
    );

    expect(service.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'agent.created',
        resourceType: 'agent',
        userId: 'u1',
        workspaceId: 'ws1',
        resourceId: 'agent-42',
        ipAddress: '10.0.0.1',
      }),
    );
  });

  // 4. Logs on PATCH with @AuditAction
  it('calls log() for PATCH requests with @AuditAction', async () => {
    vi.spyOn(reflector, 'get').mockReturnValue({ action: 'agent.updated', resourceType: 'agent' });
    const ctx = buildContext({
      method: 'PATCH',
      url: '/v1/agents/agent-1',
      auth: { userId: 'u1', workspaceId: 'ws1' },
      params: { id: 'agent-1' },
    });

    await new Promise<void>((resolve, reject) =>
      interceptor.intercept(ctx, buildHandler({ id: 'agent-1', name: 'New name' })).subscribe({ next: () => resolve(), error: reject }),
    );

    expect(service.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'agent.updated', resourceId: 'agent-1' }),
    );
  });

  // 5. Logs on DELETE with @AuditAction
  it('calls log() for DELETE requests with @AuditAction', async () => {
    vi.spyOn(reflector, 'get').mockReturnValue({ action: 'agent.deleted', resourceType: 'agent' });
    const ctx = buildContext({
      method: 'DELETE',
      url: '/v1/agents/agent-1',
      auth: { userId: 'u1', workspaceId: 'ws1' },
      params: { id: 'agent-1' },
    });

    await new Promise<void>((resolve, reject) =>
      interceptor.intercept(ctx, buildHandler(null)).subscribe({ next: () => resolve(), error: reject }),
    );

    // resourceId falls back to params.id when response body has no id
    expect(service.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'agent.deleted', resourceId: 'agent-1' }),
    );
  });

  // 6. Skips PUT (treated as write), but verifies @AuditAction is checked
  it('calls log() for PUT requests with @AuditAction', async () => {
    vi.spyOn(reflector, 'get').mockReturnValue({ action: 'agent.replaced', resourceType: 'agent' });
    const ctx = buildContext({
      method: 'PUT',
      url: '/v1/agents/agent-1',
      auth: { userId: 'u1', workspaceId: 'ws1' },
    });

    await new Promise<void>((resolve, reject) =>
      interceptor.intercept(ctx, buildHandler({ id: 'agent-1' })).subscribe({ next: () => resolve(), error: reject }),
    );

    expect(service.log).toHaveBeenCalled();
  });

  // 7. Does not log when auth context is missing
  it('does not log when auth context is missing', async () => {
    vi.spyOn(reflector, 'get').mockReturnValue({ action: 'agent.created', resourceType: 'agent' });
    const ctx = buildContext({
      method: 'POST',
      url: '/v1/agents',
      // no auth property
    });

    await new Promise<void>((resolve, reject) =>
      interceptor.intercept(ctx, buildHandler({ id: 'x' })).subscribe({ next: () => resolve(), error: reject }),
    );

    expect(service.log).not.toHaveBeenCalled();
  });

  // 8. Passes the response value through unchanged
  it('passes the handler response through unchanged', async () => {
    vi.spyOn(reflector, 'get').mockReturnValue(undefined);
    const payload = { id: '99', name: 'Test' };
    const ctx = buildContext({ method: 'POST', url: '/v1/agents', auth: { userId: 'u1', workspaceId: 'ws1' } });

    const result = await new Promise<unknown>((resolve, reject) =>
      interceptor.intercept(ctx, buildHandler(payload)).subscribe({ next: resolve, error: reject }),
    );

    expect(result).toEqual(payload);
  });
});
