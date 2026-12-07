# Booking API

This local preview uses Node.js, TypeScript, Express, and PostgreSQL. It provides availability, booking creation, and cancellation. The Vite development server proxies the booking screen’s requests to this API on port 3001. Owner routes are optional and there are no customer accounts. Keep this preview local until those controls are in place.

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

The workflow checks availability under a row lock. A PostgreSQL partial unique index independently guarantees that a slot has at most one active booking, while allowing cancelled bookings to remain in history. Owner actions that change a slot (close, move) take the same lock first. See the [root README](../README.md#how-double-bookings-are-prevented) for a diagram.

## Code layout

`routes/` handles HTTP and Zod validation, `services/` holds the booking rules and transactions, and `repositories/` holds the SQL. Request and response types come from the shared contract in [`../shared/api-contract.d.ts`](../shared/api-contract.d.ts). Environment variables are validated at startup in `src/config/env.ts`.

## Test

Set `TEST_DATABASE_URL` to a separate database whose name ends with `_test`, then run `npm test`. Each test file creates and removes its own schemas. The booking tests hold a slot lock long enough to confirm that two HTTP requests are waiting in PostgreSQL at the same time, then check that exactly one returns 201, one returns 409 and one active record remains. The owner demo tests check that its pool only sees its own schema, that a reset restores the sample, and that the hosted demo keeps the real owner API switched off.

## Owner preview

Set a new key in the shell that starts the API. Do not commit the key or expose this preview outside localhost:

```sh
export OWNER_ACCESS_KEY="$(openssl rand -hex 32)"
npm run db:migrate
npm start
```

Use that local key in the dashboard at `/owner` on the Vite URL. Owner API requests require it as a bearer credential; the UI holds it in memory only. If unset, owner routes are disabled. The key is for the local preview, not production authentication.

Closing an available slot is separate from cancelling a booking. Cancellation leaves the slot open. A move locks the original and new slots, checks the new slot is still free, and records the change in the same transaction. The original booking ID and private cancellation credential stay the same. The customer tab can check its current booking status on reload without using the owner key.
