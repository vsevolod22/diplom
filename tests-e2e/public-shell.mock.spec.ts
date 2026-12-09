import { expect, test, type Locator, type Page } from '@playwright/test';

const homeTitle = /ОБРАЗ НЕ ЗНАЧИТ БЕЗОПАСНО/;
const notFoundTitle = 'Здесь нет такой страницы';
const demoReport = '/demo/scans/partial-demo';
const footer = (page: Page) => page.getByRole('navigation', { name: 'Навигация внизу страницы' });

async function expectNoPageOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()?.width);
}

async function expectKeyboardFocus(link: Locator) {
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS('outline-style', 'solid');
  await expect(link).toHaveCSS('outline-width', '3px');
  await expect(link).toBeInViewport({ ratio: 1 });
}

test.beforeEach(async ({ baseURL, context }) => {
  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== baseURL || request.method() !== 'GET') return route.abort();
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ status: 401 });
    if (url.pathname.startsWith('/api/')) return route.abort();
    return route.continue();
  });
});

test('keyboard can skip navigation, open the approach and use the footer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1, name: homeTitle });
  await expect(heading).toBeVisible();
  await expectNoPageOverflow(page);
  expect(
    await heading.evaluate((element) => {
      const text = document.createRange();
      text.selectNodeContents(element);
      const { left, right } = text.getBoundingClientRect();
      return left >= 0 && right <= document.documentElement.clientWidth;
    }),
  ).toBe(true);

  const skip = page.getByRole('link', { name: 'Перейти к содержимому' });
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(skip);
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(page.getByRole('link', { name: 'OCI / VISION — на главную' }));
  const nav = page.getByRole('navigation', { name: 'Основная навигация' });
  const about = nav.getByRole('link', { name: 'Что проверяем' });
  await page.keyboard.press('Tab');
  if (page.viewportSize()?.width !== 320) {
    await expectKeyboardFocus(about);
    await page.keyboard.press('Tab');
  }
  await expectKeyboardFocus(nav.getByRole('link', { name: 'Мои проверки' }));
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(nav.getByRole('link', { name: 'Аккаунт' }));
  await skip.focus();
  await page.keyboard.press('Enter');
  await expect(heading).toBeFocused();
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(page.getByRole('link', { name: 'Проверить образ' }).first());
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(page.getByRole('link', { name: 'Пример отчёта' }).first());
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(page.getByRole('link', { name: 'Что проверяем' }).last());
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#approach$/);
  await expect(page.locator('#approach-title')).toBeInViewport();

  const backTop = page.getByRole('link', { name: 'Наверх ↑' });
  await backTop.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#home-top$/);
  await expect(heading).toBeInViewport();

  const home = footer(page).getByRole('link', { name: 'Главная' });
  const history = footer(page).getByRole('link', { name: 'Мои проверки' });
  const demo = footer(page).getByRole('link', { name: 'Демо без входа' });
  await expect(home).toHaveAttribute('aria-current', 'page');
  await home.focus();
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(history);
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(demo);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/demo\/scans$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Мои проверки' })).toBeVisible();
  await expect(demo).toHaveAttribute('aria-current', 'page');
});

test('public navigation uses ordinary links and opens real destinations with mocked auth', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: homeTitle })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Основная навигация' });
  const account = nav.getByRole('link', { name: 'Аккаунт' });
  const scans = nav.getByRole('link', { name: 'Мои проверки' });
  await expect(nav.getByRole('link', { name: 'Что проверяем' })).toHaveCount(
    page.viewportSize()?.width === 320 ? 0 : 1,
  );
  await expect(account).toHaveAttribute('href', '/account');
  await expect(scans).toHaveAttribute('href', '/scans');
  if (isMobile) await scans.tap();
  else await scans.click();
  await expect(page).toHaveURL('/scans');
  await expect(page.getByText('Вход не выполнен или сессия истекла.', { exact: true })).toBeVisible();
  await expect(footer(page).getByRole('link', { name: 'Мои проверки' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await footer(page).getByRole('link', { name: 'Главная' }).click();
  await expect(page).toHaveURL('/');
  await account.click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('heading', { name: 'Войдите в свой аккаунт' })).toBeVisible();
  await footer(page).getByRole('link', { name: 'Главная' }).click();
  const example = page.getByRole('link', { name: 'Пример отчёта' }).first();
  await expect(example).toHaveAttribute('href', demoReport);
  await example.click();
  await expect(page).toHaveURL(demoReport);
  await expect(page.getByRole('heading', { level: 1, name: 'Отчёт по образу' })).toBeVisible();
  await expect(footer(page).getByRole('link', { name: 'Демо без входа' })).toHaveAttribute(
    'aria-current',
    'location',
  );
});

test('unknown route shows 404 and its links lead back to public pages', async ({ page }) => {
  const heading = page.getByRole('heading', { level: 1, name: notFoundTitle });
  for (const path of ['/unknown', '/scans/unknown/extra', '/demo/scans/unknown/extra']) {
    await page.goto(path);
    await expect(heading).toBeVisible();
    await expect(page).toHaveTitle('Страница не найдена — OCI / VISION');
    await expectNoPageOverflow(page);
    await expect.soft(footer(page).locator('[aria-current]'), path).toHaveCount(0);
  }

  const recovery = page.getByRole('navigation', { name: 'Куда перейти' });
  const home = recovery.getByRole('link', { name: 'На главную' });
  await expect(home).toHaveAttribute('href', '/');
  await expect(recovery.getByRole('link', { name: 'Мои проверки' })).toHaveAttribute('href', '/scans');
  const demo = recovery.getByRole('link', { name: 'Посмотреть демо' });
  await expect(demo).toHaveAttribute('href', '/demo/scans');

  await page.keyboard.press('Tab');
  await expectKeyboardFocus(page.getByRole('link', { name: 'Перейти к содержимому' }));
  await page.keyboard.press('Enter');
  await expect(heading).toBeFocused();
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(home);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1, name: homeTitle })).toBeInViewport();
  await page.goBack();
  await demo.click();
  await expect(page).toHaveURL('/demo/scans');
  await expect(page.getByRole('heading', { level: 1, name: 'Мои проверки' })).toBeVisible();
});

test('reduced motion removes landing effects without hiding content', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const beam = page.locator('.home__hero-scan');
  const ticker = page.locator('.home__ticker-swap');
  const rail = page.getByRole('region', { name: 'Шаги после проверки' });
  await expect(beam).toHaveCount(1);
  await expect(ticker.first()).toBeAttached();
  await expect(rail).toHaveCSS('scroll-behavior', 'smooth');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(beam).toHaveCount(0);
  await expect(ticker).toHaveCount(0);
  await expect(rail).toHaveCSS('scroll-behavior', 'auto');
  await expect(page.getByRole('heading', { level: 1, name: homeTitle })).toBeVisible();
  await expect(page.locator('#approach-title')).toBeVisible();
  await expectNoPageOverflow(page);
});
