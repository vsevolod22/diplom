import { expect, test, type Locator, type Page } from '@playwright/test';

const demoReportPath = '/demo/scans/partial-demo';
const sessionPath = '/api/v1/auth/me';
const browserActivity = new WeakMap<Page, { pageErrors: string[]; unexpectedRequests: string[] }>();

// Only the local frontend and an explicitly mocked session read are allowed. Even
// a regression that attempts a launch, cancellation, or AI request cannot reach a backend.
test.beforeEach(async ({ context, page, baseURL }) => {
  const activity = { pageErrors: [] as string[], unexpectedRequests: [] as string[] };
  browserActivity.set(page, activity);
  page.on('pageerror', (error) => activity.pageErrors.push(error.message));

  if (!baseURL) {
    throw new Error('The accessibility spec requires a local baseURL');
  }

  const { hostname, origin } = new URL(baseURL);

  if (hostname !== '127.0.0.1') {
    throw new Error('The accessibility spec runs only on loopback');
  }

  await context.route('**/*', (route) => {
    const { origin: requestOrigin, pathname } = new URL(route.request().url());
    const method = route.request().method();

    if (requestOrigin === origin && method === 'GET') {
      if (pathname === sessionPath) {
        return route.fulfill({ status: 503, json: { errorCode: 'TEST_BACKEND_OFFLINE' } });
      }

      if (!/^\/api(?:\/|$)/.test(pathname)) {
        return route.continue();
      }
    }

    activity.unexpectedRequests.push(`${method} ${requestOrigin}${pathname}`);

    return route.abort();
  });
});

test.afterEach(({ page }) => {
  expect(browserActivity.get(page)).toEqual({ pageErrors: [], unexpectedRequests: [] });
});

const scanNav = (page: Page) => page.getByRole('navigation', { name: 'Разделы сканирования' });
const reportNav = (page: Page) => page.getByRole('navigation', { name: 'Разделы отчёта' });
const submit = (page: Page) => page.getByRole('button', { name: 'Запуск недоступен', exact: true });

function trackDemoApiRequests(page: Page) {
  const requests: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());

    if (/^\/api(?:\/|$)/.test(pathname)) {
      requests.push(`${request.method()} ${pathname}`);
    }
  });

  return requests;
}

async function expectNoOverflow(page: Page, width: number) {
  const { clientWidth, scrollWidth } = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(clientWidth, 'CSS viewport width, including mobile emulation').toBe(width);
  expect(scrollWidth, 'document horizontal overflow').toBeLessThanOrEqual(width);
}

async function expectFocusRing(target: Locator) {
  await expect(target).toBeFocused();
  await expect(target.and(target.page().locator(':focus-visible'))).toBeVisible();
  await expect(target).toHaveCSS('outline-style', 'solid');
  expect(
    Number.parseFloat(await target.evaluate((element) => getComputedStyle(element).outlineWidth)),
  ).toBeGreaterThanOrEqual(2);
}

async function tabTo(page: Page, target: Locator, limit = 24) {
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab');

    if (await target.evaluate((element) => element === document.activeElement)) {
      break;
    }
  }
  await expect(target).toBeFocused();
}

async function expectTextFits(text: Locator, container: Locator) {
  const bounds = await container.boundingBox();

  if (!bounds) {
    throw new Error('Missing text container bounds');
  }

  const fragments = await text.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);

    return [...range.getClientRects()].map(({ left, right }) => ({ left, right }));
  });
  expect(fragments.length).toBeGreaterThan(0);
  for (const { left, right } of fragments) {
    expect(left).toBeGreaterThanOrEqual(bounds.x - 1);
    expect(right).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
  }
}

async function expectContrast(
  target: Locator,
  minimum: number,
  property: 'color' | 'outlineColor' = 'color',
) {
  const [foreground, background] = await target.evaluate((element, property) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Cannot sample computed colors');
    }

    const layers: string[] = [];
    const style = getComputedStyle(element);
    // Inset outlines sit on the control; external outlines sit on the surrounding surface.
    let surface =
      property === 'outlineColor' && parseFloat(style.outlineOffset) >= 0 ? element.parentElement : element;
    for (; surface; surface = surface.parentElement) {
      layers.unshift(getComputedStyle(surface).backgroundColor);
    }
    const paint = (color: string) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
    };
    const sample = () => [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    paint('white');
    layers.forEach(paint);
    const background = sample();
    paint(style[property]);

    return [sample(), background];
  }, property);
  function luminance(rgb: number[]) {
    const [r, g, b] = rgb.map((value) => {
      const channel = value / 255;

      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  const values = [luminance(foreground), luminance(background)];
  expect((Math.max(...values) + 0.05) / (Math.min(...values) + 0.05)).toBeGreaterThanOrEqual(minimum);
}

async function expectStill(surface: Locator) {
  await expect(surface).toBeVisible();
  const active = await surface.evaluate((element) =>
    element
      .getAnimations({ subtree: true })
      // The report uses a 0.01ms reset for some transitions. Ignore those no-op effects.
      .filter(
        (animation) =>
          animation.playState === 'running' &&
          Number(animation.effect?.getComputedTiming().activeDuration) >= 1,
      )
      .map((animation) => ({
        name:
          animation instanceof CSSAnimation
            ? animation.animationName
            : animation instanceof CSSTransition
              ? animation.transitionProperty
              : 'Web Animation',
        target: ((animation.effect as KeyframeEffect | null)?.target as Element | null)?.getAttribute(
          'class',
        ),
      })),
  );
  expect(active, 'running animations under prefers-reduced-motion').toEqual([]);
}

async function openInfoDialog(page: Page, name: string) {
  const trigger = page.getByRole('button', { name, exact: true });
  await trigger.focus();
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name, exact: true });
  await expect(dialog).toBeVisible();
  const close = dialog.getByRole('button', { name: 'Закрыть', exact: true });
  await expectFocusRing(close);
  await expect
    .poll(
      () =>
        dialog.evaluate((element) => {
          const { top, right, bottom, left } = element.getBoundingClientRect();

          return top >= -0.5 && left >= -0.5 && bottom <= innerHeight + 0.5 && right <= innerWidth + 0.5;
        }),
      { message: `${name} fits inside the viewport after opening` },
    )
    .toBe(true);

  return { dialog, trigger, close };
}

async function dismissInfoDialog(page: Page, dialog: Locator, trigger: Locator) {
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
}

async function expectDemoNote(page: Page) {
  await expect(page.getByRole('note')).toHaveText('Демо');
}

