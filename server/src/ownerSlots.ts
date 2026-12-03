import type { Pool } from 'pg';

export type OwnerSlot = { id: string; startsAt: Date; bookingId: string | null };

export async function listOwnerSlots(pool: Pool): Promise<OwnerSlot[]> {
  const { rows } = await pool.query<OwnerSlot>(`
    SELECT s.id, s.starts_at AS "startsAt", b.id AS "bookingId"
    FROM slots AS s
    LEFT JOIN bookings AS b ON b.slot_id = s.id AND b.cancelled_at IS NULL
    WHERE s.is_open AND s.starts_at > statement_timestamp()
    ORDER BY s.starts_at
  `);
  return rows;
}

export function validWallTime(date: unknown, time: unknown): date is string {
  if (
    typeof date !== 'string' ||
    typeof time !== 'string' ||
    !/^20\d{2}-\d{2}-\d{2}$/.test(date) ||
    !/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(time)
  )
    return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export async function openOwnerSlot(pool: Pool, date: string, time: string) {
  const local = date + 'T' + time;
  // Reject both missing and repeated local times at Helsinki's clock changes.
  const converted = await pool.query<{ startsAt: Date }>(
    `
    WITH input AS (SELECT $1::timestamp AS wall_time),
         resolved AS (SELECT wall_time, wall_time AT TIME ZONE 'Europe/Helsinki' AS instant FROM input)
    SELECT instant AS "startsAt" FROM resolved
    WHERE instant AT TIME ZONE 'Europe/Helsinki' = wall_time
      AND (instant - interval '1 hour') AT TIME ZONE 'Europe/Helsinki' <> wall_time
      AND (instant + interval '1 hour') AT TIME ZONE 'Europe/Helsinki' <> wall_time
      AND instant > statement_timestamp()
      AND instant < statement_timestamp() + interval '14 days'
  `,
    [local],
  );
  const start = converted.rows[0]?.startsAt;
  if (!start) return { status: 'invalid' } as const;

  const { rows } = await pool.query<OwnerSlot>(
    `
    INSERT INTO slots (starts_at) SELECT $1::timestamptz WHERE $1::timestamptz > clock_timestamp()
    ON CONFLICT (starts_at) DO UPDATE SET is_open = true WHERE NOT slots.is_open
    RETURNING id, starts_at AS "startsAt", NULL AS "bookingId"
  `,
    [start],
  );
  return rows[0] ? ({ status: 'created', slot: rows[0] } as const) : ({ status: 'conflict' } as const);
}

export async function closeOwnerSlot(pool: Pool, id: string): Promise<'closed' | 'missing' | 'conflict'> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // Booking takes this same lock. Check for an active booking in a fresh statement after waiting.
    const { rowCount } = await db.query('SELECT id FROM slots WHERE id = $1 AND is_open FOR UPDATE', [id]);
    if (rowCount === 0) {
      await db.query('COMMIT');
      return 'missing';
    }
    const change = await db.query(
      `
      UPDATE slots AS s SET is_open = false
      WHERE s.id = $1 AND s.starts_at > clock_timestamp()
        AND NOT EXISTS (SELECT 1 FROM bookings AS b WHERE b.slot_id = s.id AND b.cancelled_at IS NULL)
    `,
      [id],
    );
    await db.query('COMMIT');
    return change.rowCount === 1 ? 'closed' : 'conflict';
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

export async function moveOwnerBooking(
  pool: Pool,
  bookingId: string,
  fromSlotId: string,
  toSlotId: string,
): Promise<boolean> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // Match the customer booking lock and take multiple slots in a consistent order.
    await db.query('SELECT id FROM slots WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [[fromSlotId, toSlotId]]);
    const moved = await db.query(
      `
      UPDATE bookings AS b SET slot_id = $3
      WHERE b.id = $1 AND b.slot_id = $2 AND b.cancelled_at IS NULL
        AND EXISTS (SELECT 1 FROM slots AS source WHERE source.id = $2 AND source.starts_at > clock_timestamp())
        AND EXISTS (SELECT 1 FROM slots AS target WHERE target.id = $3 AND target.is_open AND target.starts_at > clock_timestamp())
        AND NOT EXISTS (SELECT 1 FROM bookings AS other WHERE other.slot_id = $3 AND other.cancelled_at IS NULL)
    `,
      [bookingId, fromSlotId, toSlotId],
    );
    if (moved.rowCount === 1) {
      await db.query('INSERT INTO booking_moves (booking_id, from_slot_id, to_slot_id) VALUES ($1, $2, $3)', [
        bookingId,
        fromSlotId,
        toSlotId,
      ]);
    }
    await db.query('COMMIT');
    return moved.rowCount === 1;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

export async function cancelOwnerBooking(pool: Pool, bookingId: string, slotId: string): Promise<boolean> {
  const result = await pool.query(
    `
    UPDATE bookings AS b SET cancelled_at = COALESCE(b.cancelled_at, clock_timestamp())
    WHERE b.id = $1 AND b.slot_id = $2
      AND (b.cancelled_at IS NOT NULL OR EXISTS (SELECT 1 FROM slots AS s WHERE s.id = b.slot_id AND s.starts_at > clock_timestamp()))
  `,
    [bookingId, slotId],
  );
  return result.rowCount === 1;
}
