import type { Cancellation } from '../api/bookingApi';

const STORAGE_KEY = 'barbershop.local-booking';

export type ConfirmedBooking = Cancellation & { dayId: string; time: string };

export function readBooking(): ConfirmedBooking | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<ConfirmedBooking> | null;
    if (
      !value ||
      typeof value.bookingId !== 'string' ||
      typeof value.cancelToken !== 'string' ||
      !/^[0-9a-f]{64}$/.test(value.cancelToken) ||
      typeof value.dayId !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value.dayId) ||
      !Number.isFinite(Date.parse(value.dayId + 'T12:00:00Z')) ||
      typeof value.time !== 'string'
    )
      return null;
    return value as ConfirmedBooking;
  } catch {
    return null;
  }
}

export function rememberBooking(booking: ConfirmedBooking | null) {
  try {
    if (booking) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(booking));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // When storage is unavailable, the current screen can still cancel directly.
  }
}
