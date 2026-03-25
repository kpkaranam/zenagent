/**
 * Unit tests for KnowledgeBaseService and StorageService.
 *
 * All DB interactions and filesystem calls are mocked so tests run without
 * a live database or real filesystem.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Module mocks (must precede all imports) ──────────────────────────────────

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_col: unknown, _val: unknown) => ({ type: 'eq', _col, _val })),
  and: vi.fn((...args: unknown[]) => ({ type: 'and', args })),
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
  createDb: vi.fn(() => mockDb),
  knowledgeBases: {
    id: 'id',
    agentId: 'agentId',
    workspaceId: 'workspaceId',
    name: 'name',
    embeddingModel: 'embeddingModel',
    embeddingDimensions: 'embeddingDimensions',
    chunkSize: 'chunkSize',
    chunkOverlap: 'chunkOverlap',
    totalDocuments: 'totalDocuments',
    totalChunks: 'totalChunks',
    totalSizeBytes: 'totalSizeBytes',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
  },
  documents: {
    id: 'id',
    knowledgeBaseId: 'knowledgeBaseId',
    fileName: 'fileName',
    fileType: 'fileType',
    fileSize: 'fileSize',
    storageKey: 'storageKey',
    status: 'status',
    chunkCount: 'chunkCount',
    errorMessage: 'errorMessage',
    createdAt: 'createdAt',
  },
  documentChunks: {
    id: 'id',
    documentId: 'documentId',
    knowledgeBaseId: 'knowledgeBaseId',
    content: 'content',
    chunkIndex: 'chunkIndex',
    createdAt: 'createdAt',
  },
}));

vi.mock('fs', () => ({
  promises: {
    mkdir: vi.fn().mockResolvedValue(undefined),
    writeFile: vi.fn().mockResolvedValue(undefined),
    readFile: vi.fn().mockResolvedValue(Buffer.from('file-content')),
    unlink: vi.fn().mockResolvedValue(undefined),
  },
}));

// Mock IngestionPipeline so it doesn't try to instantiate DB/storage at import time
vi.mock('./ingestion/pipeline.js', () => ({
  IngestionPipeline: class {
    ingestDocument = vi.fn().mockResolvedValue(undefined);
  },
}));

// ─── Shared mock DB builder ───────────────────────────────────────────────────

const createMockQueryChain = (returnValue: unknown) => {
  const chain: Record<string, unknown> = {};
  const methods = ['select', 'insert', 'update', 'delete', 'from', 'where', 'limit',
    'offset', 'orderBy', 'returning', 'values', 'set', 'innerJoin'];
  for (const m of methods) {
    chain[m] = vi.fn(() => chain);
  }
  // Terminal: returning an array
  (chain['returning'] as ReturnType<typeof vi.fn>).mockResolvedValue(
    Array.isArray(returnValue) ? returnValue : [returnValue],
  );
  // Default query result
  for (const m of ['from', 'where', 'limit', 'orderBy']) {
    (chain[m] as ReturnType<typeof vi.fn>).mockReturnValue(chain);
  }
  return chain;
};

/** Build a fresh mock DB object for each test. */
function buildMockDb() {
  return {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
}

let mockDb = buildMockDb();

// ─── Imports (after mocks) ───────────────────────────────────────────────────

import { NotFoundException, BadRequestException } from '@nestjs/common';
import { KnowledgeBaseService } from './knowledge-base.service.js';
import { StorageService, MAX_FILE_SIZE_BYTES } from './storage.service.js';
import { IngestionPipeline } from './ingestion/pipeline.js';
import * as fs from 'fs';

// ─── Test constants ───────────────────────────────────────────────────────────

const WS_ID = 'ws-aaaa';
const OTHER_WS_ID = 'ws-bbbb';
const AGENT_ID = 'agent-0001';
const KB_ID = 'kb-0001';
const DOC_ID = 'doc-0001';

const NOW = new Date('2024-01-01T00:00:00Z');

const makeKb = (overrides: Record<string, unknown> = {}) => ({
  id: KB_ID,
  agentId: AGENT_ID,
  workspaceId: WS_ID,
  name: 'Test KB',
  embeddingModel: 'text-embedding-3-small',
  embeddingDimensions: 1536,
  chunkSize: 1000,
  chunkOverlap: 200,
  totalDocuments: 0,
  totalChunks: 0,
  totalSizeBytes: 0,
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

const makeDoc = (overrides: Record<string, unknown> = {}) => ({
  id: DOC_ID,
  knowledgeBaseId: KB_ID,
  fileName: 'test.pdf',
  fileType: 'application/pdf',
  fileSize: 1024,
  storageKey: `${WS_ID}/${KB_ID}/test.pdf`,
  status: 'pending',
  chunkCount: 0,
  errorMessage: null,
  createdAt: NOW,
  ...overrides,
});

// ─── Helper to wire the service with a fresh mock DB ────────────────────────

function buildService() {
  const storageService = new StorageService();
  // Provide a no-op IngestionPipeline mock so uploadDocument/reindexDocument
  // tests don't trigger real ingestion or fail due to missing dependencies.
  const ingestionPipeline = {
    ingestDocument: vi.fn().mockResolvedValue(undefined),
  } as unknown as IngestionPipeline;
  const service = new KnowledgeBaseService(storageService, ingestionPipeline);
  return { service, storageService, ingestionPipeline };
}

/**
 * Set up a chainable mock DB query that ends with a resolved array.
 * Works for both `.limit(1)` (returns first element as single-item array)
 * and terminal `.orderBy(...)` / `.from(...)` calls.
 */
function mockSelectReturning(rows: unknown[]) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  const methods = ['select', 'from', 'where', 'limit', 'orderBy', 'offset', 'innerJoin'];
  for (const m of methods) {
    chain[m] = vi.fn().mockReturnValue(chain);
  }
  // Make the chain itself thenable
  (chain as unknown as Promise<unknown[]>)[Symbol.iterator as unknown as string] = undefined;
  // The last awaited call resolves to `rows`
  // We need to make the chain awaitable:
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => void) => Promise.resolve(rows).then(resolve),
    configurable: true,
  });
  return chain;
}

