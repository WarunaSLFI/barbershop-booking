import express from 'express';
import type { Pool } from 'pg';
import { errorHandler } from './middleware/errorHandler.js';
import { noStore } from './middleware/noStore.js';
import { requireOwnerKey } from './middleware/requireOwnerKey.js';
import { bookingRoutes } from './routes/bookingRoutes.js';
import { ownerRoutes } from './routes/ownerRoutes.js';
import { createBookingService } from './services/bookingService.js';
import { createOwnerScheduleService } from './services/ownerScheduleService.js';

/**
 * Builds the booking API. Layers: routes (HTTP and validation) → services (business
 * rules and transactions) → repositories (SQL). The pool is passed in so tests and the
 * hosted demo can each supply their own database.
 */
export function createApp(pool: Pool, ownerKey?: string) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', noStore);
  app.use(express.json({ limit: '2kb' }));

  app.use('/api/owner', ownerRoutes(createOwnerScheduleService(pool), requireOwnerKey(ownerKey)));
  app.use('/api', bookingRoutes(createBookingService(pool)));

  app.use(errorHandler);
  return app;
}
