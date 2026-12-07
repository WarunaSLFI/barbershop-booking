import { expect, test, type Page } from '@playwright/test';

// The owner demo is one shared schedule on the server, so these tests run in order from a
// freshly reset sample: 24 slots over the next three Helsinki days, four of them booked.
test.describe.configure({ mode: 'serial' });

let added = '';
let closed = '';

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  expect((await page.request.post('/api/owner-demo/reset')).status()).toBe(204);
  await page.close();
});

const schedule = (page: Page) => page.getByRole('region', { name: 'Upcoming schedule' });
const rows = (page: Page) => schedule(page).getByRole('listitem');
const row = (page: Page, label: string) => rows(page).filter({ has: page.getByText(label, { exact: true }) });
const label = async (item: ReturnType<typeof rows>) => (await item.locator('strong').textContent())!.trim();
const status = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

/** Opens the demo and waits until the schedule has loaded from the API. */
async function openDemo(page: Page, slots: number, bookings: number) {
  await page.goto('/owner-demo');
  await expect(page.getByText('Shared demo schedule.')).toBeVisible();
  await expectCounts(page, slots, bookings);
}

async function expectCounts(page: Page, slots: number, bookings: number) {
  await expect(page.getByRole('button', { name: `All slots (${slots})` })).toBeVisible();
  await expect(page.getByRole('button', { name: `Bookings (${bookings})` })).toBeVisible();
  await expect(rows(page)).toHaveCount(slots);
}

/** The Helsinki date `days` from today, as the date input expects it. */
function helsinkiDate(days: number) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(new Date());
  return new Date(Date.parse(today + 'T00:00:00Z') + days * 86_400_000).toISOString().slice(0, 10);
}

test('the owner adds a slot and it is still there after a reload', async ({ page }) => {
  await openDemo(page, 24, 4);
  const form = page.getByRole('region', { name: 'Add a slot' });
  await form.getByLabel('Date', { exact: true }).fill(helsinkiDate(5));
  await form.getByLabel('Time', { exact: true }).selectOption('15:00');
  await form.getByRole('button', { name: 'Add slot' }).click();
  await expect(status(page, 'Slot added.')).toBeVisible();
  // The sample only has 10:00 to 13:30, so the new slot is the only one at 15:00.
  const slot = rows(page).filter({ hasText: '15:00' });
  await expect(slot).toContainText('Available');
  added = await label(slot);

  await page.reload();
  await expectCounts(page, 25, 4);
  await expect(row(page, added)).toContainText('Available');
});

test('the owner closes a free slot and it stays closed after a reload', async ({ page }) => {
  await openDemo(page, 25, 4);
  const free = rows(page).filter({ hasText: 'Available' }).first();
  closed = await label(free);
  await free.getByRole('button', { name: 'Close slot' }).click();
  await free.getByRole('button', { name: 'Yes, close slot' }).click();
  await expect(status(page, 'Slot closed.')).toBeVisible();

  await page.reload();
  await expectCounts(page, 24, 4);
  await expect(row(page, closed)).toHaveCount(0);
});

test('the owner moves a booking to a free time and the move is kept after a reload', async ({ page }) => {
  await openDemo(page, 24, 4);
  const booked = rows(page).filter({ hasText: 'Booked' }).first();
  const from = await label(booked);
  await booked.getByRole('button', { name: 'Change time' }).click();
  const destination = booked.getByRole('combobox', { name: 'New Helsinki time' });
  const to = (await destination.locator('option').nth(1).textContent())!.trim();
  await destination.selectOption({ label: to });
  await booked.getByRole('button', { name: 'Move booking' }).click();
  await expect(status(page, 'Booking moved. The original slot is open again.')).toBeVisible();

  await page.reload();
  await expectCounts(page, 24, 4);
  await expect(row(page, from)).toContainText('Available');
  await expect(row(page, to)).toContainText('Booked');
});

test('the owner cancels a booking and the time stays open after a reload', async ({ page }) => {
  await openDemo(page, 24, 4);
  const booked = rows(page).filter({ hasText: 'Booked' }).first();
  const time = await label(booked);
  await booked.getByRole('button', { name: 'Cancel booking' }).click();
  await booked.getByRole('button', { name: 'Yes, cancel booking' }).click();
  await expect(status(page, 'Booking cancelled. The slot is open again.')).toBeVisible();

  await page.reload();
  await expectCounts(page, 24, 3);
  await expect(row(page, time)).toContainText('Available');
});

test('reset brings back the sample schedule for everyone', async ({ page }) => {
  await openDemo(page, 24, 3);
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await expect(status(page, 'Demo schedule reset.')).toBeVisible();
  await expectCounts(page, 24, 4);

  await page.reload();
  await expectCounts(page, 24, 4);
  await expect(row(page, added)).toHaveCount(0);
  await expect(row(page, closed)).toHaveCount(1);
});
