import { makePool, migrate } from './db.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const pool = makePool(url);
try {
  await migrate(pool);
  console.log('Database migration is up to date.');
} finally {
  await pool.end();
}
