import express, { type ErrorRequestHandler } from 'express';
import type { Pool } from 'pg';
import { bookSlot, cancelBooking, listAvailableSlots, readBookingStatus } from './bookings.js';
import { createOwnerRouter, uuid } from './ownerRouter.js';

export function createApp(pool: Pool, ownerKey?: string) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '2kb' }));
  app.use('/api/owner', createOwnerRouter(pool, ownerKey));

  app.get('/api/slots', async (_req, res) => {
    res.json({ slots: await listAvailableSlots(pool) });
  });

  app.post('/api/bookings', async (req, res) => {
    const slotId: unknown = req.body?.slotId;
    if (typeof slotId !== 'string' || !uuid.test(slotId)) {
      res.status(400).json({ code: 'INVALID_SLOT', message: 'Provide a valid slot ID.' });
      return;
    }
    const result = await bookSlot(pool, slotId);
    if (result.kind === 'missing') {
      res.status(404).json({ code: 'SLOT_NOT_FOUND', message: 'That slot does not exist.' });
      return;
    }
    if (result.kind === 'unavailable') {
      res
        .status(409)
        .json({ code: 'SLOT_UNAVAILABLE', message: 'That time is no longer available. Please choose another.' });
      return;
    }
    res.status(201).json({ booking: result.booking, cancelToken: result.cancelToken });
  });

  app.get('/api/bookings/:id', async (req, res) => {
    const token = /^Bearer ([0-9a-f]{64})$/.exec(req.get('Authorization') ?? '')?.[1];
    const booking = token && uuid.test(req.params.id) ? await readBookingStatus(pool, req.params.id, token) : null;
    if (!booking) {
      res.status(404).json({ message: 'Booking not found.' });
      return;
    }
    res.json({ booking });
  });

  app.post('/api/bookings/:id/cancel', async (req, res) => {
    const token = /^Bearer ([0-9a-f]{64})$/.exec(req.get('Authorization') ?? '')?.[1];
    if (!uuid.test(req.params.id) || !token || !(await cancelBooking(pool, req.params.id, token))) {
      res
        .status(404)
        .json({ code: 'BOOKING_NOT_CANCELLABLE', message: 'This booking could not be found or cannot be cancelled.' });
      return;
    }
    res.status(204).end();
  });

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error?.type === 'entity.parse.failed') {
      res.status(400).json({ code: 'INVALID_JSON', message: 'Send a valid JSON request body.' });
    } else if (error?.type === 'entity.too.large') {
      res.status(413).json({ code: 'REQUEST_TOO_LARGE', message: 'The request body is too large.' });
    } else {
      console.error('Booking API request failed:', error instanceof Error ? error.name : 'Unknown error');
      res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Something went wrong.' });
    }
  };
  app.use(handleError);
  return app;
}
