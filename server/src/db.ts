import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';

export const migrationId = '001_booking';

export function makePool(connectionString: string) {
  return new Pool({ connectionString, connectionTimeoutMillis: 5_000 });
}

export async function migrate(pool: Pool): Promise<void> {
  const sql = await readFile(new URL('../../db/migrations/001_booking.sql', import.meta.url), 'utf8');
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(6012027)');
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY)');
    const { rows } = await db.query('SELECT id FROM schema_migrations WHERE id = $1', [migrationId]);
    if (rows.length === 0) {
      await db.query(sql);
      await db.query('INSERT INTO schema_migrations (id) VALUES ($1)', [migrationId]);
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}
