import type { Pool } from 'pg';
import { withTransaction } from '../db/index.js';
import { createCancelToken, hashToken } from '../lib/tokens.js';
import * as bookings from '../repositories/bookingRepository.js';
import * as slots from '../repositories/slotRepository.js';

export type BookSlotResult =
  { kind: 'created'; booking: bookings.Booking; cancelToken: string } | { kind: 'missing' } | { kind: 'unavailable' };

export function createBookingService(pool: Pool) {
  return {
    listAvailableSlots: () => slots.findAvailableSlots(pool),

    /**
     * Two customers can press "book" on the same slot at the same moment. The slot row
     * lock makes the second request wait, then see the first booking and get `unavailable`.
     */
    bookSlot: (slotId: string): Promise<BookSlotResult> =>
      withTransaction(pool, async (db) => {
        if (!(await slots.lockSlot(db, slotId))) return { kind: 'missing' };
        const cancelToken = createCancelToken();
        const booking = await bookings.insertBooking(db, slotId, hashToken(cancelToken));
        return booking ? { kind: 'created', booking, cancelToken } : { kind: 'unavailable' };
      }),

    getBookingStatus: (bookingId: string, cancelToken: string) =>
      bookings.findBookingStatus(pool, bookingId, hashToken(cancelToken)),

    cancelBooking: (bookingId: string, cancelToken: string) =>
      bookings.cancelBookingByToken(pool, bookingId, hashToken(cancelToken)),
  };
}

export type BookingService = ReturnType<typeof createBookingService>;
