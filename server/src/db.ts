import { readFile } from 'node:fs/promises';
import { Pool, type PoolConfig } from 'pg';

const migrations = ['001_booking', '002_booking_cancellation', '003_booking_moves'];

export function makePool(connectionString: string, limits?: Pick<PoolConfig, 'max' | 'idleTimeoutMillis'>) {
  return new Pool({ connectionString, connectionTimeoutMillis: 5_000, ...limits });
}

export async function migrate(pool: Pool): Promise<void> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(6012027)');
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY)');
    for (const migrationId of migrations) {
      const { rowCount } = await db.query('SELECT id FROM schema_migrations WHERE id = $1', [migrationId]);
      if (rowCount) continue;
      const sql = await readFile(new URL('../../db/migrations/' + migrationId + '.sql', import.meta.url), 'utf8');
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