function mockInsertReturning(row: unknown) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  const methods = ['insert', 'values', 'returning'];
  for (const m of methods) {
    chain[m] = vi.fn().mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => void) => Promise.resolve([row]).then(resolve),
    configurable: true,
  });
  return chain;
}

function mockUpdateReturning(row: unknown) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  const methods = ['update', 'set', 'where', 'returning'];
  for (const m of methods) {
    chain[m] = vi.fn().mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => void) => Promise.resolve([row]).then(resolve),
    configurable: true,
  });
  return chain;
}

function mockDeleteChain() {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  const methods = ['delete', 'where'];
  for (const m of methods) {
    chain[m] = vi.fn().mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => void) => Promise.resolve(undefined).then(resolve),
    configurable: true,
  });
  return chain;
}

// ─── StorageService tests ────────────────────────────────────────────────────

describe('StorageService', () => {
  let storage: StorageService;

  beforeEach(() => {
    vi.clearAllMocks();
    storage = new StorageService();
  });

  it('generateKey returns workspaceId/kbId/sanitisedFileName', () => {
    const key = storage.generateKey('ws-1', 'kb-1', 'my file (1).pdf');
    expect(key).toBe('ws-1/kb-1/my_file__1_.pdf');
  });

  it('store writes file to disk and returns absolute path', async () => {
    const buf = Buffer.from('hello');
    const result = await storage.store('ws-1/kb-1/file.pdf', buf, 'application/pdf');
    expect(fs.promises.mkdir).toHaveBeenCalled();
    expect(fs.promises.writeFile).toHaveBeenCalled();
    expect(result).toContain('file.pdf');
  });

  it('retrieve reads file from disk', async () => {
    const result = await storage.retrieve('ws-1/kb-1/file.pdf');
    expect(fs.promises.readFile).toHaveBeenCalled();
    expect(Buffer.isBuffer(result)).toBe(true);
  });

  it('delete removes file from disk', async () => {
    await storage.delete('ws-1/kb-1/file.pdf');
    expect(fs.promises.unlink).toHaveBeenCalled();
  });

  it('delete does not throw when file does not exist (ENOENT)', async () => {
    const enoent = Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    vi.mocked(fs.promises.unlink).mockRejectedValueOnce(enoent);
    await expect(storage.delete('nonexistent')).resolves.toBeUndefined();
  });

  it('delete rethrows non-ENOENT errors', async () => {
    const err = Object.assign(new Error('permission denied'), { code: 'EACCES' });
    vi.mocked(fs.promises.unlink).mockRejectedValueOnce(err);
    await expect(storage.delete('locked-file')).rejects.toThrow('permission denied');
  });
});

