/**
 * Tests for RetrievalService (TASK-046) and new KnowledgeBaseService methods
 * reindexDocument + getDocumentChunks (TASK-048).
 *
 * All DB interactions and external API calls are mocked so tests run without
 * a live database or OpenAI key.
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
    {
      raw: vi.fn((_q: string) => ({ type: 'sql_raw', query: _q })),
    },
  ),
  asc: vi.fn((col: unknown) => ({ type: 'asc', col })),
}));

vi.mock('@zenagent/db', () => ({
  createDb: vi.fn(() => mockDb),
  knowledgeBases: {
    id: 'id',
    workspaceId: 'workspaceId',
    totalChunks: 'totalChunks',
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
    embedding: 'embedding',
    chunkIndex: 'chunkIndex',
    metadata: 'metadata',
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

// ─── Shared mock DB builder ───────────────────────────────────────────────────

function buildMockDb() {
  return {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    execute: vi.fn(),
  };
}

let mockDb = buildMockDb();

// ─── Chainable query helpers ──────────────────────────────────────────────────

function mockSelectReturning(rows: unknown[]) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  const methods = ['select', 'from', 'where', 'limit', 'orderBy', 'offset', 'innerJoin'];
  for (const m of methods) {
    chain[m] = vi.fn().mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => void) => Promise.resolve(rows).then(resolve),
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

// ─── Imports (after mocks) ────────────────────────────────────────────────────

import { NotFoundException } from '@nestjs/common';
import { RetrievalService } from './retrieval.service.js';
import { KnowledgeBaseService } from './knowledge-base.service.js';
import { StorageService } from './storage.service.js';
import { EmbeddingService } from './ingestion/embedder.js';
import { IngestionPipeline } from './ingestion/pipeline.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const WS_ID = 'ws-aaaa';
const OTHER_WS_ID = 'ws-bbbb';
const KB_ID = 'kb-0001';
const DOC_ID = 'doc-0001';
const CHUNK_ID_1 = 'chunk-0001';
const CHUNK_ID_2 = 'chunk-0002';
const NOW = new Date('2024-06-01T00:00:00Z');

// ─── Fixture builders ─────────────────────────────────────────────────────────

const makeDoc = (overrides: Record<string, unknown> = {}) => ({
  id: DOC_ID,
  knowledgeBaseId: KB_ID,
  fileName: 'guide.pdf',
  fileType: 'application/pdf',
  fileSize: 2048,
  storageKey: `${WS_ID}/${KB_ID}/guide.pdf`,
  status: 'indexed',
  chunkCount: 2,
  errorMessage: null,
  createdAt: NOW,
  ...overrides,
});

const makeChunk = (overrides: Record<string, unknown> = {}) => ({
  id: CHUNK_ID_1,
  documentId: DOC_ID,
  knowledgeBaseId: KB_ID,
  content: 'This is the first chunk of text.',
  embedding: new Array(1536).fill(0.1) as number[],
  chunkIndex: 0,
  metadata: { page: 1 },
  createdAt: NOW,
  ...overrides,
});

const makeRawRow = (overrides: Record<string, unknown> = {}) => ({
  id: CHUNK_ID_1,
  documentId: DOC_ID,
  content: 'This is the first chunk of text.',
  chunkIndex: 0,
  metadata: { page: 1 },
  score: 0.92,
  fileName: 'guide.pdf',
  ...overrides,
});

/** Stub embedding: returns a unit vector (all 0.1s, length 1536). */
const FAKE_EMBEDDING = new Array(1536).fill(0.1) as number[];

// ─── Service factories ────────────────────────────────────────────────────────

function buildRetrievalService(embeddingService?: Partial<EmbeddingService>) {
  const embedding = {
    embed: vi.fn().mockResolvedValue([FAKE_EMBEDDING]),
    getDimensions: vi.fn().mockReturnValue(1536),
    ...embeddingService,
  } as unknown as EmbeddingService;
  const service = new RetrievalService(embedding);
  return { service, embedding };
}

function buildKbService() {
  const storageService = new StorageService();
  const embeddingService = {
    embed: vi.fn().mockResolvedValue([FAKE_EMBEDDING]),
    getDimensions: vi.fn().mockReturnValue(1536),
  } as unknown as EmbeddingService;
  const ingestionPipeline = {
    ingestDocument: vi.fn().mockResolvedValue(undefined),
  } as unknown as IngestionPipeline;
  const service = new KnowledgeBaseService(storageService, ingestionPipeline);
  return { service, storageService, embeddingService, ingestionPipeline };
}

// =============================================================================
// RetrievalService tests
// =============================================================================

