import { describe, it, expect, vi, afterEach } from 'vitest';

// We import validateEnv lazily inside each test so we can control process.env
// without module-level caching issues.

const VALID_ENV = {
  NODE_ENV: 'development',
  PORT: '3001',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/zenagent',
  REDIS_URL: 'redis://localhost:6379',
  CLERK_SECRET_KEY: 'sk_test_secret',
  CLERK_PUBLISHABLE_KEY: 'pk_test_publishable',
  FRONTEND_URL: 'http://localhost:3000',
  API_URL: 'http://localhost:3001',
  // Must be >= 32 chars as required by the encryption key schema
  LLM_KEY_ENCRYPTION_SECRET: 'test-encryption-secret-32-chars!!',
};

describe('validateEnv', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns parsed env when all required variables are present', async () => {
    vi.stubEnv('NODE_ENV', VALID_ENV.NODE_ENV);
    vi.stubEnv('PORT', VALID_ENV.PORT);
    vi.stubEnv('DATABASE_URL', VALID_ENV.DATABASE_URL);
    vi.stubEnv('REDIS_URL', VALID_ENV.REDIS_URL);
    vi.stubEnv('CLERK_SECRET_KEY', VALID_ENV.CLERK_SECRET_KEY);
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', VALID_ENV.CLERK_PUBLISHABLE_KEY);
    vi.stubEnv('LLM_KEY_ENCRYPTION_SECRET', VALID_ENV.LLM_KEY_ENCRYPTION_SECRET);

    const { validateEnv } = await import('./env.js');
    const env = validateEnv();

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3001);
    expect(env.DATABASE_URL).toBe(VALID_ENV.DATABASE_URL);
    expect(env.REDIS_URL).toBe(VALID_ENV.REDIS_URL);
    expect(env.CLERK_SECRET_KEY).toBe(VALID_ENV.CLERK_SECRET_KEY);
    expect(env.CLERK_PUBLISHABLE_KEY).toBe(VALID_ENV.CLERK_PUBLISHABLE_KEY);
  });

  it('coerces PORT from string to number', async () => {
    vi.stubEnv('PORT', '4000');
    vi.stubEnv('DATABASE_URL', VALID_ENV.DATABASE_URL);
    vi.stubEnv('REDIS_URL', VALID_ENV.REDIS_URL);
    vi.stubEnv('CLERK_SECRET_KEY', VALID_ENV.CLERK_SECRET_KEY);
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', VALID_ENV.CLERK_PUBLISHABLE_KEY);
    vi.stubEnv('LLM_KEY_ENCRYPTION_SECRET', VALID_ENV.LLM_KEY_ENCRYPTION_SECRET);

    const { validateEnv } = await import('./env.js');
    const env = validateEnv();

    expect(env.PORT).toBe(4000);
    expect(typeof env.PORT).toBe('number');
  });

  it('applies default value for PORT when not present in env', async () => {
    // Ensure PORT is not set at all by deleting it from process.env.
    // vi.stubEnv sets to empty string which coerces to 0 via Number(''),
    // so we unset the key entirely to trigger the Zod default.
    delete process.env['PORT'];
    vi.stubEnv('DATABASE_URL', VALID_ENV.DATABASE_URL);
    vi.stubEnv('REDIS_URL', VALID_ENV.REDIS_URL);
    vi.stubEnv('CLERK_SECRET_KEY', VALID_ENV.CLERK_SECRET_KEY);
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', VALID_ENV.CLERK_PUBLISHABLE_KEY);
    vi.stubEnv('LLM_KEY_ENCRYPTION_SECRET', VALID_ENV.LLM_KEY_ENCRYPTION_SECRET);

    const { validateEnv } = await import('./env.js');
    const env = validateEnv();

    expect(env.PORT).toBe(3001);
  });

  it('applies default value for AWS_REGION when not set', async () => {
    vi.stubEnv('DATABASE_URL', VALID_ENV.DATABASE_URL);
    vi.stubEnv('REDIS_URL', VALID_ENV.REDIS_URL);
    vi.stubEnv('CLERK_SECRET_KEY', VALID_ENV.CLERK_SECRET_KEY);
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', VALID_ENV.CLERK_PUBLISHABLE_KEY);
    vi.stubEnv('LLM_KEY_ENCRYPTION_SECRET', VALID_ENV.LLM_KEY_ENCRYPTION_SECRET);

    const { validateEnv } = await import('./env.js');
    const env = validateEnv();

    expect(env.AWS_REGION).toBe('us-east-1');
  });

  it('allows optional LLM provider keys to be undefined', async () => {
    vi.stubEnv('DATABASE_URL', VALID_ENV.DATABASE_URL);
    vi.stubEnv('REDIS_URL', VALID_ENV.REDIS_URL);
    vi.stubEnv('CLERK_SECRET_KEY', VALID_ENV.CLERK_SECRET_KEY);
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', VALID_ENV.CLERK_PUBLISHABLE_KEY);
    vi.stubEnv('LLM_KEY_ENCRYPTION_SECRET', VALID_ENV.LLM_KEY_ENCRYPTION_SECRET);

    const { validateEnv } = await import('./env.js');
    const env = validateEnv();

    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.GOOGLE_AI_API_KEY).toBeUndefined();
  });

  it('exits the process when DATABASE_URL is missing', async () => {
    const exitSpy = vi
      .spyOn(process, 'exit')
      .mockImplementation((_code?: string | number | null | undefined) => {
        throw new Error('process.exit called');
      });

    vi.stubEnv('DATABASE_URL', '');
    vi.stubEnv('REDIS_URL', VALID_ENV.REDIS_URL);
    vi.stubEnv('CLERK_SECRET_KEY', VALID_ENV.CLERK_SECRET_KEY);
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', VALID_ENV.CLERK_PUBLISHABLE_KEY);
    vi.stubEnv('LLM_KEY_ENCRYPTION_SECRET', VALID_ENV.LLM_KEY_ENCRYPTION_SECRET);

    const { validateEnv } = await import('./env.js');

    expect(() => validateEnv()).toThrow('process.exit called');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('rejects an invalid NODE_ENV value', async () => {
    const exitSpy = vi
      .spyOn(process, 'exit')
      .mockImplementation((_code?: string | number | null | undefined) => {
        throw new Error('process.exit called');
      });

    vi.stubEnv('NODE_ENV', 'invalid_env');
    vi.stubEnv('DATABASE_URL', VALID_ENV.DATABASE_URL);
    vi.stubEnv('REDIS_URL', VALID_ENV.REDIS_URL);
    vi.stubEnv('CLERK_SECRET_KEY', VALID_ENV.CLERK_SECRET_KEY);
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', VALID_ENV.CLERK_PUBLISHABLE_KEY);
    vi.stubEnv('LLM_KEY_ENCRYPTION_SECRET', VALID_ENV.LLM_KEY_ENCRYPTION_SECRET);

    const { validateEnv } = await import('./env.js');

    expect(() => validateEnv()).toThrow('process.exit called');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('rejects LLM_KEY_ENCRYPTION_SECRET shorter than 32 characters', async () => {
    const exitSpy = vi
      .spyOn(process, 'exit')
      .mockImplementation((_code?: string | number | null | undefined) => {
        throw new Error('process.exit called');
      });

    vi.stubEnv('DATABASE_URL', VALID_ENV.DATABASE_URL);
    vi.stubEnv('REDIS_URL', VALID_ENV.REDIS_URL);
    vi.stubEnv('CLERK_SECRET_KEY', VALID_ENV.CLERK_SECRET_KEY);
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', VALID_ENV.CLERK_PUBLISHABLE_KEY);
    vi.stubEnv('LLM_KEY_ENCRYPTION_SECRET', 'too-short');

    const { validateEnv } = await import('./env.js');

    expect(() => validateEnv()).toThrow('process.exit called');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});
