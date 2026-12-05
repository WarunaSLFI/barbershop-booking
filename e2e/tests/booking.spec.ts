import { expect, test, type Page } from '@playwright/test';

/** Opens the booking page and picks the first open time. Returns its label, e.g. "10:30". */
async function pickFirstTime(page: Page) {
  await page.goto('/');
  const time = page.getByRole('group', { name: 'Time' }).getByRole('button').first();
  await expect(time).toBeVisible();
  const label = (await time.textContent())!.trim();
  await time.click();
  await expect(time).toHaveAttribute('aria-pressed', 'true');
  return label;
}

const confirmButton = (page: Page) => page.getByRole('button', { name: 'Confirm booking' });
const summary = (page: Page) => page.getByRole('complementary', { name: 'Your appointment' });

test('a customer books a haircut, keeps it after a reload, then cancels it', async ({ page }) => {
  const time = await pickFirstTime(page);
  await expect(summary(page)).toContainText(`${time} · Helsinki time`);

  await confirmButton(page).click();
  await expect(summary(page)).toContainText('Booking confirmed');
  await expect(summary(page)).toContainText(time);
  // The picker is locked while a booking is active.
  await expect(page.getByRole('group', { name: 'Time' }).getByRole('button').first()).toBeDisabled();

  // The booking is remembered in this browser and checked against the server.
  await page.reload();
  await expect(summary(page)).toContainText('Booking confirmed');

  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('button', { name: 'Yes, cancel booking' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Booking cancelled.' })).toBeVisible();
  // The time is open again.
  await expect(page.getByRole('group', { name: 'Time' }).getByRole('button', { name: time }).first()).toBeVisible();
});

test('two customers race for the same time: one wins, the other is told and can pick again', async ({ browser }) => {
  const anna = await (await browser.newContext()).newPage();
  const ben = await (await browser.newContext()).newPage();

  const time = await pickFirstTime(anna);
  expect(await pickFirstTime(ben)).toBe(time);

  // Both press "Confirm" at the same moment.
  await Promise.all([confirmButton(anna).click(), confirmButton(ben).click()]);

  const results = await Promise.all(
    [anna, ben].map(async (page) => {
      const won = summary(page).getByText('Booking confirmed');
      const lost = page.getByRole('alert').filter({ hasText: 'That time is no longer available' });
      await expect(won.or(lost)).toBeVisible();
      return (await won.isVisible()) ? 'won' : 'lost';
    }),
  );
  expect([...results].sort()).toEqual(['lost', 'won']);

  // The loser sees fresh times without the taken one, and can book another straight away.
  const loser = results[0] === 'lost' ? anna : ben;
  const times = loser.getByRole('group', { name: 'Time' }).getByRole('button');
  await expect(times.first()).toBeEnabled();
  await expect(times.first()).not.toHaveText(time);
  await expect(confirmButton(loser)).toBeDisabled();
});

test('the owner demo works without touching real bookings', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Try as owner' }).click();
  await expect(page).toHaveURL(/\/owner-demo$/);
  await expect(page.getByRole('heading', { name: 'Owner dashboard.' })).toBeVisible();
  await expect(page.getByText('Sample owner demo.')).toBeVisible();

  const schedule = page.getByRole('region', { name: 'Upcoming schedule' });
  const closeButtons = schedule.getByRole('button', { name: 'Close slot' });
  const before = await closeButtons.count();
  await closeButtons.first().click();
  await schedule.getByRole('button', { name: 'Yes, close slot' }).click();
  await expect(closeButtons).toHaveCount(before - 1);

  // The live owner API stays switched off in the public demo.
  expect((await page.request.get('/api/owner/slots')).status()).toBe(404);
});
