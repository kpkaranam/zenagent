import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { RequestAuth } from '../../common/decorators/current-user.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { MarketplaceService } from './marketplace.service.js';
import {
  SubmitTemplateDtoSchema,
  UpdateTemplateDtoSchema,
  ListTemplatesQueryDtoSchema,
  InstallTemplateDtoSchema,
  RateTemplateDtoSchema,
  GetRatingsQueryDtoSchema,
} from './marketplace.dto.js';
import type {
  SubmitTemplateDto,
  UpdateTemplateDto,
  ListTemplatesQueryDto,
  InstallTemplateDto,
  RateTemplateDto,
  GetRatingsQueryDto,
} from './marketplace.dto.js';

/**
 * Marketplace controller.
 *
 * Routes (relative to global /v1 prefix):
 *   POST   /marketplace/templates                  - Submit a new template
 *   GET    /marketplace/templates                  - Browse/search published templates
 *   GET    /marketplace/my-templates               - List own submitted templates
 *   GET    /marketplace/categories                 - List categories with counts
 *   GET    /marketplace/templates/:id              - Get template detail
 *   PATCH  /marketplace/templates/:id              - Update own template
 *   DELETE /marketplace/templates/:id              - Withdraw unpublished template
 *   POST   /marketplace/templates/:id/install      - Install template to workspace
 *   POST   /marketplace/templates/:id/rate         - Rate a template
 *   GET    /marketplace/templates/:id/ratings      - Get ratings for a template
 */
@Controller('marketplace')
@UseGuards(AuthGuard)
export class MarketplaceController {
  constructor(private readonly marketplaceService: MarketplaceService) {}

  // ─── TASK-076: Template submission ───────────────────────────────────────

  /**
   * POST /v1/marketplace/templates
   * Submit a new template for review.
   */
  @Post('templates')
  @HttpCode(HttpStatus.CREATED)
  async submitTemplate(
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(SubmitTemplateDtoSchema)) body: SubmitTemplateDto,
  ) {
    return this.marketplaceService.submitTemplate(auth.userId, body);
  }

  /**
   * PATCH /v1/marketplace/templates/:id
   * Update an own template (only draft/pending_review/rejected allowed).
   */
  @Patch('templates/:id')
  async updateTemplate(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(UpdateTemplateDtoSchema)) body: UpdateTemplateDto,
  ) {
    return this.marketplaceService.updateTemplate(id, auth.userId, body);
  }

  /**
   * DELETE /v1/marketplace/templates/:id
   * Withdraw (delete) an unpublished template.
   */
  @Delete('templates/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async withdrawTemplate(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
  ) {
    await this.marketplaceService.withdrawTemplate(id, auth.userId);
  }

  /**
   * GET /v1/marketplace/my-templates
   * List all templates submitted by the current user.
   * NOTE: This route must be registered before /templates/:id to avoid
   * "my-templates" being treated as a param value.
   */
  @Get('my-templates')
  async getMyTemplates(@CurrentUser() auth: RequestAuth) {
    return this.marketplaceService.getMyTemplates(auth.userId);
  }

  // ─── TASK-077: Browse and search ─────────────────────────────────────────

  /**
   * GET /v1/marketplace/templates
   * Browse published templates with optional filters and pagination.
   */
  @Get('templates')
  async listTemplates(
    @Query(new ZodValidationPipe(ListTemplatesQueryDtoSchema)) query: ListTemplatesQueryDto,
  ) {
    return this.marketplaceService.listTemplates(query);
  }

  /**
   * GET /v1/marketplace/categories
   * List all categories that have at least one published template.
   */
  @Get('categories')
  async getCategories() {
    return this.marketplaceService.getCategories();
  }

  /**
   * GET /v1/marketplace/templates/:id
   * Get template detail (published templates visible to all; author sees own unpublished).
   */
  @Get('templates/:id')
  async getTemplate(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
  ) {
    return this.marketplaceService.getTemplate(id, auth.userId);
  }

  // ─── TASK-078: Install ───────────────────────────────────────────────────

  /**
   * POST /v1/marketplace/templates/:id/install
   * Install a published template into the user's workspace, creating a new agent.
   */
  @Post('templates/:id/install')
  @HttpCode(HttpStatus.CREATED)
  async installTemplate(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(InstallTemplateDtoSchema)) body: InstallTemplateDto,
  ) {
    return this.marketplaceService.installTemplate(id, body.workspaceId, auth.userId);
  }

  // ─── TASK-079: Ratings ───────────────────────────────────────────────────

  /**
   * POST /v1/marketplace/templates/:id/rate
   * Rate a published template. One rating per user per template.
   * Sending an updated rating uses the same endpoint with upsert semantics:
   * if a rating already exists, it updates it instead of throwing a conflict.
   */
  @Post('templates/:id/rate')
  @HttpCode(HttpStatus.CREATED)
  async rateTemplate(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(RateTemplateDtoSchema)) body: RateTemplateDto,
  ) {
    // Try to create; if conflict, update instead (upsert semantics for the endpoint)
    try {
      return await this.marketplaceService.rateTemplate(id, auth.userId, body.rating, body.review);
    } catch (err: unknown) {
      // If the user already rated, update instead
      const nestErr = err as { status?: number };
      if (nestErr?.status === 409) {
        return this.marketplaceService.updateRating(id, auth.userId, body.rating, body.review);
      }
      throw err;
    }
  }

  /**
   * GET /v1/marketplace/templates/:id/ratings
   * List ratings for a published template.
   */
  @Get('templates/:id/ratings')
  async getTemplateRatings(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(GetRatingsQueryDtoSchema)) query: GetRatingsQueryDto,
  ) {
    return this.marketplaceService.getTemplateRatings(id, {
      page: query.page,
      perPage: query.perPage,
    });
  }
}