for (const width of [320, 375, 768, 1280]) {
  test.describe(`${width}px ${width < 1280 ? 'touch viewport' : 'desktop'}`, () => {
    test.use({ viewport: { width, height: 800 }, isMobile: width < 1280, hasTouch: width < 1280 });

    for (const motion of ['reduce', 'no-preference'] as const) {
      test.describe(motion, () => {
        test.beforeEach(async ({ page }) => {
          await page.emulateMedia({ reducedMotion: motion });
          expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(
            motion === 'reduce',
          );
        });

        test('landing: keyboard tabs, fictional artwork, and separate demo and protected destinations', async ({
          page,
        }, testInfo) => {
          await page.goto('/');
          const hero = page.getByRole('region', { name: /ПРОВЕРЬТЕ\s*СВОЙ ОБРАЗ\s*ДО ЗАПУСКА/ });
          await expect(hero.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
          await expect(hero.getByText(/Запуск — после/)).toHaveCount(0);
          const preview = hero.locator('.home__preview');
          await expect(preview.getByText('DOCKER HUB', { exact: true })).toBeVisible();
          await expect(preview.locator('.home__preview-heading')).toHaveText('alpine:latest');
          await expect(preview.getByText(/ПРИМЕР ОТЧЁТА/)).toBeVisible();
          const stages = preview.getByRole('list', { name: 'Демонстрационный отчёт alpine:latest' });
          await expect(stages.getByRole('listitem')).toHaveText([
            /Образ.*По тегу/,
            /Пакеты.*Сбой/,
            /Уязвимости.*Сбой/,
            /Секреты/,
          ]);
          await expect(preview.getByRole('button').or(preview.getByRole('link'))).toHaveCount(0);
          const tilt = await preview.evaluate((element) => {
            const transform = getComputedStyle(element).transform;
            const { a, b } = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);

            return (Math.atan2(b, a) * 180) / Math.PI;
          });
          expect(tilt, 'restored illustration tilt').toBeCloseTo(3);
          expect(await preview.evaluate((element) => element.getAnimations().length), 'no hero float').toBe(
            0,
          );
          expect(
            await page.locator('.home__outro-sun').evaluate((element) => element.getAnimations().length),
            'no continuous rotation behind the final call to action',
          ).toBe(0);

          const demo = hero.getByRole('link', { name: 'Пример отчёта' });
          const startScan = hero.getByRole('link', { name: 'Проверить образ' });
          await expect(demo).toHaveAttribute('href', demoReportPath);
          await expect(startScan).toHaveAttribute('href', '/scans/new');
          await expect(demo).toBeInViewport({ ratio: 1 });
          await expect(startScan).toBeInViewport({ ratio: 1 });
          await expect(
            page
              .getByRole('navigation', { name: 'Основная навигация' })
              .getByRole('link', { name: 'Мои проверки' }),
          ).toHaveAttribute('href', '/scans');

          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          const lines = await hero.locator('.home__title-line').evaluateAll((elements) =>
            elements.map((element) => {
              const range = document.createRange();
              range.selectNodeContents(element);
              const { left, right } = range.getBoundingClientRect();
              const { top, bottom } = element.getBoundingClientRect();

              return { left, right, top, bottom };
            }),
          );
          expect(lines).toHaveLength(3);
          for (const [i, line] of lines.entries()) {
            expect(line.left).toBeGreaterThanOrEqual(0);
            expect(line.right).toBeLessThanOrEqual(width);

            if (i > 0) {
              expect(line.top).toBeGreaterThanOrEqual(lines[i - 1].bottom - 1);
            }
          }

          await expect(page.getByText('Поддерживаемые образы', { exact: true })).toHaveCount(0);

          const tabs = page.getByRole('tablist', { name: 'Ракурсы исследования образа' });
          const image = tabs.getByRole('tab', { name: 'Образ', exact: true });
          const panel = page.getByRole('tabpanel');
          await tabTo(page, image);
          await expectFocusRing(image);
          await expectContrast(image, 3, 'outlineColor');
          await expect(image).toHaveAttribute('aria-selected', 'true');
          await expect(panel).toHaveAccessibleDescription('Схема: слои образа');
          await expect(panel).toContainText(/В базовом слое.*зависимости и код приложения/);
          await page.keyboard.press('ArrowRight');
          const secrets = tabs.getByRole('tab', { name: 'Секреты', exact: true });
          await expect(secrets).toBeFocused();
          await expect(secrets).toHaveAttribute('aria-selected', 'true');
          await expect(panel).toContainText(/Секрет попадает в образ.*\.dockerignore/);
          await expect(panel).toHaveAccessibleDescription('Схема: возможный секрет');
          await page.keyboard.press('ArrowRight');
          const coverage = tabs.getByRole('tab', { name: 'Покрытие', exact: true });
          await expect(coverage).toBeFocused();
          await expect(coverage).toHaveAttribute('aria-selected', 'true');
          await expect(panel).toContainText(
            'Если база уязвимостей недоступна, поиск секретов всё равно может завершиться.',
          );
          await expect(panel).toHaveAccessibleDescription('Схема: пробелы проверки');
          await expect(panel).toHaveCSS('transition-duration', '0s');
          await expect(panel).toHaveCSS('opacity', '1');
          await expectTextFits(panel.getByText(/У каждого сканера свой статус/), panel);
          const diagram = page.locator('.home__explore-diagram');
          await expect(diagram).toHaveAttribute('aria-hidden', 'true');
          await expect(diagram).toHaveAttribute('data-mode', 'coverage');
          await expect(diagram.locator('.layer-model__plate--runtime')).toHaveCSS(
            'transition-property',
            'none',
          );
          await expect(diagram.locator('a, button, [tabindex="0"]')).toHaveCount(0);
          await expect(page.locator('canvas')).toHaveCount(0);
          await expectNoOverflow(page, width);

          if (motion === 'reduce') {
            await expectStill(diagram);
            await page.screenshot({ path: testInfo.outputPath('landing.png'), fullPage: true });
          }

          // This local visual override tests independence of the navigation, not motion or layout.
          await page.addStyleTag({
            content: '.home__visual, .home__explore-diagram { display: none !important; }',
          });
          await startScan.focus();
          await page.keyboard.press('Tab');
          const github = hero.getByRole('link', { name: 'Проверить код на GitHub' });

          if (await github.count()) {
            await expectFocusRing(github);
            await expect(github).toHaveAttribute('href', '/scans/github');
            await page.keyboard.press('Tab');
          }

          await expectFocusRing(demo);
          await page.keyboard.press('Enter');
          await expect(page).toHaveURL(demoReportPath);
          await expectDemoNote(page);
        });

        test('demo history and create: current navigation, one-stop rows, scope and disabled launch', async ({
          page,
        }, testInfo) => {
          await page.goto('/demo/scans');
          await expectDemoNote(page);
          await expect(page.getByRole('heading', { name: 'Примеры проверок', level: 1 })).toBeVisible();
          const nav = scanNav(page);
          const listLink = nav.getByRole('link', { name: 'Примеры проверок', exact: true });
          const createLink = nav.getByRole('link', { name: 'Новая проверка', exact: true });
          await expect(listLink).toHaveAttribute('href', '/demo/scans');
          await expect(listLink).toHaveAttribute('aria-current', 'page');
          await expect(createLink).toHaveAttribute('href', '/demo/scans/new');
          await expect(nav.locator('[aria-current]')).toHaveCount(1);
          await expect(nav.getByRole('link')).toHaveCount(2);
          await expect(nav.locator('a [tabindex="0"]')).toHaveCount(0);
          await tabTo(page, listLink);
          await expectFocusRing(listLink);
          await page.keyboard.press('Tab');
          await expectFocusRing(createLink);
          const ringTop = await createLink.evaluate((element) => {
            const style = getComputedStyle(element);

            return (
              element.getBoundingClientRect().top -
              parseFloat(style.outlineOffset) -
              parseFloat(style.outlineWidth)
            );
          });
          expect(ringTop).toBeGreaterThanOrEqual(0);

          const records = page.getByRole('link', { name: /^(?:Открыть отчёт|Ход проверки):/ });
          const partialRow = records.filter({ hasText: 'partial-demo' });
          const nextRow = records.filter({ hasText: 'empty-demo' });
          await expect(records).toHaveCount(4);
          await expect(partialRow).toHaveAttribute('href', demoReportPath);
          await expect(partialRow).toContainText('Частичный результат');
          await expect(partialRow).toContainText('Есть непроверенные области');
          await expect(partialRow).not.toContainText('100%');
          await expect(partialRow.locator('a, button, input, select, [tabindex="0"]')).toHaveCount(0);
          await tabTo(page, partialRow);
          await expectFocusRing(partialRow);
          await page.keyboard.press('Tab');
          const favorite = page.getByRole('button', { name: /Добавить в избранное: .*partial-demo/ });
          await expectFocusRing(favorite);
          await page.keyboard.press('Tab');
          await expect(nextRow).toBeFocused();
          await expectNoOverflow(page, width);

          if (motion === 'reduce') {
            await expectStill(page.getByRole('main'));
            await page.screenshot({ path: testInfo.outputPath('history.png'), fullPage: true });
          }

          await partialRow.focus();
          await page.keyboard.press('Enter');
          await expect(page).toHaveURL(demoReportPath);
          await expect(listLink).toHaveAttribute('aria-current', 'location');
          await expect(nav.locator('[aria-current="page"]')).toHaveCount(0);
          await expect(
            page.getByRole('navigation', { name: 'Путь к отчёту' }).locator('[aria-current="page"]'),
          ).toHaveText('Отчёт');

          await createLink.focus();
          await page.keyboard.press('Tab');
          await expectFocusRing(page.locator('.scan-shell__header .theme-toggle'));
          await page.keyboard.press('Shift+Tab');
          await page.keyboard.press('Enter');
          await expect(page).toHaveURL('/demo/scans/new');
          await expect(page.getByRole('heading', { name: 'Новая проверка', level: 1 })).toBeVisible();
          await expectDemoNote(page);
          await expect(createLink).toHaveAttribute('aria-current', 'page');
          await expect(listLink).not.toHaveAttribute('aria-current', /./);
          await expect(nav.locator('[aria-current]')).toHaveCount(1);
          const form = page.getByRole('form', { name: 'Параметры скана' });
          const search = form.getByRole('combobox', { name: 'Репозиторий Docker Hub' });
          await expect(search).toBeVisible();
          await expect(search).toBeDisabled();
          await expect(search).toHaveAccessibleDescription('');
          await expect(search).toHaveAttribute('placeholder', 'nginx или nginx:alpine');
          const { leftGap, rightGap } = await search.evaluate((input) => {
            const [icon, chevron] = input.parentElement?.querySelectorAll(':scope > svg') ?? [];

            if (!icon || !chevron) {
              throw new Error('Missing Docker Hub search icons');
            }

            const { left, right } = input.getBoundingClientRect();
            const style = getComputedStyle(input);
            const contentLeft = left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
            const contentRight = right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);

            return {
              leftGap: contentLeft - icon.getBoundingClientRect().right,
              rightGap: chevron.getBoundingClientRect().left - contentRight,
            };
          });
          expect(leftGap, 'search icon clears the placeholder and typed text').toBeGreaterThanOrEqual(4);
          expect(rightGap, 'chevron clears the text area').toBeGreaterThanOrEqual(4);
          const checks = form.getByRole('group', { name: /Проверки/ });
          await expect(checks.getByRole('checkbox')).toHaveCount(4);
          await expect(checks.getByRole('checkbox', { checked: true })).toHaveCount(1);
          await expect(checks.getByRole('checkbox', { name: /Возможные секреты/ })).toBeChecked();
          await expect(checks.getByText(/не работающий контейнер и не сервер/)).toHaveCount(0);
          await expect(form.getByRole('complementary', { name: 'Перед запуском' })).toHaveCount(0);
          await expect(form.getByText(/Пустой результат не гарантирует безопасность/)).toHaveCount(0);
          await expect(submit(page)).toBeDisabled();

          const manual = form.getByText('Указать адрес вручную', { exact: true });

          if (motion === 'reduce') {
            await expect(manual).toHaveCSS('transition-duration', '0s');
            await expect(checks.locator('.scan-checks__icon').first()).toHaveCSS('transition-duration', '0s');
          }

          await manual.focus();
          await expectFocusRing(manual);
          await page.keyboard.press('Enter');
          const reference = form.getByRole('textbox', { name: 'Адрес образа в Docker Hub' });
          await expect(reference).toBeVisible();
          await page.keyboard.press('Tab');
          await expectFocusRing(reference);
          await reference.fill('nginx:1.24');
          await expect(reference).toHaveAccessibleDescription(/nginx:1\.24/);
          await page.keyboard.press('Tab');
          await expectFocusRing(form.getByRole('button', { name: 'Использовать адрес' }));
          await page.keyboard.press('Enter');
          const confirmation = form.getByRole('region', { name: '3 Подтверждение' });
          await expect(
            confirmation.getByRole('definition').filter({ hasText: 'library/nginx:1.24' }),
          ).toHaveCount(1);
          await expect(
            confirmation.getByRole('definition').filter({ hasText: 'Поиск секретов' }),
          ).toHaveCount(1);
          await expect(confirmation.getByRole('checkbox')).toHaveCount(0);
          await expect(submit(page)).toBeDisabled();
          const limits = page.getByRole('button', { name: 'Ограничения проверки' });
          const accountForm = confirmation.getByRole('link', { name: 'Открыть форму в аккаунте' });
          await confirmation.getByRole('heading').focus();
          await page.keyboard.press('Tab');
          await expectFocusRing(accountForm);
          await expect(accountForm).toHaveAttribute('href', '/scans/new');
          await page.keyboard.press('Tab');
          await expect(limits.and(page.locator(':focus-visible'))).toBeFocused();
          // Keep this soft so a missing ring does not mask the dialog and launch-guard checks.
          await expect
            .soft(limits, 'Limits trigger has a visible keyboard focus indicator')
            .toHaveCSS('outline-style', 'solid');
          const { dialog, trigger, close } = await openInfoDialog(page, 'Ограничения проверки');
          await expect(dialog).toHaveAttribute('data-presentation', 'sheet');
          await expect(dialog).toContainText(/неточн|неполн|не гарантиру/);
          const agreement = dialog.locator('a[href="/agreement#scans"]');
          await expect(agreement).toBeVisible();
          await page.keyboard.press('Tab');
          await expectFocusRing(dialog.getByRole('region', { name: 'Содержимое панели' }));
          await page.keyboard.press('Tab');
          await expect(agreement).toBeFocused();
          await page.keyboard.press('Tab');
          await expect(close).toBeFocused();
          await dismissInfoDialog(page, dialog, trigger);
          await expectNoOverflow(page, width);

          if (motion === 'reduce') {
            await expectStill(page.getByRole('main'));
            await page.screenshot({ path: testInfo.outputPath('create.png'), fullPage: true });
          }
        });

        test('partial report: honest outcomes, keyboard filter, coverage and scan data', async ({
          page,
        }, testInfo) => {
          await page.goto(demoReportPath);
          await expectDemoNote(page);
          await expect(page.getByRole('heading', { name: 'Отчёт по образу', level: 1 })).toBeVisible();
          const overview = page.getByRole('region', { name: 'Итоги проверки' });
          await expect(overview.getByRole('link', { name: 'Что осталось непроверенным' })).toBeVisible();
          await expect(
            overview.getByText('Возможные секреты', { exact: true }).locator('..').getByRole('definition'),
          ).toHaveText('1 находка');
          await expect(
            overview.getByText('Уязвимости пакетов', { exact: true }).locator('..').getByRole('definition'),
          ).toHaveText('Не удалось проверить · Сканер недоступен');
          await expect(page.getByRole('progressbar')).toHaveCount(0);
          await expect(page.getByRole('main')).not.toContainText('100%');
          await expect(page.getByRole('button', { name: 'Отменить скан' })).toHaveCount(0);
          await expect(page.getByRole('heading', { name: /^(ИИ-отчёт|Объяснение ИИ)$/ })).toHaveCount(0);
          await expect(page.getByRole('button', { name: /Включить авторазбор|Задать вопрос/ })).toHaveCount(
            0,
          );
          await expect(
            reportNav(page).getByRole('link', { name: /Объяснение ИИ|Задать вопрос/ }),
          ).toHaveCount(0);
          await expect(page.getByRole('textbox', { name: 'Вопрос чату', exact: true })).toHaveCount(0);
          await expect(page.getByText('Чат пока не реализован.')).toHaveCount(0);
          await expect(page.locator('canvas, .scan-a1__scene')).toHaveCount(0);
          const columns = await page
            .locator('.scan-a1__grid')
            .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length);
          expect(columns).toBe(width === 1280 ? 2 : 1);

          const findings = page.getByRole('region', { name: 'Находки и исправления' });
          const vulnerabilities = findings.getByRole('region', { name: 'Результаты Уязвимости' });
          await expect(vulnerabilities.getByRole('status')).toHaveText('Сбой · не проверено');
          await expect(vulnerabilities.locator('code')).toHaveText('SCAN_UNAVAILABLE');
          const finding = findings.getByText(/Возможный секрет · № 1/);
          await expect(finding).toBeVisible();
          const filter = findings.getByRole('combobox', { name: 'Показать находки' });
          await filter.focus();
          await expectFocusRing(filter);
          await page.keyboard.press('Enter');
          const options = page.getByRole('listbox');
          await expect(options.getByRole('option', { name: 'Все категории', selected: true })).toBeFocused();
          await page.keyboard.press('ArrowDown');
          await expect(options.getByRole('option', { name: 'Уязвимости пакетов' })).toBeFocused();
          await page.keyboard.press('Enter');
          await expect(options).toHaveCount(0);
          await expectFocusRing(filter);
          await expect(filter).toHaveText('Уязвимости пакетов');
          await expect(finding).toBeHidden();
          await expect(findings.getByText(/Нет совпадений фильтра на загруженной странице/)).toBeVisible();
          await page.keyboard.press('Enter');
          await expect(
            options.getByRole('option', { name: 'Уязвимости пакетов', selected: true }),
          ).toBeFocused();
          await page.keyboard.press('ArrowDown');
          await expect(options.getByRole('option', { name: 'Возможные секреты' })).toBeFocused();
          await page.keyboard.press('Escape');
          await expect(options).toHaveCount(0);
          await expectFocusRing(filter);
          await expect(filter).toHaveText('Уязвимости пакетов');
          const reset = findings.getByRole('button', { name: 'Сбросить фильтр' });
          await tabTo(page, reset, 8);
          await expectFocusRing(reset);
          await page.keyboard.press('Shift+Tab');
          await expect(filter).toBeFocused();
          await page.keyboard.press('Tab');
          await expect(reset).toBeFocused();
          await page.keyboard.press('Enter');
          await expect(filter).toHaveText('Все категории');
          await expect(finding).toBeVisible();

          const findingsLink = reportNav(page).getByRole('link', { name: 'Находки и исправления' });
          await expect(findingsLink).toHaveAttribute('href', '#scan-a1-findings');
          await findingsLink.focus();
          await page.keyboard.press('Enter');
          await expect(page).toHaveURL(`${demoReportPath}#scan-a1-findings`);
          await expect(findings.getByRole('heading', { level: 2 })).toBeInViewport();

          const coverage = page.getByRole('complementary', { name: 'Границы отчёта' });
          const outcomes = coverage.getByText('Исходы и ограничения проверок', { exact: true });
          const scanFailure = coverage.getByText('Сканер недоступен.', { exact: true });
          await expect(scanFailure).toBeVisible();
          // Let the native toggle event synchronize the controlled disclosure before testing its anchor.
          await outcomes.locator('..').evaluate((element) => {
            element.addEventListener('toggle', () => {
              if (!element.hasAttribute('open')) {
                element.setAttribute('data-test-closed', '');
              }
            });
          });
          await outcomes.focus();
          await page.keyboard.press('Enter');
          await expect(outcomes.locator('..')).toHaveAttribute('data-test-closed', '');
          await expect(scanFailure).toBeHidden();
          const coverageLink = reportNav(page).getByRole('link', { name: 'Что проверено' });
          await expect(coverageLink).toHaveAttribute('href', '#scan-a1-coverage');
          await coverageLink.focus();
          await page.keyboard.press('Enter');
          await expect(page).toHaveURL(`${demoReportPath}#scan-a1-coverage`);
          await expect(scanFailure).toBeVisible();
          const cve = coverage.getByText('Технические данные · CVE', { exact: true });
          const reason = coverage.getByText('Причина: SCAN_UNAVAILABLE', { exact: true });
          await expect(reason).toBeHidden();
          await cve.focus();
          await expectFocusRing(cve);
          await page.keyboard.press('Enter');
          await expect(reason).toBeVisible();
          await expect(cve).toBeFocused();
          const technical = coverage.getByText('Технические данные · Secrets', { exact: true });
          const version = coverage.getByText('scanner демо-версия', { exact: true });
          await expect(version).toBeHidden();
          await technical.focus();
          await expectFocusRing(technical);
          await page.keyboard.press('Enter');
          await expect(version).toBeVisible();
          await expect(technical).toBeFocused();

          const progressDisclosure = page.locator('.scan-a1__terminal-progress > summary');
          await expect(progressDisclosure).toHaveText('Ход проверки');
          const progress = page.getByRole('group', { name: 'Ход сканирования partial-demo', exact: true });
          await expect(progress).toBeHidden();
          await progressDisclosure.focus();
          await expectFocusRing(progressDisclosure);
          await page.keyboard.press('Enter');
          await expect(progress).toContainText('Итог скана: Частичный результат');
          await expect(progress).toContainText('Завершено с неполными результатами');
          await expect(progress).toContainText('Получены исходы: 3 из 3. Успешно: 1.');
          await expect(progress.getByRole('progressbar')).toHaveCount(0);
          await expect(progress).not.toContainText('100%');
          await expect(progressDisclosure).toBeFocused();

          const { dialog, trigger, close } = await openInfoDialog(page, 'Данные проверки');
          const stage = dialog.getByText('Этап', { exact: true }).locator('..').getByRole('definition');
          await expect(stage).toHaveText('Не указан');
          await expect(
            dialog.getByText('Закреплённая цель', { exact: true }).locator('..').getByRole('definition'),
          ).toHaveText('Ещё не подтверждено');
          await expect(dialog.getByText('Частичный результат', { exact: true })).toBeVisible();
          await expect(dialog).toHaveAttribute('data-presentation', 'sheet');
          await page.keyboard.press('Shift+Tab');
          await expect(dialog.getByRole('region', { name: 'Содержимое панели' })).toBeFocused();
          await page.keyboard.press('Shift+Tab');
          await expect(close).toBeFocused();
          await dismissInfoDialog(page, dialog, trigger);
          await expectFocusRing(trigger);
          await expect(stage).toHaveCount(0);
          await expectNoOverflow(page, width);

          if (motion === 'reduce') {
            await expectStill(page.getByRole('main'));
            await page.screenshot({ path: testInfo.outputPath('report.png'), fullPage: true });
          }
        });
      });
    }
  });
}

