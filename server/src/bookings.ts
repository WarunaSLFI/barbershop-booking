import { createHash, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';

type SlotRow = { id: string; startsAt: Date };
type BookingRow = { id: string; slotId: string; createdAt: Date };

export async function listAvailableSlots(pool: Pool): Promise<SlotRow[]> {
  const { rows } = await pool.query<SlotRow>(`
    SELECT s.id, s.starts_at AS "startsAt"
    FROM slots s
    WHERE s.is_open
      AND s.starts_at > statement_timestamp()
      AND s.starts_at < statement_timestamp() + INTERVAL '14 days'
      AND NOT EXISTS (
        SELECT 1 FROM bookings b WHERE b.slot_id = s.id AND b.cancelled_at IS NULL
      )
    ORDER BY s.starts_at
  `);
  return rows;
}

type Outcome =
  { kind: 'created'; booking: BookingRow; cancelToken: string } | { kind: 'missing' } | { kind: 'unavailable' };

export async function bookSlot(pool: Pool, slotId: string): Promise<Outcome> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // Keep availability checks and booking creation under the same slot lock.
    const slot = await db.query<{ id: string }>('SELECT id FROM slots WHERE id = $1 FOR UPDATE', [slotId]);
    if (!slot.rows[0]) {
      await db.query('COMMIT');
      return { kind: 'missing' };
    }
    const cancelToken = randomBytes(32).toString('hex');
    const { rows } = await db.query<BookingRow>(
      `
      INSERT INTO bookings (slot_id, cancellation_token_hash)
      SELECT id, $2 FROM slots WHERE id = $1 AND is_open AND starts_at > clock_timestamp()
      ON CONFLICT (slot_id) WHERE cancelled_at IS NULL DO NOTHING
      RETURNING id, slot_id AS "slotId", created_at AS "createdAt"
    `,
      [slotId, hashToken(cancelToken)],
    );
    await db.query('COMMIT');
    return rows[0] ? { kind: 'created', booking: rows[0], cancelToken } : { kind: 'unavailable' };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function cancelBooking(pool: Pool, bookingId: string, token: string): Promise<boolean> {
  const result = await pool.query(
    `
    UPDATE bookings AS b
    SET cancelled_at = COALESCE(b.cancelled_at, clock_timestamp())
    WHERE b.id = $1 AND b.cancellation_token_hash = $2
      AND (b.cancelled_at IS NOT NULL OR EXISTS (SELECT 1 FROM slots AS s WHERE s.id = b.slot_id AND s.starts_at > clock_timestamp()))
  `,
    [bookingId, hashToken(token)],
  );
  return result.rowCount === 1;
}

export async function readBookingStatus(pool: Pool, bookingId: string, token: string) {
  const { rows } = await pool.query<{ startsAt: Date; cancelled: boolean }>(
    `
    SELECT s.starts_at AS "startsAt", b.cancelled_at IS NOT NULL AS cancelled
    FROM bookings AS b JOIN slots AS s ON s.id = b.slot_id
    WHERE b.id = $1 AND b.cancellation_token_hash = $2
  `,
    [bookingId, hashToken(token)],
  );
  return rows[0] ?? null;
}
