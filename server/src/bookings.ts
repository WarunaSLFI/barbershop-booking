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
  | { kind: 'created'; booking: BookingRow }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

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
    const { rows } = await db.query<BookingRow>(`
      INSERT INTO bookings (slot_id)
      SELECT id FROM slots WHERE id = $1 AND is_open AND starts_at > clock_timestamp()
      ON CONFLICT (slot_id) WHERE cancelled_at IS NULL DO NOTHING
      RETURNING id, slot_id AS "slotId", created_at AS "createdAt"
    `, [slotId]);
    await db.query('COMMIT');
    return rows[0] ? { kind: 'created', booking: rows[0] } : { kind: 'unavailable' };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}
