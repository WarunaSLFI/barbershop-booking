import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { makePool, runMigrations } from '../src/db/index.js';
import {
  makeOwnerDemoPool,
  ownerDemoSchedule,
  prepareOwnerDemo,
  resetOwnerDemo,
  type OwnerDemoSchedule,
} from '../src/demo/ownerDemo.js';
import { helsinkiDay } from '../src/demo/sampleSchedule.js';
import { createDemoApp } from '../src/demoApp.js';
import { resolveShopTime } from '../src/repositories/slotRepository.js';

const testUrl = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/missing');
assert.match(testUrl.pathname, /_test$/, 'TEST_DATABASE_URL must point to a dedicated database ending in _test');
const id = randomUUID().replaceAll('-', '');
// Stand-ins for the hosted demo's `public` (customer bookings) and `owner_demo` schemas.
const customerSchema = 'booking_' + id;
const demoSchema = 'owner_demo_' + id;
const admin = makePool(testUrl.href);
const customerUrl = new URL(testUrl.href);
customerUrl.searchParams.set('options', '-c search_path=' + customerSchema);
const customerPool = makePool(customerUrl.href);
const demoPool = makeOwnerDemoPool(testUrl.href, undefined, demoSchema);
const ownerKey = '1'.repeat(64);
const servers: Server[] = [];

before(async () => {
  await admin.query('CREATE SCHEMA ' + customerSchema);
  await runMigrations(customerPool);
  // Creates its own schema, and stays safe to run on every start.
  await prepareOwnerDemo(demoPool, demoSchema);
  await prepareOwnerDemo(demoPool, demoSchema);
});

after(async () => {
  try {
    await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
    await Promise.all([customerPool.end(), demoPool.end()]);
    await admin.query('DROP SCHEMA IF EXISTS ' + customerSchema + ' CASCADE');
    await admin.query('DROP SCHEMA IF EXISTS ' + demoSchema + ' CASCADE');
  } finally {
    await admin.end();
  }
});

