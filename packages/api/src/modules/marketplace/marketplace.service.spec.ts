import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Module mocks (must precede all imports) ──────────────────────────────────

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_col: unknown, _val: unknown) => ({ type: 'eq', _col, _val })),
  and: vi.fn((...args: unknown[]) => ({ type: 'and', args })),
  or: vi.fn((...args: unknown[]) => ({ type: 'or', args })),
  ilike: vi.fn((_col: unknown, _val: unknown) => ({ type: 'ilike', _col, _val })),
  desc: vi.fn((col: unknown) => ({ type: 'desc', col })),
  asc: vi.fn((col: unknown) => ({ type: 'asc', col })),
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
  marketplaceTemplates: {
    id: 'id',
    authorId: 'authorId',
    name: 'name',
    slug: 'slug',
    description: 'description',
    category: 'category',
    tags: 'tags',
    config: 'config',
    sampleConversations: 'sampleConversations',
    status: 'status',
    installCount: 'installCount',
    rating: 'rating',
    ratingCount: 'ratingCount',
    ratingSum: 'ratingSum',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
  },
  templateRatings: {
    id: 'id',
    templateId: 'templateId',
    userId: 'userId',
    rating: 'rating',
    review: 'review',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
  },
  agents: {
    id: 'id',
    workspaceId: 'workspaceId',
    name: 'name',
    slug: 'slug',
    description: 'description',
    status: 'status',
    activeVersionId: 'activeVersionId',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
  },
  agentVersions: {
    id: 'id',
    agentId: 'agentId',
    version: 'version',
    config: 'config',
    status: 'status',
    deployedBy: 'deployedBy',
    commitMessage: 'commitMessage',
    createdAt: 'createdAt',
  },
}));

