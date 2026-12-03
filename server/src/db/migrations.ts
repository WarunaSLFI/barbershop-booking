import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { withTransaction } from './pool.js';

const MIGRATIONS = ['001_booking', '002_booking_cancellation', '003_booking_moves'] as const;
const MIGRATION_LOCK_ID = 6012027;
const migrationsDir = new URL('../../../db/migrations/', import.meta.url);

/** Applies pending SQL migrations in order. Safe to run from several processes at once. */
export async function runMigrations(pool: Pool): Promise<void> {
  await withTransaction(pool, async (db) => {
    await db.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID]);
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY)');
    for (const id of MIGRATIONS) {
      const { rowCount } = await db.query('SELECT id FROM schema_migrations WHERE id = $1', [id]);
      if (rowCount) continue;
      await db.query(await readFile(new URL(id + '.sql', migrationsDir), 'utf8'));
      await db.query('INSERT INTO schema_migrations (id) VALUES ($1)', [id]);
    }
  });
}
