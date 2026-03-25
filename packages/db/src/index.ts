/**
 * @zenagent/db — Drizzle ORM client and schema exports.
 *
 * Usage:
 *   import { createDb } from '@zenagent/db';
 *   const db = createDb(process.env.DATABASE_URL!);
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import * as schema from './schema/index.js';

export * from './schema/index.js';
export { schema };

/**
 * Creates and returns a Drizzle database instance connected to the given URL.
 *
 * @param databaseUrl - A PostgreSQL connection string (postgres://...).
 *   Read from the DATABASE_URL environment variable in production.
 * @returns A fully typed Drizzle ORM instance with the complete ZenAgent schema.
 *
 * @example
 * const db = createDb(process.env.DATABASE_URL!);
 * const users = await db.select().from(schema.users);
 */
export function createDb(databaseUrl: string) {
  const pool = new Pool({ connectionString: databaseUrl });
  return drizzle(pool, { schema });
}

/** Convenience type alias for the return value of createDb. */
export type Database = ReturnType<typeof createDb>;
