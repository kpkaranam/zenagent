import { Module } from '@nestjs/common';
import { AgentsController } from './agents.controller.js';
import { AgentsService } from './agents.service.js';
import { DeployService } from './deploy.service.js';

/**
 * Agents module.
 * Handles agent CRUD, versioning, deployment, and rollback.
 */
@Module({
  controllers: [AgentsController],
  providers: [AgentsService, DeployService],
  exports: [AgentsService, DeployService],
})
export class AgentsModule {}
