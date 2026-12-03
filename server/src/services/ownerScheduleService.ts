import type { Pool } from 'pg';
import { withTransaction } from '../db/index.js';
import * as bookings from '../repositories/bookingRepository.js';
import * as slots from '../repositories/slotRepository.js';

export type OpenSlotResult =
  { status: 'created'; slot: slots.OwnerSlot } | { status: 'invalid' } | { status: 'conflict' };

export type CloseSlotResult = 'closed' | 'missing' | 'conflict';

export function createOwnerScheduleService(pool: Pool) {
  return {
    listSlots: () => slots.findUpcomingSlotsWithBookings(pool),

    /** `date` and `time` are Helsinki wall-clock values, e.g. 2026-12-24 and 10:30. */
    openSlot: async (date: string, time: string): Promise<OpenSlotResult> => {
      const startsAt = await slots.resolveShopTime(pool, date + 'T' + time);
      if (!startsAt) return { status: 'invalid' };
      const slot = await slots.openSlotAt(pool, startsAt);
      return slot ? { status: 'created', slot } : { status: 'conflict' };
    },

    /** Takes the same lock as booking, so a slot is never closed under a booking in progress. */
    closeSlot: (slotId: string): Promise<CloseSlotResult> =>
      withTransaction(pool, async (db) => {
        if (!(await slots.lockOpenSlot(db, slotId))) return 'missing';
        return (await slots.closeFreeSlot(db, slotId)) ? 'closed' : 'conflict';
      }),

    /** Locks both slots, moves the booking and writes an audit row, all or nothing. */
    moveBooking: (bookingId: string, fromSlotId: string, toSlotId: string): Promise<boolean> =>
      withTransaction(pool, async (db) => {
        await slots.lockSlots(db, [fromSlotId, toSlotId]);
        const moved = await bookings.moveBooking(db, bookingId, fromSlotId, toSlotId);
        if (moved) await bookings.recordBookingMove(db, bookingId, fromSlotId, toSlotId);
        return moved;
      }),

    cancelBooking: (bookingId: string, slotId: string) => bookings.cancelBookingInSlot(pool, bookingId, slotId),
  };
}

export type OwnerScheduleService = ReturnType<typeof createOwnerScheduleService>;
