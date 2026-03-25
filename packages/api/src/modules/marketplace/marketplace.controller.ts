import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser, AuthenticatedUser } from '../../common/decorators/current-user.decorator.js';
import { MarketplaceService } from './marketplace.service.js';

/**
 * Marketplace controller.
 *
 * Routes (relative to global /v1 prefix):
 *   GET  /marketplace/templates              - Browse templates (paginated, filterable)
 *   GET  /marketplace/templates/:slug        - Get template detail
 *   POST /marketplace/templates/:id/install  - Install template to workspace
 *   POST /marketplace/templates              - Submit a new template
 *   POST /marketplace/templates/:id/rate     - Rate a template
 */
@Controller('marketplace')
@UseGuards(AuthGuard)
export class MarketplaceController {
  constructor(private readonly marketplaceService: MarketplaceService) {}

  /** GET /v1/marketplace/templates */
  @Get('templates')
  async browseTemplates(
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    // TODO: implement
    void category; void search; void sort; void page; void limit;
    return { data: [], total: 0, page: 1, limit: 20 };
  }

  /** GET /v1/marketplace/templates/:slug */
  @Get('templates/:slug')
  async getTemplate(@Param('slug') slug: string) {
    // TODO: implement
    return { slug };
  }

  /** POST /v1/marketplace/templates/:id/install */
  @Post('templates/:id/install')
  @HttpCode(HttpStatus.CREATED)
  async installTemplate(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    // TODO: implement — clone template config into a new agent in user's workspace
    return {
      templateId: id,
      agentId: 'stub-created-agent-id',
      workspaceId: user.workspaceId,
      installedAt: new Date().toISOString(),
    };
  }

  /** POST /v1/marketplace/templates */
  @Post('templates')
  @HttpCode(HttpStatus.CREATED)
  async submitTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    // TODO: implement — create template with 'pending' status for review
    return {
      id: 'stub-template-id',
      authorId: user.id,
      status: 'pending',
      ...body,
      createdAt: new Date().toISOString(),
    };
  }

  /** POST /v1/marketplace/templates/:id/rate */
  @Post('templates/:id/rate')
  @HttpCode(HttpStatus.CREATED)
  async rateTemplate(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { rating: number; review?: string },
  ) {
    // TODO: implement
    return {
      templateId: id,
      userId: user.id,
      rating: body.rating,
      review: body.review,
      createdAt: new Date().toISOString(),
    };
  }
}
