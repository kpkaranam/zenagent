/**
 * Migration runner script.
 * Runs all pending Drizzle ORM migrations against the target database.
 *
 * Usage:
 *   DATABASE_URL=postgres://... tsx src/migrate.ts
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

/**
 * Connects to the database using DATABASE_URL and applies all pending
 * migrations from ./src/migrations.
 */
async function runMigrations(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required.');
  }

  const client = new pg.Client({ connectionString });
  await client.connect();

  try {
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: './src/migrations' });
    console.log('Migrations complete');
  } finally {
    await client.end();
  }
}

runMigrations().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
