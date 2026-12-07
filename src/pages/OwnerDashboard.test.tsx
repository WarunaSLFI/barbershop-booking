import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { OwnerDashboard } from './OwnerDashboard';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('unlocks using the owner key and moves a booking to a selected available time', async () => {
  const request = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', request);
  const old = { id: 'old-slot', startsAt: '2026-12-04T07:00:00Z', bookingId: 'booking' };
  const free = { id: 'free-slot', startsAt: '2026-12-04T08:00:00Z', bookingId: null };
  request
    .mockResolvedValueOnce(Response.json({ message: 'Enter the owner access key.' }, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ slots: [old, free] }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(
      Response.json({
        slots: [
          { ...old, bookingId: null },
          { ...free, bookingId: old.bookingId },
        ],
      }),
    );

  const user = userEvent.setup();
  const key = 'a'.repeat(64);
  render(<OwnerDashboard />);
  const button = (name: string) => screen.getByRole('button', { name });
  await user.type(screen.getByLabelText('Owner access key'), 'wrong');
  await user.click(button('Unlock dashboard'));
  await screen.findByText('Enter the owner access key.');
  const input = screen.getByLabelText('Owner access key');
  await user.clear(input);
  await user.type(input, key);
  await user.click(button('Unlock dashboard'));
  await user.click(await screen.findByRole('button', { name: 'Change time' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'New Helsinki time' }), free.id);
  await user.click(button('Move booking'));
  await screen.findByText('Booking moved. The original slot is open again.');
  expect(request.mock.calls[2]).toEqual([
    '/api/owner/bookings/booking/move',
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer ' + key }),
      body: JSON.stringify({ fromSlotId: old.id, toSlotId: free.id }),
    }),
  ]);
  await user.click(button('Lock dashboard'));
  expect((screen.getByLabelText('Owner access key') as HTMLInputElement).value).toBe('');
  expect(sessionStorage.length).toBe(0);
});

test('uses the shared demo schedule without a key, and resets it on request', async () => {
  const request = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', request);
  const booked = { id: 'booked-slot', startsAt: '2026-12-04T08:00:00Z', bookingId: 'booking' };
  const free = { id: 'free-slot', startsAt: '2026-12-04T08:30:00Z', bookingId: null };
  request
    .mockResolvedValueOnce(Response.json({ slots: [booked, free] }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ slots: [{ ...booked, bookingId: null }, free] }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ slots: [booked, free] }));

  const user = userEvent.setup();
  render(<OwnerDashboard demo />);
  const button = (name: string) => screen.getByRole('button', { name });
  expect(screen.queryByLabelText('Owner access key')).toBeNull();
  expect(screen.getByText(/Shared demo schedule/)).toBeTruthy();
  expect(screen.getByRole('status').textContent).toBe('Loading the demo schedule…');
  await screen.findByRole('button', { name: 'Bookings (1)' });

  await user.click(button('Cancel booking'));
  await user.click(button('Yes, cancel booking'));
  await screen.findByText('Booking cancelled. The slot is open again.');
  expect(button('Bookings (0)')).toBeTruthy();

  await user.click(button('Reset demo'));
  await screen.findByText('Demo schedule reset.');
  expect(button('Bookings (1)')).toBeTruthy();

  expect(request.mock.calls.map(([url, init]) => [url, init?.method ?? 'GET'])).toEqual([
    ['/api/owner-demo/slots', 'GET'],
    ['/api/owner-demo/bookings/booking/cancel', 'POST'],
    ['/api/owner-demo/slots', 'GET'],
    ['/api/owner-demo/reset', 'POST'],
    ['/api/owner-demo/slots', 'GET'],
  ]);
  for (const [, init] of request.mock.calls) {
    expect(init?.headers).not.toHaveProperty('Authorization');
  }
});