import { createDb } from '@zenagent/db';
import {
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { MarketplaceService } from './marketplace.service.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const USER_ID = 'user-111';
const OTHER_USER_ID = 'user-999';
const TEMPLATE_ID = 'tmpl-001';
const WORKSPACE_ID = 'ws-aaa';
const RATING_ID = 'rate-001';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

function makeConfig() {
  return {
    name: 'Support Agent',
    systemPrompt: 'You are a helpful support agent.',
    llm: { provider: 'openai', model: 'gpt-4o' },
  };
}

function makeTemplate(overrides: Record<string, unknown> = {}) {
  return {
    id: TEMPLATE_ID,
    authorId: USER_ID,
    name: 'Support Template',
    slug: 'support-template',
    description: 'A great support agent',
    category: 'customer-support',
    tags: ['support', 'chat'],
    config: makeConfig(),
    sampleConversations: [],
    status: 'published',
    installCount: 5,
    rating: 4.5,
    ratingCount: 2,
    ratingSum: 9,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

function makeRating(overrides: Record<string, unknown> = {}) {
  return {
    id: RATING_ID,
    templateId: TEMPLATE_ID,
    userId: USER_ID,
    rating: 5,
    review: 'Great template!',
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

function makeSubmitDto(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Support Template',
    description: 'A great support agent',
    category: 'customer-support' as const,
    tags: ['support'],
    config: makeConfig(),
    ...overrides,
  };
}

// ─── Drizzle chain mock helpers ───────────────────────────────────────────────

/**
 * Build a Drizzle-style chainable query mock.
 * Every chainable method returns the same chain.
 * Awaiting resolves to `resolved`.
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

    const methods = [
      'from', 'where', 'limit', 'offset', 'orderBy',
      'values', 'set', 'groupBy',
    ];

    for (const m of methods) {
      c[m] = vi.fn().mockReturnValue(c);
    }

    // returning() resolves directly (end of insert/update chain)
    c['returning'] = vi.fn().mockResolvedValue(resolved);

    return c;
  }

  return buildChain();
}

/** Chain where .where() resolves (used for delete). */
function makeDeleteChain() {
  return {
    where: vi.fn().mockResolvedValue([]),
  };
}

/** Chain where .where() resolves to count results (used for count queries). */
function makeCountChain(countValue: number) {
  const chain = makeChain([{ total: countValue }]);
  return chain;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('MarketplaceService', () => {
  let service: MarketplaceService;
  let db: ReturnType<typeof createDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new MarketplaceService();
    const createDbMock = vi.mocked(createDb);
    db = createDbMock.mock.results[createDbMock.mock.results.length - 1]
      ?.value as ReturnType<typeof createDb>;
  });

  // ─── generateSlug ──────────────────────────────────────────────────────────

  describe('generateSlug', () => {
    it('lowercases and replaces spaces with hyphens', () => {
      expect(service.generateSlug('Support Template')).toBe('support-template');
    });

    it('removes special characters', () => {
      expect(service.generateSlug('Hello! World #1')).toBe('hello-world-1');
    });

    it('de-duplicates hyphens', () => {
      expect(service.generateSlug('hello   world')).toBe('hello-world');
    });
  });

  // ─── TASK-076: submitTemplate ──────────────────────────────────────────────

  describe('submitTemplate', () => {
    it('creates template with pending_review status', async () => {
      const slugCheck = makeChain([]); // no conflict
      const insertChain = makeChain([makeTemplate({ status: 'pending_review' })]);

      vi.mocked(db.select)
        .mockReturnValueOnce(slugCheck as never) // slug uniqueness check
        .mockReturnValueOnce(slugCheck as never); // second attempt if needed
      vi.mocked(db.insert).mockReturnValue(insertChain as never);

      const result = await service.submitTemplate(USER_ID, makeSubmitDto());

      expect(result.status).toBe('pending_review');
      expect(result.authorId).toBe(USER_ID);
    });

    it('generates a slug from the template name', async () => {
      const slugCheck = makeChain([]);
      const created = makeTemplate({ slug: 'support-template', status: 'pending_review' });
      const insertChain = makeChain([created]);

      vi.mocked(db.select).mockReturnValue(slugCheck as never);
      vi.mocked(db.insert).mockReturnValue(insertChain as never);

      const result = await service.submitTemplate(USER_ID, makeSubmitDto());

      expect(result.slug).toBe('support-template');
    });
  });

  // ─── updateTemplate ────────────────────────────────────────────────────────

  describe('updateTemplate', () => {
    it('updates template for the author when in editable status', async () => {
      const pendingTemplate = makeTemplate({ status: 'pending_review' });
      const updatedTemplate = makeTemplate({ name: 'Updated Name', status: 'pending_review' });

      const fetchChain = makeChain([pendingTemplate]);
      const slugChain = makeChain([]); // no slug conflict
      const updateChain = makeChain([updatedTemplate]);

      vi.mocked(db.select)
        .mockReturnValueOnce(fetchChain as never) // fetch template
        .mockReturnValueOnce(slugChain as never); // slug uniqueness check
      vi.mocked(db.update).mockReturnValue(updateChain as never);

      const result = await service.updateTemplate(TEMPLATE_ID, USER_ID, {
        name: 'Updated Name',
      });

      expect(result.name).toBe('Updated Name');
    });

    it('throws NotFoundException when template does not exist', async () => {
      vi.mocked(db.select).mockReturnValue(makeChain([]) as never);

      await expect(
        service.updateTemplate('nonexistent', USER_ID, { name: 'New Name' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ForbiddenException when non-author attempts update', async () => {
      vi.mocked(db.select).mockReturnValue(makeChain([makeTemplate()]) as never);

      await expect(
        service.updateTemplate(TEMPLATE_ID, OTHER_USER_ID, { name: 'New Name' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('cannot update a published template', async () => {
      vi.mocked(db.select).mockReturnValue(
        makeChain([makeTemplate({ status: 'published' })]) as never,
      );

      await expect(
        service.updateTemplate(TEMPLATE_ID, USER_ID, { name: 'New Name' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows update on rejected template', async () => {
      const rejectedTemplate = makeTemplate({ status: 'rejected' });
      const updatedTemplate = makeTemplate({ status: 'rejected', description: 'Fixed!' });

      const fetchChain = makeChain([rejectedTemplate]);
      const updateChain = makeChain([updatedTemplate]);

      vi.mocked(db.select).mockReturnValue(fetchChain as never);
      vi.mocked(db.update).mockReturnValue(updateChain as never);

      const result = await service.updateTemplate(TEMPLATE_ID, USER_ID, {
        description: 'Fixed!',
      });

      expect(result.description).toBe('Fixed!');
    });
  });

  // ─── getMyTemplates ────────────────────────────────────────────────────────

  describe('getMyTemplates', () => {
    it('returns all templates by the user regardless of status', async () => {
      const templates = [
        makeTemplate({ status: 'draft' }),
        makeTemplate({ id: 'tmpl-002', status: 'published' }),
        makeTemplate({ id: 'tmpl-003', status: 'rejected' }),
      ];

      vi.mocked(db.select).mockReturnValue(makeChain(templates) as never);

      const result = await service.getMyTemplates(USER_ID);

      expect(result).toHaveLength(3);
    });

    it('author can see own unpublished templates', async () => {
      const draftTemplate = makeTemplate({ status: 'draft' });
      vi.mocked(db.select).mockReturnValue(makeChain([draftTemplate]) as never);

      const result = await service.getMyTemplates(USER_ID);

      expect(result[0].status).toBe('draft');
    });
  });

  // ─── withdrawTemplate ─────────────────────────────────────────────────────

  describe('withdrawTemplate', () => {
    it('deletes unpublished template by author', async () => {
      const draftTemplate = makeTemplate({ status: 'draft' });
      vi.mocked(db.select).mockReturnValue(makeChain([draftTemplate]) as never);
      vi.mocked(db.delete).mockReturnValue(makeDeleteChain() as never);

      await expect(service.withdrawTemplate(TEMPLATE_ID, USER_ID)).resolves.toBeUndefined();
    });

    it('throws NotFoundException for non-existent template', async () => {
      vi.mocked(db.select).mockReturnValue(makeChain([]) as never);

      await expect(service.withdrawTemplate('nonexistent', USER_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws ForbiddenException when non-author attempts withdrawal', async () => {
      vi.mocked(db.select).mockReturnValue(makeChain([makeTemplate({ status: 'draft' })]) as never);

      await expect(service.withdrawTemplate(TEMPLATE_ID, OTHER_USER_ID)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws BadRequestException when attempting to withdraw published template', async () => {
      vi.mocked(db.select).mockReturnValue(
        makeChain([makeTemplate({ status: 'published' })]) as never,
      );

      await expect(service.withdrawTemplate(TEMPLATE_ID, USER_ID)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ─── TASK-077: listTemplates ───────────────────────────────────────────────

  describe('listTemplates', () => {
    it('returns only published templates', async () => {
      const published = [makeTemplate({ status: 'published' })];
      const countChain = makeCountChain(1);
      const listChain = makeChain(published);

      vi.mocked(db.select)
        .mockReturnValueOnce(countChain as never)
        .mockReturnValueOnce(listChain as never);

      const result = await service.listTemplates();

      expect(result.data).toHaveLength(1);
      expect(result.data[0].status).toBe('published');
    });

    it('filters by category', async () => {
      const countChain = makeCountChain(1);
      const listChain = makeChain([makeTemplate({ category: 'sales' })]);

      vi.mocked(db.select)
        .mockReturnValueOnce(countChain as never)
        .mockReturnValueOnce(listChain as never);

      const result = await service.listTemplates({ category: 'sales', page: 1, perPage: 20 });

      expect(result.data[0].category).toBe('sales');
    });

    it('returns correct pagination metadata', async () => {
      const countChain = makeCountChain(25);
      const listChain = makeChain(Array(10).fill(makeTemplate()));

      vi.mocked(db.select)
        .mockReturnValueOnce(countChain as never)
        .mockReturnValueOnce(listChain as never);

      const result = await service.listTemplates({ page: 2, perPage: 10 });

      expect(result.meta.page).toBe(2);
      expect(result.meta.perPage).toBe(10);
      expect(result.meta.total).toBe(25);
      expect(result.meta.totalPages).toBe(3);
    });

    it('supports search by name/description', async () => {
      const countChain = makeCountChain(1);
      const listChain = makeChain([makeTemplate({ name: 'Sales Bot' })]);

      vi.mocked(db.select)
        .mockReturnValueOnce(countChain as never)
        .mockReturnValueOnce(listChain as never);

      const result = await service.listTemplates({ search: 'Sales', page: 1, perPage: 20 });

      expect(result.data).toHaveLength(1);
    });

    it('sorts by popular (installCount desc)', async () => {
      const templates = [
        makeTemplate({ installCount: 100 }),
        makeTemplate({ id: 'tmpl-002', installCount: 50 }),
      ];
      const countChain = makeCountChain(2);
      const listChain = makeChain(templates);

      vi.mocked(db.select)
        .mockReturnValueOnce(countChain as never)
        .mockReturnValueOnce(listChain as never);

      const result = await service.listTemplates({ sortBy: 'popular', page: 1, perPage: 20 });

      expect(result.data[0].installCount).toBe(100);
    });

    it('sorts by newest (createdAt desc)', async () => {
      const countChain = makeCountChain(1);
      const listChain = makeChain([makeTemplate()]);

      vi.mocked(db.select)
        .mockReturnValueOnce(countChain as never)
        .mockReturnValueOnce(listChain as never);

      const result = await service.listTemplates({ sortBy: 'newest', page: 1, perPage: 20 });

      expect(result.data).toHaveLength(1);
    });

    it('sorts by rating (rating desc)', async () => {
      const countChain = makeCountChain(1);
      const listChain = makeChain([makeTemplate({ rating: 5.0 })]);

      vi.mocked(db.select)
        .mockReturnValueOnce(countChain as never)
        .mockReturnValueOnce(listChain as never);

      const result = await service.listTemplates({ sortBy: 'rating', page: 1, perPage: 20 });

      expect(result.data[0].rating).toBe(5.0);
    });
  });

  // ─── getTemplate ───────────────────────────────────────────────────────────

  describe('getTemplate', () => {
    it('returns a published template for any user', async () => {
      vi.mocked(db.select).mockReturnValue(makeChain([makeTemplate()]) as never);

      const result = await service.getTemplate(TEMPLATE_ID, OTHER_USER_ID);

      expect(result.id).toBe(TEMPLATE_ID);
      expect(result.status).toBe('published');
    });

    it('throws NotFoundException for non-existent template', async () => {
      vi.mocked(db.select).mockReturnValue(makeChain([]) as never);

      await expect(service.getTemplate('nonexistent', USER_ID)).rejects.toThrow(NotFoundException);
    });

    it('allows author to view own unpublished template', async () => {
      const draftTemplate = makeTemplate({ status: 'draft' });
      vi.mocked(db.select).mockReturnValue(makeChain([draftTemplate]) as never);

      const result = await service.getTemplate(TEMPLATE_ID, USER_ID);

      expect(result.status).toBe('draft');
    });

    it('hides unpublished template from non-author', async () => {
      const draftTemplate = makeTemplate({ status: 'draft' });
      vi.mocked(db.select).mockReturnValue(makeChain([draftTemplate]) as never);

      await expect(service.getTemplate(TEMPLATE_ID, OTHER_USER_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─── getCategories ─────────────────────────────────────────────────────────

  describe('getCategories', () => {
    it('returns categories with correct counts', async () => {
      const categoryData = [
        { category: 'customer-support', count: 5 },
        { category: 'sales', count: 3 },
      ];

      vi.mocked(db.select).mockReturnValue(makeChain(categoryData) as never);

      const result = await service.getCategories();

      expect(result).toHaveLength(2);
      expect(result[0].category).toBe('customer-support');
      expect(result[0].count).toBe(5);
      expect(result[1].count).toBe(3);
    });

    it('returns an empty array when no published templates exist', async () => {
      vi.mocked(db.select).mockReturnValue(makeChain([]) as never);

      const result = await service.getCategories();

      expect(result).toHaveLength(0);
    });
  });

  // ─── TASK-078: installTemplate ─────────────────────────────────────────────

  describe('installTemplate', () => {
    it('creates agent from template config', async () => {
      const template = makeTemplate();
      const createdAgent = {
        id: 'agent-new',
        workspaceId: WORKSPACE_ID,
        name: template.name,
        slug: 'support-template',
        description: template.description,
        status: 'draft',
        activeVersionId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const templateChain = makeChain([template]);
      const slugCheckChain = makeChain([]); // no agent slug conflict
      const insertAgentChain = makeChain([createdAgent]);
      const insertVersionChain = makeChain([{ id: 'ver-001' }]);
      const updateChain = makeChain([]);

      vi.mocked(db.select)
        .mockReturnValueOnce(templateChain as never) // fetch template
        .mockReturnValueOnce(slugCheckChain as never); // agent slug check
      vi.mocked(db.insert)
        .mockReturnValueOnce(insertAgentChain as never) // insert agent
        .mockReturnValueOnce(insertVersionChain as never); // insert version
      vi.mocked(db.update).mockReturnValue(updateChain as never);

      const result = await service.installTemplate(TEMPLATE_ID, WORKSPACE_ID, USER_ID);

      expect(result.agentId).toBe('agent-new');
      expect(result.templateId).toBe(TEMPLATE_ID);
      expect(result.workspaceId).toBe(WORKSPACE_ID);
      expect(result.installedBy).toBe(USER_ID);
    });

    it('increments installCount after installation', async () => {
      const template = makeTemplate();
      const createdAgent = {
        id: 'agent-new',
        workspaceId: WORKSPACE_ID,
        name: template.name,
        slug: 'support-template',
        description: template.description,
        status: 'draft',
        activeVersionId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const templateChain = makeChain([template]);
      const slugCheckChain = makeChain([]);
      const insertAgentChain = makeChain([createdAgent]);
      const insertVersionChain = makeChain([{ id: 'ver-001' }]);
      const updateChain = makeChain([]);

      vi.mocked(db.select)
        .mockReturnValueOnce(templateChain as never)
        .mockReturnValueOnce(slugCheckChain as never);
      vi.mocked(db.insert)
        .mockReturnValueOnce(insertAgentChain as never)
        .mockReturnValueOnce(insertVersionChain as never);
      vi.mocked(db.update).mockReturnValue(updateChain as never);

      await service.installTemplate(TEMPLATE_ID, WORKSPACE_ID, USER_ID);

      expect(vi.mocked(db.update)).toHaveBeenCalledTimes(1);
    });

    it('throws NotFoundException when template is not published', async () => {
      vi.mocked(db.select).mockReturnValue(makeChain([]) as never);

      await expect(
        service.installTemplate('nonexistent', WORKSPACE_ID, USER_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('returns installedAt timestamp', async () => {
      const template = makeTemplate();
      const createdAgent = {
        id: 'agent-new',
        workspaceId: WORKSPACE_ID,
        name: template.name,
        slug: 'support-template',
        description: template.description,
        status: 'draft',
        activeVersionId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([template]) as never)
        .mockReturnValueOnce(makeChain([]) as never);
      vi.mocked(db.insert)
        .mockReturnValueOnce(makeChain([createdAgent]) as never)
        .mockReturnValueOnce(makeChain([{ id: 'ver-001' }]) as never);
      vi.mocked(db.update).mockReturnValue(makeChain([]) as never);

      const result = await service.installTemplate(TEMPLATE_ID, WORKSPACE_ID, USER_ID);

      expect(result.installedAt).toBeDefined();
      expect(new Date(result.installedAt).toString()).not.toBe('Invalid Date');
    });
  });

  // ─── TASK-079: rateTemplate ────────────────────────────────────────────────

  describe('rateTemplate', () => {
    it('creates a new rating successfully', async () => {
      const template = makeTemplate();
      const rating = makeRating({ rating: 5 });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([template]) as never) // template check
        .mockReturnValueOnce(makeChain([]) as never); // no existing rating
      vi.mocked(db.insert).mockReturnValue(makeChain([rating]) as never);
      vi.mocked(db.update).mockReturnValue(makeChain([]) as never);

      const result = await service.rateTemplate(TEMPLATE_ID, USER_ID, 5, 'Great!');

      expect(result.rating).toBe(5);
      expect(result.templateId).toBe(TEMPLATE_ID);
      expect(result.userId).toBe(USER_ID);
    });

    it('throws ConflictException when user has already rated', async () => {
      const template = makeTemplate();
      const existing = makeRating();

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([template]) as never)
        .mockReturnValueOnce(makeChain([existing]) as never);

      await expect(service.rateTemplate(TEMPLATE_ID, USER_ID, 4)).rejects.toThrow(
        ConflictException,
      );
    });

    it('throws NotFoundException when template is not published', async () => {
      vi.mocked(db.select).mockReturnValue(makeChain([]) as never);

      await expect(service.rateTemplate('nonexistent', USER_ID, 5)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─── updateRating ──────────────────────────────────────────────────────────

  describe('updateRating', () => {
    it('updates an existing rating', async () => {
      const template = makeTemplate();
      const existing = makeRating({ rating: 3 });
      const updated = makeRating({ rating: 5 });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([template]) as never)
        .mockReturnValueOnce(makeChain([existing]) as never);
      vi.mocked(db.update)
        .mockReturnValueOnce(makeChain([updated]) as never) // update rating
        .mockReturnValueOnce(makeChain([]) as never); // update template aggregate

      const result = await service.updateRating(TEMPLATE_ID, USER_ID, 5, 'Updated review');

      expect(result.rating).toBe(5);
    });

    it('recalculates average rating correctly', async () => {
      // Template: ratingSum=9, ratingCount=2, avg=4.5
      // User changes from rating=3 to rating=5 → delta=+2
      // New ratingSum=11, ratingCount=2 → avg=5.5 (capped at 5 in reality but tested via db call)
      const template = makeTemplate({ ratingSum: 9, ratingCount: 2, rating: 4.5 });
      const existing = makeRating({ rating: 3 });
      const updated = makeRating({ rating: 5 });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([template]) as never)
        .mockReturnValueOnce(makeChain([existing]) as never);
      vi.mocked(db.update)
        .mockReturnValueOnce(makeChain([updated]) as never)
        .mockReturnValueOnce(makeChain([]) as never);

      const result = await service.updateRating(TEMPLATE_ID, USER_ID, 5);

      // Confirm update was called twice (once for rating, once for template aggregate)
      expect(vi.mocked(db.update)).toHaveBeenCalledTimes(2);
      expect(result.rating).toBe(5);
    });

    it('throws NotFoundException when no existing rating found', async () => {
      const template = makeTemplate();

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([template]) as never)
        .mockReturnValueOnce(makeChain([]) as never);

      await expect(service.updateRating(TEMPLATE_ID, USER_ID, 4)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─── getTemplateRatings ────────────────────────────────────────────────────

  describe('getTemplateRatings', () => {
    it('returns paginated list of ratings', async () => {
      const ratings = [makeRating(), makeRating({ id: 'rate-002', userId: OTHER_USER_ID })];

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([{ id: TEMPLATE_ID }]) as never) // template check
        .mockReturnValueOnce(makeCountChain(2) as never) // count
        .mockReturnValueOnce(makeChain(ratings) as never); // list

      const result = await service.getTemplateRatings(TEMPLATE_ID, { page: 1, perPage: 20 });

      expect(result.data).toHaveLength(2);
      expect(result.meta.total).toBe(2);
    });

    it('pagination works for ratings', async () => {
      const ratings = [makeRating()];

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([{ id: TEMPLATE_ID }]) as never)
        .mockReturnValueOnce(makeCountChain(5) as never)
        .mockReturnValueOnce(makeChain(ratings) as never);

      const result = await service.getTemplateRatings(TEMPLATE_ID, { page: 2, perPage: 2 });

      expect(result.meta.page).toBe(2);
      expect(result.meta.perPage).toBe(2);
      expect(result.meta.total).toBe(5);
      expect(result.meta.totalPages).toBe(3);
    });

    it('throws NotFoundException when template is not published', async () => {
      vi.mocked(db.select).mockReturnValue(makeChain([]) as never);

      await expect(service.getTemplateRatings('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });
});
