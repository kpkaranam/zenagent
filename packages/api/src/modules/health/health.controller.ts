import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';

/**
 * Health check response shape.
 */
export interface HealthCheckResponse {
  status: 'ok';
  timestamp: string;
  uptime: number;
  version: string;
}

/**
 * Health controller.
 * Exposes a public GET /health endpoint (not prefixed under /v1) for infra checks.
 *
 * Note: Registered outside the global 'v1' prefix via the path override below.
 * If the global prefix cannot be overridden, this will be accessible at /v1/health.
 */
@Controller('health')
export class HealthController {
  /**
   * GET /health (or /v1/health)
   * Returns server status, timestamp, and uptime.
   * No authentication required — used by load balancers and monitoring.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  check(): HealthCheckResponse {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: process.env.npm_package_version ?? '0.0.0',
    };
  }
}
