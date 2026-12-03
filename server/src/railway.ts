import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApp } from './app.js';
import { demoEnv, loadEnv } from './config/env.js';
import { makePool, runMigrations } from './db/index.js';
import { seedSampleSlotsDaily } from './demo/sampleSchedule.js';
import { noStore } from './middleware/noStore.js';
import { fixedWindowRateLimit } from './middleware/rateLimit.js';

// Public portfolio demo: customer booking only, sample data, owner API switched off.
const env = loadEnv(demoEnv);
const pool = makePool(env.DATABASE_URL, { max: 3, idleTimeoutMillis: 5_000 });

try {
  const { rows } = await pool.query<{ name: string }>('SELECT current_database() AS name');
  if (rows[0]?.name !== 'barbershop_booking') throw new Error('Unexpected database.');
  await runMigrations(pool);
} catch {
  await pool.end();
  throw new Error('Could not initialize the dedicated demo database.');
}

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
app.get('/api/slots', seedSampleSlotsDaily(pool));
app.use(createApp(pool));

const publicDir = new URL('../../public/', import.meta.url);
app.get('/owner-demo', (_req, res) => res.sendFile(fileURLToPath(new URL('index.html', publicDir))));
app.use(express.static(fileURLToPath(publicDir)));

const server = app.listen(env.PORT, '0.0.0.0', () => console.log('Booking demo listening on port ' + env.PORT));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => void pool.end()));
}
