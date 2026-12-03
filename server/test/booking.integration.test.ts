import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { setTimeout as pause } from 'node:timers/promises';
import { after, before, beforeEach, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';
import { makePool, runMigrations } from '../src/db/index.js';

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
const ownerKey = '1'.repeat(64);

before(async () => {
  await admin.query('CREATE SCHEMA ' + schema);
  await runMigrations(pool);
  await runMigrations(pool);
  const listener = createApp(pool, ownerKey).listen(0, '127.0.0.1');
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
    if (listener)
      await new Promise<void>((resolve, reject) => listener.close((error) => (error ? reject(error) : resolve())));
    await pool.end();
    await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
  } finally {
    await admin.end();
  }
});

beforeEach(async () => {
  await pool.query('TRUNCATE booking_moves, bookings, slots');
});

async function slot(hours: number, open = true) {
  const { rows } = await pool.query<{ id: string }>(
    `
    INSERT INTO slots (starts_at, is_open)
    VALUES (date_bin('30 minutes', statement_timestamp(), TIMESTAMPTZ '2000-01-01 00:00:00+00') + make_interval(hours => $1), $2)
    RETURNING id
  `,
    [hours, open],
  );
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
  const body = (await response.json()) as { slots: { id: string; startsAt: string }[] };
  assert.deepEqual(
    body.slots.map(({ id }) => id),
    [free],
  );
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
      const { rows } = await admin.query<{ count: number }>(
        `
        SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE application_name = $1 AND wait_event_type = 'Lock'
      `,
        [schema],
      );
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
  const body = (await conflict.json()) as { code: string };
  assert.equal(body.code, 'SLOT_UNAVAILABLE');
  const { rows } = await pool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM bookings WHERE slot_id = $1 AND cancelled_at IS NULL',
    [id],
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
    'SELECT count(*)::int AS total, count(*) FILTER (WHERE cancelled_at IS NULL)::int AS active FROM bookings WHERE slot_id = $1',
    [id],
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
    'SELECT cancellation_token_hash FROM bookings WHERE id = $1',
    [old.booking.id],
  );
  assert.match(old.cancelToken, /^[0-9a-f]{64}$/);
  assert.notEqual(before[0].cancellation_token_hash, old.cancelToken);
  assert.equal((await cancel(old.booking.id, old.cancelToken)).status, 204);
  const schedule = (await (await fetch(api + '/api/slots')).json()) as { slots: { id: string }[] };
  assert.deepEqual(
    schedule.slots.map(({ id }) => id),
    [id],
  );
  const next = await receipt(id);
  assert.equal((await cancel(old.booking.id, old.cancelToken)).status, 204);
  const { rows } = await pool.query<{ id: string; cancelled_at: Date | null }>(
    'SELECT id, cancelled_at FROM bookings WHERE slot_id = $1',
    [id],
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
  await pool.query(
    `
    UPDATE slots SET starts_at = date_bin('30 minutes', statement_timestamp(), TIMESTAMPTZ '2000-01-01 00:00:00+00')
      - interval '1 hour' WHERE id = $1
  `,
    [id],
  );
  assert.equal((await cancel(original.booking.id, original.cancelToken)).status, 404);
  const { rows } = await pool.query('SELECT cancelled_at FROM bookings WHERE id = $1', [original.booking.id]);
  assert.equal(rows[0].cancelled_at, null);
});

