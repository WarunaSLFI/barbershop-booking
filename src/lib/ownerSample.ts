import type { ownerApi, OwnerSlot } from '../api/ownerApi';
import { SHOP_TIME_ZONE } from './schedule';

const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: SHOP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: SHOP_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const hour = 3_600_000;

function sampleStart(date: string, time: string) {
  const local = Date.parse(date + 'T' + time + ':00Z');
  // Helsinki uses UTC+2 and UTC+3. Keep only a unique matching wall time.
  const matches = [local - 2 * hour, local - 3 * hour].filter((value) => {
    const instant = new Date(value);
    return Number.isFinite(value) && dateFormat.format(instant) === date && timeFormat.format(instant) === time;
  });
  return matches.length === 1 ? matches[0] : undefined;
}

export function createOwnerSample(now = new Date()) {
  const today = dateFormat.format(now);
  const day = Date.parse(today + 'T00:00:00Z');
  const tomorrow = new Date(day + 24 * hour).toISOString().slice(0, 10);
  const nextDay = new Date(day + 48 * hour).toISOString().slice(0, 10);
  const fixtures: [string, string, string | null][] = [
    [tomorrow, '10:00', 'sample-booking-1'],
    [tomorrow, '10:30', null],
    [tomorrow, '11:00', null],
    [nextDay, '13:00', 'sample-booking-2'],
    [nextDay, '13:30', null],
  ];
  const seed = (): OwnerSlot[] =>
    fixtures.map(([date, time, bookingId], index) => ({
      id: 'sample-slot-' + index,
      startsAt: new Date(sampleStart(date, time)!).toISOString(),
      bookingId,
    }));
  let slots = seed();
  let nextId = slots.length;
  const snapshot = () =>
    slots.map((slot) => ({ ...slot })).sort((left, right) => left.startsAt.localeCompare(right.startsAt));
  const requireSlot = (id: string) => {
    const slot = slots.find((entry) => entry.id === id);
    if (!slot) throw new Error('That sample slot no longer exists.');
    return slot;
  };

  const api: typeof ownerApi = {
    list: async () => snapshot(),
    add: async (_key, date, time) => {
      const start = sampleStart(date, time);
      if (start === undefined || start <= now.getTime() || start >= now.getTime() + 14 * 24 * hour) {
        throw new Error('Choose a valid future Helsinki time within the next 14 days.');
      }
      const startsAt = new Date(start).toISOString();
      if (slots.some((slot) => slot.startsAt === startsAt)) throw new Error('That slot is already open.');
      const slot: OwnerSlot = { id: 'sample-slot-' + nextId++, startsAt, bookingId: null };
      slots.push(slot);
      return { slot: { ...slot } };
    },
    close: async (_key, id) => {
      if (requireSlot(id).bookingId) throw new Error('Cancel the booking before closing the slot.');
      slots = slots.filter((slot) => slot.id !== id);
    },
    move: async (_key, id, from, to) => {
      const previous = requireSlot(from);
      const next = requireSlot(to);
      if (previous.bookingId !== id || next.bookingId) throw new Error('That move is no longer available.');
      previous.bookingId = null;
      next.bookingId = id;
    },
    cancel: async (_key, id, slotId) => {
      const slot = requireSlot(slotId);
      if (slot.bookingId !== id) throw new Error('That booking is no longer available.');
      slot.bookingId = null;
    },
  };
  return {
    api,
    tomorrow,
    initialSlots: snapshot(),
    reset: () => {
      slots = seed();
      nextId = slots.length;
      return snapshot();
    },
  };
}
