import { demoEnv, loadEnv } from './config/env.js';
import { makePool, runMigrations } from './db/index.js';
import { makeOwnerDemoPool, ownerDemoSchedule, prepareOwnerDemo, type OwnerDemoSchedule } from './demo/ownerDemo.js';
import { createDemoApp } from './demoApp.js';

// Public portfolio demo: customer booking on sample slots, and the owner dashboard on a
// separate demo schedule that never sees customer bookings. The real owner API is off.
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

// The owner demo is optional: if its schema can't be prepared (for example the database
// login may not create schemas), the customer demo still starts and the owner demo answers 503.
let ownerDemo: OwnerDemoSchedule | undefined;
const ownerDemoPool = makeOwnerDemoPool(env.DATABASE_URL, { max: 2, idleTimeoutMillis: 5_000 });
try {
  await prepareOwnerDemo(ownerDemoPool);
  const schedule = ownerDemoSchedule(ownerDemoPool);
  await schedule.reset();
  ownerDemo = schedule;
} catch (error) {
  console.warn('Owner demo is off: ' + (error instanceof Error ? error.message : 'could not prepare its schema.'));
  await ownerDemoPool.end();
}

const app = createDemoApp({ pool, ownerDemo, publicDir: new URL('../../public/', import.meta.url) });
const server = app.listen(env.PORT, '0.0.0.0', () => console.log('Booking demo listening on port ' + env.PORT));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => void Promise.all([pool.end(), ownerDemo?.pool.end()])));
}
