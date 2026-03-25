import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Test } from '@nestjs/testing';
import { AppConfigService } from './config.module.js';

const VALID_ENV = {
  NODE_ENV: 'development',
  PORT: '3001',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/zenagent',
  REDIS_URL: 'redis://localhost:6379',
  CLERK_SECRET_KEY: 'sk_test_secret',
  CLERK_PUBLISHABLE_KEY: 'pk_test_publishable',
  FRONTEND_URL: 'http://localhost:3000',
  API_URL: 'http://localhost:3001',
  LLM_KEY_ENCRYPTION_SECRET: 'test-encryption-secret-32-chars!!',
};

describe('AppConfigService', () => {
  let service: AppConfigService;

  beforeEach(async () => {
    // Stub required env vars before constructing the service
    vi.stubEnv('NODE_ENV', VALID_ENV.NODE_ENV);
    vi.stubEnv('PORT', VALID_ENV.PORT);
    vi.stubEnv('DATABASE_URL', VALID_ENV.DATABASE_URL);
    vi.stubEnv('REDIS_URL', VALID_ENV.REDIS_URL);
    vi.stubEnv('CLERK_SECRET_KEY', VALID_ENV.CLERK_SECRET_KEY);
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', VALID_ENV.CLERK_PUBLISHABLE_KEY);
    vi.stubEnv('FRONTEND_URL', VALID_ENV.FRONTEND_URL);
    vi.stubEnv('API_URL', VALID_ENV.API_URL);
    vi.stubEnv('LLM_KEY_ENCRYPTION_SECRET', VALID_ENV.LLM_KEY_ENCRYPTION_SECRET);

    const moduleRef = await Test.createTestingModule({
      providers: [AppConfigService],
    }).compile();

    service = moduleRef.get(AppConfigService);
  });

  it('exposes the correct nodeEnv', () => {
    expect(service.nodeEnv).toBe('development');
  });

  it('exposes the correct port as a number', () => {
    expect(service.port).toBe(3001);
    expect(typeof service.port).toBe('number');
  });

  it('isProduction returns false in development', () => {
    expect(service.isProduction).toBe(false);
  });

  it('isTest returns false in development', () => {
    expect(service.isTest).toBe(false);
  });

  it('exposes databaseUrl', () => {
    expect(service.databaseUrl).toBe(VALID_ENV.DATABASE_URL);
  });

  it('exposes redisUrl', () => {
    expect(service.redisUrl).toBe(VALID_ENV.REDIS_URL);
  });

  it('exposes clerkSecretKey', () => {
    expect(service.clerkSecretKey).toBe(VALID_ENV.CLERK_SECRET_KEY);
  });

  it('exposes clerkPublishableKey', () => {
    expect(service.clerkPublishableKey).toBe(VALID_ENV.CLERK_PUBLISHABLE_KEY);
  });

  it('exposes frontendUrl', () => {
    expect(service.frontendUrl).toBe(VALID_ENV.FRONTEND_URL);
  });

  it('exposes apiUrl', () => {
    expect(service.apiUrl).toBe(VALID_ENV.API_URL);
  });

  it('returns undefined for optional keys when not set', () => {
    expect(service.openaiApiKey).toBeUndefined();
    expect(service.anthropicApiKey).toBeUndefined();
    expect(service.clerkWebhookSecret).toBeUndefined();
  });

  it('defaults awsRegion to us-east-1', () => {
    expect(service.awsRegion).toBe('us-east-1');
  });
});

describe('AppConfigService — production flag', () => {
  it('isProduction returns true when NODE_ENV is production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('PORT', '3001');
    vi.stubEnv('DATABASE_URL', 'postgresql://user:pass@localhost:5432/zenagent');
    vi.stubEnv('REDIS_URL', 'redis://localhost:6379');
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_test_secret');
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', 'pk_test_publishable');
    vi.stubEnv('LLM_KEY_ENCRYPTION_SECRET', VALID_ENV.LLM_KEY_ENCRYPTION_SECRET);

    const moduleRef = await Test.createTestingModule({
      providers: [AppConfigService],
    }).compile();

    const svc = moduleRef.get(AppConfigService);
    expect(svc.isProduction).toBe(true);
  });

  it('isTest returns true when NODE_ENV is test', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('PORT', '3001');
    vi.stubEnv('DATABASE_URL', 'postgresql://user:pass@localhost:5432/zenagent');
    vi.stubEnv('REDIS_URL', 'redis://localhost:6379');
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_test_secret');
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', 'pk_test_publishable');
    vi.stubEnv('LLM_KEY_ENCRYPTION_SECRET', VALID_ENV.LLM_KEY_ENCRYPTION_SECRET);

    const moduleRef = await Test.createTestingModule({
      providers: [AppConfigService],
    }).compile();

    const svc = moduleRef.get(AppConfigService);
    expect(svc.isTest).toBe(true);
  });
});