describe('RetrievalService', () => {
  let service: RetrievalService;
  let embeddingService: { embed: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = buildMockDb();
    ({ service, embedding: embeddingService } = buildRetrievalService());
  });

  // ─── search ────────────────────────────────────────────────────────────────

  describe('search', () => {
    it('returns relevant chunks sorted by descending score', async () => {
      // KB ownership check
      const kbRow = { id: KB_ID };
      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) {
          return mockSelectReturning([kbRow]);
        }
        return mockSelectReturning([]);
      });

      // Two rows with different scores — lower-scored one should come second
      const rows = [
        makeRawRow({ score: 0.92 }),
        makeRawRow({ id: CHUNK_ID_2, chunkIndex: 1, score: 0.85, content: 'Second chunk.' }),
      ];
      mockDb.execute = vi.fn().mockResolvedValue(rows);

      const results = await service.search({
        knowledgeBaseId: KB_ID,
        workspaceId: WS_ID,
        query: 'what is the guide about',
        topK: 5,
        minScore: 0.7,
      });

      expect(results).toHaveLength(2);
      expect(results[0].score).toBeGreaterThan(results[1].score);
      expect(results[0].score).toBeCloseTo(0.92);
      expect(results[0].documentName).toBe('guide.pdf');
      expect(results[0].chunkIndex).toBe(0);
    });

    it('respects topK limit', async () => {
      const kbRow = { id: KB_ID };
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([kbRow]));

      // Simulate DB returning only topK rows (pgvector LIMIT is applied server-side)
      const rows = [makeRawRow({ score: 0.95 })];
      mockDb.execute = vi.fn().mockResolvedValue(rows);

      const results = await service.search({
        knowledgeBaseId: KB_ID,
        workspaceId: WS_ID,
        query: 'test query',
        topK: 1,
      });

      // The SQL LIMIT is embedded in the raw query passed to execute()
      expect(results).toHaveLength(1);
    });

    it('filters out chunks below minScore', async () => {
      const kbRow = { id: KB_ID };
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([kbRow]));

      const rows = [
        makeRawRow({ score: 0.9 }),
        makeRawRow({ id: CHUNK_ID_2, score: 0.6 }), // below default minScore 0.7
      ];
      mockDb.execute = vi.fn().mockResolvedValue(rows);

      const results = await service.search({
        knowledgeBaseId: KB_ID,
        workspaceId: WS_ID,
        query: 'test',
        minScore: 0.7,
      });

      expect(results).toHaveLength(1);
      expect(results[0].score).toBeCloseTo(0.9);
    });

    it('returns empty array when all chunks are below minScore', async () => {
      const kbRow = { id: KB_ID };
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([kbRow]));

      const rows = [makeRawRow({ score: 0.5 }), makeRawRow({ score: 0.4 })];
      mockDb.execute = vi.fn().mockResolvedValue(rows);

      const results = await service.search({
        knowledgeBaseId: KB_ID,
        workspaceId: WS_ID,
        query: 'test',
        minScore: 0.8,
      });

      expect(results).toHaveLength(0);
    });

    it('returns empty array when KB has no chunks', async () => {
      const kbRow = { id: KB_ID };
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([kbRow]));
      mockDb.execute = vi.fn().mockResolvedValue([]);

      const results = await service.search({
        knowledgeBaseId: KB_ID,
        workspaceId: WS_ID,
        query: 'anything',
      });

      expect(results).toHaveLength(0);
    });

    it('search is scoped to the given KB (workspace isolation)', async () => {
      // Different workspace — KB select returns empty
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([]));

      await expect(
        service.search({
          knowledgeBaseId: KB_ID,
          workspaceId: OTHER_WS_ID,
          query: 'test',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when KB does not exist', async () => {
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([]));

      await expect(
        service.search({
          knowledgeBaseId: 'nonexistent-kb',
          workspaceId: WS_ID,
          query: 'test',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('calls embeddingService.embed with the query text', async () => {
      const kbRow = { id: KB_ID };
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([kbRow]));
      mockDb.execute = vi.fn().mockResolvedValue([]);

      const queryText = 'what is in the document';
      await service.search({
        knowledgeBaseId: KB_ID,
        workspaceId: WS_ID,
        query: queryText,
      });

      expect(embeddingService.embed).toHaveBeenCalledWith([queryText]);
    });

    it('returns empty array when embedding service returns empty vector', async () => {
      const kbRow = { id: KB_ID };
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([kbRow]));
      (embeddingService.embed as ReturnType<typeof vi.fn>).mockResolvedValue([[]]);

      const results = await service.search({
        knowledgeBaseId: KB_ID,
        workspaceId: WS_ID,
        query: 'test',
      });

      expect(results).toHaveLength(0);
    });

    it('includes metadata in results', async () => {
      const kbRow = { id: KB_ID };
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([kbRow]));
      const rows = [makeRawRow({ metadata: { page: 5, section: 'Introduction' }, score: 0.88 })];
      mockDb.execute = vi.fn().mockResolvedValue(rows);

      const results = await service.search({
        knowledgeBaseId: KB_ID,
        workspaceId: WS_ID,
        query: 'test',
      });

      expect(results[0].metadata).toEqual({ page: 5, section: 'Introduction' });
    });
  });

  // ─── buildContext ───────────────────────────────────────────────────────────

  describe('buildContext', () => {
    it('formats references correctly with page metadata', () => {
      const results = [
        {
          content: 'First chunk text here.',
          score: 0.95,
          documentId: DOC_ID,
          documentName: 'guide.pdf',
          chunkIndex: 2,
          metadata: { page: 3 },
        },
        {
          content: 'Second chunk text here.',
          score: 0.88,
          documentId: DOC_ID,
          documentName: 'faq.md',
          chunkIndex: 5,
          metadata: { section: 5 },
        },
      ];

      const context = service.buildContext(results);

      expect(context).toContain('[Source 1: guide.pdf, page 3]');
      expect(context).toContain('First chunk text here.');
      expect(context).toContain('[Source 2: faq.md, section 5]');
      expect(context).toContain('Second chunk text here.');
    });

    it('falls back to chunk index when no page or section metadata', () => {
      const results = [
        {
          content: 'Some content.',
          score: 0.9,
          documentId: DOC_ID,
          documentName: 'readme.txt',
          chunkIndex: 7,
          metadata: {},
        },
      ];

      const context = service.buildContext(results);

      expect(context).toContain('[Source 1: readme.txt, chunk 7]');
    });

    it('returns empty string for empty results', () => {
      const context = service.buildContext([]);
      expect(context).toBe('');
    });

    it('separates multiple sources with double newlines', () => {
      const results = [
        {
          content: 'Content A.',
          score: 0.9,
          documentId: DOC_ID,
          documentName: 'a.pdf',
          chunkIndex: 0,
          metadata: { page: 1 },
        },
        {
          content: 'Content B.',
          score: 0.8,
          documentId: DOC_ID,
          documentName: 'b.pdf',
          chunkIndex: 1,
          metadata: { page: 2 },
        },
      ];

      const context = service.buildContext(results);
      // Two sources separated by double newline
      expect(context.split('\n\n')).toHaveLength(2);
    });
  });
});

