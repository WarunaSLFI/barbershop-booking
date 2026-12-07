import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** Runs axe (WCAG 2.1 A and AA rules) and fails on any serious or critical problem. */
async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.length}x)`);
  expect(serious, serious.join('\n')).toEqual([]);
}

test('booking page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('group', { name: 'Time' }).getByRole('button').first()).toBeVisible();
  await expectNoSeriousViolations(page);
});

test('booking page with a time selected', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('group', { name: 'Time' }).getByRole('button').first().click();
  await expectNoSeriousViolations(page);
});

test('owner demo', async ({ page }) => {
  await page.goto('/owner-demo');
  await expect(page.getByRole('heading', { name: 'Owner dashboard.' })).toBeVisible();
  const schedule = page.getByRole('region', { name: 'Upcoming schedule' });
  await expect(schedule.getByRole('listitem').first()).toBeVisible();
  await expectNoSeriousViolations(page);

  // Also with the move form open.
  await schedule.getByRole('button', { name: 'Change time' }).first().click();
  await expect(schedule.getByRole('combobox', { name: 'New Helsinki time' })).toBeVisible();
  await expectNoSeriousViolations(page);
});

test('the booking flow works with the keyboard only', async ({ page }) => {
  await page.goto('/');
  const firstTime = page.getByRole('group', { name: 'Time' }).getByRole('button').first();
  await expect(firstTime).toBeVisible();

  await firstTime.focus();
  await page.keyboard.press('Enter');
  await expect(firstTime).toHaveAttribute('aria-pressed', 'true');

  // Tab forward until the confirm button has focus, then press it.
  const confirm = page.getByRole('button', { name: 'Confirm booking' });
  for (let i = 0; i < 40 && !(await confirm.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(confirm).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Booking confirmed')).toBeVisible();

  // Clean up so other tests keep their sample slots.
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('button', { name: 'Yes, cancel booking' }).click();
  await expect(page.getByText('Booking cancelled.')).toBeVisible();
});
