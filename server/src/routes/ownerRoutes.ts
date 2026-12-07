import { Router, type RequestHandler } from 'express';
import type { OpenSlotResponse, OwnerSlotsResponse } from '../../../shared/api-contract.js';
import { validateRequest, type Rejection } from '../middleware/validateRequest.js';
import type { OwnerScheduleService } from '../services/ownerScheduleService.js';
import { moveBookingRequest, openSlotRequest, ownerCancelRequest, slotRequest } from '../validation/schemas.js';

const invalidSlotTime: Rejection = {
  status: 400,
  body: { message: 'Choose a date and a time on the hour or half hour.' },
};
const outsideSchedule: Rejection = {
  status: 400,
  body: { message: 'Choose a valid Helsinki time within the next 14 days. Avoid clock change hours.' },
};
const slotAlreadyOpen: Rejection = { status: 409, body: { message: 'That slot is already open or just passed.' } };
const slotGone: Rejection = { status: 404, body: { message: 'That slot is no longer on the schedule.' } };
const slotInUse: Rejection = { status: 409, body: { message: 'Booked or past slots cannot be closed.' } };
const invalidMove: Rejection = { status: 400, body: { message: 'Choose a different available slot.' } };
const moveConflict: Rejection = {
  status: 409,
  body: { message: 'The booking or destination changed. Refresh the schedule and try again.' },
};
const invalidBooking: Rejection = { status: 400, body: { message: 'Choose a valid booking.' } };
const cancelConflict: Rejection = {
  status: 409,
  body: { message: 'The booking changed or has already started. Refresh the schedule.' },
};

/**
 * Owner schedule API. Every route runs behind `guard`: the owner access key check at
 * /api/owner, or the demo schedule's reset check at /api/owner-demo (see ownerDemoRoutes).
 */
export function ownerRoutes(service: OwnerScheduleService, guard: RequestHandler): Router {
  const router = Router();
  router.use(guard);

  router.get('/slots', async (_req, res) => {
    res.json({ slots: await service.listSlots() } satisfies OwnerSlotsResponse<Date>);
  });

  router.post(
    '/slots',
    validateRequest(openSlotRequest, invalidSlotTime, async ({ body }, res) => {
      const result = await service.openSlot(body.date, body.time);
      if (result.status === 'created') {
        res.status(201).json({ slot: result.slot } satisfies OpenSlotResponse<Date>);
        return;
      }
      const { status, body: error } = result.status === 'invalid' ? outsideSchedule : slotAlreadyOpen;
      res.status(status).json(error);
    }),
  );

  router.delete(
    '/slots/:id',
    validateRequest(slotRequest, slotGone, async ({ params }, res) => {
      const result = await service.closeSlot(params.id);
      if (result === 'closed') {
        res.status(204).end();
        return;
      }
      const { status, body: error } = result === 'missing' ? slotGone : slotInUse;
      res.status(status).json(error);
    }),
  );

  router.post(
    '/bookings/:id/move',
    validateRequest(moveBookingRequest, invalidMove, async ({ params, body }, res) => {
      if (!(await service.moveBooking(params.id, body.fromSlotId, body.toSlotId))) {
        res.status(moveConflict.status).json(moveConflict.body);
        return;
      }
      res.status(204).end();
    }),
  );

  router.post(
    '/bookings/:id/cancel',
    validateRequest(ownerCancelRequest, invalidBooking, async ({ params, body }, res) => {
      if (!(await service.cancelBooking(params.id, body.slotId))) {
        res.status(cancelConflict.status).json(cancelConflict.body);
        return;
      }
      res.status(204).end();
    }),
  );

  return router;
}