// =============================================================================
// KnowledgeBaseService — reindexDocument & getDocumentChunks
// =============================================================================

describe('KnowledgeBaseService — reindexDocument & getDocumentChunks', () => {
  let kbService: KnowledgeBaseService;
  let ingestionPipeline: { ingestDocument: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = buildMockDb();
    const built = buildKbService();
    kbService = built.service;
    ingestionPipeline = built.ingestionPipeline as unknown as {
      ingestDocument: ReturnType<typeof vi.fn>;
    };
  });

  // ─── reindexDocument ────────────────────────────────────────────────────────

  describe('reindexDocument', () => {
    it('deletes old chunks and returns document with status pending', async () => {
      const doc = makeDoc({ status: 'indexed', chunkCount: 5 });

      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) {
          // ownership join
          return mockSelectReturning([{ doc, kbId: KB_ID }]);
        }
        // chunk count query
        return mockSelectReturning([{ count: 5 }]);
      });

      const deleteChain = mockDeleteChain();
      mockDb.delete = vi.fn().mockReturnValue(deleteChain);

      const updatedDoc = makeDoc({ status: 'pending', chunkCount: 0 });
      const updateChain = mockUpdateReturning(updatedDoc);
      let updateCallCount = 0;
      mockDb.update = vi.fn().mockImplementation(() => {
        updateCallCount++;
        return updateChain;
      });

      const result = await kbService.reindexDocument(DOC_ID, WS_ID);

      expect(result.status).toBe('pending');
      expect(result.chunkCount).toBe(0);
      expect(mockDb.delete).toHaveBeenCalled();
    });

    it('resets document errorMessage to null', async () => {
      const doc = makeDoc({ status: 'failed', errorMessage: 'Parser error', chunkCount: 0 });

      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) {
          return mockSelectReturning([{ doc, kbId: KB_ID }]);
        }
        return mockSelectReturning([{ count: 0 }]);
      });

      const deleteChain = mockDeleteChain();
      mockDb.delete = vi.fn().mockReturnValue(deleteChain);

      const updatedDoc = makeDoc({ status: 'pending', chunkCount: 0, errorMessage: null });
      const updateChain = mockUpdateReturning(updatedDoc);
      mockDb.update = vi.fn().mockReturnValue(updateChain);

      const result = await kbService.reindexDocument(DOC_ID, WS_ID);

      expect(result.errorMessage).toBeNull();
      expect(result.status).toBe('pending');
    });

    it('fires background ingestion after reindex', async () => {
      const doc = makeDoc();

      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) {
          return mockSelectReturning([{ doc, kbId: KB_ID }]);
        }
        return mockSelectReturning([{ count: 3 }]);
      });

      const deleteChain = mockDeleteChain();
      mockDb.delete = vi.fn().mockReturnValue(deleteChain);

      const updatedDoc = makeDoc({ status: 'pending', chunkCount: 0 });
      const updateChain = mockUpdateReturning(updatedDoc);
      mockDb.update = vi.fn().mockReturnValue(updateChain);

      ingestionPipeline.ingestDocument.mockResolvedValue(undefined);

      await kbService.reindexDocument(DOC_ID, WS_ID);

      // Allow the fire-and-forget promise to settle
      await new Promise((r) => setTimeout(r, 0));

      expect(ingestionPipeline.ingestDocument).toHaveBeenCalledWith(DOC_ID, WS_ID);
    });

    it('throws NotFoundException when document not found in workspace', async () => {
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([]));

      await expect(kbService.reindexDocument('nonexistent', WS_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('rejects cross-workspace reindex attempt', async () => {
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([]));

      await expect(kbService.reindexDocument(DOC_ID, OTHER_WS_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─── getDocumentChunks ──────────────────────────────────────────────────────

  describe('getDocumentChunks', () => {
    it('returns paginated chunk results', async () => {
      const doc = makeDoc();
      const chunks = [makeChunk(), makeChunk({ id: CHUNK_ID_2, chunkIndex: 1 })];

      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) {
          // ownership check
          return mockSelectReturning([{ doc }]);
        }
        if (selectCallCount === 2) {
          // total count
          return mockSelectReturning([{ count: 2 }]);
        }
        // chunk rows
        return mockSelectReturning(chunks);
      });

      const result = await kbService.getDocumentChunks(DOC_ID, WS_ID, { page: 1, perPage: 20 });

      expect(result.data).toHaveLength(2);
      expect(result.total).toBe(2);
      expect(result.page).toBe(1);
      expect(result.perPage).toBe(20);
      expect(result.totalPages).toBe(1);
    });

    it('calculates totalPages correctly', async () => {
      const doc = makeDoc();

      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) {
          return mockSelectReturning([{ doc }]);
        }
        if (selectCallCount === 2) {
          return mockSelectReturning([{ count: 45 }]);
        }
        return mockSelectReturning([]);
      });

      const result = await kbService.getDocumentChunks(DOC_ID, WS_ID, { page: 1, perPage: 10 });

      expect(result.totalPages).toBe(5);
      expect(result.total).toBe(45);
    });

    it('defaults to page 1 and perPage 20', async () => {
      const doc = makeDoc();

      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) return mockSelectReturning([{ doc }]);
        if (selectCallCount === 2) return mockSelectReturning([{ count: 5 }]);
        return mockSelectReturning([makeChunk()]);
      });

      const result = await kbService.getDocumentChunks(DOC_ID, WS_ID);

      expect(result.page).toBe(1);
      expect(result.perPage).toBe(20);
    });

    it('returns empty data and total 0 for document with no chunks', async () => {
      const doc = makeDoc({ chunkCount: 0 });

      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) return mockSelectReturning([{ doc }]);
        if (selectCallCount === 2) return mockSelectReturning([{ count: 0 }]);
        return mockSelectReturning([]);
      });

      const result = await kbService.getDocumentChunks(DOC_ID, WS_ID);

      expect(result.data).toHaveLength(0);
      expect(result.total).toBe(0);
      expect(result.totalPages).toBe(0);
    });

    it('throws NotFoundException when document not found', async () => {
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([]));

      await expect(kbService.getDocumentChunks('nonexistent', WS_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('rejects cross-workspace access', async () => {
      mockDb.select = vi.fn().mockReturnValue(mockSelectReturning([]));

      await expect(
        kbService.getDocumentChunks(DOC_ID, OTHER_WS_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('includes metadata in chunk response', async () => {
      const doc = makeDoc();
      const chunkWithMeta = makeChunk({ metadata: { page: 7, heading: 'Summary' } });

      let selectCallCount = 0;
      mockDb.select = vi.fn().mockImplementation(() => {
        selectCallCount++;
        if (selectCallCount === 1) return mockSelectReturning([{ doc }]);
        if (selectCallCount === 2) return mockSelectReturning([{ count: 1 }]);
        return mockSelectReturning([chunkWithMeta]);
      });

      const result = await kbService.getDocumentChunks(DOC_ID, WS_ID);

      expect(result.data[0].metadata).toEqual({ page: 7, heading: 'Summary' });
    });
  });
});