for (const width of [320, 375, 768, 1280, 1440]) {
  test.describe(`protected routes at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 }, isMobile: width < 1280, hasTouch: width < 1280 });

    test('session errors stay on the page and confirmed sign-out opens the accessible login form', async ({
      baseURL,
      context,
      page,
    }) => {
      let signedOut = false;
      await page.clock.install();
      await context.route(new URL(sessionPath, baseURL).href, (route) =>
        signedOut && route.request().method() === 'GET'
          ? route.fulfill({ status: 401, json: {} })
          : route.fallback(),
      );

      await page.goto('/demo/scans');
      const footer = page.getByRole('navigation', { name: 'Навигация внизу страницы' });
      const live = footer.getByRole('link', { name: 'Мои проверки' });
      await expect(live).toHaveAttribute('href', '/scans');
      await live.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL('/scans');

      const main = page.getByRole('main');
      async function expectPrivateContentHidden() {
        await expect(main).toHaveCount(1);
        await expect(page.getByRole('link', { name: /^Открыть отчёт:/ })).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'Проверок пока нет' })).toHaveCount(0);
        await expect(page.getByRole('form', { name: 'Параметры скана' })).toHaveCount(0);
        await expect(reportNav(page)).toHaveCount(0);
        await expectNoOverflow(page, width);
      }

      const toast = page
        .locator('[data-sonner-toast]')
        .getByText('Не удалось проверить сессию', { exact: true });
      await expect(toast).toBeVisible();
      await expect(page).toHaveURL('/scans');
      await expectPrivateContentHidden();
      await expect(main.getByRole('button', { name: 'Проверить сессию снова' })).toBeVisible();
      await expect(main.getByRole('link', { name: 'Открыть демо' })).toHaveAttribute('href', '/demo/scans');
      await expect(main.getByRole('link', { name: /вход|войти/i })).toHaveCount(0);
      signedOut = true;
      await page.clock.fastForward(30_500);

      for (const path of ['/scans', '/scans/new', '/scans/00000000-0000-4000-8000-000000000038']) {
        if (path !== '/scans') {
          await page.goto(path);
        }

        await expect(page).toHaveURL('/login');
        await expect(page).toHaveTitle('Вход — OCI / VISION');
        const heading = main.getByRole('heading', { name: 'Вход', exact: true, level: 1 });
        await expect(heading).toBeVisible();
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
        const skip = page.getByRole('link', { name: 'Перейти к содержимому' });
        await skip.focus();
        await expectFocusRing(skip);
        await page.keyboard.press('Enter');
        await expect(heading.and(page.locator(':focus-visible'))).toBeFocused();
        await expect(main.getByRole('button', { name: 'Войти', exact: true })).toBeEnabled();
        await expect(main.locator('a[href="/demo/scans"]')).toBeVisible();
        await expectPrivateContentHidden();
        expect(await page.evaluate(() => window.history.state?.usr?.returnTo)).toBe(path);
      }
    });
  });
}

function scrollLanding(page: Page, top: number) {
  return page.evaluate(async (top) => {
    window.scrollTo({ top, behavior: 'instant' });
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }, top);
}

function chapterScrollTop(track: Locator, progress: number) {
  return track.evaluate((element, ratio) => {
    const stage = element.firstElementChild;

    if (!(stage instanceof HTMLElement)) {
      throw new Error('Missing chapter stage');
    }

    const { top, height } = element.getBoundingClientRect();

    if (element.hasAttribute('data-chapters-pinned')) {
      const inset = Number.parseFloat(getComputedStyle(stage).insetBlockStart);

      return scrollY + top - inset + ratio * (element.clientHeight - stage.offsetHeight);
    }

    return scrollY + top - innerHeight * 0.86 + ratio * (height + innerHeight * 0.32);
  }, progress);
}

// The frame survives preference changes; resolve and measure the current child in one browser callback.
function artworkOffset(frame: Locator, selector: string) {
  return frame.evaluate((element, selector) => {
    const artwork = element.querySelector(selector);

    if (!artwork) {
      throw new Error(`Missing artwork: ${selector}`);
    }

    const { left, top } = artwork.getBoundingClientRect();
    const bounds = element.getBoundingClientRect();

    return { x: left - bounds.left, y: top - bounds.top };
  }, selector);
}

async function beamOffsetY(page: Page) {
  return (await artworkOffset(page.locator('.home__hero-scan'), '.home__hero-beam')).y;
}

function transformOffset(artwork: Locator, axis: 'm41' | 'm42') {
  return artwork.evaluate((element, axis) => {
    const transform = getComputedStyle(element).transform;

    return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform)[axis];
  }, axis);
}

function ribbonEntryPosition(band: Locator, progress: number) {
  return band.evaluate((element, progress) => {
    const { top, height } = element.getBoundingClientRect();

    return window.scrollY + top - document.documentElement.clientHeight + height * progress;
  }, progress);
}

async function bringRibbonIntoView(ticker: Locator) {
  const top = await ticker.evaluate(
    (element) => window.scrollY + element.getBoundingClientRect().bottom - innerHeight / 2,
  );
  await scrollLanding(ticker.page(), top);
}

for (const width of [320, 1280]) {
  test.describe(`${width}px landing motion`, () => {
    test.use({
      viewport: { width, height: width === 320 ? 568 : 800 },
      isMobile: width === 320,
      hasTouch: width === 320,
    });

    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => {
        Reflect.deleteProperty(window, 'ScrollTimeline');
        Reflect.deleteProperty(window, 'ViewTimeline');
      });
    });

    test('landing: visibly follows scroll without native timelines and holds still at idle', async ({
      page,
    }, testInfo) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('/');
      expect(await page.evaluate(() => 'ScrollTimeline' in window || 'ViewTimeline' in window)).toBe(false);
      // Disable declarative scroll timelines too, without masking any ordinary autoplay animations.
      await page.addStyleTag({
        content: '.home__hero-scan *, .home__ticker * { animation-timeline: auto !important; }',
      });
      const beam = page.locator('.home__hero-beam');
      const ticker = page.locator('.home__ticker');
      await expect(beam).toBeInViewport({ ratio: 0.9 });
      await expect(ticker).toHaveAttribute('aria-hidden', 'true');
      await expect(page.getByRole('button', { name: /автопрокрутк/i })).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));

      const beamY = () => beamOffsetY(page);
      const startY = await beamY();
      const beamSize = await beam.boundingBox();
      expect(beamSize?.width).toBeGreaterThan(width * 0.8);
      expect(beamSize?.height).toBeGreaterThan(50);
      await expect(page.locator('.home__visual-intro')).toHaveCSS('opacity', '1');
      await page.screenshot({ path: testInfo.outputPath('hero-first-viewport.png') });
      await scrollLanding(page, 24);
      await expect
        .poll(beamY, { message: 'the wide scan starts on the first small scroll' })
        .toBeGreaterThan(startY + 35);
      await scrollLanding(page, 100);
      await expect
        .poll(beamY, { message: 'visible first scroll advances the wide scan' })
        .toBeGreaterThan(startY + 150);
      await expect(beam).toBeInViewport({ ratio: 0.9 });
      const midY = await beamY();
      await page.screenshot({ path: testInfo.outputPath('hero-first-scroll.png') });
      await scrollLanding(page, 200);
      await expect.poll(beamY).toBeGreaterThan(midY + 150);
      const forwardY = await beamY();
      await page.waitForTimeout(300);
      expect(await beamY(), 'hero scan does not drift at a fixed scroll position').toBeCloseTo(forwardY, 1);
      await scrollLanding(page, 100);
      await expect
        .poll(beamY, { message: 'reverse scroll retraces the same scan position' })
        .toBeCloseTo(midY, 1);
      await scrollLanding(page, 0);
      await expect.poll(beamY).toBeCloseTo(startY, 1);

      const visual = page.locator('.home__visual');
      const previewEntry = await visual.evaluate((element) =>
        Math.max(0, Math.round(window.scrollY + element.getBoundingClientRect().top - innerHeight * 0.64)),
      );
      const previewY = () => transformOffset(visual.locator('.home__visual-shift'), 'm42');
      await scrollLanding(page, previewEntry);
      await expect(visual.locator('.home__preview')).toBeInViewport({ ratio: 0.12 });
      const initialPreviewY = await previewY();
      await scrollLanding(page, previewEntry + 230);
      await expect
        .poll(previewY, { message: 'the illustration moves relative to the page' })
        .toBeLessThan(initialPreviewY - 24);
      await scrollLanding(page, previewEntry);
      await expect.poll(previewY).toBeCloseTo(initialPreviewY, 1);

      const item = ticker.locator('.home__marquee-item').first();
      const rowY = () => transformOffset(item.locator('.home__ticker-swap'), 'm42');
      const horizontalX = () => transformOffset(item, 'm41');
      const midEntry = await ribbonEntryPosition(page.locator('.home__ticker-band'), 0.4);
      await scrollLanding(page, midEntry);
      await expect.poll(rowY, { message: 'the ribbon starts swapping as it enters' }).toBeLessThan(-8);
      const midRowY = await rowY();
      await bringRibbonIntoView(ticker);
      await expect(ticker).toBeInViewport();
      const alternate = ticker.getByText(/СОСТАВ ОБРАЗА/).nth(1);
      await expect.poll(rowY).toBeLessThan(midRowY - 8);
      const forwardRowY = await rowY();
      await expect
        .poll(horizontalX, { message: 'the visible ribbon travels horizontally at fixed scroll' })
        .toBeLessThan(-24);
      const activeX = await horizontalX();
      await expect.poll(horizontalX).toBeLessThan(activeX - 24);
      const timing = await item.evaluate((element) => {
        const timing = element.getAnimations()[0]?.effect?.getTiming();

        return { iterations: timing?.iterations, duration: timing?.duration };
      });
      expect(timing).toEqual({ iterations: 1, duration: 4900 });
      await expect
        .poll(() => item.evaluate((element) => element.getAnimations()[0]?.playState), { timeout: 6500 })
        .toBe('finished');
      await expect(alternate).toBeInViewport();
      const finalX = await horizontalX();
      await page.waitForTimeout(250);
      expect(await horizontalX()).toBeCloseTo(finalX, 1);
      expect(await rowY()).toBeCloseTo(forwardRowY, 1);
      await scrollLanding(page, midEntry);
      await expect.poll(rowY).toBeCloseTo(midRowY, 1);
      await scrollLanding(page, 0);
      await expect.poll(rowY).toBeCloseTo(0, 1);
      await bringRibbonIntoView(ticker);
      expect(await item.evaluate((element) => element.getAnimations()[0]?.playState)).toBe('finished');

      const art = page.locator('.home__feature-art--layers');
      await expect(art).toHaveCSS('opacity', '0');
      await expect(page.getByRole('heading', { name: /Уязвимости и исправления/ })).toBeVisible();
      await art.scrollIntoViewIfNeeded();
      await expect(art).toHaveCSS('opacity', '1');
      await expectNoOverflow(page, width);
    });

    test('landing: scans the preview, separates layers, shifts the diagram, and aligns the closing lens', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const stack = page.locator('.home__stack-frame');
      const sweep = page.locator('.home__stack-sweep');
      const scrollAt = (element: Locator, fraction: number) =>
        element.evaluate(
          (node, part) =>
            Math.max(0, Math.round(window.scrollY + node.getBoundingClientRect().top - innerHeight * part)),
          fraction,
        );
      const stackStart = await scrollAt(stack, 0.82);
      await scrollLanding(page, stackStart);
      const startSweep = await transformOffset(sweep, 'm42');
      await scrollLanding(page, stackStart + 150);
      await expect.poll(() => transformOffset(sweep, 'm42')).toBeGreaterThan(startSweep + 24);

      const artworks = [
        ['.home__feature-art--layers', 'home-layers-separate'],
        ['.home__feature-art--rings', 'home-ring-sweep'],
        ['.home__feature-art--signal', 'home-signal-pulse'],
      ];
      for (const [selector, animation] of artworks) {
        const art = page.locator(selector);
        await art.scrollIntoViewIfNeeded();
        await expect(art).toHaveAttribute('data-art-revealed', 'true');
        const states = () =>
          art.evaluate(
            (node, name) =>
              node
                .getAnimations({ subtree: true })
                .filter(
                  (effect): effect is CSSAnimation =>
                    effect instanceof CSSAnimation && effect.animationName === name,
                )
                .map((effect) => effect.playState),
            animation,
          );
        await expect.poll(async () => (await states()).includes('finished')).toBe(true);
      }

      const diagram = page.locator('.layer-model');
      const runtime = diagram.locator('.layer-model__plate--runtime');
      const secrets = page.getByRole('tab', { name: 'Секреты' });
      const originX = await transformOffset(runtime, 'm41');

      if (width === 320) {
        await secrets.tap();
      } else {
        await secrets.click();
      }

      await expect(diagram).toHaveAttribute('data-mode', 'secrets');
      await expect.poll(() => transformOffset(runtime, 'm41')).toBeGreaterThan(originX + 25);
      await expect(diagram.locator('.layer-model__candidate')).toHaveCSS('opacity', '1');

      const report = page.locator('.home__report-list');
      const exposure = page.locator('.home__report-exposure-track');

      if (await page.locator('.home__hero a[href="/scans/github"]').count()) {
        const reportStart = await scrollAt(report, 0.82);
        await scrollLanding(page, reportStart);
        await expect.poll(() => transformOffset(exposure, 'm42')).toBeCloseTo(0, 0);
        await scrollLanding(page, reportStart + 180);
        await expect.poll(() => transformOffset(exposure, 'm42')).toBeGreaterThan(45);
      }

      const outro = page.locator('.home__outro');
      const lens = page.locator('.home__lens-aperture-track');
      const lensAngle = () =>
        lens.evaluate((node) => {
          const { a, b } = new DOMMatrixReadOnly(getComputedStyle(node).transform);

          return (Math.atan2(b, a) * 180) / Math.PI;
        });
      const lensStart = await scrollAt(outro, 0.98);
      await scrollLanding(page, lensStart);
      await expect.poll(lensAngle).toBeCloseTo(-30, 0);
      await scrollLanding(page, lensStart + Math.ceil((width === 320 ? 568 : 800) * 0.42));
      await expect.poll(lensAngle).toBeCloseTo(0, 0);
      await scrollLanding(page, lensStart);
      await expect.poll(lensAngle, { message: 'the lens opens again on reverse scroll' }).toBeCloseTo(-30, 0);
      await expectNoOverflow(page, width);
    });

    test('landing: the first scroll through the explorer respects a manual tab choice', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('/');
      const track = page.locator('.home__explore .home__chapter-track');
      await expect(track).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await scrollLanding(page, await chapterScrollTop(track, 0.11));
      const coverage = track.getByRole('tab', { name: 'Покрытие' });
      await coverage.click();
      await coverage.blur();
      await scrollLanding(page, await chapterScrollTop(track, 0.48));
      await expect(coverage).toHaveAttribute('aria-selected', 'true');
      await expect(track.getByRole('tabpanel')).toHaveAccessibleDescription('Схема: пробелы проверки');
    });

    test('landing: closing the previous FAQ answer keeps the next question in view', async ({ page }) => {
      await page.goto('/');
      const items = page.locator('#faq details');
      await items.first().locator('summary').click();
      const next = items.nth(1);
      await scrollLanding(
        page,
        await next.evaluate((element) => scrollY + element.getBoundingClientRect().top - 24),
      );
      await next.locator('summary').click();
      await expect(items.first()).not.toHaveAttribute('open', '');
      await expect(next.locator('p')).toBeVisible();
      await expect(next).toBeInViewport({ ratio: 0.99 });
    });

    test('landing: vertical scroll advances each chapter scene only once and keeps manual controls', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const explorer = page.locator('.home__explore .home__chapter-track');
      const runbook = page.locator('.home__runbook .home__chapter-track');
      const selected = explorer.getByRole('tab', { selected: true });
      const panel = explorer.getByRole('tabpanel');
      const status = runbook.getByRole('status');

      // The longer secrets explanation needs normal flow on short phones.
      if (width === 320) {
        await expect(explorer).not.toHaveAttribute('data-chapters-pinned');
      } else {
        await expect(explorer).toHaveAttribute('data-chapters-pinned', '');
      }

      await expect(runbook).toHaveAttribute('data-chapters-pinned', '');
      const to = async (track: Locator, ratio: number) =>
        scrollLanding(page, await chapterScrollTop(track, ratio));
      const stageTop = (track: Locator) =>
        track.locator('.home__chapter-stage').evaluate((stage) => stage.getBoundingClientRect().top);

      await to(explorer, 0.11);
      await expect(selected).toHaveText(/Образ/);
      const pinnedTop = await stageTop(explorer);
      await to(explorer, 0.34);
      await expect(selected).toHaveText(/Образ/);
      await to(explorer, 0.48);
      await expect(selected).toHaveText(/Секреты/);
      await expect(panel).toContainText(/Секрет попадает в образ.*\.dockerignore/);
      await to(explorer, 0.32);
      await expect(selected).toHaveText(/Секреты/);
      await to(explorer, 0.82);
      await expect(selected).toHaveText(/Покрытие/);
      await expect(panel).toContainText(
        'Если база уязвимостей недоступна, поиск секретов всё равно может завершиться.',
      );

      if (width === 320) {
        expect(await stageTop(explorer)).toBeLessThan(pinnedTop);
      } else {
        expect(await stageTop(explorer)).toBeCloseTo(pinnedTop, 0);
      }

      await to(explorer, 0.48);
      await expect(selected).toHaveText(/Покрытие/);
      await expect(explorer.locator('.home__explore-tabs')).toHaveAttribute(
        'data-chapter-direction',
        'forward',
      );

      for (const [ratio, step] of [
        [0.1, 1],
        [0.47, 2],
        [0.82, 3],
        [0.47, 3],
        [0.1, 3],
      ]) {
        await to(runbook, ratio);
        await expect(status).toContainText(`Шаг ${step} из 3`);
      }

      // Leave both tracks, return from above and choose different chapters manually.
      await scrollLanding(page, 0);
      await to(explorer, 0.11);
      await expect(selected).toHaveText(/Покрытие/);
      await explorer.getByRole('tab', { name: 'Образ' }).click();
      await expect(selected).toHaveText(/Образ/);
      await page.keyboard.press('ArrowRight');
      await expect(selected).toHaveText(/Секреты/);
      await expect(selected).toBeFocused();
      await selected.blur();
      await to(explorer, 0.82);
      await expect(selected).toHaveText(/Секреты/);

      await to(runbook, 0.1);
      await expect(status).toContainText('Шаг 3 из 3');
      const previous = runbook.getByRole('button', { name: 'Предыдущий шаг' });
      await previous.click();
      await expect(status).toContainText('Шаг 2 из 3');
      await previous.blur();
      await to(runbook, 0.82);
      await expect(status).toContainText('Шаг 2 из 3');

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(explorer).not.toHaveAttribute('data-chapters-pinned');
      await expect(runbook).not.toHaveAttribute('data-chapters-pinned');
      await runbook.getByRole('button', { name: 'Следующий шаг' }).click();
      await expect(status).toContainText('Шаг 3 из 3');
      await expectNoOverflow(page, width);
    });

    test('landing: typography reveals section titles once and stays readable under reduced motion', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.addInitScript(() => {
        document.addEventListener('animationstart', (event) => {
          if (!(event.target instanceof Element) || !event.animationName.startsWith('home-text-')) {
            return;
          }

          event.target
            .closest('.home__text-reveal')
            ?.setAttribute('data-observed-text-animation', event.animationName);
        });
      });
      await page.goto('/');
      const hero = page.locator('#home-title');
      await expect(hero).toBeInViewport();
      await expect(hero).not.toHaveClass(/home__text-reveal/);
      const entries = [
        ['#approach-title', 'home-text-shutter'],

        ['#explore-title', 'home-text-scan'],

        ['#outro-title', 'home-text-aperture'],
      ];
      for (const [selector, effect] of entries) {
        const heading = page.locator(selector);
        await heading.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await expect(heading).toHaveAttribute('data-observed-text-animation', effect);
        await expect(heading).toHaveAttribute('data-text-state', 'revealed');
        await expect(heading).not.toHaveAttribute('data-text-animate');
      }
      await scrollLanding(page, 0);
      const approach = page.locator('#approach-title');
      await approach.scrollIntoViewIfNeeded();
      await expect(approach).not.toHaveAttribute('data-text-animate');
      await expectStill(approach);

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.reload();
      for (const [selector] of entries) {
        const heading = page.locator(selector);
        await heading.scrollIntoViewIfNeeded();
        await expect(heading).not.toHaveAttribute('data-observed-text-animation');
        await expectStill(heading);
      }
      const outro = page.locator('#outro-title');
      await expect(outro).toHaveText(/НАЧНИТЕ.*ПРОВЕРКУ\./);
      await expectStill(outro);
      await expect(outro.locator('em')).toHaveCSS('clip-path', 'none');
      await expectNoOverflow(page, width);
    });

    test('landing: the manual step rail keeps keyboard and swipe navigation', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));

      const section = page.getByRole('region', { name: /^после проверки$/i });
      const rail = section.getByRole('region', { name: 'Шаги после проверки' });
      const status = section.getByRole('status');
      const previous = section.getByRole('button', { name: 'Предыдущий шаг' });
      const next = section.getByRole('button', { name: 'Следующий шаг' });
      await scrollLanding(page, await chapterScrollTop(section.locator('.home__chapter-track'), 0.07));
      await expect(previous).toHaveAttribute('aria-disabled', 'true');
      await expect(status).toContainText('Шаг 1 из 3');
      await expect(rail).toHaveCSS('scroll-snap-type', 'x mandatory');

      if (width === 320) {
        await rail.scrollIntoViewIfNeeded();
        const box = await rail.boundingBox();

        if (!box) {
          throw new Error('The manual swipe rail is not rendered');
        }

        const cdp = await page.context().newCDPSession(page);
        try {
          await cdp.send('Input.synthesizeScrollGesture', {
            x: Math.round(box.x + box.width * 0.83),
            y: Math.round(box.y + box.height / 2),
            xDistance: -Math.round(box.width * 0.66),
            speed: 450,
            gestureSourceType: 'touch',
            preventFling: true,
          });
          await expect(status).toContainText('Шаг 2 из 3');
          const beforeVertical = await page.evaluate(() => scrollY);
          await cdp.send('Input.synthesizeScrollGesture', {
            x: Math.round(box.x + box.width / 2),
            y: Math.round(box.y + box.height / 2),
            yDistance: -110,
            speed: 400,
            gestureSourceType: 'touch',
            preventFling: true,
          });
          await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(beforeVertical + 40);
        } finally {
          await cdp.detach();
        }
        await expect(status).toContainText('Шаг 2 из 3');
        await next.tap();
      } else {
        await next.click();
        await expect(status).toContainText('Шаг 2 из 3');
        await expect(next).toBeFocused();
        await page.keyboard.press('Enter');
      }

      await expect(status).toContainText('Шаг 3 из 3');
      await expect(next).toHaveAttribute('aria-disabled', 'true');
      await rail.focus();
      await page.keyboard.press('Home');
      await expect(status).toContainText('Шаг 1 из 3');
      await page.keyboard.press('ArrowRight');
      await expect(status).toContainText('Шаг 2 из 3');
      await expect(rail).toBeFocused();

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(rail).toHaveCSS('scroll-behavior', 'auto');
      await page.keyboard.press('End');
      await expect(status).toContainText('Шаг 3 из 3');
      await expectNoOverflow(page, width);
    });

    test('landing: hover responds to the mouse without adding motion on touch or in reduced motion', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('/');
      const card = page.locator('.home__magic-card');
      const light = card.locator('.home__magic-card-light');
      const lens = page.locator('.home__outro-lens');
      const hit = lens.locator('.home__lens-hit-area');
      const beam = lens.locator('.home__lens-beam');
      const iris = lens.locator('.home__lens-aperture');

      if (width === 320) {
        await card.tap();
        await expect(light).toBeHidden();
        await expect(hit).toBeHidden();
        await expect(beam).toBeHidden();
        await expect(iris).toHaveCSS('transform', 'none');
        await expectNoOverflow(page, width);

        return;
      }

      const lime = page.locator('.home__feature--lime');
      const layer = lime.locator('.home__feature-art--layers span').first();
      const startLayer = await transformOffset(layer, 'm42');
      await lime.hover();
      await expect.poll(() => transformOffset(layer, 'm42')).toBeLessThan(startLayer - 8);
      const violet = page.locator('.home__feature--violet');
      const radar = violet.locator('.home__feature-art--rings i');
      const radarAngle = () =>
        radar.evaluate((node) => {
          const { a, b } = new DOMMatrixReadOnly(getComputedStyle(node).transform);

          return (Math.atan2(b, a) * 180) / Math.PI;
        });
      await expect.poll(radarAngle).toBeCloseTo(0, 0);
      await violet.hover();
      await expect.poll(radarAngle).toBeCloseTo(24, 0);
      await expect.poll(() => transformOffset(layer, 'm42')).toBeCloseTo(startLayer, 0);

      const lightX = () =>
        light.evaluate((node) => {
          const x = getComputedStyle(node).backgroundImage.match(/at (-?\d+(?:\.\d+)?)px/)?.[1];

          return Number(x);
        });
      await card.hover({ position: { x: 70, y: 100 } });
      await expect(light).toHaveCSS('opacity', '1');
      await expect.poll(lightX).toBeGreaterThan(60);
      const firstLightX = await lightX();
      await card.hover({ position: { x: 170, y: 140 } });
      await expect.poll(lightX).toBeGreaterThan(firstLightX + 80);

      await hit.hover();
      await expect(light).toHaveCSS('opacity', '0');
      await expect(beam).toHaveCSS('opacity', '1');
      await expect(beam.locator('.home__lens-beam-segment')).toHaveCSS('offset-distance', '94%');
      await expect(iris).not.toHaveCSS('transform', 'none');
      await page.mouse.move(10, 10);
      await expect(beam).toHaveCSS('opacity', '0');
      await expect(iris).toHaveCSS('transform', 'none');

      await hit.hover();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(beam).toHaveCount(0);
      await expect(hit).toHaveCount(0);
      await expect(light).toHaveCount(0);
      await expect(iris).toHaveCSS('transform', 'none');
      await expectStill(lens);
    });

    test('landing: reduced motion is static on load and updates live in both directions', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      const beam = page.locator('.home__hero-beam');
      const ticker = page.locator('.home__ticker');
      const original = ticker.getByText(/ПУБЛИЧНЫЙ ОБРАЗ/).first();
      const alternate = ticker.getByText(/СОСТАВ ОБРАЗА/).first();
      const preview = page.locator('.home__visual-shift');
      const art = page.locator('.home__feature-art--layers');
      const extraMotion = page.locator(
        '.home__stack-sweep, .home__report-exposure-track, .home__lens-aperture-track',
      );
      await expect(beam).toHaveCount(0);
      await expect(extraMotion).toHaveCount(0);
      await expect(page.locator('.home__lens-aperture')).toBeAttached();
      await expect(preview).toHaveCSS('transform', 'none');
      await expect(art).toHaveCSS('opacity', '1');
      await bringRibbonIntoView(ticker);
      await expectStill(ticker);
      await expect(original).toBeInViewport();
      await expect(alternate).toHaveCount(0);

      await scrollLanding(page, 135);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const hasGitHub = await page.locator('.home__hero a[href="/scans/github"]').count();
      await expect(extraMotion).toHaveCount(hasGitHub ? 3 : 2);
      await expect(beam).toBeInViewport();
      await expect.poll(() => transformOffset(beam, 'm42')).toBeGreaterThan(215);
      await bringRibbonIntoView(ticker);
      const item = ticker.locator('.home__marquee-item').first();
      await expect.poll(() => transformOffset(item, 'm41')).toBeLessThan(-12);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(alternate).toHaveCount(0);
      await expect(original).toBeInViewport();
      await expectStill(ticker);
      await expect(extraMotion).toHaveCount(0);
      await expect(beam).toHaveCount(0);
      await expect(preview).toHaveCSS('transform', 'none');
      await scrollLanding(page, 100);
      await expect(beam).toHaveCount(0);
      await expect(preview).toHaveCSS('transform', 'none');
      await expect(page.getByRole('button', { name: /автопрокрутк/i })).toHaveCount(0);
    });
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`report: text contrast and visible keyboard focus in ${colorScheme} system scheme`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto(demoReportPath);
    await expectDemoNote(page);
    await expectContrast(page.getByRole('heading', { level: 1 }), 4.5);
    const listLink = scanNav(page).getByRole('link', { name: 'Примеры проверок' });
    await tabTo(page, listLink);
    await expectFocusRing(listLink);
    await expectContrast(listLink, 4.5);
    await expectContrast(listLink, 3, 'outlineColor');
    await expectContrast(page.getByRole('note'), 4.5);
    const { dialog, trigger, close } = await openInfoDialog(page, 'Данные проверки');
    await expectContrast(dialog, 4.5);
    await expectContrast(close, 3, 'outlineColor');
    await dismissInfoDialog(page, dialog, trigger);
    await expectFocusRing(trigger);
    await expectNoOverflow(page, 375);
  });
}

for (const motion of ['reduce', 'no-preference'] as const) {
  test(`desktop ${motion}: row hover treatment does not move the link or hide keyboard focus`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto('/demo/scans');
    const row = page.getByRole('link', { name: /Открыть отчёт: .*partial-demo/ });
    await tabTo(page, row);
    await expectFocusRing(row);
    const arrow = row.locator('.workbench-v2__open');
    await expect(row).toHaveCSS('transform', 'none');
    await expect(arrow).toHaveCSS('transform', 'none');
    await row.hover();

    if (motion === 'reduce') {
      await expect(arrow).toHaveCSS('transition-duration', '0s');
      await expect(arrow).toHaveCSS('transform', 'none');
    } else {
      await expect(arrow).not.toHaveCSS('transform', 'none');
    }

    await expect(row).toHaveCSS('transform', 'none');
    await expectFocusRing(row);
  });
}

test('landing: GitHub checks expand from the keyboard and link to commit scanning', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.home__hero')).toBeVisible();
  const guide = page.getByRole('region', { name: /Проверка до сборки/i });

  if (!(await page.locator('.home__hero a[href="/scans/github"]').count())) {
    await expect(guide).toHaveCount(0);

    return;
  }

  const rights = guide.getByRole('button', { name: /Права контейнера/ });
  const packages = guide.getByRole('button', { name: /Уязвимые зависимости/ });
  await expect(rights).toHaveAttribute('aria-expanded', 'true');
  await rights.focus();
  await page.keyboard.press('ArrowDown');
  await expectFocusRing(packages);
  await page.keyboard.press('Enter');
  await expect(packages).toHaveAttribute('aria-expanded', 'true');
  await expect(rights).toHaveAttribute('aria-expanded', 'true');
  await expect(guide.getByText(/версии JavaScript-пакетов/)).toBeVisible();
  await expectNoOverflow(page, 320);
  await expectStill(guide);
  await expect(guide.getByRole('link', { name: 'Проверить репозиторий' })).toHaveAttribute(
    'href',
    '/scans/github',
  );
});

for (const width of [320, 1280]) {
  test(`scan limits sheet is anchored and scrolls without moving the page at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 360 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/demo/scans/new');
    const { dialog, trigger, close } = await openInfoDialog(page, 'Ограничения проверки');
    const placement = await dialog.evaluate((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();

      return { left, top, rightGap: innerWidth - right, bottomGap: innerHeight - bottom };
    });
    expect(placement.rightGap).toBeCloseTo(0);
    expect(placement.bottomGap).toBeCloseTo(0);

    if (width === 320) {
      expect(placement.left).toBeCloseTo(0);
      expect(placement.top).toBeGreaterThanOrEqual(16);
    } else {
      expect(placement.top).toBeCloseTo(0);
      expect(placement.left).toBeGreaterThan(0);
    }

    await page.keyboard.press('Tab');
    const body = dialog.getByRole('region', { name: 'Содержимое панели' });
    await expectFocusRing(body);
    await expectNoOverflow(page, width);

    if (width === 320) {
      expect(await body.evaluate((element) => element.scrollHeight - element.clientHeight)).toBe(0);
      const outerScroll = await page.evaluate(() => scrollY);
      await page.keyboard.press('PageDown');
      await expect(body).toHaveJSProperty('scrollTop', 0);
      expect(await page.evaluate(() => scrollY)).toBe(outerScroll);
      await expect(close).toBeInViewport();

      // The short notice fits at 360px. Exercise keyboard scrolling with real overflow.
      await page.setViewportSize({ width, height: 200 });
      await expectFocusRing(body);
      const { scrollHeight, clientHeight } = await body.evaluate((element) => ({
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
      }));
      expect(scrollHeight).toBeGreaterThan(clientHeight);
      await expect(body).toHaveJSProperty('scrollTop', 0);
      const background = await page.evaluate(() => scrollY);
      await page.keyboard.press('PageDown');
      await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      expect(await page.evaluate(() => scrollY)).toBe(background);
      await expect(close).toBeInViewport();
      await page.setViewportSize({ width, height: 360 });
    }

    await dismissInfoDialog(page, dialog, trigger);
  });
}

