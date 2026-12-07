import type { RequestHandler } from 'express';
import type { Pool, PoolConfig } from 'pg';
import { makePool, runMigrations, withTransaction } from '../db/index.js';
import { helsinkiDay } from './sampleSchedule.js';

/** The owner demo's own schema in the demo database. Customer demo bookings live in `public`. */
export const OWNER_DEMO_SCHEMA = 'owner_demo';

const schemaName = /^[a-z_][a-z0-9_]{0,62}$/;

function checkSchemaName(schema: string): string {
  if (!schemaName.test(schema)) throw new Error('Invalid owner demo schema name.');
  return schema;
}

/**
 * A pool whose connections only see the owner demo schema. All of the app's SQL uses
 * unqualified table names, so through this pool the owner routes read and change the
 * demo schedule and can never reach the customer demo's bookings in `public`.
 */
export function makeOwnerDemoPool(
  databaseUrl: string,
  limits?: Pick<PoolConfig, 'max' | 'idleTimeoutMillis'>,
  schema = OWNER_DEMO_SCHEMA,
): Pool {
  const url = new URL(databaseUrl);
  // Set on the URL, not the pool config: pg lets connection string values win. The
  // last -c for a setting wins, so this also overrides any search_path already there.
  const options = [url.searchParams.get('options'), '-c search_path=' + checkSchemaName(schema)];
  url.searchParams.set('options', options.filter(Boolean).join(' '));
  return makePool(url.href, limits);
}

/**
 * Creates the schema if needed, checks the pool sees nothing else, then migrates it.
 * Creating a schema needs CREATE on the database, so an existing schema is left alone:
 * an administrator can create it in advance for a login without that privilege.
 */
export async function prepareOwnerDemo(pool: Pool, schema = OWNER_DEMO_SCHEMA): Promise<void> {
  const existing = await pool.query('SELECT 1 FROM pg_namespace WHERE nspname = $1', [schema]);
  if (!existing.rowCount) await pool.query('CREATE SCHEMA IF NOT EXISTS ' + checkSchemaName(schema));
  const { rows } = await pool.query<{ schemas: string[] }>('SELECT current_schemas(false)::text[] AS schemas');
  if (rows[0]?.schemas.join() !== schema) throw new Error('The owner demo pool must only see its own schema.');
  await runMigrations(pool);
}

/**
 * Replaces the demo schedule with the known sample: eight half-hour slots from 10:00 on
 * each of the next three Helsinki days (like the customer sample), four of them booked.
 * Sample bookings have no cancel token, so only the owner routes can change them.
 * `today` is the Helsinki date, e.g. 2026-12-24.
 */
export async function resetOwnerDemo(pool: Pool, today: string): Promise<void> {
  await withTransaction(pool, async (db) => {
    await db.query('TRUNCATE booking_moves, bookings, slots');
    await db.query(
      `
      INSERT INTO slots (starts_at)
      SELECT ($1::date + day_offset + TIME '10:00' + slot_offset * INTERVAL '30 minutes')
             AT TIME ZONE 'Europe/Helsinki'
      FROM generate_series(1, 3) AS day_offset
      CROSS JOIN generate_series(0, 7) AS slot_offset
    `,
      [today],
    );
    await db.query(
      `
      INSERT INTO bookings (slot_id)
      SELECT s.id
      FROM slots AS s
      JOIN (VALUES (1, TIME '10:00'), (1, TIME '11:30'), (2, TIME '10:30'), (3, TIME '12:00'))
        AS booked (day_offset, starts_at)
        ON s.starts_at = ($1::date + booked.day_offset + booked.starts_at) AT TIME ZONE 'Europe/Helsinki'
    `,
      [today],
    );
  });
}

type ScheduleOptions = { idleResetMs?: number; now?: () => number };

/**
 * Keeps the shared demo schedule tidy without a timer, so the app can still sleep. The
 * first owner demo request of each Helsinki day resets it, and so does the first one
 * after a change once `idleResetMs` passes with no further changes. Concurrent requests
 * share one in-flight reset.
 */
export function ownerDemoSchedule(pool: Pool, { idleResetMs = 30 * 60_000, now = Date.now }: ScheduleOptions = {}) {
  let resetDay = '';
  let changedAt: number | undefined;
  let pending: Promise<void> | undefined;

  async function reset(): Promise<void> {
    const today = helsinkiDay.format(now());
    await resetOwnerDemo(pool, today);
    resetDay = today;
    changedAt = undefined;
  }

  const keepFresh: RequestHandler = async (req, res, next) => {
    const time = now();
    const stale = helsinkiDay.format(time) !== resetDay || (changedAt !== undefined && time - changedAt >= idleResetMs);
    if (stale && !pending) {
      pending = reset().finally(() => {
        pending = undefined;
      });
    }
    try {
      await pending;
    } catch {
      res.status(503).json({ message: 'The demo schedule is temporarily unavailable.' });
      return;
    }
    if (req.method !== 'GET') changedAt = now();
    next();
  };

  return { pool, reset, keepFresh };
}

export type OwnerDemoSchedule = ReturnType<typeof ownerDemoSchedule>;
