import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import type { Pool } from 'pg';
import {
  cancelOwnerBooking,
  closeOwnerSlot,
  listOwnerSlots,
  moveOwnerBooking,
  openOwnerSlot,
  validWallTime,
} from './ownerSlots.js';

const keyPattern = /^[0-9a-f]{64}$/;
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createOwnerRouter(pool: Pool, ownerKey: string | undefined) {
  const router = Router();
  if (ownerKey !== undefined && !keyPattern.test(ownerKey))
    throw new Error('OWNER_ACCESS_KEY must be 64 lowercase hex characters');
  const expected = ownerKey ? Buffer.from(ownerKey, 'hex') : undefined;

  router.use((req, res, next) => {
    if (!expected) {
      res.status(503).json({ message: 'Owner access is not enabled on this server.' });
      return;
    }
    const provided = /^Bearer ([0-9a-f]{64})$/.exec(req.get('Authorization') ?? '')?.[1];
    if (!provided || !timingSafeEqual(expected, Buffer.from(provided, 'hex'))) {
      res.status(401).json({ message: 'Enter the owner access key.' });
      return;
    }
    next();
  });

  router.get('/slots', async (_req, res) => {
    res.json({ slots: await listOwnerSlots(pool) });
  });

  router.post('/slots', async (req, res) => {
    const { date, time } = req.body ?? {};
    if (!validWallTime(date, time)) {
      res.status(400).json({ message: 'Choose a date and a time on the hour or half hour.' });
      return;
    }
    const result = await openOwnerSlot(pool, date, time);
    if (result.status === 'invalid') {
      res
        .status(400)
        .json({ message: 'Choose a valid Helsinki time within the next 14 days. Avoid clock change hours.' });
    } else if (result.status === 'conflict') {
      res.status(409).json({ message: 'That slot is already open or just passed.' });
    } else {
      res.status(201).json({ slot: result.slot });
    }
  });

  router.delete('/slots/:id', async (req, res) => {
    const result = uuid.test(req.params.id) ? await closeOwnerSlot(pool, req.params.id) : 'missing';
    if (result === 'missing') res.status(404).json({ message: 'That slot is no longer on the schedule.' });
    else if (result === 'conflict') res.status(409).json({ message: 'Booked or past slots cannot be closed.' });
    else res.status(204).end();
  });

  router.post('/bookings/:id/move', async (req, res) => {
    const { fromSlotId, toSlotId } = req.body ?? {};
    if (!uuid.test(req.params.id) || !isId(fromSlotId) || !isId(toSlotId) || fromSlotId === toSlotId) {
      res.status(400).json({ message: 'Choose a different available slot.' });
      return;
    }
    if (!(await moveOwnerBooking(pool, req.params.id, fromSlotId, toSlotId))) {
      res.status(409).json({ message: 'The booking or destination changed. Refresh the schedule and try again.' });
      return;
    }
    res.status(204).end();
  });

  router.post('/bookings/:id/cancel', async (req, res) => {
    const { slotId } = req.body ?? {};
    if (!uuid.test(req.params.id) || !isId(slotId)) {
      res.status(400).json({ message: 'Choose a valid booking.' });
      return;
    }
    if (!(await cancelOwnerBooking(pool, req.params.id, slotId))) {
      res.status(409).json({ message: 'The booking changed or has already started. Refresh the schedule.' });
      return;
    }
    res.status(204).end();
  });

  return router;
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value);
}
