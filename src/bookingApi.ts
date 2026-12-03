import type { ApiSlot } from './schedule';

export class SlotUnavailable extends Error {}

export async function fetchSlots(signal: AbortSignal): Promise<ApiSlot[]> {
  const response = await fetch('/api/slots', { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Availability request failed');
  const { slots } = await response.json() as { slots?: unknown };
  if (!Array.isArray(slots) || !slots.every(isSlot)) throw new Error('Invalid availability response');
  return slots;
}

function isSlot(value: unknown): value is ApiSlot {
  if (!value || typeof value !== 'object') return false;
  const { id, startsAt } = value as Partial<ApiSlot>;
  return typeof id === 'string' && typeof startsAt === 'string' && Number.isFinite(Date.parse(startsAt));
}

export async function saveBooking(slotId: string): Promise<void> {
  const response = await fetch('/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slotId }),
  });
  if (response.status === 404 || response.status === 409) throw new SlotUnavailable();
  if (response.status !== 201) throw new Error('Booking request failed');
  const { booking } = await response.json();
  if (typeof booking?.id !== 'string' || booking.slotId !== slotId) throw new Error('Invalid booking response');
}
