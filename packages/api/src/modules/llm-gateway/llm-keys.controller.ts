/**
 * LLM provider keys controller.
 *
 * All endpoints require an authenticated session via AuthGuard.
 * workspaceId is always extracted from request.auth (session), never from the
 * request body, to prevent cross-workspace key disclosure or manipulation.
 *
 * Routes (relative to global /v1 prefix):
 *   POST   /llm-keys              - Store a new provider key
 *   GET    /llm-keys              - List all provider keys (masked)
 *   DELETE /llm-keys/:id          - Delete a provider key
 *   PATCH  /llm-keys/:id/default  - Promote a key to default for its provider
 */
import {
  Controller,
  Get,
  Post,
  Delete,
  Patch,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { RequestAuth } from '../../common/decorators/current-user.decorator.js';
import { LlmKeysService } from './llm-keys.service.js';
import { LLM_PROVIDERS } from '@zenagent/db';
import type { LlmProviderEnum } from '@zenagent/db';

/** Zod schema validating the provider field. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const providerSchema = z.enum(LLM_PROVIDERS as unknown as [LlmProviderEnum, ...LlmProviderEnum[]]);

/** Request body for POST /llm-keys */
const storeLlmKeyBody = z.object({
  provider: providerSchema,
  key: z.string().min(1, 'key must not be empty'),
});

/**
 * Guard helper: ensures workspaceId is present in the session.
 * Throws ForbiddenException if the session lacks workspace context.
 */
function requireWorkspace(auth: RequestAuth): string {
  if (!auth.workspaceId) {
    throw new ForbiddenException(
      'No workspace associated with this session. Join or create a workspace first.',
    );
  }
  return auth.workspaceId;
}

@Controller('llm-keys')
@UseGuards(AuthGuard)
export class LlmKeysController {
  constructor(private readonly llmKeysService: LlmKeysService) {}

  /**
   * POST /v1/llm-keys
   * Store a new encrypted LLM provider API key for the session workspace.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async storeKey(
    @CurrentUser() auth: RequestAuth,
    @Body() rawBody: unknown,
  ) {
    const workspaceId = requireWorkspace(auth);

    const parseResult = storeLlmKeyBody.safeParse(rawBody);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.flatten());
    }

    const { provider, key } = parseResult.data;

    return this.llmKeysService.storeKey(workspaceId, auth.userId, provider, key);
  }

  /**
   * GET /v1/llm-keys
   * List all LLM provider keys for the session workspace (masked, no raw keys).
   */
  @Get()
  async listKeys(@CurrentUser() auth: RequestAuth) {
    const workspaceId = requireWorkspace(auth);
    const data = await this.llmKeysService.listKeys(workspaceId);
    return { data };
  }

  /**
   * DELETE /v1/llm-keys/:id
   * Delete an LLM provider key by ID, scoped to the session workspace.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteKey(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
  ) {
    const workspaceId = requireWorkspace(auth);
    await this.llmKeysService.deleteKey(id, workspaceId, auth.userId);
  }

  /**
   * PATCH /v1/llm-keys/:id/default
   * Promote the specified key to the default for its provider within the workspace.
   */
  @Patch(':id/default')
  async setDefault(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
  ) {
    const workspaceId = requireWorkspace(auth);
    return this.llmKeysService.setDefault(id, workspaceId, auth.userId);
  }
}
