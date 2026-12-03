import { Pool, type PoolClient, type PoolConfig } from 'pg';

/** Anything that can run a query: the shared pool or a client inside a transaction. */
export type Queryable = Pick<Pool | PoolClient, 'query'>;

export function makePool(connectionString: string, limits?: Pick<PoolConfig, 'max' | 'idleTimeoutMillis'>): Pool {
  return new Pool({ connectionString, connectionTimeoutMillis: 5_000, ...limits });
}

/** Runs `work` in one transaction: commits when it resolves, rolls back when it throws. */
export async function withTransaction<T>(pool: Pool, work: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await work(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}
