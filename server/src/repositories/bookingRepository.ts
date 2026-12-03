import type { Booking as BookingOf, BookingStatus as BookingStatusOf } from '../../../shared/api-contract.js';
import type { Queryable } from '../db/index.js';

export type Booking = BookingOf<Date>;
export type BookingStatus = BookingStatusOf<Date>;

/**
 * Inserts a booking if the slot is open, in the future and not already taken.
 * The partial unique index on active bookings makes a second insert a no-op.
 */
export async function insertBooking(db: Queryable, slotId: string, tokenHash: string): Promise<Booking | null> {
  const { rows } = await db.query<Booking>(
    `
    INSERT INTO bookings (slot_id, cancellation_token_hash)
    SELECT id, $2 FROM slots WHERE id = $1 AND is_open AND starts_at > clock_timestamp()
    ON CONFLICT (slot_id) WHERE cancelled_at IS NULL DO NOTHING
    RETURNING id, slot_id AS "slotId", created_at AS "createdAt"
  `,
    [slotId, tokenHash],
  );
  return rows[0] ?? null;
}

export async function findBookingStatus(
  db: Queryable,
  bookingId: string,
  tokenHash: string,
): Promise<BookingStatus | null> {
  const { rows } = await db.query<BookingStatus>(
    `
    SELECT s.starts_at AS "startsAt", b.cancelled_at IS NOT NULL AS cancelled
    FROM bookings AS b JOIN slots AS s ON s.id = b.slot_id
    WHERE b.id = $1 AND b.cancellation_token_hash = $2
  `,
    [bookingId, tokenHash],
  );
  return rows[0] ?? null;
}

const CANCELLABLE = `(b.cancelled_at IS NOT NULL OR EXISTS (
  SELECT 1 FROM slots AS s WHERE s.id = b.slot_id AND s.starts_at > clock_timestamp()
))`;

/**
 * Customer cancel, authorised by the cancel token. Only before the slot starts.
 * Cancelling twice succeeds, so a retried request gets the same answer.
 */
export async function cancelBookingByToken(db: Queryable, bookingId: string, tokenHash: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `
    UPDATE bookings AS b SET cancelled_at = COALESCE(b.cancelled_at, clock_timestamp())
    WHERE b.id = $1 AND b.cancellation_token_hash = $2 AND ${CANCELLABLE}
  `,
    [bookingId, tokenHash],
  );
  return rowCount === 1;
}

/** Owner cancel. The slot id guards against acting on a schedule that changed since it was loaded. */
export async function cancelBookingInSlot(db: Queryable, bookingId: string, slotId: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `
    UPDATE bookings AS b SET cancelled_at = COALESCE(b.cancelled_at, clock_timestamp())
    WHERE b.id = $1 AND b.slot_id = $2 AND ${CANCELLABLE}
  `,
    [bookingId, slotId],
  );
  return rowCount === 1;
}

/** Moves an active booking to another open, free, future slot. */
export async function moveBooking(
  db: Queryable,
  bookingId: string,
  fromSlotId: string,
  toSlotId: string,
): Promise<boolean> {
  const { rowCount } = await db.query(
    `
    UPDATE bookings AS b SET slot_id = $3
    WHERE b.id = $1 AND b.slot_id = $2 AND b.cancelled_at IS NULL
      AND EXISTS (SELECT 1 FROM slots AS source WHERE source.id = $2 AND source.starts_at > clock_timestamp())
      AND EXISTS (SELECT 1 FROM slots AS target WHERE target.id = $3 AND target.is_open AND target.starts_at > clock_timestamp())
      AND NOT EXISTS (SELECT 1 FROM bookings AS other WHERE other.slot_id = $3 AND other.cancelled_at IS NULL)
  `,
    [bookingId, fromSlotId, toSlotId],
  );
  return rowCount === 1;
}

export async function recordBookingMove(
  db: Queryable,
  bookingId: string,
  fromSlotId: string,
  toSlotId: string,
): Promise<void> {
  await db.query('INSERT INTO booking_moves (booking_id, from_slot_id, to_slot_id) VALUES ($1, $2, $3)', [
    bookingId,
    fromSlotId,
    toSlotId,
  ]);
}
