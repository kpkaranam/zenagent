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
import { WorkspacesService } from './workspaces.service.js';

/**
 * Workspaces controller.
 *
 * Routes (relative to global /v1 prefix):
 *   GET    /workspaces                              - List user's workspaces
 *   POST   /workspaces                              - Create workspace
 *   GET    /workspaces/:id                          - Get workspace details
 *   PATCH  /workspaces/:id                          - Update workspace (owner)
 *   POST   /workspaces/:id/members                  - Invite member (owner)
 *   PATCH  /workspaces/:id/members/:userId          - Update member role (owner)
 *   DELETE /workspaces/:id/members/:userId          - Remove member (owner)
 *
 * LLM provider key routes:
 *   POST   /settings/llm-keys                       - Store LLM provider key (owner)
 *   GET    /settings/llm-keys                       - List configured providers
 *   DELETE /settings/llm-keys/:provider             - Remove provider key (owner)
 */
@Controller()
@UseGuards(AuthGuard)
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  /** GET /v1/workspaces */
  @Get('workspaces')
  async listWorkspaces(@CurrentUser() user: AuthenticatedUser) {
    // TODO: implement — return workspaces where user is a member
    return { data: [], userId: user.id };
  }

  /** POST /v1/workspaces */
  @Post('workspaces')
  @HttpCode(HttpStatus.CREATED)
  async createWorkspace(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { name: string; slug?: string },
  ) {
    // TODO: implement
    return {
      id: 'stub-workspace-id',
      name: body.name,
      slug: body.slug ?? 'stub-slug',
      plan: 'free',
      ownerId: user.id,
      createdAt: new Date().toISOString(),
    };
  }

  /** GET /v1/workspaces/:id */
  @Get('workspaces/:id')
  async getWorkspace(@Param('id') id: string) {
    // TODO: implement
    return { id };
  }

  /** PATCH /v1/workspaces/:id */
  @Patch('workspaces/:id')
  async updateWorkspace(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    // TODO: implement
    return { id, ...body };
  }

  /** POST /v1/workspaces/:id/members */
  @Post('workspaces/:id/members')
  @HttpCode(HttpStatus.CREATED)
  async inviteMember(
    @Param('id') workspaceId: string,
    @Body() body: { email: string; role?: string },
  ) {
    // TODO: implement — send invite email via Clerk or SendGrid
    return {
      workspaceId,
      email: body.email,
      role: body.role ?? 'editor',
      status: 'invited',
      createdAt: new Date().toISOString(),
    };
  }

  /** PATCH /v1/workspaces/:id/members/:userId */
  @Patch('workspaces/:id/members/:userId')
  async updateMemberRole(
    @Param('id') workspaceId: string,
    @Param('userId') userId: string,
    @Body() body: { role: string },
  ) {
    // TODO: implement
    return { workspaceId, userId, role: body.role };
  }

  /** DELETE /v1/workspaces/:id/members/:userId */
  @Delete('workspaces/:id/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMember(
    @Param('id') _workspaceId: string,
    @Param('userId') _userId: string,
  ) {
    // TODO: implement
  }

  /** POST /v1/settings/llm-keys */
  @Post('settings/llm-keys')
  @HttpCode(HttpStatus.CREATED)
  async storeLlmKey(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { provider: string; key: string },
  ) {
    // TODO: implement — encrypt key with AES-256 before storing
    return {
      provider: body.provider,
      workspaceId: user.workspaceId,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
  }

  /** GET /v1/settings/llm-keys */
  @Get('settings/llm-keys')
  async listLlmKeys(@CurrentUser() user: AuthenticatedUser) {
    // TODO: implement — return provider names without keys
    return { data: [], workspaceId: user.workspaceId };
  }

  /** DELETE /v1/settings/llm-keys/:provider */
  @Delete('settings/llm-keys/:provider')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeLlmKey(
    @Param('provider') _provider: string,
    @CurrentUser() _user: AuthenticatedUser,
  ) {
    // TODO: implement
  }
}