test('the demo dependency path and graph keep independent disclosure and keyboard state', async ({
  page,
}) => {
  const requests = trackDemoApiRequests(page);
  await page.goto('/demo/scans/compare-demo-a');
  const row = page.getByRole('button', {
    name: 'Путь зависимости: CVE-2099-1001 · npm / example-web / 1.0.0',
  });
  const graph = page.getByRole('button', { name: 'Граф зависимостей образа', exact: true });
  const path = page.getByRole('list', { name: 'Подтверждённый путь зависимостей' });
  const search = page.getByRole('searchbox', { name: 'Поиск узла по имени, версии или экосистеме' });
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await expect(graph).toHaveAttribute('aria-expanded', 'false');
  await row.press('Enter');
  await expect(row).toBeFocused();
  await expect(path.getByRole('listitem')).toHaveText([
    `Образ · registry-1.docker.io/example/compare-demo@sha256:${'a'.repeat(64)}`,
    'example-compat · npm / 1.0.0',
    'example-web · npm / 1.0.0',
  ]);
  await graph.press('Enter');
  await search.fill('example-web');
  await expect(page.getByRole('list', { name: 'Результаты поиска узлов' }).getByRole('button')).toHaveText(
    'example-web · npm / 1.0.0',
  );
  await graph.press('Space');
  await expect(graph).toBeFocused();
  await expect(search).toBeHidden();
  await expect(path).toBeVisible();
  await graph.press('Enter');
  await row.press('Space');
  await expect(path).toBeHidden();
  await expect(graph).toHaveAttribute('aria-expanded', 'true');
  await expect(search).toHaveValue('example-web');
  expect(requests).toEqual([]);
});

