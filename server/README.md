# Booking API

This local preview uses Node.js, TypeScript, Express, and PostgreSQL. It provides availability, booking creation, and cancellation. The Vite development server proxies the booking screen’s requests to this API on port 3001. There are no customer accounts or owner routes. Keep this preview local until those controls are in place.

## Run locally

Requires Node.js 22.12 or newer and PostgreSQL 17 or newer. From this directory, set `DATABASE_URL` to an empty local database, then run:

```sh
npm ci
npm run build
npm run db:migrate
psql "$DATABASE_URL" -f db/seed-preview.sql
npm start
```

`GET /api/slots` lists upcoming available slots. Times are returned in UTC so that the UI can display them in Helsinki time. `POST /api/bookings` accepts a JSON object with `slotId` and returns 201 for a new booking, 400 for an invalid ID, 404 for an unknown slot or 409 when a slot is no longer available.

Run `npm run db:migrate` on an existing local database to add cancellation without deleting previous bookings. Older bookings do not receive a cancellation credential retroactively.

### Cancel an upcoming booking

A successful booking response includes a private `cancelToken`. The client keeps it in the current tab’s session storage. Send it as a bearer credential to `POST /api/bookings/:id/cancel`; PostgreSQL stores only a hash. The endpoint returns 204 when the cancellation succeeds or was already completed with the same credential. A missing, non-matching, or no-longer-cancellable booking returns 404. Don’t include the token in URLs or logs.

## Concurrency

The workflow checks availability under a row lock. A PostgreSQL partial unique index independently guarantees that a slot has at most one active booking, while allowing cancelled bookings to remain in history. Slot updates must use the same locking rule when the owner controls are added.

## Test

Set `TEST_DATABASE_URL` to a separate database whose name ends with `_test`, then run `npm test`. The suite creates and removes its own schema. It holds a slot lock long enough to confirm that two HTTP requests are waiting in PostgreSQL at the same time, then checks that exactly one returns 201, one returns 409 and one active record remains.
