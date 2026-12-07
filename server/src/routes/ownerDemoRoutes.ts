import { Router } from 'express';
import type { OwnerDemoSchedule } from '../demo/ownerDemo.js';
import { fixedWindowRateLimit } from '../middleware/rateLimit.js';
import { createOwnerScheduleService } from '../services/ownerScheduleService.js';
import { ownerRoutes } from './ownerRoutes.js';

/**
 * The hosted demo's owner API, mounted at /api/owner-demo. It is the real owner API on the
 * demo's own schedule, so there is no owner key: rate limits guard it instead, and the
 * schedule is reset daily, after it sits idle, or on request.
 */
export function ownerDemoRoutes(schedule: OwnerDemoSchedule): Router {
  const router = Router();
  // On top of the demo's shared 120 a minute for all of /api, so customers always keep some.
  router.use(
    fixedWindowRateLimit({ limit: 90, windowMs: 60_000, message: 'The owner demo is busy. Try again in a minute.' }),
  );

  router.post(
    '/reset',
    fixedWindowRateLimit({ limit: 10, windowMs: 60_000, message: 'The demo was just reset. Try again in a minute.' }),
    async (_req, res) => {
      await schedule.reset();
      res.status(204).end();
    },
  );

  router.use(ownerRoutes(createOwnerScheduleService(schedule.pool), schedule.keepFresh));
  return router;
}
