export const SHOP_TIME_ZONE = 'Europe/Helsinki';

export type Slot = { time: string; available: boolean };
export type BookingDay = { id: string; weekday: string; date: string; slots: Slot[] };

const openingTimes = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30'];
const shopDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: SHOP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const labelOptions = { timeZone: 'UTC' } as const;
const shortWeekday = new Intl.DateTimeFormat('en-GB', { ...labelOptions, weekday: 'short' });
const shortDate = new Intl.DateTimeFormat('en-GB', { ...labelOptions, day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat('en-GB', { ...labelOptions, weekday: 'long', month: 'long', day: 'numeric' });

export function labelDate(id: string) {
  return fullDate.format(new Date(id + 'T12:00:00Z'));
}

export function sampleSchedule(now = new Date()): BookingDay[] {
  const today = new Date(shopDate.format(now) + 'T12:00:00Z');
  return Array.from({ length: 5 }, (_, offset) => {
    const day = new Date(today);
    day.setUTCDate(day.getUTCDate() + offset + 1);
    return {
      id: day.toISOString().slice(0, 10),
      weekday: shortWeekday.format(day),
      date: shortDate.format(day),
      slots: openingTimes.map((time, index) => ({
        time,
        available: offset !== 1 && (offset + index) % 4 !== 1,
      })),
    };
  });
}
