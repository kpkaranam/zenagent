import { Global, Injectable, Module } from '@nestjs/common';
import { validateEnv, type Env } from './env.js';

/**
 * Typed configuration service.
 * Wraps the validated environment object and exposes named getters so that
 * consuming services never access `process.env` directly.
 */
@Injectable()
export class AppConfigService {
  private readonly env: Env;

  constructor() {
    this.env = validateEnv();
  }

  // ---------------------------------------------------------------------------
  // App
  // ---------------------------------------------------------------------------

  /** Current Node environment. */
  get nodeEnv(): Env['NODE_ENV'] {
    return this.env.NODE_ENV;
  }

  /** HTTP port the API server listens on. */
  get port(): number {
    return this.env.PORT;
  }

  /** Returns true when running in a production environment. */
  get isProduction(): boolean {
    return this.env.NODE_ENV === 'production';
  }

  /** Returns true when running in test mode. */
  get isTest(): boolean {
    return this.env.NODE_ENV === 'test';
  }

  // ---------------------------------------------------------------------------
  // Database
  // ---------------------------------------------------------------------------

  /** PostgreSQL connection URL. */
  get databaseUrl(): string {
    return this.env.DATABASE_URL;
  }

  // ---------------------------------------------------------------------------
  // Redis
  // ---------------------------------------------------------------------------

  /** Redis connection URL. */
  get redisUrl(): string {
    return this.env.REDIS_URL;
  }

  // ---------------------------------------------------------------------------
  // Clerk authentication
  // ---------------------------------------------------------------------------

  /** Clerk backend secret key. */
  get clerkSecretKey(): string {
    return this.env.CLERK_SECRET_KEY;
  }

  /** Clerk frontend publishable key. */
  get clerkPublishableKey(): string {
    return this.env.CLERK_PUBLISHABLE_KEY;
  }

  /** Clerk webhook signing secret (optional). */
  get clerkWebhookSecret(): string | undefined {
    return this.env.CLERK_WEBHOOK_SECRET;
  }

  // ---------------------------------------------------------------------------
  // LLM providers
  // ---------------------------------------------------------------------------

  /** OpenAI API key (optional). */
  get openaiApiKey(): string | undefined {
    return this.env.OPENAI_API_KEY;
  }

  /** Anthropic API key (optional). */
  get anthropicApiKey(): string | undefined {
    return this.env.ANTHROPIC_API_KEY;
  }

  /** Google AI API key (optional). */
  get googleAiApiKey(): string | undefined {
    return this.env.GOOGLE_AI_API_KEY;
  }

  /**
   * Master encryption secret for AES-256-GCM LLM provider key storage.
   * Minimum 32 characters, enforced by env schema.
   */
  get llmKeyEncryptionSecret(): string {
    return this.env.LLM_KEY_ENCRYPTION_SECRET;
  }

  // ---------------------------------------------------------------------------
  // AWS / S3
  // ---------------------------------------------------------------------------

  /** S3 bucket name (optional). */
  get awsS3Bucket(): string | undefined {
    return this.env.AWS_S3_BUCKET;
  }

  /** AWS region, defaults to us-east-1. */
  get awsRegion(): string {
    return this.env.AWS_REGION;
  }

  /** AWS access key ID (optional). */
  get awsAccessKeyId(): string | undefined {
    return this.env.AWS_ACCESS_KEY_ID;
  }

  /** AWS secret access key (optional). */
  get awsSecretAccessKey(): string | undefined {
    return this.env.AWS_SECRET_ACCESS_KEY;
  }

  // ---------------------------------------------------------------------------
  // App URLs
  // ---------------------------------------------------------------------------

  /** Public URL of the frontend application. */
  get frontendUrl(): string {
    return this.env.FRONTEND_URL;
  }

  /** Public URL of this API server. */
  get apiUrl(): string {
    return this.env.API_URL;
  }
}

/**
 * Global configuration module.
 * Marked @Global so that AppConfigService is available throughout the
 * application without being re-imported in every feature module.
 */
@Global()
@Module({
  providers: [AppConfigService],
  exports: [AppConfigService],
})
export class AppConfigModule {}
