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

type BookingReceipt = { booking: { id: string }; cancelToken: string };

async function receipt(slotId: string): Promise<BookingReceipt> {
  const response = await reserve(slotId);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.json() as Promise<BookingReceipt>;
}

function cancel(id: string, token?: string) {
  return fetch(api + '/api/bookings/' + id + '/cancel', {
    method: 'POST',
    headers: token ? { authorization: 'Bearer ' + token } : undefined,
    signal: AbortSignal.timeout(10_000),
  });
}

test('releases the slot, preserves history, and makes cancellation retries safe', async () => {
  const id = await slot(2);
  const old = await receipt(id);
  const { rows: before } = await pool.query<{ cancellation_token_hash: string }>(
    'SELECT cancellation_token_hash FROM bookings WHERE id = $1', [old.booking.id],
  );
  assert.match(old.cancelToken, /^[0-9a-f]{64}$/);
  assert.notEqual(before[0].cancellation_token_hash, old.cancelToken);
  assert.equal((await cancel(old.booking.id, old.cancelToken)).status, 204);
  const schedule = await (await fetch(api + '/api/slots')).json() as { slots: { id: string }[] };
  assert.deepEqual(schedule.slots.map(({ id }) => id), [id]);
  const next = await receipt(id);
  assert.equal((await cancel(old.booking.id, old.cancelToken)).status, 204);
  const { rows } = await pool.query<{ id: string; cancelled_at: Date | null }>(
    'SELECT id, cancelled_at FROM bookings WHERE slot_id = $1', [id],
  );
  assert.equal(rows.length, 2);
  assert.ok(rows.find((row) => row.id === old.booking.id)?.cancelled_at);
  assert.equal(rows.find((row) => row.id === next.booking.id)?.cancelled_at, null);
});

test('refuses cancellation without the matching credential', async () => {
  const first = await receipt(await slot(2));
  const other = await receipt(await slot(3));
  assert.equal((await cancel(first.booking.id)).status, 404);
  assert.equal((await cancel(first.booking.id, other.cancelToken)).status, 404);
  assert.equal((await cancel(randomUUID(), first.cancelToken)).status, 404);
  const { rows } = await pool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM bookings WHERE cancelled_at IS NULL',
  );
  assert.equal(rows[0].count, 2);
});

test('cannot cancel after the appointment has started', async () => {
  const id = await slot(2);
  const original = await receipt(id);
  await pool.query(`
    UPDATE slots SET starts_at = date_bin('30 minutes', statement_timestamp(), TIMESTAMPTZ '2000-01-01 00:00:00+00')
      - interval '1 hour' WHERE id = $1
  `, [id]);
  assert.equal((await cancel(original.booking.id, original.cancelToken)).status, 404);
  const { rows } = await pool.query('SELECT cancelled_at FROM bookings WHERE id = $1', [original.booking.id]);
  assert.equal(rows[0].cancelled_at, null);
});
