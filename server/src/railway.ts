import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApp } from './app.js';
import { makePool, migrate } from './db.js';

const url = process.env.DATABASE_URL ?? '';
const parsed = URL.parse(url);
if (!parsed || !/^postgres(?:ql)?:$/.test(parsed.protocol) || parsed.pathname !== '/barbershop_booking') {
  throw new Error('DATABASE_URL must point to the dedicated barbershop_booking database.');
}

const port = Number(process.env.PORT ?? '3001');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid port.');

const pool = makePool(url, { max: 3, idleTimeoutMillis: 5_000 });
try {
  const { rows } = await pool.query<{ name: string }>('SELECT current_database() AS name');
  if (rows[0]?.name !== 'barbershop_booking') throw new Error('Unexpected database.');
  await migrate(pool);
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

let windowStarted = Date.now();
let requestCount = 0;
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const now = Date.now();
  if (now - windowStarted >= 60_000) {
    windowStarted = now;
    requestCount = 0;
  }
  if (++requestCount > 120) {
    res.set('Retry-After', String(Math.ceil((60_000 - (now - windowStarted)) / 1_000)));
    res.status(429).json({ message: 'Demo is busy. Try again in a minute.' });
    return;
  }
  next();
});

// Populate a small rolling schedule on demand, with no background task to keep the app awake.
// Run at most once per Helsinki day per process; concurrent visitors share the same query.
let sampleDay = '';
let sampleSeed: Promise<void> | undefined;
const helsinkiDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki', dateStyle: 'short' });
app.get('/api/slots', async (_req, res, next) => {
  const today = helsinkiDay.format(new Date());
  if (today !== sampleDay && !sampleSeed) {
    sampleSeed = pool
      .query(
        `
      INSERT INTO slots (starts_at)
      SELECT ($1::date + day_offset + TIME '10:00' + slot_offset * INTERVAL '30 minutes')
             AT TIME ZONE 'Europe/Helsinki'
      FROM generate_series(1, 3) AS day_offset
      CROSS JOIN generate_series(0, 7) AS slot_offset
      ON CONFLICT (starts_at) DO NOTHING
    `,
        [today],
      )
      .then(() => {
        sampleDay = today;
      })
      .finally(() => {
        sampleSeed = undefined;
      });
  }
  try {
    await sampleSeed;
    next();
  } catch {
    res.status(503).json({ message: 'Sample slots are temporarily unavailable.' });
  }
});
app.use(createApp(pool));
const publicDir = new URL('../../public/', import.meta.url);
app.get('/owner-demo', (_req, res) => res.sendFile(fileURLToPath(new URL('index.html', publicDir))));
app.use(express.static(fileURLToPath(publicDir)));

const server = app.listen(port, '0.0.0.0', () => console.log('Booking demo listening on port ' + port));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => void pool.end()));
}
