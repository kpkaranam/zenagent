/**
 * Webhooks controller.
 *
 * Authenticated management routes (under global /v1 prefix):
 *   POST   /v1/webhooks                        - Create endpoint
 *   GET    /v1/webhooks                        - List endpoints (workspace-scoped)
 *   GET    /v1/webhooks/:id                    - Get endpoint
 *   PATCH  /v1/webhooks/:id                    - Update endpoint
 *   DELETE /v1/webhooks/:id                    - Delete endpoint
 *   POST   /v1/webhooks/:id/regenerate-secret  - Regenerate HMAC secret
 *   GET    /v1/webhooks/:id/events             - List events with filtering
 *   POST   /v1/webhooks/:id/events/:eventId/retry - Manual event retry
 */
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
import { z } from 'zod';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { RequestAuth } from '../../common/decorators/current-user.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { WebhooksService } from './webhooks.service.js';
import {
  CreateEndpointDtoSchema,
  UpdateEndpointDtoSchema,
  ListEndpointsQueryDtoSchema,
  ListEventsQueryDtoSchema,
} from './webhooks.dto.js';
import type {
  UpdateEndpointDto,
  ListEndpointsQueryDto,
  ListEventsQueryDto,
} from './webhooks.dto.js';

// ---------------------------------------------------------------------------
// Extended create schema (management API takes agentId in the body)
// ---------------------------------------------------------------------------

const CreateEndpointWithAgentDtoSchema = CreateEndpointDtoSchema.extend({
  agentId: z.string().uuid('agentId must be a valid UUID'),
});

type CreateEndpointWithAgentDto = z.infer<typeof CreateEndpointWithAgentDtoSchema>;

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

@Controller('webhooks')
@UseGuards(AuthGuard)
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  /**
   * POST /v1/webhooks
   * Create a new webhook endpoint for an agent trigger.
   * The agentId is taken from the request body alongside name and triggerName.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createEndpoint(
    @CurrentUser() auth: RequestAuth,
    @Body(new ZodValidationPipe(CreateEndpointWithAgentDtoSchema))
    body: CreateEndpointWithAgentDto,
  ) {
    return this.webhooksService.createEndpoint(body.agentId, auth.workspaceId!, {
      name: body.name,
      triggerName: body.triggerName,
    });
  }

  /**
   * GET /v1/webhooks
   * List all webhook endpoints for the workspace, optionally filtered by agentId.
   */
  @Get()
  async listEndpoints(
    @CurrentUser() auth: RequestAuth,
    @Query(new ZodValidationPipe(ListEndpointsQueryDtoSchema)) query: ListEndpointsQueryDto,
  ) {
    return this.webhooksService.listEndpoints(auth.workspaceId!, query);
  }

  /**
   * GET /v1/webhooks/:id
   * Get a single webhook endpoint by ID.
   */
  @Get(':id')
  async getEndpoint(@CurrentUser() auth: RequestAuth, @Param('id') id: string) {
    return this.webhooksService.getEndpoint(id, auth.workspaceId!);
  }

  /**
   * PATCH /v1/webhooks/:id
   * Update endpoint name, active state, or rate limit.
   */
  @Patch(':id')
  async updateEndpoint(
    @CurrentUser() auth: RequestAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateEndpointDtoSchema)) body: UpdateEndpointDto,
  ) {
    return this.webhooksService.updateEndpoint(id, auth.workspaceId!, body);
  }

  /**
   * DELETE /v1/webhooks/:id
   * Delete a webhook endpoint (and its events via DB cascade).
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteEndpoint(@CurrentUser() auth: RequestAuth, @Param('id') id: string) {
    await this.webhooksService.deleteEndpoint(id, auth.workspaceId!);
  }

  /**
   * POST /v1/webhooks/:id/regenerate-secret
   * Generate a new HMAC secret for the endpoint.
   * The new raw secret is returned once and is never shown again.
   */
  @Post(':id/regenerate-secret')
  async regenerateSecret(@CurrentUser() auth: RequestAuth, @Param('id') id: string) {
    return this.webhooksService.regenerateSecret(id, auth.workspaceId!);
  }

  /**
   * GET /v1/webhooks/:id/events
   * List events for an endpoint with optional status filter and pagination.
   */
  @Get(':id/events')
  async listEvents(
    @CurrentUser() auth: RequestAuth,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(ListEventsQueryDtoSchema)) query: ListEventsQueryDto,
  ) {
    return this.webhooksService.getEndpointEvents(id, auth.workspaceId!, query);
  }

  /**
   * POST /v1/webhooks/:id/events/:eventId/retry
   * Manually retry a failed or dead_letter event.
   */
  @Post(':id/events/:eventId/retry')
  async retryEvent(
    @CurrentUser() auth: RequestAuth,
    @Param('id') _id: string,
    @Param('eventId') eventId: string,
  ) {
    // Stub executor — full AgentExecutor wiring is handled in a later sprint
    const stubExecutor = async (_agentId: string, message: string): Promise<string> => {
      return `Agent processed: ${message.slice(0, 100)}`;
    };

    return this.webhooksService.retryEvent(eventId, auth.workspaceId!, stubExecutor);
  }
}
