import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser, AuthenticatedUser } from '../../common/decorators/current-user.decorator.js';
import { AgentsService } from './agents.service.js';

/**
 * Agents controller.
 *
 * Routes (relative to global /v1 prefix):
 *   POST   /agents                            - Create agent
 *   GET    /agents                            - List agents in workspace
 *   GET    /agents/:id                        - Get agent detail
 *   PATCH  /agents/:id                        - Update agent metadata
 *   DELETE /agents/:id                        - Archive agent (soft delete)
 *   POST   /agents/:id/deploy                 - Deploy agent (new version)
 *   GET    /agents/:id/versions               - List all versions
 *   GET    /agents/:id/versions/:version      - Get specific version
 *   POST   /agents/:id/rollback               - Rollback to a prior version
 */
@Controller('agents')
@UseGuards(AuthGuard)
export class AgentsController {
  constructor(private readonly agentsService: AgentsService) {}

  /** POST /v1/agents */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    // TODO: implement
    return {
      id: 'stub-agent-id',
      name: body['name'],
      slug: 'stub-slug',
      description: body['description'],
      status: 'draft',
      activeVersionId: null,
      workspaceId: user.workspaceId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  /** GET /v1/agents */
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    // TODO: implement
    return { data: [], workspaceId: user.workspaceId };
  }

  /** GET /v1/agents/:id */
  @Get(':id')
  async getById(@Param('id') id: string) {
    // TODO: implement
    return { id, status: 'draft' };
  }

  /** PATCH /v1/agents/:id */
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    // TODO: implement
    return { id, ...body, updatedAt: new Date().toISOString() };
  }

  /** DELETE /v1/agents/:id */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async archive(@Param('id') id: string) {
    // TODO: implement (soft delete — set status to 'archived')
    void id;
  }

  /** POST /v1/agents/:id/deploy */
  @Post(':id/deploy')
  @HttpCode(HttpStatus.CREATED)
  async deploy(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    // TODO: implement
    return {
      id: 'stub-version-id',
      agentId: id,
      version: 1,
      status: 'active',
      commitMessage: body['commitMessage'],
      deployedBy: user.id,
      createdAt: new Date().toISOString(),
    };
  }

  /** GET /v1/agents/:id/versions */
  @Get(':id/versions')
  async listVersions(@Param('id') id: string) {
    // TODO: implement
    return { data: [], agentId: id };
  }

  /** GET /v1/agents/:id/versions/:version */
  @Get(':id/versions/:version')
  async getVersion(
    @Param('id') id: string,
    @Param('version') version: string,
  ) {
    // TODO: implement
    return { agentId: id, version: Number(version) };
  }

  /** POST /v1/agents/:id/rollback */
  @Post(':id/rollback')
  async rollback(
    @Param('id') id: string,
    @Body() body: { targetVersion: number },
  ) {
    // TODO: implement
    return { agentId: id, rolledBackTo: body.targetVersion };
  }
}
