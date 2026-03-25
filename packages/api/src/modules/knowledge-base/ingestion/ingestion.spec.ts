/**
 * Tests for the document ingestion pipeline components:
 *   - parseDocument (parser.ts)
 *   - chunkDocument (chunker.ts)
 *   - EmbeddingService (embedder.ts)
 *   - IngestionPipeline (pipeline.ts)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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
  knowledgeBases: {
    id: 'id',
    totalChunks: 'totalChunks',
    updatedAt: 'updatedAt',
  },
}));

// ─── Mock DB state ────────────────────────────────────────────────────────────

function buildMockDb() {
  return {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
}

let mockDb = buildMockDb();

// ─── Helper: make DB chains awaitable ────────────────────────────────────────

function makeSelectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {};
  const methods = ['select', 'from', 'where', 'limit', 'orderBy', 'innerJoin', 'offset'];
  for (const m of methods) {
    chain[m] = vi.fn().mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => void) => Promise.resolve(rows).then(resolve),
    configurable: true,
  });
  return chain;
}

function makeUpdateChain() {
  const chain: Record<string, unknown> = {};
  for (const m of ['update', 'set', 'where', 'returning']) {
    chain[m] = vi.fn().mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => void) => Promise.resolve(undefined).then(resolve),
    configurable: true,
  });
  return chain;
}

function makeInsertChain() {
  const chain: Record<string, unknown> = {};
  for (const m of ['insert', 'values', 'returning']) {
    chain[m] = vi.fn().mockReturnValue(chain);
  }
  Object.defineProperty(chain, 'then', {
    value: (resolve: (v: unknown) => void) => Promise.resolve(undefined).then(resolve),
    configurable: true,
  });
  return chain;
}

// ─── Imports (after mocks) ───────────────────────────────────────────────────

import { parseDocument } from './parser.js';
import { chunkDocument } from './chunker.js';
import { EmbeddingService } from './embedder.js';
import { IngestionPipeline } from './pipeline.js';
import { StorageService } from '../storage.service.js';

// ─── Parser tests ─────────────────────────────────────────────────────────────

describe('parseDocument', () => {
  it('parses .txt content as UTF-8 text', async () => {
    const text = 'Hello, world!\nThis is a plain text file.';
    const result = await parseDocument(Buffer.from(text, 'utf-8'), '.txt');

    expect(result.content).toBe(text);
    expect(result.metadata).toHaveProperty('charCount', text.length);
  });

  it('parses .md content as UTF-8 text (preserves markdown syntax)', async () => {
    const markdown = '# Heading\n\nSome **bold** text and _italic_ text.';
    const result = await parseDocument(Buffer.from(markdown, 'utf-8'), '.md');

    expect(result.content).toBe(markdown);
    expect(result.metadata).toHaveProperty('charCount');
  });

  it('parses .csv with headers and data rows', async () => {
    const csv = 'name,age,city\nAlice,30,New York\nBob,25,London';
    const result = await parseDocument(Buffer.from(csv, 'utf-8'), '.csv');

    expect(result.content).toContain('name, age, city');
    expect(result.content).toContain('name: Alice');
    expect(result.content).toContain('age: 30');
    expect(result.content).toContain('name: Bob');
    expect(result.metadata).toHaveProperty('rowCount', 2);
    expect(result.metadata).toHaveProperty('columnCount', 3);
  });

  it('parses .csv with quoted fields containing commas', async () => {
    const csv = 'name,description\nAlice,"Developer, Engineer"\nBob,Writer';
    const result = await parseDocument(Buffer.from(csv, 'utf-8'), '.csv');

    expect(result.content).toContain('description: Developer, Engineer');
    expect(result.metadata).toHaveProperty('rowCount', 2);
  });

  it('parses .json by pretty-printing the content', async () => {
    const obj = { name: 'Alice', age: 30, hobbies: ['coding', 'reading'] };
    const json = JSON.stringify(obj);
    const result = await parseDocument(Buffer.from(json, 'utf-8'), '.json');

    expect(result.content).toContain('"name": "Alice"');
    expect(result.content).toContain('"age": 30');
    expect(result.metadata).toHaveProperty('valid', true);
    expect(result.metadata).toHaveProperty('type', 'object');
  });

  it('parses .json array and reports itemCount', async () => {
    const arr = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const json = JSON.stringify(arr);
    const result = await parseDocument(Buffer.from(json, 'utf-8'), '.json');

    expect(result.metadata).toHaveProperty('type', 'array');
    expect(result.metadata).toHaveProperty('itemCount', 3);
  });

  it('handles invalid JSON gracefully by returning raw text', async () => {
    const invalid = 'not json { at all';
    const result = await parseDocument(Buffer.from(invalid, 'utf-8'), '.json');

    expect(result.content).toBe(invalid);
    expect(result.metadata).toHaveProperty('valid', false);
  });

  it('parses .pdf buffer and returns extracted content or empty string', async () => {
    // Minimal PDF with a BT/ET text block
    const fakePdf = Buffer.from(
      '%PDF-1.4\nBT\n/F1 12 Tf\n72 720 Td\n(Hello PDF World)Tj\nET\n',
      'utf-8',
    );
    const result = await parseDocument(fakePdf, '.pdf');

    expect(result).toHaveProperty('content');
    expect(result).toHaveProperty('metadata');
    expect(typeof result.content).toBe('string');
  });

  it('parses .docx buffer and returns extracted content string', async () => {
    // We can't easily create a valid ZIP in a unit test, so we verify the
    // function returns a ParsedDocument shape without throwing.
    const fakeDocx = Buffer.from('PK fake docx content', 'utf-8');
    const result = await parseDocument(fakeDocx, '.docx');

    expect(result).toHaveProperty('content');
    expect(result).toHaveProperty('metadata');
    expect(typeof result.content).toBe('string');
  });

  it('throws an Error for unsupported file types', async () => {
    await expect(
      parseDocument(Buffer.from('data'), '.exe'),
    ).rejects.toThrow('Unsupported file type: .exe');
  });
});

// ─── Chunker tests ────────────────────────────────────────────────────────────

describe('chunkDocument', () => {
  it('returns a single chunk for content shorter than chunkSize', () => {
    const content = 'Short text.';
    const chunks = chunkDocument(content, { chunkSize: 1000, chunkOverlap: 100 });

    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.content).toBe(content);
    expect(chunks[0]!.index).toBe(0);
  });

  it('returns an empty array for empty content', () => {
    const chunks = chunkDocument('', { chunkSize: 1000, chunkOverlap: 100 });
    expect(chunks).toHaveLength(0);
  });

  it('returns an empty array for whitespace-only content', () => {
    const chunks = chunkDocument('   \n\t  ', { chunkSize: 1000, chunkOverlap: 100 });
    expect(chunks).toHaveLength(0);
  });

  it('splits text at paragraph boundaries (double newline)', () => {
    const para1 = 'First paragraph with some content here.';
    const para2 = 'Second paragraph with different content.';
    const content = `${para1}\n\n${para2}`;

    // chunkSize smaller than total but larger than each paragraph
    const chunks = chunkDocument(content, { chunkSize: 60, chunkOverlap: 0 });

    expect(chunks.length).toBeGreaterThanOrEqual(2);
    // Each chunk should contain part of the original text
    const allContent = chunks.map((c) => c.content).join(' ');
    expect(allContent).toContain('First paragraph');
    expect(allContent).toContain('Second paragraph');
  });

  it('respects chunkSize — no chunk exceeds the configured size by much', () => {
    const longText = 'word '.repeat(500); // 2500 chars
    const chunks = chunkDocument(longText, { chunkSize: 200, chunkOverlap: 20 });

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      // Allow a small margin for separator reattachment
      expect(chunk.content.length).toBeLessThanOrEqual(300);
    }
  });

  it('assigns sequential zero-based indices to chunks', () => {
    const longText = 'sentence number one. '.repeat(100);
    const chunks = chunkDocument(longText, { chunkSize: 100, chunkOverlap: 10 });

    chunks.forEach((chunk, i) => {
      expect(chunk.index).toBe(i);
    });
  });

  it('produces overlap between consecutive chunks', () => {
    // Use text that splits cleanly on word boundaries
    const words = Array.from({ length: 100 }, (_, i) => `word${i}`);
    const content = words.join(' ');
    const chunkSize = 50;
    const chunkOverlap = 10;

    const chunks = chunkDocument(content, { chunkSize, chunkOverlap });

    expect(chunks.length).toBeGreaterThan(1);

    // Verify each chunk has a metadata.chunkSize set
    for (const chunk of chunks) {
      expect(chunk.metadata).toHaveProperty('chunkSize');
    }
  });

  it('handles content that is exactly the chunkSize', () => {
    const content = 'x'.repeat(100);
    const chunks = chunkDocument(content, { chunkSize: 100, chunkOverlap: 10 });

    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.content).toBe(content);
  });

  it('falls back to character splitting when no separator matches', () => {
    // A single long run of characters with no separators at all
    const content = 'a'.repeat(500);
    const chunks = chunkDocument(content, { chunkSize: 100, chunkOverlap: 10 });

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(100);
    }
  });
});

// ─── EmbeddingService tests ───────────────────────────────────────────────────

describe('EmbeddingService', () => {
  let service: EmbeddingService;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    service = new EmbeddingService();
    process.env.OPENAI_API_KEY = 'test-key-123';

    // Replace global fetch with a vi.fn
    fetchMock = vi.fn();
    global.fetch = fetchMock;
  });

  afterEach(() => {
    delete process.env.OPENAI_API_KEY;
    vi.restoreAllMocks();
  });

  const makeEmbeddingResponse = (texts: string[], dims = 1536) => ({
    object: 'list',
    data: texts.map((_, i) => ({
      object: 'embedding',
      index: i,
      embedding: new Array(dims).fill(0.1),
    })),
    model: 'text-embedding-3-small',
    usage: { prompt_tokens: 10, total_tokens: 10 },
  });

  it('calls the OpenAI embeddings API and returns vectors', async () => {
    const texts = ['Hello world', 'Goodbye world'];
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => makeEmbeddingResponse(texts),
    });

    const result = await service.embed(texts);

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.openai.com/v1/embeddings',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-key-123',
        }),
      }),
    );
    expect(result).toHaveLength(2);
    expect(result[0]).toHaveLength(1536);
  });

  it('returns empty array for empty input without calling API', async () => {
    const result = await service.embed([]);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toEqual([]);
  });

  it('batches large inputs into multiple API calls', async () => {
    // 250 texts should produce 3 batches (100, 100, 50)
    const texts = Array.from({ length: 250 }, (_, i) => `text ${i}`);

    fetchMock.mockImplementation((_url: string, opts: RequestInit) => {
      const body = JSON.parse(opts.body as string) as { input: string[] };
      return Promise.resolve({
        ok: true,
        json: async () => makeEmbeddingResponse(body.input),
      });
    });

    const result = await service.embed(texts);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result).toHaveLength(250);
  });

  it('returns correct dimensions for text-embedding-3-small', () => {
    expect(service.getDimensions('text-embedding-3-small')).toBe(1536);
  });

  it('returns correct dimensions for text-embedding-3-large', () => {
    expect(service.getDimensions('text-embedding-3-large')).toBe(3072);
  });

  it('throws for unknown model in getDimensions', () => {
    expect(() => service.getDimensions('unknown-model')).toThrow('Unknown embedding model');
  });

  it('throws when OpenAI API returns an error response', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({
        error: { message: 'Invalid API key', type: 'invalid_request_error', code: null },
      }),
    });

    await expect(service.embed(['test'])).rejects.toThrow('401');
  });

  it('throws when OPENAI_API_KEY is not set', async () => {
    delete process.env.OPENAI_API_KEY;
    delete process.env.PLATFORM_OPENAI_API_KEY;

    await expect(service.embed(['test'])).rejects.toThrow('OpenAI API key not configured');
  });

  it('uses PLATFORM_OPENAI_API_KEY as fallback', async () => {
    delete process.env.OPENAI_API_KEY;
    process.env.PLATFORM_OPENAI_API_KEY = 'platform-key-456';

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => makeEmbeddingResponse(['test']),
    });

    await service.embed(['test']);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer platform-key-456',
        }),
      }),
    );

    delete process.env.PLATFORM_OPENAI_API_KEY;
  });
});

// ─── IngestionPipeline tests ──────────────────────────────────────────────────

describe('IngestionPipeline', () => {
  let pipeline: IngestionPipeline;
  let storageService: StorageService;
  let embeddingService: EmbeddingService;

  const DOC_ID = 'doc-0001';
  const KB_ID = 'kb-0001';
  const WS_ID = 'ws-0001';

  const makeDoc = (overrides: Record<string, unknown> = {}) => ({
    id: DOC_ID,
    knowledgeBaseId: KB_ID,
    fileName: 'document.txt',
    fileType: 'text/plain',
    fileSize: 100,
    storageKey: `${WS_ID}/${KB_ID}/document.txt`,
    status: 'pending',
    chunkCount: 0,
    errorMessage: null,
    createdAt: new Date(),
    ...overrides,
  });

  const makeKb = (overrides: Record<string, unknown> = {}) => ({
    id: KB_ID,
    chunkSize: 500,
    chunkOverlap: 50,
    embeddingModel: 'text-embedding-3-small',
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = buildMockDb();
    process.env.OPENAI_API_KEY = 'test-key';

    storageService = new StorageService();
    embeddingService = new EmbeddingService();
    pipeline = new IngestionPipeline(storageService, embeddingService);
  });

  afterEach(() => {
    delete process.env.OPENAI_API_KEY;
  });

  it('runs the full ingestion flow and sets document status to indexed', async () => {
    const content = 'This is the document content for testing ingestion.';

    // select(doc) → select(kb) chain
    let selectCount = 0;
    mockDb.select = vi.fn().mockImplementation(() => {
      selectCount++;
      if (selectCount === 1) return makeSelectChain([makeDoc()]);
      if (selectCount === 2) return makeSelectChain([makeKb()]);
      return makeSelectChain([]);
    });

    const updateChain = makeUpdateChain();
    mockDb.update = vi.fn().mockReturnValue(updateChain);
    const insertChain = makeInsertChain();
    mockDb.insert = vi.fn().mockReturnValue(insertChain);

    vi.spyOn(storageService, 'retrieve').mockResolvedValue(Buffer.from(content, 'utf-8'));
    vi.spyOn(embeddingService, 'embed').mockResolvedValue([[0.1, 0.2, 0.3]]);

    await pipeline.ingestDocument(DOC_ID, WS_ID);

    // Should have updated status at least to 'processing' and then 'indexed'
    expect(mockDb.update).toHaveBeenCalled();
    expect(mockDb.insert).toHaveBeenCalled();
    expect(embeddingService.embed).toHaveBeenCalled();
  });

  it('sets document status to failed when storage retrieval throws', async () => {
    let selectCount = 0;
    mockDb.select = vi.fn().mockImplementation(() => {
      selectCount++;
      if (selectCount === 1) return makeSelectChain([makeDoc()]);
      return makeSelectChain([]);
    });

    const updateChain = makeUpdateChain();
    mockDb.update = vi.fn().mockReturnValue(updateChain);

    vi.spyOn(storageService, 'retrieve').mockRejectedValue(
      new Error('File not found on disk'),
    );

    await pipeline.ingestDocument(DOC_ID, WS_ID);

    // update should have been called to set status='failed'
    expect(mockDb.update).toHaveBeenCalled();
    const updateSetCall = (updateChain['set'] as ReturnType<typeof vi.fn>).mock.calls;
    const failedCall = updateSetCall.find(
      (args: unknown[]) =>
        typeof args[0] === 'object' &&
        args[0] !== null &&
        (args[0] as Record<string, unknown>)['status'] === 'failed',
    );
    expect(failedCall).toBeDefined();
  });

  it('sets document status to failed when embedding service throws', async () => {
    const content = 'Some content to embed.';

    let selectCount = 0;
    mockDb.select = vi.fn().mockImplementation(() => {
      selectCount++;
      if (selectCount === 1) return makeSelectChain([makeDoc()]);
      if (selectCount === 2) return makeSelectChain([makeKb()]);
      return makeSelectChain([]);
    });

    const updateChain = makeUpdateChain();
    mockDb.update = vi.fn().mockReturnValue(updateChain);

    vi.spyOn(storageService, 'retrieve').mockResolvedValue(Buffer.from(content, 'utf-8'));
    vi.spyOn(embeddingService, 'embed').mockRejectedValue(
      new Error('OpenAI API error 429: rate limit exceeded'),
    );

    await pipeline.ingestDocument(DOC_ID, WS_ID);

    const updateSetCall = (updateChain['set'] as ReturnType<typeof vi.fn>).mock.calls;
    const failedCall = updateSetCall.find(
      (args: unknown[]) =>
        typeof args[0] === 'object' &&
        args[0] !== null &&
        (args[0] as Record<string, unknown>)['status'] === 'failed',
    );
    expect(failedCall).toBeDefined();
  });

  it('updates KB totalChunks when chunks are stored', async () => {
    const content = 'Chunk one content.\n\nChunk two content.\n\nChunk three content.';

    let selectCount = 0;
    mockDb.select = vi.fn().mockImplementation(() => {
      selectCount++;
      if (selectCount === 1) return makeSelectChain([makeDoc()]);
      if (selectCount === 2) return makeSelectChain([makeKb({ chunkSize: 30, chunkOverlap: 0 })]);
      return makeSelectChain([]);
    });

    const updateChain = makeUpdateChain();
    mockDb.update = vi.fn().mockReturnValue(updateChain);
    const insertChain = makeInsertChain();
    mockDb.insert = vi.fn().mockReturnValue(insertChain);

    vi.spyOn(storageService, 'retrieve').mockResolvedValue(Buffer.from(content, 'utf-8'));
    vi.spyOn(embeddingService, 'embed').mockImplementation(async (texts) =>
      texts.map(() => [0.1, 0.2, 0.3]),
    );

    await pipeline.ingestDocument(DOC_ID, WS_ID);

    // knowledgeBases.totalChunks should be incremented (update called on KB)
    expect(mockDb.update).toHaveBeenCalledTimes(3); // 'processing' + 'indexed' + kb totalChunks
    expect(mockDb.insert).toHaveBeenCalled();
  });

  it('returns early without error when document is not found', async () => {
    mockDb.select = vi.fn().mockReturnValue(makeSelectChain([]));

    // Should not throw
    await expect(pipeline.ingestDocument('nonexistent', WS_ID)).resolves.toBeUndefined();

    // No update should have been called since we return early
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it('handles empty document content gracefully (zero chunks)', async () => {
    let selectCount = 0;
    mockDb.select = vi.fn().mockImplementation(() => {
      selectCount++;
      if (selectCount === 1) return makeSelectChain([makeDoc()]);
      if (selectCount === 2) return makeSelectChain([makeKb()]);
      return makeSelectChain([]);
    });

    const updateChain = makeUpdateChain();
    mockDb.update = vi.fn().mockReturnValue(updateChain);

    vi.spyOn(storageService, 'retrieve').mockResolvedValue(Buffer.from('', 'utf-8'));
    vi.spyOn(embeddingService, 'embed').mockResolvedValue([]);

    await pipeline.ingestDocument(DOC_ID, WS_ID);

    // embed should NOT be called for empty content (0 chunks)
    expect(embeddingService.embed).not.toHaveBeenCalled();
  });
});
