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
  BadRequestException,
} from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { RequestAuth } from '../../common/decorators/current-user.decorator.js';
import { WorkspacesService } from './workspaces.service.js';

/**
 * Workspaces controller.
 *
 * Routes (relative to global /v1 prefix):
 *   POST   /workspaces                         - Create workspace
 *   GET    /workspaces                         - List user's workspaces
 *   GET    /workspaces/:id                     - Get workspace details
 *   PATCH  /workspaces/:id                     - Update workspace (owner/editor)
 *   GET    /workspaces/:id/members             - List workspace members
 *   POST   /workspaces/:id/members             - Invite member (owner/editor)
 *   PATCH  /workspaces/:id/members/:userId     - Update member role (owner)
 *   DELETE /workspaces/:id/members/:userId     - Remove member (owner)
 */
@Controller()
@UseGuards(AuthGuard)
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  /**
   * POST /v1/workspaces
   * Create a new workspace. The authenticated user becomes the owner.
   */
  @Post('workspaces')
  @HttpCode(HttpStatus.CREATED)
  async createWorkspace(
    @CurrentUser() auth: RequestAuth,
    @Body() body: { name: string; slug?: string },
  ) {
    if (!body.name?.trim()) {
      throw new BadRequestException('name is required');
    }

    const workspace = await this.workspacesService.createWorkspace(auth.userId, {
      name: body.name,
      slug: body.slug,
    });

    return workspace;
  }

  /**
   * GET /v1/workspaces
   * List all workspaces the authenticated user belongs to.
   */
  @Get('workspaces')
  async listWorkspaces(@CurrentUser() auth: RequestAuth) {
    const data = await this.workspacesService.listWorkspaces(auth.userId);
    return { data };
  }

  /**
   * GET /v1/workspaces/:id
   * Get a workspace by ID. The caller must be a member.
   */
  @Get('workspaces/:id')
  async getWorkspace(@Param('id') id: string, @CurrentUser() auth: RequestAuth) {
    // Verify membership before returning details
    await this.workspacesService.assertMembership(id, auth.userId);
    const workspace = await this.workspacesService.getWorkspace(id);
    return workspace;
  }

  /**
   * PATCH /v1/workspaces/:id
   * Update workspace name/slug. Requires owner or editor role.
   */
  @Patch('workspaces/:id')
  async updateWorkspace(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body() body: { name?: string; slug?: string },
  ) {
    await this.workspacesService.assertRole(id, auth.userId, ['owner', 'editor']);
    const workspace = await this.workspacesService.updateWorkspace(id, body);
    return workspace;
  }

  /**
   * GET /v1/workspaces/:id/members
   * List all members of a workspace. The caller must be a member.
   */
  @Get('workspaces/:id/members')
  async getMembers(@Param('id') id: string, @CurrentUser() auth: RequestAuth) {
    await this.workspacesService.assertMembership(id, auth.userId);
    const data = await this.workspacesService.getMembers(id);
    return { data };
  }

  /**
   * POST /v1/workspaces/:id/members
   * Invite a user to the workspace by email. Requires owner or editor role.
   */
  @Post('workspaces/:id/members')
  @HttpCode(HttpStatus.CREATED)
  async inviteMember(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
    @Body() body: { email: string; role?: string },
  ) {
    if (!body.email?.trim()) {
      throw new BadRequestException('email is required');
    }

    await this.workspacesService.assertRole(id, auth.userId, ['owner', 'editor']);
    const membership = await this.workspacesService.inviteMember(
      id,
      body.email,
      body.role ?? 'editor',
    );
    return membership;
  }

  /**
   * PATCH /v1/workspaces/:id/members/:userId
   * Change an existing member's role. Requires owner role.
   */
  @Patch('workspaces/:id/members/:userId')
  async updateMemberRole(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @CurrentUser() auth: RequestAuth,
    @Body() body: { role: string },
  ) {
    if (!body.role?.trim()) {
      throw new BadRequestException('role is required');
    }

    await this.workspacesService.assertRole(id, auth.userId, ['owner']);
    await this.workspacesService.updateMemberRole(id, userId, body.role);
    return { workspaceId: id, userId, role: body.role };
  }

  /**
   * DELETE /v1/workspaces/:id/members/:userId
   * Remove a member from a workspace. Requires owner role.
   * Cannot remove the last owner.
   */
  @Delete('workspaces/:id/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMember(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @CurrentUser() auth: RequestAuth,
  ): Promise<void> {
    await this.workspacesService.assertRole(id, auth.userId, ['owner']);
    await this.workspacesService.removeMember(id, userId);
  }
}
