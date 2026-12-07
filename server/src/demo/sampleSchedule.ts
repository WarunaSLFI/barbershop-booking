import type { RequestHandler } from 'express';
import type { Pool } from 'pg';

/** Formats an instant as its Helsinki date, e.g. 2026-12-24. */
export const helsinkiDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki', dateStyle: 'short' });

/**
 * Keeps a small rolling schedule in the demo: eight half-hour slots from 10:00 on each of
 * the next three days. It runs on the first slot request of each Helsinki day instead of
 * on a timer, so the demo can sleep when nobody is using it. Concurrent requests share
 * one in-flight query.
 */
export function seedSampleSlotsDaily(pool: Pool): RequestHandler {
  let seededDay = '';
  let pending: Promise<void> | undefined;

  return async (_req, res, next) => {
    const today = helsinkiDay.format(new Date());
    if (today !== seededDay && !pending) {
      pending = pool
        .query(
          `
          INSERT INTO slots (starts_at)
          SELECT ($1::date + day_offset + TIME '10:00' + slot_offset * INTERVAL '30 minutes')
                 AT TIME ZONE 'Europe/Helsinki'
          FROM generate_series(1, 3) AS day_offset
          CROSS JOIN generate_series(0, 7) AS slot_offset
          ON CONFLICT (starts_at) DO NOTHING
        `,
          [today],
        )
        .then(() => {
          seededDay = today;
        })
        .finally(() => {
          pending = undefined;
        });
    }
    try {
      await pending;
      next();
    } catch {
      res.status(503).json({ message: 'Sample slots are temporarily unavailable.' });
    }
  };
}