async function serve(app: Express) {
  const server = app.listen(0, '127.0.0.1');
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  return (path: string, method = 'GET', body?: object, headers: Record<string, string> = {}) =>
    fetch(base + path, {
      method,
      headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
}

/** A hosted demo app on its own schedule, so every test gets fresh rate limits. */
async function startDemo(schedule: OwnerDemoSchedule = ownerDemoSchedule(demoPool)) {
  return serve(createDemoApp({ pool: customerPool, ownerDemo: schedule }));
}

type Slot = { id: string; startsAt: string; bookingId: string | null };

async function ownerSlots(response: Response | Promise<Response>): Promise<Slot[]> {
  const result = await response;
  assert.equal(result.status, 200);
  return ((await result.json()) as { slots: Slot[] }).slots;
}

const helsinkiWallTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Helsinki',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const wallTime = (startsAt: string | Date) => helsinkiWallTime.format(new Date(startsAt)).replace(' ', 'T');

/** The Helsinki date `days` after today, e.g. 2026-12-26. */
function helsinkiDate(days: number) {
  const today = Date.parse(helsinkiDay.format(new Date()) + 'T00:00:00Z');
  return new Date(today + days * 86_400_000).toISOString().slice(0, 10);
}

function sampleTimes() {
  return [1, 2, 3].flatMap((day) =>
    ['10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '13:00', '13:30'].map(
      (time) => helsinkiDate(day) + 'T' + time,
    ),
  );
}
const bookedTimes = () => [
  helsinkiDate(1) + 'T10:00',
  helsinkiDate(1) + 'T11:30',
  helsinkiDate(2) + 'T10:30',
  helsinkiDate(3) + 'T12:00',
];

async function assertSample(slots: Slot[]) {
  assert.deepEqual(
    slots.map(({ startsAt }) => wallTime(startsAt)),
    sampleTimes(),
  );
  assert.deepEqual(
    slots.filter(({ bookingId }) => bookingId).map(({ startsAt }) => wallTime(startsAt)),
    bookedTimes(),
  );
  // The same rule the owner uses to add a slot: a real Helsinki time on the half-hour
  // grid, in the future and within 14 days.
  for (const slot of slots) {
    const resolved = await resolveShopTime(demoPool, wallTime(slot.startsAt));
    assert.equal(resolved?.toISOString(), slot.startsAt);
  }
}

test('the demo pool only sees the owner demo schema', async () => {
  // Unqualified names, as in all of the app's SQL, resolve to the owner demo tables only.
  const { rows } = await demoPool.query<{ schemas: string[]; tables: string[] }>(`
    SELECT current_schemas(false)::text[] AS schemas,
           array(
             SELECT DISTINCT relnamespace::regnamespace::text FROM pg_class
             WHERE oid IN ('slots'::regclass, 'bookings'::regclass, 'booking_moves'::regclass, 'schema_migrations'::regclass)
           )::text[] AS tables
  `);
  assert.deepEqual(rows[0], { schemas: [demoSchema], tables: [demoSchema] });
  const migrations = await demoPool.query<{ count: number }>('SELECT count(*)::int AS count FROM schema_migrations');
  assert.equal(migrations.rows[0].count, 3);
});

test('reset leaves the known sample: 24 slots over the next three Helsinki days, four booked', async () => {
  await demoPool.query('TRUNCATE booking_moves, bookings, slots');
  await resetOwnerDemo(demoPool, helsinkiDay.format(new Date()));
  const { rows } = await demoPool.query<Slot>(`
    SELECT s.id, s.starts_at AS "startsAt", b.id AS "bookingId"
    FROM slots AS s LEFT JOIN bookings AS b ON b.slot_id = s.id
    ORDER BY s.starts_at
  `);
  await assertSample(rows.map((row) => ({ ...row, startsAt: new Date(row.startsAt).toISOString() })));
  const extra = await demoPool.query<{ closed: number; cancelled: number; moves: number }>(`
    SELECT (SELECT count(*)::int FROM slots WHERE NOT is_open) AS closed,
           (SELECT count(*)::int FROM bookings WHERE cancelled_at IS NOT NULL) AS cancelled,
           (SELECT count(*)::int FROM booking_moves) AS moves
  `);
  assert.deepEqual(extra.rows[0], { closed: 0, cancelled: 0, moves: 0 });
});

test('owner demo routes need no key and use the real owner rules', async () => {
  const request = await startDemo();
  const listed = await request('/api/owner-demo/slots');
  assert.equal(listed.headers.get('cache-control'), 'no-store');
  assert.equal(listed.headers.get('x-content-type-options'), 'nosniff');
  const sample = await ownerSlots(listed);
  await assertSample(sample);
  const free = sample.filter((slot) => !slot.bookingId);
  const booked = sample.filter((slot) => slot.bookingId);

  // Open a slot, and refuse the same one twice or an invalid time.
  const date = helsinkiDate(5);
  const opened = await request('/api/owner-demo/slots', 'POST', { date, time: '15:00' });
  assert.equal(opened.status, 201);
  const { slot: added } = (await opened.json()) as { slot: Slot };
  assert.equal(wallTime(added.startsAt), date + 'T15:00');
  assert.equal((await request('/api/owner-demo/slots', 'POST', { date, time: '15:00' })).status, 409);
  assert.equal((await request('/api/owner-demo/slots', 'POST', { date, time: '15:15' })).status, 400);
  const broken = await fetch(listed.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{',
  });
  assert.equal(broken.status, 400);
  assert.equal(((await broken.json()) as { code: string }).code, 'INVALID_JSON');

  // Close a free slot, but never a booked one.
  assert.equal((await request('/api/owner-demo/slots/' + free[0].id, 'DELETE')).status, 204);
  assert.equal((await request('/api/owner-demo/slots/' + booked[0].id, 'DELETE')).status, 409);

  // Move one booking and cancel another.
  const moved = booked[0];
  const target = free[1];
  const move = await request('/api/owner-demo/bookings/' + moved.bookingId + '/move', 'POST', {
    fromSlotId: moved.id,
    toSlotId: target.id,
  });
  assert.equal(move.status, 204);
  const cancelled = booked[1];
  const cancel = await request('/api/owner-demo/bookings/' + cancelled.bookingId + '/cancel', 'POST', {
    slotId: cancelled.id,
  });
  assert.equal(cancel.status, 204);

  const changed = await ownerSlots(request('/api/owner-demo/slots'));
  const byId = new Map(changed.map((slot) => [slot.id, slot]));
  assert.equal(changed.length, 24);
  assert.ok(byId.has(added.id));
  assert.ok(!byId.has(free[0].id));
  assert.equal(byId.get(target.id)?.bookingId, moved.bookingId);
  assert.equal(byId.get(moved.id)?.bookingId, null);
  assert.equal(byId.get(cancelled.id)?.bookingId, null);
  assert.equal(changed.filter((slot) => slot.bookingId).length, 3);

  // Reset puts the sample back.
  const reset = await request('/api/owner-demo/reset', 'POST');
  assert.equal(reset.status, 204);
  assert.equal(reset.headers.get('cache-control'), 'no-store');
  await assertSample(await ownerSlots(request('/api/owner-demo/slots')));
});

test('the owner demo never sees or changes customer bookings', async () => {
  const request = await startDemo();
  const customerSlots = ((await (await request('/api/slots')).json()) as { slots: { id: string }[] }).slots;
  assert.equal(customerSlots.length, 24);
  const reserved = await request('/api/bookings', 'POST', { slotId: customerSlots[0].id });
  assert.equal(reserved.status, 201);
  const { booking } = (await reserved.json()) as { booking: { id: string } };

  // Through the demo pool, the customer's slot and booking do not exist.
  const seen = await demoPool.query(
    'SELECT 1 FROM bookings WHERE id = $1 UNION ALL SELECT 1 FROM slots WHERE id = $2',
    [booking.id, customerSlots[0].id],
  );
  assert.equal(seen.rowCount, 0);
  const sample = await ownerSlots(request('/api/owner-demo/slots'));
  const customerIds = new Set([booking.id, ...customerSlots.map(({ id }) => id)]);
  assert.ok(sample.every((slot) => !customerIds.has(slot.id) && !customerIds.has(slot.bookingId ?? '')));

  // Owner demo routes cannot act on the customer booking either.
  const cancel = await request('/api/owner-demo/bookings/' + booking.id + '/cancel', 'POST', {
    slotId: customerSlots[0].id,
  });
  assert.equal(cancel.status, 409);
  assert.equal((await request('/api/owner-demo/slots/' + customerSlots[1].id, 'DELETE')).status, 404);
  assert.equal((await request('/api/owner-demo/reset', 'POST')).status, 204);
  const { rows } = await customerPool.query<{ active: number; slots: number }>(`
    SELECT (SELECT count(*)::int FROM bookings WHERE cancelled_at IS NULL) AS active,
           (SELECT count(*)::int FROM slots WHERE is_open) AS slots
  `);
  assert.deepEqual(rows[0], { active: 1, slots: 24 });
  await customerPool.query('TRUNCATE booking_moves, bookings, slots');
});

test('the hosted demo keeps the real owner page and API switched off', async () => {
  const request = await startDemo();
  const key = { authorization: 'Bearer ' + ownerKey };
  assert.equal((await request('/api/owner/slots')).status, 404);
  assert.equal((await request('/api/owner/slots', 'GET', undefined, key)).status, 404);
  assert.equal((await request('/api/owner/slots', 'POST', { date: helsinkiDate(2), time: '09:00' }, key)).status, 404);
  assert.equal((await request('/owner')).status, 404);
  assert.equal((await request('/health')).status, 204);
});

test('the production app still needs the owner key and has no owner demo routes', async () => {
  const request = await serve(createApp(customerPool, ownerKey));
  assert.equal((await request('/api/owner/slots')).status, 401);
  assert.equal(
    (await request('/api/owner/slots', 'GET', undefined, { authorization: 'Bearer ' + '2'.repeat(64) })).status,
    401,
  );
  assert.equal(
    (await request('/api/owner/slots', 'GET', undefined, { authorization: 'Bearer ' + ownerKey })).status,
    200,
  );
  assert.equal((await request('/api/owner-demo/slots')).status, 404);
  assert.equal((await request('/api/owner-demo/reset', 'POST')).status, 404);

  const keyless = await serve(createApp(customerPool));
  assert.equal((await keyless('/api/owner/slots')).status, 503);
});

test('resets on the first request of a new Helsinki day and after changes sit idle', async () => {
  // Midday today in Helsinki, so the few minutes this test moves the clock never cross midnight.
  let clock = Date.parse(helsinkiDay.format(Date.now()) + 'T10:00:00Z');
  const idleResetMs = 60_000;
  const request = await startDemo(ownerDemoSchedule(demoPool, { idleResetMs, now: () => clock }));
  const slots = async () => ownerSlots(request('/api/owner-demo/slots'));
  const closeFirstFree = async () => {
    const free = (await slots()).find((slot) => !slot.bookingId)!;
    assert.equal((await request('/api/owner-demo/slots/' + free.id, 'DELETE')).status, 204);
  };

  await demoPool.query('TRUNCATE booking_moves, bookings, slots');
  assert.equal((await slots()).length, 24, 'the first request resets the schedule');

  await closeFirstFree();
  clock += idleResetMs - 1;
  assert.equal((await slots()).length, 23, 'recent changes stay');
  clock += 1;
  assert.equal((await slots()).length, 24, 'idle changes are reset');

  // Without a change through the API, idle time alone does not reset.
  await demoPool.query('UPDATE slots SET is_open = false WHERE id = (SELECT id FROM slots ORDER BY starts_at LIMIT 1)');
  clock += 2 * idleResetMs;
  assert.equal((await slots()).length, 23);

  // A new Helsinki day always starts from a fresh sample.
  clock += 86_400_000;
  assert.equal((await slots()).length, 24);
});

test('the reset endpoint has a strict rate limit', async () => {
  const request = await startDemo();
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 11; attempt++) statuses.push((await request('/api/owner-demo/reset', 'POST')).status);
  assert.deepEqual(statuses, [...Array(10).fill(204), 429]);
  const limited = await request('/api/owner-demo/reset', 'POST');
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.equal((await request('/api/owner-demo/slots')).status, 200, 'other owner demo routes keep working');
});

test('without an owner demo schedule the customer demo still works and the owner demo answers 503', async () => {
  const request = await serve(createDemoApp({ pool: customerPool }));
  const res = await request('/api/owner-demo/slots');
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { message: 'The owner demo is not available right now.' });
  assert.equal((await request('/api/slots')).status, 200);
  assert.equal((await request('/api/owner/slots')).status, 404);
});
