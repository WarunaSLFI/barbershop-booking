/**
 * The HTTP contract between the React client and the Express API.
 *
 * Both sides import these types, so a renamed field or a changed response breaks the
 * build on both sides instead of failing at runtime. It is a type-only declaration file:
 * nothing here is emitted, so the server build output stays the same.
 *
 * Time fields are generic. The server works with `Date` objects; JSON turns them into
 * ISO 8601 strings, which is what the client receives (the default).
 */

/** ISO 8601 timestamp in UTC, e.g. "2026-12-24T08:00:00.000Z". */
export type Timestamp = string;

// Customer API: /api

export type AvailableSlot<Time = Timestamp> = { id: string; startsAt: Time };

/** GET /api/slots */
export type SlotsResponse<Time = Timestamp> = { slots: AvailableSlot<Time>[] };

/** POST /api/bookings */
export type CreateBookingRequest = { slotId: string };

export type Booking<Time = Timestamp> = { id: string; slotId: string; createdAt: Time };

/** 201 from POST /api/bookings. The cancel token is shown once and never stored in plain text. */
export type CreateBookingResponse<Time = Timestamp> = { booking: Booking<Time>; cancelToken: string };

export type BookingStatus<Time = Timestamp> = { startsAt: Time; cancelled: boolean };

/** GET /api/bookings/:id, authorised with `Authorization: Bearer <cancelToken>` */
export type BookingStatusResponse<Time = Timestamp> = { booking: BookingStatus<Time> };

// Owner API: /api/owner, authorised with `Authorization: Bearer <owner key>`.
// The hosted demo serves the same routes at /api/owner-demo on its own demo schedule,
// without a key, plus POST /api/owner-demo/reset (204) to bring back the sample schedule.

export type OwnerSlot<Time = Timestamp> = { id: string; startsAt: Time; bookingId: string | null };

/** GET /api/owner/slots */
export type OwnerSlotsResponse<Time = Timestamp> = { slots: OwnerSlot<Time>[] };

/** POST /api/owner/slots. Helsinki wall-clock date (YYYY-MM-DD) and time (HH:00 or HH:30). */
export type OpenSlotRequest = { date: string; time: string };

/** 201 from POST /api/owner/slots */
export type OpenSlotResponse<Time = Timestamp> = { slot: OwnerSlot<Time> };

/** POST /api/owner/bookings/:id/move */
export type MoveBookingRequest = { fromSlotId: string; toSlotId: string };

/** POST /api/owner/bookings/:id/cancel */
export type OwnerCancelRequest = { slotId: string };

// Errors

export type ApiErrorCode =
  | 'INVALID_SLOT'
  | 'SLOT_NOT_FOUND'
  | 'SLOT_UNAVAILABLE'
  | 'BOOKING_NOT_CANCELLABLE'
  | 'INVALID_JSON'
  | 'REQUEST_TOO_LARGE'
  | 'INTERNAL_ERROR';

/** Every error response body. `message` is safe to show to the user. */
export type ApiError = { code?: ApiErrorCode; message: string };
