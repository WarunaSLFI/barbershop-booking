import { createApp } from './app.js';
import { apiEnv, loadEnv } from './config/env.js';
import { makePool } from './db/index.js';

const env = loadEnv(apiEnv);
const pool = makePool(env.DATABASE_URL);

// Keep this preview local until account and abuse protections are implemented.
const server = createApp(pool, env.OWNER_ACCESS_KEY).listen(env.PORT, '127.0.0.1', () => {
  console.log('Booking API: http://127.0.0.1:' + env.PORT);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => void pool.end()));
}
