import { describe, it, expect, beforeAll } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  let controller: HealthController;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('GET /health returns status ok', () => {
    const result = controller.check();

    expect(result.status).toBe('ok');
  });

  it('GET /health returns a valid ISO timestamp', () => {
    const result = controller.check();

    expect(new Date(result.timestamp).toISOString()).toBe(result.timestamp);
  });

  it('GET /health returns a non-negative uptime', () => {
    const result = controller.check();

    expect(result.uptime).toBeGreaterThanOrEqual(0);
  });

  it('GET /health returns a version string', () => {
    const result = controller.check();

    expect(typeof result.version).toBe('string');
  });
});
