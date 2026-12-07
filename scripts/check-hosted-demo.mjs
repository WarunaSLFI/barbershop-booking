import assert from 'node:assert/strict';

const base = process.env.DEMO_URL ?? 'http://127.0.0.1:3001';
const request = (path, opts) => fetch(base + path, { signal: AbortSignal.timeout(10_000), ...opts });

assert.equal((await request('/health')).status, 204);
const home = await request('/');
assert.equal(home.status, 200);
const html = await home.text();
const assetPath = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
assert.ok(assetPath);
const js = await (await request(assetPath)).text();
assert.match(js, /Portfolio demo only/);
assert.match(js, /Try as owner/);
assert.match(js, /Shared demo schedule/);
const ownerDemo = await request('/owner-demo');
assert.equal(ownerDemo.status, 200);
assert.match(ownerDemo.headers.get('content-type') ?? '', /text\/html/);
assert.equal((await request('/owner')).status, 404);
assert.equal((await request('/api/owner/slots')).status, 404);

// The owner demo runs on its own sample schedule: 24 slots, four booked, no key needed.
const demoSchedule = async () => {
  const response = await request('/api/owner-demo/slots');
  assert.equal(response.status, 200);
  return (await response.json()).slots;
};
const demoSlots = await demoSchedule();
assert.equal(demoSlots.length, 24);
assert.equal(demoSlots.filter((slot) => slot.bookingId).length, 4);
assert.equal((await request('/api/owner-demo/reset', { method: 'POST' })).status, 204);

const availability = await request('/api/slots');
assert.equal(availability.status, 200);
const { slots } = await availability.json();
assert.equal(slots.length, 24);
const slotId = slots[0].id;
const bookingRequest = {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ slotId }),
};
const responses = await Promise.all([
  request('/api/bookings', bookingRequest),
  request('/api/bookings', bookingRequest),
]);
assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
const { booking, cancelToken } = await responses.find((r) => r.status === 201).json();
const authorization = { Authorization: 'Bearer ' + cancelToken };
// A customer booking never shows up in the owner demo.
const afterBooking = await demoSchedule();
assert.equal(afterBooking.filter((slot) => slot.bookingId).length, 4);
assert.ok(afterBooking.every((slot) => slot.id !== slotId && slot.bookingId !== booking.id));
assert.equal((await request('/api/bookings/' + booking.id, { headers: authorization })).status, 200);
assert.equal(
  (
    await request('/api/bookings/' + booking.id + '/cancel', {
      method: 'POST',
      headers: authorization,
    })
  ).status,
  204,
);
assert.ok((await (await request('/api/slots')).json()).slots.some((s) => s.id === slotId));

let lastStatus;
for (let i = 0; i < 121 && lastStatus !== 429; i++) {
  lastStatus = (await request('/api/bookings/unknown')).status;
}
assert.equal(lastStatus, 429);
assert.equal((await request('/health')).status, 204);
console.log('Hosted booking demo smoke test passed.');
