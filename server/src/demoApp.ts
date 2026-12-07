import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Pool } from 'pg';
import { createApp } from './app.js';
import type { OwnerDemoSchedule } from './demo/ownerDemo.js';
import { seedSampleSlotsDaily } from './demo/sampleSchedule.js';
import { errorHandler } from './middleware/errorHandler.js';
import { noStore } from './middleware/noStore.js';
import { fixedWindowRateLimit } from './middleware/rateLimit.js';
import { ownerDemoRoutes } from './routes/ownerDemoRoutes.js';

type DemoAppOptions = {
  /** The customer demo's database (the `public` schema). */
  pool: Pool;
  /** The owner demo's separate schedule (the `owner_demo` schema). Without it, the owner demo answers 503. */
  ownerDemo?: OwnerDemoSchedule;
  /** The built client. Leave out to serve the API only. */
  publicDir?: URL;
};

/**
 * Builds the public portfolio demo: customer booking on daily sample slots, and the owner
 * dashboard on its own demo schedule. The real owner page and API stay switched off.
 */
export function createDemoApp({ pool, ownerDemo, publicDir }: DemoAppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });

  // Deployment readiness only; do not query PostgreSQL for health checks.
  app.get('/health', (_req, res) => res.sendStatus(204));
  app.use(['/owner', '/api/owner'], (_req, res) => res.sendStatus(404));
  app.use(
    '/api',
    noStore,
    fixedWindowRateLimit({ limit: 120, windowMs: 60_000, message: 'Demo is busy. Try again in a minute.' }),
  );
  if (ownerDemo) {
    app.use('/api/owner-demo', express.json({ limit: '2kb' }), ownerDemoRoutes(ownerDemo));
  } else {
    // The customer demo keeps working when the owner demo's schema could not be prepared.
    app.use('/api/owner-demo', (_req, res) => {
      res.status(503).json({ message: 'The owner demo is not available right now.' });
    });
  }
  app.get('/api/slots', seedSampleSlotsDaily(pool));
  app.use(createApp(pool));

  if (publicDir) {
    app.get('/owner-demo', (_req, res) => res.sendFile(fileURLToPath(new URL('index.html', publicDir))));
    app.use(express.static(fileURLToPath(publicDir)));
  }
  app.use(errorHandler);
  return app;
}
