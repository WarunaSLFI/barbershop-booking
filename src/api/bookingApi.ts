import type {
  AvailableSlot,
  BookingStatus,
  BookingStatusResponse,
  CreateBookingRequest,
  CreateBookingResponse,
  SlotsResponse,
} from '../../shared/api-contract';

export class SlotUnavailable extends Error {}
export class BookingNotCancellable extends Error {}

export type Cancellation = { bookingId: string; cancelToken: string };

export async function fetchSlots(signal: AbortSignal): Promise<AvailableSlot[]> {
  const response = await fetch('/api/slots', { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Availability request failed');
  const { slots } = (await response.json()) as Partial<SlotsResponse>;
  if (!Array.isArray(slots) || !slots.every(isSlot)) throw new Error('Invalid availability response');
  return slots;
}

function isSlot(value: unknown): value is AvailableSlot {
  if (!value || typeof value !== 'object') return false;
  const { id, startsAt } = value as Partial<AvailableSlot>;
  return typeof id === 'string' && typeof startsAt === 'string' && Number.isFinite(Date.parse(startsAt));
}

export async function saveBooking(slotId: string): Promise<Cancellation> {
  const response = await fetch('/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slotId } satisfies CreateBookingRequest),
  });
  if (response.status === 404 || response.status === 409) throw new SlotUnavailable();
  if (response.status !== 201) throw new Error('Booking request failed');
  const { booking, cancelToken } = (await response.json()) as Partial<CreateBookingResponse>;
  if (
    typeof booking?.id !== 'string' ||
    booking.slotId !== slotId ||
    typeof cancelToken !== 'string' ||
    !/^[0-9a-f]{64}$/.test(cancelToken)
  ) {
    throw new Error('Invalid booking response');
  }
  return { bookingId: booking.id, cancelToken };
}

export async function cancelBooking({ bookingId, cancelToken }: Cancellation): Promise<void> {
  const response = await fetch('/api/bookings/' + encodeURIComponent(bookingId) + '/cancel', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + cancelToken },
  });
  if (response.status === 404) throw new BookingNotCancellable();
  if (response.status !== 204) throw new Error('Cancellation request failed');
}

export async function fetchBookingStatus(
  { bookingId, cancelToken }: Cancellation,
  signal: AbortSignal,
): Promise<BookingStatus> {
  const response = await fetch('/api/bookings/' + encodeURIComponent(bookingId), {
    signal,
    cache: 'no-store',
    headers: { Authorization: 'Bearer ' + cancelToken },
  });
  if (!response.ok) throw new Error('Booking status request failed');
  const { booking } = (await response.json()) as Partial<BookingStatusResponse>;
  if (
    typeof booking?.startsAt !== 'string' ||
    !Number.isFinite(Date.parse(booking.startsAt)) ||
    typeof booking.cancelled !== 'boolean'
  )
    throw new Error('Invalid booking status response');
  return booking;
}
