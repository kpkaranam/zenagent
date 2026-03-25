import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';

/**
 * Health module.
 * Provides a public /health endpoint for load balancer and uptime checks.
 */
@Module({
  controllers: [HealthController],
})
export class HealthModule {}
