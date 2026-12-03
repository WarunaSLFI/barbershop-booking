import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { setTimeout as pause } from 'node:timers/promises';
import { after, before, beforeEach, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';
import { makePool, migrate } from '../src/db.js';

const testUrl = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/missing');
assert.match(testUrl.pathname, /_test$/, 'TEST_DATABASE_URL must point to a dedicated database ending in _test');
const schema = 'booking_' + randomUUID().replaceAll('-', '');
const admin = makePool(testUrl.href);
const appUrl = new URL(testUrl.href);
appUrl.searchParams.set('options', '-c search_path=' + schema);
appUrl.searchParams.set('application_name', schema);
const pool = makePool(appUrl.href);
let server: Server | undefined;
let api: string;

before(async () => {
  await admin.query('CREATE SCHEMA ' + schema);
  await migrate(pool);
  await migrate(pool);
  const listener = createApp(pool).listen(0, '127.0.0.1');
  server = listener;
  await new Promise<void>((resolve, reject) => {
    listener.once('listening', resolve);
    listener.once('error', reject);
  });
  api = 'http://127.0.0.1:' + (listener.address() as AddressInfo).port;
});

after(async () => {
  const listener = server;
  try {
    if (listener) await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
    await pool.end();
    await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
  } finally {
    await admin.end();
  }
});

beforeEach(async () => {
  await pool.query('TRUNCATE bookings, slots');
});

async function slot(hours: number, open = true) {
  const { rows } = await pool.query<{ id: string }>(`
    INSERT INTO slots (starts_at, is_open)
    VALUES (date_bin('30 minutes', statement_timestamp(), TIMESTAMPTZ '2000-01-01 00:00:00+00') + make_interval(hours => $1), $2)
    RETURNING id
  `, [hours, open]);
  return rows[0].id;
}

function reserve(slotId: string) {
  return fetch(api + '/api/bookings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slotId }),
    signal: AbortSignal.timeout(10_000),
  });
}

test('lists only future, open, unbooked slots', async () => {
  const free = await slot(4);
  const booked = await slot(5);
  await slot(-3);
  await slot(6, false);
  assert.equal((await reserve(booked)).status, 201);
  const response = await fetch(api + '/api/slots');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json() as { slots: { id: string; startsAt: string }[] };
  assert.deepEqual(body.slots.map(({ id }) => id), [free]);
  assert.match(body.slots[0].startsAt, /Z$/);
});

test('rejects invalid and unknown IDs without creating a booking', async () => {
  assert.equal((await reserve('incorrect-id')).status, 400);
  assert.equal((await reserve(randomUUID())).status, 404);
  const { rows } = await pool.query<{ count: number }>('SELECT count(*)::int AS count FROM bookings');
  assert.equal(rows[0].count, 0);
});

test('returns a conflict for closed and past slots', async () => {
  assert.equal((await reserve(await slot(2, false))).status, 409);
  assert.equal((await reserve(await slot(-2))).status, 409);
});

test('two overlapping requests yield one booking and one conflict', async () => {
  const id = await slot(2);
  const gate = await pool.connect();
  let requests: Promise<PromiseSettledResult<Response>[]> | undefined;
  try {
    await gate.query('BEGIN');
    await gate.query('SELECT id FROM slots WHERE id = $1 FOR UPDATE', [id]);
    requests = Promise.allSettled([reserve(id), reserve(id)]);
    // Prove both requests reached PostgreSQL before letting either create a booking.
    let waiting = 0;
    for (let attempt = 0; attempt < 80 && waiting < 2; attempt++) {
      const { rows } = await admin.query<{ count: number }>(`
        SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE application_name = $1 AND wait_event_type = 'Lock'
      `, [schema]);
      waiting = rows[0].count;
      if (waiting < 2) await pause(30);
    }
    assert.equal(waiting, 2, 'both requests should be blocked on the slot before release');
  } finally {
    await gate.query('ROLLBACK');
    gate.release();
  }
  const responses = (await requests!).map((result) => {
    if (result.status === 'rejected') throw result.reason;
    return result.value;
  });
  assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 409]);
  const conflict = responses.find(({ status }) => status === 409)!;
  const body = await conflict.json() as { code: string };
  assert.equal(body.code, 'SLOT_UNAVAILABLE');
  const { rows } = await pool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM bookings WHERE slot_id = $1 AND cancelled_at IS NULL', [id],
  );
  assert.equal(rows[0].count, 1);
});

test('the database rejects a second active booking even outside the API', async () => {
  const id = await slot(2);
  await pool.query('INSERT INTO bookings (slot_id) VALUES ($1)', [id]);
  await assert.rejects(pool.query('INSERT INTO bookings (slot_id) VALUES ($1)', [id]), { code: '23505' });
});

test('a cancelled booking can remain in history without blocking a new booking', async () => {
  const id = await slot(2);
  await pool.query('INSERT INTO bookings (slot_id) VALUES ($1)', [id]);
  await pool.query('UPDATE bookings SET cancelled_at = clock_timestamp() WHERE slot_id = $1', [id]);
  assert.equal((await reserve(id)).status, 201);
  const { rows } = await pool.query<{ total: number; active: number }>(
    'SELECT count(*)::int AS total, count(*) FILTER (WHERE cancelled_at IS NULL)::int AS active FROM bookings WHERE slot_id = $1', [id],
  );
  assert.deepEqual(rows[0], { total: 2, active: 1 });
});
