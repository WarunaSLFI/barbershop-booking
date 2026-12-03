# Barbershop Booking

[![UI checks](https://github.com/WarunaSLFI/barbershop-booking/actions/workflows/ci.yml/badge.svg)](https://github.com/WarunaSLFI/barbershop-booking/actions/workflows/ci.yml)
[![Booking API checks](https://github.com/WarunaSLFI/barbershop-booking/actions/workflows/api-ci.yml/badge.svg)](https://github.com/WarunaSLFI/barbershop-booking/actions/workflows/api-ci.yml)

A mobile-friendly appointment booking app for a single barbershop. Customers can book or cancel a 30-minute haircut. The owner can manage availability, move bookings to free slots, and cancel bookings. Two customers can never get the same slot, even if they book at exactly the same moment.

**[Try the Railway demo](https://barbershop-booking-production-3d5d07fc.up.railway.app/)** · No signup. The first load may take a few seconds if the service has been idle.

- **Customer:** Pick a time, book a sample appointment, and cancel it. This flow uses the Railway demo’s PostgreSQL database.
- **Try as owner:** Open the sample dashboard from the demo. Try adding or closing a slot, moving a booking, or cancelling one. Changes stay on the page and never affect the customer demo or its database. The live owner API stays disabled; see the local setup below for the database-backed owner dashboard.

**Stack:** React 19, TypeScript, Vite, Express 5, PostgreSQL, Zod. Tested with Vitest and `node:test` integration tests against a real database. Deployed on Railway with Docker.

## Screenshots

<p>
  <a href="./docs/screenshots/customer-mobile.webp"><img src="./docs/screenshots/customer-mobile.webp" alt="Mobile customer view showing Helsinki appointment times and the selected haircut slot" width="230"></a>
  <a href="./docs/screenshots/owner-dashboard.webp"><img src="./docs/screenshots/owner-dashboard.webp" alt="Owner dashboard showing a sample schedule with booked and available slots" width="610"></a>
</p>

## Architecture

```mermaid
flowchart LR
  subgraph Client["React client (src/)"]
    direction TB
    Pages["pages/ + components/<br/>screens and UI"] --> Hooks["hooks/<br/>screen state"]
    Hooks --> ClientApi["api/<br/>fetch + response checks"]
  end

  Contract[["shared/api-contract.d.ts<br/>request, response and error types"]]

  subgraph Server["Express API (server/src/)"]
    direction TB
    Routes["routes/ + middleware/<br/>HTTP, Zod validation, owner key"] --> Services["services/<br/>booking rules, transactions"]
    Services --> Repos["repositories/<br/>SQL only"]
  end

  DB[("PostgreSQL<br/>row locks + partial unique index")]

  ClientApi -- "JSON over /api" --> Routes
  Repos --> DB
  Contract -.-> ClientApi
  Contract -.-> Routes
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

  A->>API: POST /api/bookings (slot 10:00)
  B->>API: POST /api/bookings (slot 10:00)
  API->>DB: BEGIN; lock slot (A)
  API->>DB: BEGIN; lock slot (B) - waits
  API->>DB: INSERT booking (A); COMMIT
  API-->>A: 201 Created + cancel token
  DB-->>API: lock released, B continues
  API->>DB: INSERT … ON CONFLICT DO NOTHING (B) - no row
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
    server.ts        local API entry point
    railway.ts       hosted demo entry point
  db/migrations/     versioned SQL migrations
  test/              PostgreSQL integration tests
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

GitHub Actions runs all of these on every pull request, builds the Docker image and runs a smoke test against it.

See the [Railway deployment guide](docs/railway.md) for the hosted setup.
