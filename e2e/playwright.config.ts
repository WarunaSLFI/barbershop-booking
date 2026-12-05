import { defineConfig, devices } from '@playwright/test';

const port = 3101;
const ci = !!process.env.CI;

/** Runs against the hosted demo build on a real PostgreSQL database (see serve-demo.mjs). */
export default defineConfig({
  testDir: './tests',
  // The tests book shared sample slots, so they run one at a time.
  workers: 1,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ].map((project) => ({
    ...project,
    use: {
      ...project.use,
      // Lets a machine with its own Chromium skip `playwright install`.
      launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
    },
  })),
  webServer: {
    command: 'node serve-demo.mjs',
    url: `http://127.0.0.1:${port}/health`,
    reuseExistingServer: !ci,
    timeout: 180_000,
    env: {
      PORT: String(port),
      // The demo refuses any database except one named barbershop_booking.
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5432/barbershop_booking',
    },
  },
});
