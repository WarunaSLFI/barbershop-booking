import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import { BookingScreen } from './BookingScreen';
import { sampleSchedule } from './schedule';

const days = sampleSchedule(new Date('2026-12-03T10:00:00Z'));

afterEach(cleanup);

test('starts with the next date in Helsinki, even late in a UTC evening', () => {
  const schedule = sampleSchedule(new Date('2026-12-03T23:00:00Z'));
  expect(schedule[0]?.id).toBe('2026-12-05');
});

test('allows an available time to be confirmed and the sample to be reset', async () => {
  const user = userEvent.setup();
  render(<BookingScreen days={days} />);
  const confirm = screen.getByRole<HTMLButtonElement>('button', { name: /confirm sample/i });
  expect(confirm.disabled).toBe(true);
  await user.click(screen.getByRole('button', { name: '09:00' }));
  expect(confirm.disabled).toBe(false);
  await user.click(confirm);
  screen.getByText('Sample booking confirmed');
  await user.click(screen.getByRole('button', { name: /reset sample/i }));
  expect(screen.getByRole<HTMLButtonElement>('button', { name: /confirm sample/i }).disabled).toBe(true);
});

test('clears the selection on day changes and handles a full day', async () => {
  const user = userEvent.setup();
  render(<BookingScreen days={days} />);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '09:30' }).disabled).toBe(true);
  await user.click(screen.getByRole('button', { name: '09:00' }));
  await user.click(screen.getByRole('button', { name: 'Saturday 5 December' }));
  expect(screen.getByRole('status').textContent).toContain('No times available');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: /confirm sample/i }).disabled).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Friday 4 December' }));
  expect(screen.getByRole('button', { name: '09:00' }).getAttribute('aria-pressed')).toBe('false');
});
