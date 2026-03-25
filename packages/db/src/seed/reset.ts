/**
 * Database reset script.
 * Truncates all application tables in dependency order (children before parents)
 * and resets sequences. Use this to wipe development data before re-seeding.
 *
 * WARNING: This is destructive. Never run against production.
 *
 * Usage:
 *   DATABASE_URL=postgres://... tsx src/seed/reset.ts
 */
import pg from 'pg';

/**
 * Tables to truncate, listed in a safe deletion order so that foreign-key
 * constraints are respected (most-dependent first).
 * CASCADE is added as a safety net in case any reference is missed.
 */
const TABLES_IN_ORDER = [
  'document_chunks',
  'documents',
  'knowledge_bases',
  'webhook_events',
  'webhook_endpoints',
  'messages',
  'conversations',
  'agent_versions',
  'agents',
  'audit_logs',
  'api_keys',
  'marketplace_templates',
  'memberships',
  'workspaces',
  'users',
] as const;

/**
 * Truncates all application tables and resets identity/sequences.
 * Wraps the operation in a transaction so a partial failure leaves the
 * database unchanged.
 */
async function reset(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required.');
  }

  const client = new pg.Client({ connectionString });
  await client.connect();

  try {
    console.log('Resetting database...');

    await client.query('BEGIN');

    // Disable triggers during truncation to avoid constraint firing order issues
    await client.query('SET session_replication_role = replica');

    for (const table of TABLES_IN_ORDER) {
      console.log(`  -> truncating ${table}`);
      await client.query(`TRUNCATE TABLE "${table}" RESTART IDENTITY CASCADE`);
    }

    await client.query('SET session_replication_role = DEFAULT');
    await client.query('COMMIT');

    console.log('Reset complete. All tables are empty.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

reset().catch((err) => {
  console.error('Reset failed:', err);
  process.exit(1);
});
