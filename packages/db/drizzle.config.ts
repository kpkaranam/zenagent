/**
 * Drizzle Kit configuration.
 * Used by `drizzle-kit generate` to produce SQL migration files and by
 * `drizzle-kit push` for direct schema synchronisation in development.
 *
 * Requires DATABASE_URL to be set in the environment (e.g. via .env).
 */
import type { Config } from 'drizzle-kit';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL environment variable is required for drizzle-kit commands.');
}

export default {
  schema: './src/schema/index.ts',
  out: './src/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
  /**
   * Table name for the drizzle-kit migration tracking table.
   * Prefixed to avoid collision with application tables.
   */
  migrations: {
    table: '__drizzle_migrations',
    schema: 'public',
  },
} satisfies Config;