function owner(path: string, method = 'GET', body?: object, key = ownerKey) {
  return fetch(api + '/api/owner' + path, {
    method,
    headers: { authorization: 'Bearer ' + key, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
}

test('protects owner reads and writes with the owner key', async () => {
  const id = await slot(2);
  assert.equal((await fetch(api + '/api/owner/slots')).status, 401);
  assert.equal((await owner('/slots/' + id, 'DELETE', undefined, '2'.repeat(64))).status, 401);
  assert.equal((await reserve(id)).status, 201);
});

test('opens, closes and reopens a Helsinki slot and rejects invalid input', async () => {
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Helsinki',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + 2 * 86_400_000));
  assert.equal((await owner('/slots', 'POST', { date, time: '09:15' })).status, 400);
  assert.equal((await owner('/slots', 'POST', { date: '2026-02-31', time: '09:30' })).status, 400);
  const response = await owner('/slots', 'POST', { date, time: '09:30' });
  assert.equal(response.status, 201);
  const { slot: created } = (await response.json()) as { slot: { id: string; startsAt: string } };
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Helsinki',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(created.startsAt));
  assert.equal(time, '09:30');
  assert.equal((await owner('/slots', 'POST', { date, time: '09:30' })).status, 409);
  assert.equal((await owner('/slots/' + created.id, 'DELETE')).status, 204);
  assert.equal((await reserve(created.id)).status, 409);
  const reopened = await owner('/slots', 'POST', { date, time: '09:30' });
  assert.equal(reopened.status, 201);
  assert.equal(((await reopened.json()) as { slot: { id: string } }).slot.id, created.id);
});

test('does not close a booked slot, and cancellation releases it with history intact', async () => {
  const id = await slot(2);
  const first = await receipt(id);
  const ownerSchedule = (await (await owner('/slots')).json()) as { slots: { id: string; bookingId: string }[] };
  assert.deepEqual(
    ownerSchedule.slots.map(({ id, bookingId }) => ({ id, bookingId })),
    [{ id, bookingId: first.booking.id }],
  );
  assert.equal((await owner('/slots/' + id, 'DELETE')).status, 409);
  assert.equal((await owner('/bookings/' + first.booking.id + '/cancel', 'POST', { slotId: id })).status, 204);
  const receiptStatus = await fetch(api + '/api/bookings/' + first.booking.id, {
    headers: { authorization: 'Bearer ' + first.cancelToken },
  });
  assert.equal(receiptStatus.status, 200);
  assert.equal(((await receiptStatus.json()) as { booking: { cancelled: boolean } }).booking.cancelled, true);
  assert.equal((await reserve(id)).status, 201);
});

test('moves a booking only to a free slot, retains its credential and records the move', async () => {
  const original = await slot(2);
  const free = await slot(3);
  const occupied = await slot(4);
  const first = await receipt(original);
  await receipt(occupied);
  const movePath = '/bookings/' + first.booking.id + '/move';
  assert.equal((await owner(movePath, 'POST', { fromSlotId: original, toSlotId: occupied })).status, 409);
  assert.equal((await owner(movePath, 'POST', { fromSlotId: original, toSlotId: free })).status, 204);
  assert.equal((await owner(movePath, 'POST', { fromSlotId: original, toSlotId: occupied })).status, 409);
  assert.equal((await owner('/bookings/' + first.booking.id + '/cancel', 'POST', { slotId: original })).status, 409);
  assert.equal((await reserve(free)).status, 409);
  assert.equal((await reserve(original)).status, 201);

  const statusPath = api + '/api/bookings/' + first.booking.id;
  assert.equal((await fetch(statusPath)).status, 404);
  const status = await fetch(statusPath, { headers: { authorization: 'Bearer ' + first.cancelToken } });
  assert.equal(status.status, 200);
  const { rows } = await pool.query<{ starts_at: Date }>('SELECT starts_at FROM slots WHERE id = $1', [free]);
  assert.equal(
    ((await status.json()) as { booking: { startsAt: string } }).booking.startsAt,
    rows[0].starts_at.toISOString(),
  );
  const history = await pool.query('SELECT from_slot_id, to_slot_id FROM booking_moves WHERE booking_id = $1', [
    first.booking.id,
  ]);
  assert.deepEqual(history.rows, [{ from_slot_id: original, to_slot_id: free }]);
  assert.equal((await cancel(first.booking.id, first.cancelToken)).status, 204);
});

test('a concurrent owner move and customer reservation cannot both take the same slot', async () => {
  const original = await slot(2);
  const target = await slot(3);
  const first = await receipt(original);
  const [move, booking] = await Promise.all([
    owner('/bookings/' + first.booking.id + '/move', 'POST', { fromSlotId: original, toSlotId: target }),
    reserve(target),
  ]);
  assert.ok((move.status === 204 && booking.status === 409) || (move.status === 409 && booking.status === 201));
  const result = await pool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM bookings WHERE slot_id = $1 AND cancelled_at IS NULL',
    [target],
  );
  assert.equal(result.rows[0].count, 1);
});
