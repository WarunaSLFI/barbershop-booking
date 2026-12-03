import { loadEnv, migrateEnv } from './config/env.js';
import { makePool, runMigrations } from './db/index.js';

const env = loadEnv(migrateEnv);
const pool = makePool(env.DATABASE_URL);
try {
  await runMigrations(pool);
  console.log('Database migration is up to date.');
} finally {
  await pool.end();
}
