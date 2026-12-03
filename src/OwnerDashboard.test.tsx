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

test('tries owner controls with isolated sample data and never calls the server', async () => {
  const request = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', request);
  const user = userEvent.setup();
  render(<OwnerDashboard sampleDemo />);
  const button = (name: string) => screen.getByRole('button', { name });
  expect(screen.queryByLabelText('Owner access key')).toBeNull();
  expect(screen.getByText(/Changes stay on this page/)).toBeTruthy();
  expect(button('Bookings (2)')).toBeTruthy();

  await user.click(screen.getAllByRole('button', { name: 'Change time' })[0]);
  const destination = screen.getByRole('combobox', { name: 'New Helsinki time' }) as HTMLSelectElement;
  await user.selectOptions(destination, destination.options[1].value);
  await user.click(button('Move booking'));
  await screen.findByText('Booking moved. The original slot is open again.');

  await user.click(screen.getAllByRole('button', { name: 'Cancel booking' })[0]);
  await user.click(button('Yes, cancel booking'));
  await screen.findByText('Booking cancelled. The slot is open again.');
  expect(button('Bookings (1)')).toBeTruthy();

  await user.click(button('Add slot'));
  await screen.findByText('Slot added.');
  expect(button('All slots (6)')).toBeTruthy();
  await user.click(screen.getAllByRole('button', { name: 'Close slot' })[0]);
  await user.click(button('Yes, close slot'));
  await screen.findByText('Slot closed.');
  expect(button('All slots (5)')).toBeTruthy();

  await user.click(button('Reset sample schedule'));
  expect(button('Bookings (2)')).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});
