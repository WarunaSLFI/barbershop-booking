import type { AvailableSlot } from '../../shared/api-contract';
export const SHOP_TIME_ZONE = 'Europe/Helsinki';

export type Slot = { id: string; time: string };
export type BookingDay = { id: string; weekday: string; date: string; slots: Slot[] };

const shopDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: SHOP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const shopTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: SHOP_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const labelOptions = { timeZone: 'UTC' } as const;
const shortWeekday = new Intl.DateTimeFormat('en-GB', { ...labelOptions, weekday: 'short' });
const shortDate = new Intl.DateTimeFormat('en-GB', { ...labelOptions, day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat('en-GB', { ...labelOptions, weekday: 'long', month: 'long', day: 'numeric' });

export function labelDate(id: string) {
  return fullDate.format(new Date(id + 'T12:00:00Z'));
}

export function groupSlots(slots: AvailableSlot[]): BookingDay[] {
  const days = new Map<string, BookingDay>();
  const ordered = slots
    .map((slot) => ({ ...slot, start: new Date(slot.startsAt) }))
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  for (const { id, start } of ordered) {
    const dayId = shopDate.format(start);
    let day = days.get(dayId);
    if (!day) {
      const noon = new Date(dayId + 'T12:00:00Z');
      day = { id: dayId, weekday: shortWeekday.format(noon), date: shortDate.format(noon), slots: [] };
      days.set(dayId, day);
    }
    day.slots.push({ id, time: shopTime.format(start) });
  }
  // Clock changes can make two distinct slots have the same local time.
  for (const day of days.values()) {
    const counts = new Map<string, number>();
    for (const slot of day.slots) counts.set(slot.time, (counts.get(slot.time) ?? 0) + 1);
    const zone = new Intl.DateTimeFormat('en-GB', { timeZone: SHOP_TIME_ZONE, timeZoneName: 'shortOffset' });
    for (const slot of day.slots) {
      if ((counts.get(slot.time) ?? 0) < 2) continue;
      const start = ordered.find((item) => item.id === slot.id)!.start;
      const offset = zone.formatToParts(start).find(({ type }) => type === 'timeZoneName')?.value;
      if (offset) slot.time += ' ' + offset;
    }
  }
  return [...days.values()];
}
