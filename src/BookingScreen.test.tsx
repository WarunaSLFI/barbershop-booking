import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { BookingScreen } from './BookingScreen';
import { groupSlots } from './schedule';

const first = { id: 'first', startsAt: '2026-12-04T07:00:00.000Z' };
const second = { id: 'second', startsAt: '2026-12-04T07:30:00.000Z' };
const anotherDay = { id: 'third', startsAt: '2026-12-05T07:00:00.000Z' };
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockFetch() {
  const request = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', request);
  return request;
}

test('groups UTC slots by the Helsinki date and sorts them', () => {
  const schedule = groupSlots([anotherDay, second, first, { id: 'late', startsAt: '2026-12-03T22:30:00Z' }]);
  expect(schedule.map((day) => day.id)).toEqual(['2026-12-04', '2026-12-05']);
  expect(schedule[0]?.slots.map((slot) => slot.time)).toEqual(['00:30', '09:00', '09:30']);
});

test('distinguishes repeated local times when the clocks change', () => {
  const days = groupSlots([
    { id: 'summer', startsAt: '2026-10-25T00:30:00Z' },
    { id: 'winter', startsAt: '2026-10-25T01:30:00Z' },
  ]);
  expect(days[0]?.slots.map((slot) => slot.time)).toEqual(['03:30 GMT+3', '03:30 GMT+2']);
});

test('saves the chosen slot once, then refreshes without restoring the booking', async () => {
  const user = userEvent.setup();
  const request = mockFetch();
  let resolveSave!: (response: Response) => void;
  request.mockResolvedValueOnce(Response.json({ slots: [first, second] }))
    .mockReturnValueOnce(new Promise((resolve) => { resolveSave = resolve; }))
    .mockResolvedValueOnce(Response.json({ slots: [second] }));
  render(<BookingScreen />);
  expect(button('Confirm booking').disabled).toBe(true);
  await user.click(await screen.findByRole('button', { name: '09:00' }));
  await user.dblClick(button('Confirm booking'));
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1]).toEqual(['/api/bookings', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ slotId: first.id }),
  })]);
  expect(button('Saving booking…').disabled).toBe(true);
  resolveSave(Response.json({ booking: { id: 'booking-1', slotId: first.id } }, { status: 201 }));
  await screen.findByText('Booking confirmed');
  expect(screen.queryByRole('button', { name: '09:00' })).toBeNull();
  await user.click(button('Back to available times'));
  await screen.findByRole('button', { name: '09:30' });
  expect(screen.queryByRole('button', { name: '09:00' })).toBeNull();
});

test.each([404, 409])('refreshes available times after HTTP %i without showing a confirmation', async (status) => {
  const user = userEvent.setup();
  const request = mockFetch();
  request.mockResolvedValueOnce(Response.json({ slots: [first, second] }))
    .mockResolvedValueOnce(Response.json({}, { status }))
    .mockResolvedValueOnce(Response.json({ slots: [second] }));
  render(<BookingScreen />);
  await user.click(await screen.findByRole('button', { name: '09:00' }));
  await user.click(button('Confirm booking'));
  await screen.findByText('That time is no longer available. Please choose another.');
  await waitFor(() => expect(screen.queryByRole('button', { name: '09:00' })).toBeNull());
  await screen.findByRole('button', { name: '09:30' });
  expect(screen.queryByText('Booking confirmed')).toBeNull();
  expect(button('Confirm booking').disabled).toBe(true);
});

test('shows an honest error if the booking result cannot be verified', async () => {
  const user = userEvent.setup();
  const request = mockFetch();
  request.mockResolvedValueOnce(Response.json({ slots: [first] }))
    .mockRejectedValueOnce(new TypeError('Connection dropped'))
    .mockResolvedValueOnce(Response.json({ slots: [] }));
  render(<BookingScreen />);
  await user.click(await screen.findByRole('button', { name: '09:00' }));
  await user.click(button('Confirm booking'));
  await screen.findByText(/couldn’t verify the booking/i);
  await screen.findByText(/no times available/i);
  expect(screen.queryByText('Booking confirmed')).toBeNull();
});

test('lets the user retry a failed availability request', async () => {
  const user = userEvent.setup();
  const request = mockFetch();
  request.mockRejectedValueOnce(new TypeError('Connection dropped'))
    .mockResolvedValueOnce(Response.json({ slots: [] }));
  render(<BookingScreen />);
  await screen.findByText('Couldn’t load the schedule.');
  await user.click(button('Try again'));
  await screen.findByText(/no times available/i);
});

test('clears the selection when switching dates', async () => {
  const user = userEvent.setup();
  mockFetch().mockResolvedValueOnce(Response.json({ slots: [first, anotherDay] }));
  render(<BookingScreen />);
  await user.click(await screen.findByRole('button', { name: '09:00' }));
  expect(button('Confirm booking').disabled).toBe(false);
  await user.click(button('Saturday 5 December'));
  expect(button('Confirm booking').disabled).toBe(true);
});
