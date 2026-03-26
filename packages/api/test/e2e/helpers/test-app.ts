/**
 * NestJS test application factory for E2E tests.
 *
 * Creates a fully-initialized NestJS test module that wires real service
 * instances against an in-memory mock database, with the following
 * external dependencies replaced by mocks:
 *
 *  - AuthGuard        → always passes, sets auth from the Authorization header
 *  - Database (Drizzle) → in-memory store via mock DB factory
 *  - LlmGatewayService → canned responses (see mock-llm.ts)
 *  - EmbeddingService  → canned vector embeddings
 *  - StorageService    → no-op file operations
 *  - AuditService      → no-op audit logging
 *
 * Usage:
 *   const { app, close } = await createTestApp(module);
 *   const request = supertest(app.getHttpServer());
 *   ...
 *   await close();
 */

import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { INestApplication, CanActivate, ExecutionContext } from '@nestjs/common';
import { vi } from 'vitest';
import { makeMockLlmGatewayService } from './mock-llm.js';
import type { TestAuthContext } from './auth.js';

// ---------------------------------------------------------------------------
// AuthGuard mock — extracts auth from the fake Bearer token
// ---------------------------------------------------------------------------

/**
 * Create an AuthGuard mock that decodes the fake Bearer token produced by
 * authHeader() and attaches the auth context to the request.
 */
export function makeAuthGuardMock(defaultAuth?: TestAuthContext) {
  class MockAuthGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
      const request = context.switchToHttp().getRequest<Record<string, unknown>>();
      const headers = request['headers'] as Record<string, string | undefined>;
      const authHeader = headers?.['authorization'];

      let auth: TestAuthContext;

      if (authHeader?.startsWith('Bearer e2e.')) {
        try {
          const payload = authHeader.slice('Bearer e2e.'.length);
          auth = JSON.parse(Buffer.from(payload, 'base64').toString('utf-8')) as TestAuthContext;
        } catch {
          auth = defaultAuth ?? { userId: 'test-user', workspaceId: 'test-workspace' };
        }
      } else {
        auth = defaultAuth ?? { userId: 'test-user', workspaceId: 'test-workspace' };
      }

      request['auth'] = auth;
      return true;
    }
  }

  return MockAuthGuard;
}

// ---------------------------------------------------------------------------
// Mock DB factory
// ---------------------------------------------------------------------------

/**
 * Build a mock database object.
 * Each method returns a chainable query builder that ultimately resolves to
 * an empty result.  Tests that need specific data should override individual
 * mock implementations.
 */
export function makeMockDb() {
  const chainable = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue([]),
    returning: vi.fn().mockResolvedValue([]),
    set: vi.fn().mockReturnThis(),
    values: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    offset: vi.fn().mockReturnThis(),
    groupBy: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
  } as Record<string, ReturnType<typeof vi.fn>>;

  // Make all methods chainable and return `this`
  Object.keys(chainable).forEach((key) => {
    if (key !== 'limit' && key !== 'returning') {
      (chainable[key] as ReturnType<typeof vi.fn>).mockReturnValue(chainable);
    }
  });

  return {
    select: vi.fn().mockReturnValue(chainable),
    insert: vi.fn().mockReturnValue(chainable),
    update: vi.fn().mockReturnValue(chainable),
    delete: vi.fn().mockReturnValue(chainable),
    _chainable: chainable,
  };
}

// ---------------------------------------------------------------------------
// Mock EmbeddingService
// ---------------------------------------------------------------------------

export function makeMockEmbeddingService() {
  return {
    embed: vi.fn().mockResolvedValue([0.1, 0.2, 0.3, 0.4, 0.5]),
    embedBatch: vi.fn().mockResolvedValue([[0.1, 0.2, 0.3, 0.4, 0.5]]),
    onModuleInit: vi.fn().mockResolvedValue(undefined),
  };
}

// ---------------------------------------------------------------------------
// Mock StorageService
// ---------------------------------------------------------------------------

export function makeMockStorageService() {
  return {
    store: vi.fn().mockResolvedValue({ storageKey: 'test/path/document.txt', sizeBytes: 100 }),
    retrieve: vi.fn().mockResolvedValue(Buffer.from('This is test document content.')),
    delete: vi.fn().mockResolvedValue(undefined),
  };
}

// ---------------------------------------------------------------------------
// Mock IngestionPipeline
// ---------------------------------------------------------------------------

export function makeMockIngestionPipeline() {
  return {
    ingestDocument: vi.fn().mockResolvedValue(undefined),
  };
}

// ---------------------------------------------------------------------------
// Mock AuditService
// ---------------------------------------------------------------------------

export function makeMockAuditService() {
  return {
    log: vi.fn().mockResolvedValue(undefined),
    getLogs: vi.fn().mockResolvedValue({ data: [], total: 0 }),
  };
}

// ---------------------------------------------------------------------------
// Test app result
// ---------------------------------------------------------------------------

export interface TestAppResult {
  app: INestApplication;
  module: TestingModule;
  close: () => Promise<void>;
  mockLlm: ReturnType<typeof makeMockLlmGatewayService>;
  mockDb: ReturnType<typeof makeMockDb>;
  mockEmbedding: ReturnType<typeof makeMockEmbeddingService>;
  mockStorage: ReturnType<typeof makeMockStorageService>;
  mockIngestion: ReturnType<typeof makeMockIngestionPipeline>;
  mockAudit: ReturnType<typeof makeMockAuditService>;
}

// ---------------------------------------------------------------------------
// Main factory
// ---------------------------------------------------------------------------

/**
 * Create a NestJS test application from the provided module metadata.
 * The caller is responsible for providing the controllers and services they
 * want to test; this factory supplies the shared mocks.
 */
export async function createTestApp(
  moduleMetadata: Parameters<typeof Test.createTestingModule>[0],
  options: { defaultAuth?: TestAuthContext } = {},
): Promise<TestAppResult> {
  const mockLlm = makeMockLlmGatewayService();
  const mockDb = makeMockDb();
  const mockEmbedding = makeMockEmbeddingService();
  const mockStorage = makeMockStorageService();
  const mockIngestion = makeMockIngestionPipeline();
  const mockAudit = makeMockAuditService();
  const MockAuthGuard = makeAuthGuardMock(options.defaultAuth);

  const moduleRef = await Test.createTestingModule(moduleMetadata).compile();

  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('v1');

  await app.init();

  return {
    app,
    module: moduleRef,
    close: () => app.close(),
    mockLlm,
    mockDb,
    mockEmbedding,
    mockStorage,
    mockIngestion,
    mockAudit,
  };
}
