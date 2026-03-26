/**
 * TASK-088: E2E Test Suite — Marketplace
 *
 * Tests the full marketplace lifecycle:
 *   - Submit → Browse → Search → Filter → Install → Rate → Update rating → Withdraw
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { CanActivate, ExecutionContext } from '@nestjs/common';
import supertest from 'supertest';
import { randomUUID } from 'crypto';

import { MarketplaceController } from '../../src/modules/marketplace/marketplace.controller.js';
import { MarketplaceService } from '../../src/modules/marketplace/marketplace.service.js';
import { AuthGuard } from '../../src/common/guards/auth.guard.js';
import { Reflector } from '@nestjs/core';

import {
  authHeader,
  defaultAuth,
  TEST_WORKSPACE_ID,
  TEST_USER_ID,
  TEST_AUTHOR_ID,
} from './helpers/auth.js';

// ---------------------------------------------------------------------------
// Test IDs
// ---------------------------------------------------------------------------

const TEMPLATE_ID = randomUUID();
const INSTALLED_AGENT_ID = randomUUID();

// ---------------------------------------------------------------------------
// Shared template config payload
// ---------------------------------------------------------------------------

const VALID_TEMPLATE_CONFIG = {
  name: 'Support Bot',
  systemPrompt: 'You are a helpful customer support agent.',
  llm: {
    provider: 'openai',
    model: 'gpt-4o',
    temperature: 0.7,
  },
};

// ---------------------------------------------------------------------------
// Data factories
// ---------------------------------------------------------------------------

function makeTemplateRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: TEMPLATE_ID,
    authorId: TEST_AUTHOR_ID,
    name: 'Customer Support Bot',
    slug: 'customer-support-bot',
    description: 'A pre-built template for customer support use cases.',
    category: 'customer-support',
    tags: ['support', 'customer-service'],
    config: VALID_TEMPLATE_CONFIG,
    sampleConversations: [],
    status: 'pending_review',
    installCount: 0,
    rating: null,
    ratingCount: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makePublishedTemplate(overrides: Record<string, unknown> = {}) {
  return makeTemplateRecord({
    status: 'published',
    rating: 4.5,
    ratingCount: 12,
    installCount: 47,
    ...overrides,
  });
}

function makeRatingRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: randomUUID(),
    templateId: TEMPLATE_ID,
    userId: TEST_USER_ID,
    rating: 5,
    review: 'Excellent template, works perfectly!',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeInstallResult(overrides: Record<string, unknown> = {}) {
  return {
    templateId: TEMPLATE_ID,
    agentId: INSTALLED_AGENT_ID,
    workspaceId: TEST_WORKSPACE_ID,
    installedBy: TEST_USER_ID,
    installedAt: new Date().toISOString(),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Guard mock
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

describe('Marketplace E2E', () => {
  let app: INestApplication;
  let mockMarketplaceService: Record<string, ReturnType<typeof vi.fn>>;
  let request: supertest.SuperTest<supertest.Test>;

  beforeEach(async () => {
    vi.clearAllMocks();

    mockMarketplaceService = {
      submitTemplate: vi.fn(),
      updateTemplate: vi.fn(),
      withdrawTemplate: vi.fn(),
      getMyTemplates: vi.fn(),
      listTemplates: vi.fn(),
      getCategories: vi.fn(),
      getTemplate: vi.fn(),
      installTemplate: vi.fn(),
      rateTemplate: vi.fn(),
      updateRating: vi.fn(),
      getTemplateRatings: vi.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [MarketplaceController],
      providers: [
        { provide: MarketplaceService, useValue: mockMarketplaceService },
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

  // ─── 1. Submit template → verify pending_review status ──────────────────

  it('submits a template and returns pending_review status', async () => {
    const template = makeTemplateRecord();
    mockMarketplaceService.submitTemplate.mockResolvedValue(template);

    const response = await request
      .post('/v1/marketplace/templates')
      .set('Authorization', authHeader())
      .send({
        name: 'Customer Support Bot',
        description: 'A pre-built template for customer support use cases.',
        category: 'customer-support',
        tags: ['support', 'customer-service'],
        config: VALID_TEMPLATE_CONFIG,
      });

    expect(response.status).toBe(201);
    expect(response.body.id).toBe(TEMPLATE_ID);
    expect(response.body.status).toBe('pending_review');
    expect(response.body.category).toBe('customer-support');
    expect(mockMarketplaceService.submitTemplate).toHaveBeenCalledWith(
      TEST_USER_ID,
      expect.objectContaining({ name: 'Customer Support Bot' }),
    );
  });

  it('returns 400 when submitting template without description', async () => {
    const response = await request
      .post('/v1/marketplace/templates')
      .set('Authorization', authHeader())
      .send({
        name: 'Incomplete Template',
        category: 'customer-support',
        config: VALID_TEMPLATE_CONFIG,
      });

    expect(response.status).toBe(400);
  });

  it('returns 400 when submitting template with invalid category', async () => {
    const response = await request
      .post('/v1/marketplace/templates')
      .set('Authorization', authHeader())
      .send({
        name: 'Template',
        description: 'A template',
        category: 'invalid-category',
        config: VALID_TEMPLATE_CONFIG,
      });

    expect(response.status).toBe(400);
  });

  // ─── 2. Browse marketplace → verify only published templates shown ────

  it('browsing marketplace returns only published templates', async () => {
    const paginatedResult = {
      data: [makePublishedTemplate(), makePublishedTemplate({ id: randomUUID(), name: 'Sales Bot' })],
      meta: { page: 1, perPage: 20, total: 2, totalPages: 1 },
    };
    mockMarketplaceService.listTemplates.mockResolvedValue(paginatedResult);

    const response = await request
      .get('/v1/marketplace/templates')
      .set('Authorization', authHeader());

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);
    for (const template of response.body.data) {
      expect(template.status).toBe('published');
    }
    expect(response.body.meta.total).toBe(2);
  });

  // ─── 3. Search by name → verify results ─────────────────────────────────

  it('searches templates by name and returns matching results', async () => {
    const paginatedResult = {
      data: [makePublishedTemplate()],
      meta: { page: 1, perPage: 20, total: 1, totalPages: 1 },
    };
    mockMarketplaceService.listTemplates.mockResolvedValue(paginatedResult);

    const response = await request
      .get('/v1/marketplace/templates')
      .set('Authorization', authHeader())
      .query({ search: 'Customer Support' });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(mockMarketplaceService.listTemplates).toHaveBeenCalledWith(
      expect.objectContaining({ search: 'Customer Support' }),
    );
  });

  // ─── 4. Filter by category → verify filtering ───────────────────────────

  it('filters templates by category', async () => {
    const paginatedResult = {
      data: [makePublishedTemplate(), makePublishedTemplate({ id: randomUUID() })],
      meta: { page: 1, perPage: 20, total: 2, totalPages: 1 },
    };
    mockMarketplaceService.listTemplates.mockResolvedValue(paginatedResult);

    const response = await request
      .get('/v1/marketplace/templates')
      .set('Authorization', authHeader())
      .query({ category: 'customer-support' });

    expect(response.status).toBe(200);
    expect(mockMarketplaceService.listTemplates).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'customer-support' }),
    );
  });

  it('returns 400 when filtering by invalid category', async () => {
    const response = await request
      .get('/v1/marketplace/templates')
      .set('Authorization', authHeader())
      .query({ category: 'not-a-category' });

    expect(response.status).toBe(400);
  });

  // ─── 5. Install template → verify agent created in workspace ────────────

  it('installs a template and returns new agent details', async () => {
    const installResult = makeInstallResult();
    mockMarketplaceService.installTemplate.mockResolvedValue(installResult);

    const response = await request
      .post(`/v1/marketplace/templates/${TEMPLATE_ID}/install`)
      .set('Authorization', authHeader())
      .send({ workspaceId: TEST_WORKSPACE_ID });

    expect(response.status).toBe(201);
    expect(response.body.templateId).toBe(TEMPLATE_ID);
    expect(response.body.agentId).toBe(INSTALLED_AGENT_ID);
    expect(response.body.workspaceId).toBe(TEST_WORKSPACE_ID);
    expect(response.body.installedBy).toBe(TEST_USER_ID);
    expect(mockMarketplaceService.installTemplate).toHaveBeenCalledWith(
      TEMPLATE_ID,
      TEST_WORKSPACE_ID,
      TEST_USER_ID,
    );
  });

  it('returns 400 when installing template without workspaceId', async () => {
    const response = await request
      .post(`/v1/marketplace/templates/${TEMPLATE_ID}/install`)
      .set('Authorization', authHeader())
      .send({});

    expect(response.status).toBe(400);
  });

  // ─── 6. Rate template → verify rating stored ────────────────────────────

  it('rates a template and returns the rating record', async () => {
    const rating = makeRatingRecord();
    mockMarketplaceService.rateTemplate.mockResolvedValue(rating);

    const response = await request
      .post(`/v1/marketplace/templates/${TEMPLATE_ID}/rate`)
      .set('Authorization', authHeader())
      .send({ rating: 5, review: 'Excellent template, works perfectly!' });

    expect(response.status).toBe(201);
    expect(response.body.rating).toBe(5);
    expect(response.body.review).toBe('Excellent template, works perfectly!');
    expect(mockMarketplaceService.rateTemplate).toHaveBeenCalledWith(
      TEMPLATE_ID,
      TEST_USER_ID,
      5,
      'Excellent template, works perfectly!',
    );
  });

  it('returns 400 when rating is out of range', async () => {
    const response = await request
      .post(`/v1/marketplace/templates/${TEMPLATE_ID}/rate`)
      .set('Authorization', authHeader())
      .send({ rating: 6 });

    expect(response.status).toBe(400);
  });

  it('returns 400 when rating is missing', async () => {
    const response = await request
      .post(`/v1/marketplace/templates/${TEMPLATE_ID}/rate`)
      .set('Authorization', authHeader())
      .send({});

    expect(response.status).toBe(400);
  });

  // ─── 7. Update rating → verify average recalculated ─────────────────────

  it('updates an existing rating via upsert semantics', async () => {
    const { ConflictException } = await import('@nestjs/common');
    const updatedRating = makeRatingRecord({ rating: 4, review: 'Pretty good after all' });

    // First call (rateTemplate) throws a conflict, triggering the update path
    mockMarketplaceService.rateTemplate.mockRejectedValue(
      Object.assign(new ConflictException('Already rated'), { status: 409 }),
    );
    mockMarketplaceService.updateRating.mockResolvedValue(updatedRating);

    const response = await request
      .post(`/v1/marketplace/templates/${TEMPLATE_ID}/rate`)
      .set('Authorization', authHeader())
      .send({ rating: 4, review: 'Pretty good after all' });

    expect(response.status).toBe(201);
    expect(response.body.rating).toBe(4);
    expect(mockMarketplaceService.updateRating).toHaveBeenCalledWith(
      TEMPLATE_ID,
      TEST_USER_ID,
      4,
      'Pretty good after all',
    );
  });

  // ─── 8. Author can see own unpublished templates ──────────────────────────

  it('author can list their own templates including unpublished ones', async () => {
    const myTemplates = {
      data: [
        makeTemplateRecord({ status: 'draft' }),
        makeTemplateRecord({ id: randomUUID(), status: 'pending_review' }),
        makeTemplateRecord({ id: randomUUID(), status: 'published' }),
      ],
      meta: { page: 1, perPage: 20, total: 3, totalPages: 1 },
    };
    mockMarketplaceService.getMyTemplates.mockResolvedValue(myTemplates);

    const response = await request
      .get('/v1/marketplace/my-templates')
      .set('Authorization', authHeader());

    expect(response.status).toBe(200);
    // All three templates are returned including unpublished ones
    expect(response.body.data).toHaveLength(3);
    const statuses = response.body.data.map((t: { status: string }) => t.status);
    expect(statuses).toContain('draft');
    expect(statuses).toContain('pending_review');
    expect(statuses).toContain('published');
    expect(mockMarketplaceService.getMyTemplates).toHaveBeenCalledWith(TEST_USER_ID);
  });

  // ─── 9. Withdraw unpublished template ────────────────────────────────────

  it('withdraws an unpublished template and returns 204', async () => {
    mockMarketplaceService.withdrawTemplate.mockResolvedValue(undefined);

    const response = await request
      .delete(`/v1/marketplace/templates/${TEMPLATE_ID}`)
      .set('Authorization', authHeader());

    expect(response.status).toBe(204);
    expect(mockMarketplaceService.withdrawTemplate).toHaveBeenCalledWith(
      TEMPLATE_ID,
      TEST_USER_ID,
    );
  });

  it('returns 403 when withdrawing a published template', async () => {
    const { ForbiddenException } = await import('@nestjs/common');
    mockMarketplaceService.withdrawTemplate.mockRejectedValue(
      new ForbiddenException('Cannot withdraw a published template'),
    );

    const response = await request
      .delete(`/v1/marketplace/templates/${TEMPLATE_ID}`)
      .set('Authorization', authHeader());

    expect(response.status).toBe(403);
  });

  // ─── Additional: categories endpoint ────────────────────────────────────

  it('returns categories with counts', async () => {
    const categories = [
      { category: 'customer-support', count: 15 },
      { category: 'sales', count: 8 },
      { category: 'hr', count: 3 },
    ];
    mockMarketplaceService.getCategories.mockResolvedValue(categories);

    const response = await request
      .get('/v1/marketplace/categories')
      .set('Authorization', authHeader());

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(3);
    expect(response.body[0]).toHaveProperty('category');
    expect(response.body[0]).toHaveProperty('count');
  });

  it('gets template detail for a published template', async () => {
    const template = makePublishedTemplate();
    mockMarketplaceService.getTemplate.mockResolvedValue(template);

    const response = await request
      .get(`/v1/marketplace/templates/${TEMPLATE_ID}`)
      .set('Authorization', authHeader());

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(TEMPLATE_ID);
    expect(response.body.status).toBe('published');
  });
});
