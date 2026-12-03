import type { AvailableSlot as AvailableSlotOf, OwnerSlot as OwnerSlotOf } from '../../../shared/api-contract.js';
import type { Queryable } from '../db/index.js';

export type AvailableSlot = AvailableSlotOf<Date>;
export type OwnerSlot = OwnerSlotOf<Date>;

const BOOKING_WINDOW = "INTERVAL '14 days'";

/** Open, future slots in the booking window that have no active booking. */
export async function findAvailableSlots(db: Queryable): Promise<AvailableSlot[]> {
  const { rows } = await db.query<AvailableSlot>(`
    SELECT s.id, s.starts_at AS "startsAt"
    FROM slots s
    WHERE s.is_open
      AND s.starts_at > statement_timestamp()
      AND s.starts_at < statement_timestamp() + ${BOOKING_WINDOW}
      AND NOT EXISTS (
        SELECT 1 FROM bookings b WHERE b.slot_id = s.id AND b.cancelled_at IS NULL
      )
    ORDER BY s.starts_at
  `);
  return rows;
}

/** Open, future slots with the active booking on each one, if any. */
export async function findUpcomingSlotsWithBookings(db: Queryable): Promise<OwnerSlot[]> {
  const { rows } = await db.query<OwnerSlot>(`
    SELECT s.id, s.starts_at AS "startsAt", b.id AS "bookingId"
    FROM slots AS s
    LEFT JOIN bookings AS b ON b.slot_id = s.id AND b.cancelled_at IS NULL
    WHERE s.is_open AND s.starts_at > statement_timestamp()
    ORDER BY s.starts_at
  `);
  return rows;
}

/**
 * Row-locks a slot until the transaction ends. Every write that depends on a slot's
 * availability takes this lock first, so those writes run one after another.
 */
export async function lockSlot(db: Queryable, slotId: string): Promise<boolean> {
  const { rowCount } = await db.query('SELECT id FROM slots WHERE id = $1 FOR UPDATE', [slotId]);
  return rowCount === 1;
}

/** Same lock as `lockSlot`, but only succeeds for a slot that is still open. */
export async function lockOpenSlot(db: Queryable, slotId: string): Promise<boolean> {
  const { rowCount } = await db.query('SELECT id FROM slots WHERE id = $1 AND is_open FOR UPDATE', [slotId]);
  return rowCount === 1;
}

/** Locks several slots in id order so two transactions can never wait on each other. */
export async function lockSlots(db: Queryable, slotIds: string[]): Promise<void> {
  await db.query('SELECT id FROM slots WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [slotIds]);
}

/**
 * Turns a Helsinki wall-clock time into an instant. Returns null for times that are
 * skipped or repeated at a clock change, or that fall outside the booking window.
 */
export async function resolveShopTime(db: Queryable, wallTime: string): Promise<Date | null> {
  const { rows } = await db.query<{ startsAt: Date }>(
    `
    WITH input AS (SELECT $1::timestamp AS wall_time),
         resolved AS (SELECT wall_time, wall_time AT TIME ZONE 'Europe/Helsinki' AS instant FROM input)
    SELECT instant AS "startsAt" FROM resolved
    WHERE instant AT TIME ZONE 'Europe/Helsinki' = wall_time
      AND (instant - interval '1 hour') AT TIME ZONE 'Europe/Helsinki' <> wall_time
      AND (instant + interval '1 hour') AT TIME ZONE 'Europe/Helsinki' <> wall_time
      AND instant > statement_timestamp()
      AND instant < statement_timestamp() + ${BOOKING_WINDOW}
  `,
    [wallTime],
  );
  return rows[0]?.startsAt ?? null;
}

/** Creates the slot, or reopens a closed one. Returns null if it is already open or has passed. */
export async function openSlotAt(db: Queryable, startsAt: Date): Promise<OwnerSlot | null> {
  const { rows } = await db.query<OwnerSlot>(
    `
    INSERT INTO slots (starts_at) SELECT $1::timestamptz WHERE $1::timestamptz > clock_timestamp()
    ON CONFLICT (starts_at) DO UPDATE SET is_open = true WHERE NOT slots.is_open
    RETURNING id, starts_at AS "startsAt", NULL AS "bookingId"
  `,
    [startsAt],
  );
  return rows[0] ?? null;
}

/** Closes a future slot that has no active booking. */
export async function closeFreeSlot(db: Queryable, slotId: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `
    UPDATE slots AS s SET is_open = false
    WHERE s.id = $1 AND s.starts_at > clock_timestamp()
      AND NOT EXISTS (SELECT 1 FROM bookings AS b WHERE b.slot_id = s.id AND b.cancelled_at IS NULL)
  `,
    [slotId],
  );
  return rowCount === 1;
}