test('unknown long route ID does not overflow or render a confirmed report at 320px', async ({ page }) => {
  const requests = trackDemoApiRequests(page);
  await page.setViewportSize({ width: 320, height: 740 });
  const id = `sha256:${'a'.repeat(128)}`;
  await page.goto(`/demo/scans/${id}`);
  await expect(
    page.locator('[data-sonner-toast]').getByText('Не удалось загрузить статус проверки.', { exact: true }),
  ).toBeVisible();
  const status = page.getByRole('region', { name: 'Статус недоступен', exact: true });
  await expect(status.getByRole('button', { name: 'Попробовать ещё раз', exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(id);
  await expect(reportNav(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Данные проверки' })).toHaveCount(0);
  await expectNoOverflow(page, 320);
  expect(requests).toEqual([]);
});

test('unknown long internal stage is replaced with readable status in the 320px history row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/demo/scans/new');
  await page.evaluate(async () => {
    const { demoScans } = await import('/src/shared/api/scans/fixtureScanTransport.ts');
    const running = demoScans.find((scan: { scanId: string }) => scan.scanId === 'running-demo');

    if (!running) {
      throw new Error('Missing running demo');
    }

    running.stage = 'unbroken-' + 's'.repeat(280);
  });
  await page.getByRole('link', { name: 'К списку', exact: true }).click();
  const row = page.getByRole('link', { name: /Ход проверки: .*running-demo/ });
  const stage = row.getByText('Проверка продолжается', { exact: true });
  await expect(stage).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('unbroken-');
  await expectTextFits(stage, row.locator('.workbench-v2__state'));
  await expectTextFits(stage, row);
  await expectNoOverflow(page, 320);
});

test('a synthetic database failure is distinct from scanner unavailability and zero findings', async ({
  page,
}) => {
  const requests = trackDemoApiRequests(page);
  await page.goto('/demo/scans/new');
  await page.evaluate(async () => {
    const { demoScans, fixtureScanTransport } = await import('/src/shared/api/scans/fixtureScanTransport.ts');
    const status = demoScans[0].perCheck?.vuln;

    if (!status || demoScans[0].scanId !== 'partial-demo') {
      throw new Error('Missing partial demo vulnerability outcome');
    }

    status.errorCode = 'DB_UNAVAILABLE';
    const readVulnerabilityResult = fixtureScanTransport.vuln;
    fixtureScanTransport.vuln = async (id: string) => {
      const result = await readVulnerabilityResult(id);

      return result.outcome === 'failed' ? { ...result, errorCode: 'DB_UNAVAILABLE' } : result;
    };
    const read = fixtureScanTransport.results;
    fixtureScanTransport.results = async (id: string) => {
      const report = await read(id);

      return {
        ...report,
        coverage: report.coverage.map((check: { check: string; reason?: string }) =>
          check.check === 'CVE' ? { ...check, reason: 'DB_UNAVAILABLE' } : check,
        ),
      };
    };
  });
  await page.getByRole('link', { name: 'Посмотреть пример отчёта' }).press('Enter');
  await expect(page).toHaveURL(demoReportPath);
  const coverage = page.getByRole('complementary', { name: 'Границы отчёта' });
  await expect(coverage.getByText('База уязвимостей недоступна.', { exact: true })).toBeVisible();
  await expect(coverage.getByText(/Сканер недоступен/)).toHaveCount(0);
  const overview = page.getByRole('region', { name: 'Итоги проверки' });
  await expect(
    overview.getByText('Уязвимости пакетов', { exact: true }).locator('..').getByRole('definition'),
  ).toHaveText('Не удалось проверить · База уязвимостей недоступна');
  const cve = coverage.getByText('Технические данные · CVE', { exact: true });
  const reason = cve.locator('..').getByText('Причина: DB_UNAVAILABLE', { exact: true });
  await expect(reason).toBeHidden();
  await cve.focus();
  await expectFocusRing(cve);
  await page.keyboard.press('Enter');
  await expect(reason).toBeVisible();
  await expect(cve).toBeFocused();
  expect(requests).toEqual([]);
});
