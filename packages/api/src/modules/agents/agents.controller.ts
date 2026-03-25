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
import { AgentsService } from './agents.service.js';
import { DeployService } from './deploy.service.js';
import {
  CreateAgentDtoSchema,
  UpdateAgentDtoSchema,
  ListAgentsQueryDtoSchema,
  DeployAgentDtoSchema,
  RollbackAgentDtoSchema,
  DeploymentHistoryQueryDtoSchema,
} from './agents.dto.js';
import type {
  CreateAgentDto,
  UpdateAgentDto,
  ListAgentsQueryDto,
  DeployAgentDto,
  RollbackAgentDto,
  DeploymentHistoryQueryDto,
} from './agents.dto.js';

/**
 * Agents controller.
 *
 * Routes (relative to global /v1 prefix):
 *   POST   /agents                                       - Create agent
 *   GET    /agents                                       - List agents (scoped to workspace)
 *   GET    /agents/:id                                   - Get agent with active version
 *   PATCH  /agents/:id                                   - Update agent metadata / config
 *   DELETE /agents/:id                                   - Archive agent (soft delete)
 *   GET    /agents/:id/versions                          - List all versions
 *   GET    /agents/:id/versions/:versionId               - Get specific version
 *   POST   /agents/:id/versions/:versionId/activate      - Activate a version
 *   POST   /agents/:id/deploy                            - Deploy agent (optionally a specific version)
 *   POST   /agents/:id/rollback                          - Rollback to a previous version
 *   GET    /agents/:id/deployment                        - Get deployment status
 *   GET    /agents/:id/deployment/history                - Get deployment history
 */
@Controller('agents')
@UseGuards(AuthGuard)
export class AgentsController {
  constructor(
    private readonly agentsService: AgentsService,
    private readonly deployService: DeployService,
  ) {}

  /**
   * POST /v1/agents
   * Create a new agent and an initial draft version.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(CreateAgentDtoSchema)) body: CreateAgentDto,
  ) {
    const agent = await this.agentsService.createAgent(
      auth.workspaceId!,
      auth.userId,
      body,
    );
    return agent;
  }

  /**
   * GET /v1/agents
   * List all agents in the authenticated workspace.
   * Supports: status filter, name search, pagination (page, perPage).
   */
  @Get()
  async list(
    @CurrentUser() auth: RequestAuth,
    @Query(new ZodValidationPipe(ListAgentsQueryDtoSchema)) query: ListAgentsQueryDto,
  ) {
    const result = await this.agentsService.listAgents(auth.workspaceId!, query);
    return result;
  }

  /**
   * GET /v1/agents/:id
   * Get a single agent with its active version config.
   */
  @Get(':id')
  async getById(@Param('id') id: string, @CurrentUser() auth: RequestAuth) {
    const agent = await this.agentsService.getAgent(id, auth.workspaceId!);
    return agent;
  }

  /**
   * PATCH /v1/agents/:id
   * Update agent metadata (name, description) and/or config.
   * When config changes, a new version is automatically created.
   */
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(UpdateAgentDtoSchema)) body: UpdateAgentDto,
  ) {
    const agent = await this.agentsService.updateAgent(id, auth.workspaceId!, body);
    return agent;
  }

  /**
   * DELETE /v1/agents/:id
   * Soft-delete an agent by setting its status to 'archived'.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async archive(@Param('id') id: string, @CurrentUser() auth: RequestAuth): Promise<void> {
    await this.agentsService.deleteAgent(id, auth.workspaceId!);
  }

  /**
   * GET /v1/agents/:id/versions
   * List all versions for the given agent, ordered by version number ascending.
   */
  @Get(':id/versions')
  async listVersions(@Param('id') id: string, @CurrentUser() auth: RequestAuth) {
    const versions = await this.agentsService.getAgentVersions(id, auth.workspaceId!);
    return { data: versions };
  }

  /**
   * GET /v1/agents/:id/versions/:versionId
   * Get a specific version of an agent by its UUID.
   */
  @Get(':id/versions/:versionId')
  async getVersion(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @CurrentUser() auth: RequestAuth,
  ) {
    const version = await this.agentsService.getAgentVersion(id, versionId, auth.workspaceId!);
    return version;
  }

  /**
   * POST /v1/agents/:id/versions/:versionId/activate
   * Activate a specific version, making it the live configuration for the agent.
   */
  @Post(':id/versions/:versionId/activate')
  @HttpCode(HttpStatus.OK)
  async activateVersion(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @CurrentUser() auth: RequestAuth,
  ) {
    const agent = await this.agentsService.activateVersion(
      id,
      versionId,
      auth.workspaceId!,
      auth.userId,
    );
    return agent;
  }

  // ─── Deployment endpoints ─────────────────────────────────────────────────

  /**
   * POST /v1/agents/:id/deploy
   * Deploy an agent version.  Defaults to the latest version unless versionId
   * is provided in the request body.
   */
  @Post(':id/deploy')
  @HttpCode(HttpStatus.OK)
  async deploy(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(DeployAgentDtoSchema)) body: DeployAgentDto,
  ) {
    return this.deployService.deploy(id, auth.workspaceId!, auth.userId, {
      versionId: body.versionId,
      commitMessage: body.commitMessage,
    });
  }

  /**
   * POST /v1/agents/:id/rollback
   * Roll back an agent to a specific version number.
   */
  @Post(':id/rollback')
  @HttpCode(HttpStatus.OK)
  async rollback(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(RollbackAgentDtoSchema)) body: RollbackAgentDto,
  ) {
    return this.deployService.rollback(id, auth.workspaceId!, auth.userId, body.version);
  }

  /**
   * GET /v1/agents/:id/deployment
   * Get the current deployment status of an agent.
   */
  @Get(':id/deployment')
  async getDeploymentStatus(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
  ) {
    return this.deployService.getDeploymentStatus(id, auth.workspaceId!);
  }

  /**
   * GET /v1/agents/:id/deployment/history
   * Get the deployment history for an agent, newest first.
   * Supports query params: limit, offset.
   */
  @Get(':id/deployment/history')
  async getDeploymentHistory(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Query(new ZodValidationPipe(DeploymentHistoryQueryDtoSchema))
    query: DeploymentHistoryQueryDto,
  ) {
    const history = await this.deployService.getDeploymentHistory(id, auth.workspaceId!, {
      limit: query.limit,
      offset: query.offset,
    });
    return { data: history };
  }
}
