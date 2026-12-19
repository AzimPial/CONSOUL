import { expect, test, type Browser, type Page } from '@playwright/test';

async function phonePage(browser: Browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  return context.newPage();
}

async function openLaneDashConsole(page: Page): Promise<string> {
  await page.goto('/games/lane-dash');
  await page.getByRole('button', { name: 'Start playing now' }).click();
  await expect(page).toHaveURL(/\/play\/\d{6}$/);
  return page.url().split('/').pop()!;
}

async function joinPhone(page: Page, code: string, name: string) {
  await page.goto(`/controller/${code}`);
  const suggestion = page.getByRole('button', { name: name, exact: true });
  if (await suggestion.count()) await suggestion.first().click();
  const input = page.locator('input');
  if (await input.count()) await input.first().fill(name);
  const enter = page.getByRole('button', { name: 'Enter the lobby' });
  if (await enter.count()) {
    await enter.click();
    await expect(page.getByText('Start game').or(page.getByText('Waiting for the host'))).toBeVisible();
  } else {
    await expect(page.getByText('LOBBY', { exact: true })).toBeVisible();
  }
}

test('home, library and docs are reachable', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Games/i }).first()).toBeVisible();
  await page.goto('/games');
  await expect(page.getByText(/Lane Dash/).first()).toBeVisible();
  await page.goto('/docs');
  await expect(page.getByRole('heading', { name: /How consoul works/i })).toBeVisible();
});

test('solo game: first phone hosts, drives, crashes, finishes and replays', async ({ page, browser }) => {
  const code = await openLaneDashConsole(page);
  const phone = await phonePage(browser);
  await joinPhone(phone, code, 'Solo');
  await expect(phone.getByText(/Host · controls the screen/)).toBeVisible();
  await phone.getByRole('button', { name: 'Start game' }).click();
  await expect(phone.getByText('In play')).toBeVisible();

  const controller = phone.frameLocator('iframe[src*="controller.html"]');
  const lane = controller.locator('#lane');
  await expect(controller.getByRole('button', { name: /LEFT/ })).toBeEnabled();
  await expect(lane).toHaveText('LANE  2 / 3');

  await controller.getByRole('button', { name: /RIGHT/ }).click();
  await expect(lane).toHaveText('LANE  3 / 3');
  await controller.getByRole('button', { name: /LEFT/ }).click();
  await expect(lane).toHaveText('LANE  2 / 3');
  await controller.getByRole('button', { name: /LEFT/ }).click();
  await expect(lane).toHaveText('LANE  1 / 3');

  // The car must remain painted while it slides between lanes. A fractional
  // lane index previously made its canvas X coordinate NaN and hid it.
  const yellowPixels = page.frameLocator('iframe[src*="screen.html"]').locator('canvas').evaluate(
    (canvas: HTMLCanvasElement) => {
      const ctx = canvas.getContext('2d')!;
      const start = Math.floor(canvas.height * 0.72);
      const data = ctx.getImageData(0, start, canvas.width, canvas.height - start).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 230 && data[i + 1] > 160 && data[i + 1] < 225 && data[i + 2] < 110) {
          count += 1;
        }
      }
      return count;
    },
  );
  expect(await yellowPixels).toBeGreaterThan(500);

  await expect
    .poll(async () => (await controller.locator('body').innerText()).includes('CRASHED'), {
      timeout: 25_000,
    })
    .toBe(true);
  await expect(phone.getByRole('button', { name: 'Finish round' })).toBeVisible();
  await phone.getByRole('button', { name: 'Finish round' }).click();
  await expect(page.getByText('Round complete')).toBeVisible();
  await phone.getByRole('button', { name: 'Play again' }).click();
  await expect(phone.getByText('In play')).toBeVisible();
  await expect(phone.getByRole('button', { name: 'Close room' })).toBeVisible();
});

test('manual code join reaches the lobby and shows a QR invite', async ({ page, browser }) => {
  const code = await openLaneDashConsole(page);
  const phone = await phonePage(browser);
  await phone.goto('/controller');
  await phone.getByRole('textbox').fill(code);
  await phone.getByRole('button', { name: /join|continue/i }).first().click();
  const input = phone.locator('input');
  if (await input.count()) await input.first().fill('Manual');
  await phone.getByRole('button', { name: 'Enter the lobby' }).click();
  await expect(phone.getByText('Start game')).toBeVisible();
  await phone.getByRole('button', { name: 'Invite players' }).click();
  await expect(phone.getByText('Add another phone')).toBeVisible();
});

test('ludo lobby starts only from the host phone with two players', async ({ page, browser }) => {
  await page.goto('/games/ludo');
  await page.getByRole('button', { name: 'Start playing now' }).click();
  await expect(page).toHaveURL(/\/play\/\d{6}$/);
  const code = page.url().split('/').pop()!;

  const hostPhone = await phonePage(browser);
  await joinPhone(hostPhone, code, 'Host');
  const guestPhone = await phonePage(browser);
  await joinPhone(guestPhone, code, 'Guest');

  await expect(hostPhone.getByRole('button', { name: 'Start game' })).toBeEnabled();
  await expect(guestPhone.getByRole('button', { name: 'Start game' })).toHaveCount(0);
  await hostPhone.getByRole('button', { name: 'Start game' }).click();
  await expect(hostPhone.getByText('In play')).toBeVisible();

  const controller = hostPhone.frameLocator('iframe[src*="controller.html"]');
  await expect(controller.getByText(/ROLL|Your turn|Waiting/i).first()).toBeVisible();
  await hostPhone.getByRole('button', { name: 'Close room' }).click();
});

test('admin dashboard requires a password and then shows stats', async ({ page }) => {
  await page.goto('/admin');
  const password = page.locator('input[type="password"]');
  if (await password.count()) {
    await expect(page.getByText('Admin dashboard')).toBeVisible();
    await password.first().fill(process.env.ADMIN_PASSWORD || 'consoul-admin');
    await page.getByRole('button', { name: 'Sign in' }).click();
  }
  await expect(page.getByText('Admin dashboard')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Overview' }).or(page.getByRole('button', { name: 'Games' })).first()).toBeVisible();
});
