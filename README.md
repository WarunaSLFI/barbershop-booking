# Barbershop Booking

A mobile-friendly appointment booking app for a single barbershop. Customers can book without messaging the shop, and the owner can manage appointments from one place.

## First release

- One barber, fixed 30-minute slots, and shop times shown in Europe/Helsinki.
- Customers can see available slots, book one, and cancel their own booking.
- The owner can open or remove unbooked slots and see upcoming appointments.
- Responsive web app using Lato. No payments, multiple barbers, email reminders, or installable app in the first release.

## Booking rules

- A past, removed, or already-booked slot cannot be booked.
- The owner cannot remove a slot while it has an active booking.
- Cancellation keeps the booking history and reopens the slot if it is still in the future.
- The database allows only one active booking per slot. If two people book at once, one succeeds and the other sees “That time was just booked. Please choose another.”

## Proposed technical design

- PostgreSQL stores slots and bookings. Store timestamps consistently and display them in the shop's time zone.
- Model slots and bookings separately so cancelling does not delete history. Use a database constraint on active bookings, not just a disabled button.
- Start with four actions: list open slots, book a slot, cancel a booking, and manage slots. Check who can access bookings and owner actions on the server.

## First milestones

1. Build the responsive booking screen with Lato and sample data.
2. Add the database and booking flow. Test two simultaneous requests against PostgreSQL: one booking succeeds, one reports a conflict, and only one active record remains.
3. Add cancellation and the owner view. Test booking and cancellation in the browser.
4. Publish a sample-data demo when ready, then add a live link, two screenshots, and a short explanation of the double-booking test here.

## Run the UI preview

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Run `npm test` for the interface checks and `npm run build` for type checking and the production build.

**Status:** The UI preview uses sample availability in Helsinki time. Confirming a sample appointment only changes the current screen; it does not save a real booking or persist across reloads. The database, customer accounts, and owner tools are not implemented yet.
