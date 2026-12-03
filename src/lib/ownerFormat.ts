import type { OwnerSlot } from '../api/ownerApi';
import { SHOP_TIME_ZONE } from './schedule';

/** YYYY-MM-DD in shop time, the format the owner API and date inputs expect. */
export const localDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: SHOP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const slotLabel = new Intl.DateTimeFormat('en-GB', {
  timeZone: SHOP_TIME_ZONE,
  dateStyle: 'medium',
  timeStyle: 'short',
});

export const labelSlot = (slot: OwnerSlot) => slotLabel.format(new Date(slot.startsAt));

/** Every half hour of the day, 00:00 to 23:30. */
export const halfHours = Array.from(
  { length: 48 },
  (_, index) => String(Math.floor(index / 2)).padStart(2, '0') + ':' + (index % 2 ? '30' : '00'),
);
