# Barbershop Booking

[![UI checks](https://github.com/WarunaSLFI/barbershop-booking/actions/workflows/ci.yml/badge.svg)](https://github.com/WarunaSLFI/barbershop-booking/actions/workflows/ci.yml)
[![Booking API checks](https://github.com/WarunaSLFI/barbershop-booking/actions/workflows/api-ci.yml/badge.svg)](https://github.com/WarunaSLFI/barbershop-booking/actions/workflows/api-ci.yml)
[![End-to-end checks](https://github.com/WarunaSLFI/barbershop-booking/actions/workflows/e2e.yml/badge.svg)](https://github.com/WarunaSLFI/barbershop-booking/actions/workflows/e2e.yml)

A mobile-friendly appointment booking app for a single barbershop. Customers can book or cancel a 30-minute haircut. The owner can manage availability, move bookings to free slots, and cancel bookings. Two customers can never get the same slot, even if they book at exactly the same moment.

**[Try the Railway demo](https://barbershop-booking-production-3d5d07fc.up.railway.app/)** · No signup. The first load may take a few seconds if the service has been idle.

- **Customer:** Pick a time, book a sample appointment, and cancel it. This flow uses the Railway demo’s PostgreSQL database.
- **Try as owner:** Open the owner dashboard from the demo. Try adding or closing a slot, moving a booking, or cancelling one. Changes go through the real owner API to a shared demo schedule that resets every day, or when you press **Reset demo**. That schedule lives in its own database schema, so bookings made on the customer page are never shown or changed there. The real owner page and API stay switched off; see the local setup below for the key-protected owner dashboard.

**Stack:** React 19, TypeScript, Vite, Express 5, PostgreSQL, Zod. Tested with Vitest, `node:test` integration tests against a real database, and Playwright end-to-end tests with axe accessibility checks. Deployed on Railway with Docker.

<p align="center"><img src="docs/demo.gif" alt="Two customers press Confirm on the same time at the same moment. One gets the booking, the other is told the time is gone and sees fresh times." width="760"></p>
<p align="center"><em>Two customers book the same time at the same moment. Only one gets it.</em></p>

## Screenshots

<p>
  <a href="./docs/screenshots/customer-mobile.webp"><img src="./docs/screenshots/customer-mobile.webp" alt="Mobile customer view showing Helsinki appointment times and the selected haircut slot" width="230"></a>
  <a href="./docs/screenshots/owner-dashboard.webp"><img src="./docs/screenshots/owner-dashboard.webp" alt="Owner dashboard showing a sample schedule with booked and available slots" width="610"></a>
</p>

## Architecture

```mermaid
flowchart TB
  subgraph Client["React client · src/"]
    direction LR
    Pages["pages/ + components/<br/>screens and UI"] --> Hooks["hooks/<br/>screen state"] --> ClientApi["api/<br/>fetch + response checks"]
  end

  subgraph Server["Express API · server/src/"]
    direction LR
    Routes["routes/ + middleware/<br/>HTTP, Zod, owner key"] --> Services["services/<br/>rules, transactions"] --> Repos["repositories/<br/>SQL only"]
  end

  DB[("PostgreSQL<br/>row locks + partial unique index")]

  Client -- "JSON over /api, typed by shared/api-contract.d.ts" --> Server
  Server --> DB
```

Each layer has one job:

| Layer                 | Folder                                       | Responsibility                                                         |
| --------------------- | -------------------------------------------- | ---------------------------------------------------------------------- |
| Pages and components  | `src/pages`, `src/components`                | Rendering only                                                         |
| Hooks                 | `src/hooks`                                  | Screen state: loading, selection, confirm and cancel flows             |
| Client API            | `src/api`                                    | `fetch` calls, with runtime checks on every response                   |
| Contract              | `shared/api-contract.d.ts`                   | One set of request, response and error types used by both sides        |
| Routes and middleware | `server/src/routes`, `server/src/middleware` | Parse input with Zod, check the owner key, map results to status codes |
| Services              | `server/src/services`                        | Business rules and transaction boundaries                              |
| Repositories          | `server/src/repositories`                    | Parameterised SQL, nothing else                                        |
| Config                | `server/src/config/env.ts`                   | Validates environment variables at startup and lists every problem     |

If a field changes in the contract, both the client and the server stop compiling until they agree again.

**Hosted demo.** `railway.ts` serves the built client and the API from one container. Customers book daily sample slots. The owner demo at `/owner-demo` calls the same owner routes at `/api/owner-demo`, without a key, on its own schedule in a separate `owner_demo` schema. A second connection pool sets `search_path` to that schema, so the owner demo never sees or changes visitor bookings. Its schedule resets every Helsinki day, 30 minutes after the last change, or on **Reset demo**. `/owner` and `/api/owner` return 404.

## How double bookings are prevented

Two layers protect every slot.

1. **Row lock.** Booking runs in one transaction that first locks the slot with `SELECT … FOR UPDATE`. A second request for the same slot waits for that lock. When it gets the lock, it sees the first booking and returns `409 Conflict`.
2. **Partial unique index.** The database itself allows only one active booking per slot:

   ```sql
   CREATE UNIQUE INDEX bookings_one_active_per_slot
     ON bookings (slot_id)
     WHERE cancelled_at IS NULL;
   ```

   This holds even for writes that skip the API. Because the index only covers active bookings, cancelled bookings stay in the history and the slot can be booked again.

```mermaid
sequenceDiagram
  participant A as Customer A
  participant B as Customer B
  participant API
  participant DB as PostgreSQL

  A->>API: POST /api/bookings (10:00)
  B->>API: POST /api/bookings (10:00)
  API->>DB: A: BEGIN, lock slot
  API->>DB: B: BEGIN, lock slot
  Note over DB: B waits for A's lock
  API->>DB: A: insert booking, COMMIT
  API-->>A: 201 Created + cancel token
  Note over DB: Lock released, B continues
  API->>DB: B: insert skipped (slot already booked)
  API-->>B: 409 Slot unavailable
```

Every other write that depends on a slot takes the same lock. Closing a slot locks it first, so it can never close under a booking in progress. Moving a booking locks both slots in id order, so two moves can never deadlock, and it records the move in an audit table in the same transaction.

The [integration test](server/test/booking.integration.test.ts) proves this. It holds the slot lock, sends two real HTTP requests, waits until PostgreSQL shows both are blocked on that lock, then releases it. One gets `201`, the other `409`, and exactly one active booking remains.

## Design decisions

- **Raw SQL instead of an ORM.** The locking and the partial unique index are the core of the app, so the queries stay visible and reviewable in one folder.
- **Cancel tokens instead of accounts.** Booking returns a random 256-bit token once. Only its SHA-256 hash is stored, so a database leak does not expose working tokens.
- **Times in UTC, shown in Helsinki time.** The owner enters Helsinki wall-clock times. Times that are skipped or repeated at a clock change are rejected instead of guessed.
- **Same answers for retries.** Cancelling twice succeeds both times, so a retried request after a network error is safe.
- **No information leaks.** Invalid and unknown booking ids return the same `404`, and the owner key is compared in constant time.

## Project structure

```
src/                 React client: pages, components, hooks, api, lib
shared/              HTTP contract shared by client and server
server/
  src/
    app.ts           wires routes, services and repositories together
    routes/          customer and owner endpoints
    middleware/      validation, owner key, errors, rate limit
    services/        booking and owner schedule rules
    repositories/    SQL
    validation/      Zod request schemas
    config/          environment validation
    db/              pool, transactions, migrations
    demo/            hosted demo sample slots and owner demo schedule
    server.ts        local API entry point
    demoApp.ts       hosted demo routes: customer booking and owner demo
    railway.ts       hosted demo entry point
  db/migrations/     versioned SQL migrations
  test/              PostgreSQL integration tests
e2e/                 Playwright end-to-end and accessibility tests
```

## Run locally

Use Node.js 22.12 or newer and PostgreSQL 17 or newer. Follow the [API setup](server/README.md#run-locally) to migrate and seed a disposable database and start the API on port 3001. From the repository root:

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Keep both servers running: Vite forwards `/api` calls to the local API in development only.

- **Owner dashboard:** Enable access using the [local API instructions](server/README.md#owner-preview), then open **Owner view**. An owner can close an unbooked slot, move a booking to a free slot, or cancel it and reopen the time.
- **Customer confirmation:** The original tab can show a moved or cancelled booking after reloading. The preview does not have customer accounts or send notifications.

## Quality checks

| Command                 | What it checks                                                            |
| ----------------------- | ------------------------------------------------------------------------- |
| `npm run lint`          | ESLint with TypeScript and React Hooks rules                              |
| `npm run format:check`  | Prettier formatting                                                       |
| `npm test`              | Client tests (Vitest + Testing Library)                                   |
| `npm run build`         | Type check and production build                                           |
| `cd server && npm test` | API integration tests against PostgreSQL ([setup](server/README.md#test)) |
| `cd e2e && npm test`    | Browser tests and accessibility checks ([below](#end-to-end-tests))       |

GitHub Actions runs all of these on every pull request, builds the Docker image and runs a smoke test against it.

## End-to-end tests

Playwright drives the hosted demo build (the same Vite build and Express entry point as the Docker image) against a real PostgreSQL database, on a desktop and a mobile viewport.

| Test                 | What it proves                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| Book, reload, cancel | A booking survives a reload and the time opens up again after cancelling                                     |
| Two customers race   | Two browsers confirm the same time at once: exactly one wins, the other gets a clear message and fresh times |
| Owner demo           | Adding, closing, moving, cancelling and resetting go through the demo API and are still there after a reload |
| Owner API off        | The real owner API stays switched off in the demo                                                            |
| Accessibility (axe)  | No serious WCAG 2.1 AA problems on the booking page, the selected state or the owner demo                    |
| Keyboard only        | The whole booking flow works without a mouse                                                                 |

The axe checks already caught one real problem: the date buttons were announced differently from what they show, which breaks voice control. That is fixed.

```sh
createdb barbershop_booking                   # the demo only runs on a database with this name
cd e2e && npm ci && npx playwright install chromium
npm test                                      # builds the demo and starts it on port 3101
```

See the [Railway deployment guide](docs/railway.md) for the hosted setup.
