import { createApp } from './app.js';
import { makePool } from './db.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const port = Number(process.env.PORT ?? '3001');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid port');
const pool = makePool(url);
// Keep this preview local until account and abuse protections are implemented.
const server = createApp(pool, process.env.OWNER_ACCESS_KEY).listen(port, '127.0.0.1', () => {
  console.log('Booking API: http://127.0.0.1:' + port);
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => void pool.end()));
}