// ─── KnowledgeBaseService tests ──────────────────────────────────────────────

describe('KnowledgeBaseService', () => {
  let service: KnowledgeBaseService;
  let storageService: StorageService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = buildMockDb();
    ({ service, storageService } = buildService());
  });

  // ─── createKnowledgeBase ────────────────────────────────────────────────

  describe('createKnowledgeBase', () => {
    it('creates a KB with default embedding model, chunkSize, and chunkOverlap', async () => {
      const kb = makeKb();
      const insertChain = mockInsertReturning(kb);
      mockDb.insert = vi.fn().mockReturnValue(insertChain);

      const result = await service.createKnowledgeBase(AGENT_ID, WS_ID, { name: 'Test KB' });

      expect(result.name).toBe('Test KB');
      expect(result.embeddingModel).toBe('text-embedding-3-small');
      expect(result.chunkSize).toBe(1000);
      expect(result.chunkOverlap).toBe(200);
    });

    it('creates a KB with custom settings', async () => {
      const kb = makeKb({ chunkSize: 500, chunkOverlap: 50, embeddingModel: 'custom-model' });
      const insertChain = mockInsertReturning(kb);
      mockDb.insert = vi.fn().mockReturnValue(insertChain);

      const result = await service.createKnowledgeBase(AGENT_ID, WS_ID, {
        name: 'Custom KB',
        embeddingModel: 'custom-model',
        chunkSize: 500,
        chunkOverlap: 50,
      });

      expect(result.embeddingModel).toBe('custom-model');
      expect(result.chunkSize).toBe(500);
      expect(result.chunkOverlap).toBe(50);
    });

    it('sets createdAt and updatedAt as ISO strings', async () => {
      const kb = makeKb();
      const insertChain = mockInsertReturning(kb);
      mockDb.insert = vi.fn().mockReturnValue(insertChain);

      const result = await service.createKnowledgeBase(AGENT_ID, WS_ID, { name: 'Test KB' });
      expect(result.createdAt).toBe(NOW.toISOString());
      expect(result.updatedAt).toBe(NOW.toISOString());
    });
  });

  // ─── getKnowledgeBase ───────────────────────────────────────────────────

  describe('getKnowledgeBase', () => {
    it('returns KB for correct workspace', async () => {
      const kb = makeKb();
      const selectChain = mockSelectReturning([kb]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      const result = await service.getKnowledgeBase(KB_ID, WS_ID);
      expect(result.id).toBe(KB_ID);
    });

    it('throws NotFoundException when KB not found', async () => {
      const selectChain = mockSelectReturning([]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(service.getKnowledgeBase('nonexistent', WS_ID)).rejects.toThrow(NotFoundException);
    });
  });

  // ─── listKnowledgeBases ────────────────────────────────────────────────

  describe('listKnowledgeBases', () => {
    it('lists all KBs for the workspace', async () => {
      const kbs = [makeKb(), makeKb({ id: 'kb-0002', name: 'KB Two' })];
      const selectChain = mockSelectReturning(kbs);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      const result = await service.listKnowledgeBases(WS_ID);
      expect(result).toHaveLength(2);
    });

    it('filters by agentId when provided', async () => {
      const kbs = [makeKb()];
      const selectChain = mockSelectReturning(kbs);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      const result = await service.listKnowledgeBases(WS_ID, { agentId: AGENT_ID });
      expect(result).toHaveLength(1);
      expect(result[0].agentId).toBe(AGENT_ID);
    });

    it('returns empty array when no KBs found', async () => {
      const selectChain = mockSelectReturning([]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      const result = await service.listKnowledgeBases(WS_ID);
      expect(result).toEqual([]);
    });
  });

  // ─── updateKnowledgeBase ────────────────────────────────────────────────

  describe('updateKnowledgeBase', () => {
    it('updates KB name and chunk settings', async () => {
      const existing = makeKb();
      const updated = makeKb({ name: 'Updated Name', chunkSize: 800 });

      // First select (existence check) returns existing
      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        return mockSelectReturning(selectCallCount === 1 ? [existing] : [updated]);
      });

      const updateChain = mockUpdateReturning(updated);
      mockDb.update = vi.fn().mockReturnValue(updateChain);

      const result = await service.updateKnowledgeBase(KB_ID, WS_ID, {
        name: 'Updated Name',
        chunkSize: 800,
      });

      expect(result.name).toBe('Updated Name');
      expect(result.chunkSize).toBe(800);
    });

    it('throws NotFoundException when KB not found', async () => {
      const selectChain = mockSelectReturning([]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(
        service.updateKnowledgeBase('nonexistent', WS_ID, { name: 'New' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── deleteKnowledgeBase ────────────────────────────────────────────────

  describe('deleteKnowledgeBase', () => {
    it('deletes KB and cascades to documents', async () => {
      const docs = [makeDoc(), makeDoc({ id: 'doc-0002' })];
      let selectCallCount = 0;

      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) {
          // existence check
          return mockSelectReturning([{ id: KB_ID }]);
        }
        // fetch documents
        return mockSelectReturning(docs);
      });

      const deleteChain = mockDeleteChain();
      mockDb.delete = vi.fn().mockReturnValue(deleteChain);

      vi.spyOn(storageService, 'delete').mockResolvedValue(undefined);

      await service.deleteKnowledgeBase(KB_ID, WS_ID);

      // Should have called storage.delete for each document
      expect(storageService.delete).toHaveBeenCalledTimes(2);
      expect(mockDb.delete).toHaveBeenCalled();
    });

    it('throws NotFoundException when KB not found', async () => {
      const selectChain = mockSelectReturning([]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(service.deleteKnowledgeBase('nonexistent', WS_ID)).rejects.toThrow(NotFoundException);
    });

    it('does not allow cross-workspace deletion', async () => {
      // For other workspace the select returns empty (workspace mismatch)
      const selectChain = mockSelectReturning([]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(service.deleteKnowledgeBase(KB_ID, OTHER_WS_ID)).rejects.toThrow(NotFoundException);
    });
  });

  // ─── uploadDocument ─────────────────────────────────────────────────────

  describe('uploadDocument', () => {
    const validFile = {
      buffer: Buffer.from('PDF content'),
      originalName: 'document.pdf',
      mimeType: 'application/pdf',
      size: 1024,
    };

    beforeEach(() => {
      vi.spyOn(storageService, 'generateKey').mockReturnValue(`${WS_ID}/${KB_ID}/document.pdf`);
      vi.spyOn(storageService, 'store').mockResolvedValue('/uploads/path/document.pdf');
    });

    it('creates a document record with status "pending"', async () => {
      const doc = makeDoc({ status: 'pending' });

      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        return mockSelectReturning(selectCallCount === 1 ? [{ id: KB_ID }] : []);
      });

      const insertChain = mockInsertReturning(doc);
      mockDb.insert = vi.fn().mockReturnValue(insertChain);

      const updateChain = mockUpdateReturning(makeKb());
      mockDb.update = vi.fn().mockReturnValue(updateChain);

      const result = await service.uploadDocument(KB_ID, WS_ID, validFile);
      expect(result.status).toBe('pending');
      expect(result.fileName).toBe('test.pdf'); // from makeDoc default
    });

    it('rejects files with disallowed extension (.exe)', async () => {
      const exeFile = { ...validFile, originalName: 'malware.exe', mimeType: 'application/octet-stream' };

      const selectChain = mockSelectReturning([{ id: KB_ID }]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(service.uploadDocument(KB_ID, WS_ID, exeFile)).rejects.toThrow(BadRequestException);
    });

    it('rejects files exceeding 50 MB', async () => {
      const bigFile = { ...validFile, size: MAX_FILE_SIZE_BYTES + 1 };

      const selectChain = mockSelectReturning([{ id: KB_ID }]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(service.uploadDocument(KB_ID, WS_ID, bigFile)).rejects.toThrow(BadRequestException);
    });

    it('accepts all allowed extensions (txt, md, docx, csv, json)', async () => {
      const extensions = ['.txt', '.md', '.docx', '.csv', '.json'];
      const mimeTypes: Record<string, string> = {
        '.txt': 'text/plain',
        '.md': 'text/markdown',
        '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.csv': 'text/csv',
        '.json': 'application/json',
      };

      for (const ext of extensions) {
        vi.clearAllMocks();

        vi.spyOn(storageService, 'generateKey').mockReturnValue(`${WS_ID}/${KB_ID}/file${ext}`);
        vi.spyOn(storageService, 'store').mockResolvedValue('/uploads/file');

        const doc = makeDoc({ fileName: `file${ext}`, fileType: mimeTypes[ext] });

        let selectCallCount = 0;
        mockDb.select = vi.fn().mockImplementation(() => {
          selectCallCount++;
          return mockSelectReturning(selectCallCount === 1 ? [{ id: KB_ID }] : []);
        });

        const insertChain = mockInsertReturning(doc);
        mockDb.insert = vi.fn().mockReturnValue(insertChain);

        const updateChain = mockUpdateReturning(makeKb());
        mockDb.update = vi.fn().mockReturnValue(updateChain);

        const file = { buffer: Buffer.from('content'), originalName: `file${ext}`, mimeType: mimeTypes[ext]!, size: 100 };
        await expect(service.uploadDocument(KB_ID, WS_ID, file)).resolves.toBeDefined();
      }
    });

    it('throws NotFoundException when KB does not exist', async () => {
      const selectChain = mockSelectReturning([]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(service.uploadDocument('nonexistent', WS_ID, validFile)).rejects.toThrow(NotFoundException);
    });
  });

  // ─── listDocuments ──────────────────────────────────────────────────────

  describe('listDocuments', () => {
    it('returns documents for the KB', async () => {
      const docs = [makeDoc(), makeDoc({ id: 'doc-0002', fileName: 'other.txt' })];

      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) {
          return mockSelectReturning([{ id: KB_ID }]);
        }
        return mockSelectReturning(docs);
      });

      const result = await service.listDocuments(KB_ID, WS_ID);
      expect(result).toHaveLength(2);
    });

    it('throws NotFoundException for unknown KB', async () => {
      const selectChain = mockSelectReturning([]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(service.listDocuments('nonexistent', WS_ID)).rejects.toThrow(NotFoundException);
    });
  });

  // ─── deleteDocument ─────────────────────────────────────────────────────

  describe('deleteDocument', () => {
    it('deletes document and removes chunks and stored file', async () => {
      const doc = makeDoc({ chunkCount: 5 });

      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) {
          // Document + KB join — returns { doc } shape
          return mockSelectReturning([{ doc }]);
        }
        // Chunk count query
        return mockSelectReturning([{ count: 5 }]);
      });

      const deleteChain = mockDeleteChain();
      mockDb.delete = vi.fn().mockReturnValue(deleteChain);

      const updateChain = mockUpdateReturning(makeKb());
      mockDb.update = vi.fn().mockReturnValue(updateChain);

      vi.spyOn(storageService, 'delete').mockResolvedValue(undefined);

      await service.deleteDocument(DOC_ID, WS_ID);

      expect(storageService.delete).toHaveBeenCalledWith(doc.storageKey);
      expect(mockDb.delete).toHaveBeenCalled();
      expect(mockDb.update).toHaveBeenCalled();
    });

    it('throws NotFoundException when document not found', async () => {
      const selectChain = mockSelectReturning([]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(service.deleteDocument('nonexistent', WS_ID)).rejects.toThrow(NotFoundException);
    });
  });

  // ─── Workspace isolation ────────────────────────────────────────────────

  describe('workspace isolation', () => {
    it('getKnowledgeBase rejects access from a different workspace', async () => {
      // When workspace doesn't match, DB returns empty (scoped by workspace)
      const selectChain = mockSelectReturning([]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(service.getKnowledgeBase(KB_ID, OTHER_WS_ID)).rejects.toThrow(NotFoundException);
    });

    it('updateKnowledgeBase rejects access from a different workspace', async () => {
      const selectChain = mockSelectReturning([]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(
        service.updateKnowledgeBase(KB_ID, OTHER_WS_ID, { name: 'Hack' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('deleteDocument rejects when KB belongs to a different workspace', async () => {
      // Join with wrong workspace returns empty
      const selectChain = mockSelectReturning([]);
      mockDb.select = vi.fn().mockReturnValue(selectChain);

      await expect(service.deleteDocument(DOC_ID, OTHER_WS_ID)).rejects.toThrow(NotFoundException);
    });
  });
});
