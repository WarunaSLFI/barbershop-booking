import { Router } from 'express';
import type { BookingStatusResponse, CreateBookingResponse, SlotsResponse } from '../../../shared/api-contract.js';
import { validateRequest, type Rejection } from '../middleware/validateRequest.js';
import type { BookingService } from '../services/bookingService.js';
import { bookingAccessRequest, createBookingRequest } from '../validation/schemas.js';

const invalidSlot: Rejection = { status: 400, body: { code: 'INVALID_SLOT', message: 'Provide a valid slot ID.' } };
const slotNotFound: Rejection = { status: 404, body: { code: 'SLOT_NOT_FOUND', message: 'That slot does not exist.' } };
const slotUnavailable: Rejection = {
  status: 409,
  body: { code: 'SLOT_UNAVAILABLE', message: 'That time is no longer available. Please choose another.' },
};
const bookingNotFound: Rejection = { status: 404, body: { message: 'Booking not found.' } };
const notCancellable: Rejection = {
  status: 404,
  body: { code: 'BOOKING_NOT_CANCELLABLE', message: 'This booking could not be found or cannot be cancelled.' },
};

/** Public customer API, mounted at /api. */
export function bookingRoutes(service: BookingService): Router {
  const router = Router();

  router.get('/slots', async (_req, res) => {
    res.json({ slots: await service.listAvailableSlots() } satisfies SlotsResponse<Date>);
  });

  router.post(
    '/bookings',
    validateRequest(createBookingRequest, invalidSlot, async ({ body }, res) => {
      const result = await service.bookSlot(body.slotId);
      if (result.kind === 'created') {
        res
          .status(201)
          .json({ booking: result.booking, cancelToken: result.cancelToken } satisfies CreateBookingResponse<Date>);
        return;
      }
      const { status, body: error } = result.kind === 'missing' ? slotNotFound : slotUnavailable;
      res.status(status).json(error);
    }),
  );

  router.get(
    '/bookings/:id',
    validateRequest(bookingAccessRequest, bookingNotFound, async ({ params, authorization }, res) => {
      const booking = await service.getBookingStatus(params.id, authorization);
      if (!booking) {
        res.status(bookingNotFound.status).json(bookingNotFound.body);
        return;
      }
      res.json({ booking } satisfies BookingStatusResponse<Date>);
    }),
  );

  router.post(
    '/bookings/:id/cancel',
    validateRequest(bookingAccessRequest, notCancellable, async ({ params, authorization }, res) => {
      if (!(await service.cancelBooking(params.id, authorization))) {
        res.status(notCancellable.status).json(notCancellable.body);
        return;
      }
      res.status(204).end();
    }),
  );

  return router;
}
