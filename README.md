# Barbershop Booking

A mobile-friendly appointment booking app for a single barbershop. Customers can book or cancel a 30-minute haircut. The owner can manage availability, move bookings to free slots, and cancel bookings.

**[Try the Railway demo](https://barbershop-booking-production-3d5d07fc.up.railway.app/)** · Book and cancel sample appointments without signing up. Bookings are saved in PostgreSQL. Railway sleeps when idle, so the first load may take a few seconds. The owner dashboard is available locally only.

**[Open the quick preview](https://waruna-barbershop-demo.peppy-bean-5301.chatgpt.site/)** · Try the same basic flow with sample data stored only in your browser tab.

## Screenshots

<p>
  <a href="./docs/screenshots/customer-mobile.webp"><img src="./docs/screenshots/customer-mobile.webp" alt="Mobile customer view showing Helsinki appointment times and the selected haircut slot" width="230"></a>
  <a href="./docs/screenshots/owner-dashboard.webp"><img src="./docs/screenshots/owner-dashboard.webp" alt="Owner dashboard showing a sample schedule with booked and available slots" width="610"></a>
</p>

## How double bookings are prevented

The TypeScript API locks the slot in a PostgreSQL transaction before checking availability. A partial unique index on the slot ID enforces at most one active booking, while keeping cancelled bookings in the history. Moving a booking locks both slots and records the change in the same transaction.

The [integration test](server/test/booking.integration.test.ts) sends two requests for the same slot and verifies both are waiting on the database lock before releasing it. One returns `201 Created`, the other returns `409 Conflict`, and exactly one active booking remains.

**Stack:** React, TypeScript, Vite, Express, and PostgreSQL. Appointments are displayed in Helsinki time.

See the [Railway deployment guide](docs/railway.md) for the hosted setup.

## Run locally

Use Node.js 22.12 or newer and PostgreSQL 17 or newer. Follow the [API setup](server/README.md#run-locally) to migrate and seed a disposable database and start the API on port 3001. From the repository root:

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Keep both servers running: Vite forwards `/api` calls to the local API in development only.

- **Owner dashboard:** Enable access using the [local API instructions](server/README.md#owner-preview), then open **Owner view**. An owner can close an unbooked slot, move a booking to a free slot, or cancel it and reopen the time.
- **Customer confirmation:** The original tab can show a moved or cancelled booking after reloading. The preview does not have customer accounts or send notifications.
- **Tests:** Run `npm test` and `npm run build` for the frontend, and follow the [API instructions](server/README.md) to run the PostgreSQL integration tests.
