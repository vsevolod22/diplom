import { expect, test, type Locator, type Page } from '@playwright/test';

const demoReportPath = '/demo/scans/partial-demo';
const sessionPath = '/api/v1/auth/me';
const sessionUnavailable =
  'Не удалось проверить сессию. Данные скрыты до успешной проверки; выход из аккаунта не выполнялся.';
const browserActivity = new WeakMap<Page, { pageErrors: string[]; unexpectedRequests: string[] }>();

// Only the local frontend and an explicitly mocked session read are allowed. Even
// a regression that attempts a launch, cancellation, or AI request cannot reach a backend.
test.beforeEach(async ({ context, page, baseURL }) => {
  const activity = { pageErrors: [] as string[], unexpectedRequests: [] as string[] };
  browserActivity.set(page, activity);
  page.on('pageerror', (error) => activity.pageErrors.push(error.message));
  if (!baseURL) throw new Error('The accessibility spec requires a local baseURL');
  const { hostname, origin } = new URL(baseURL);
  if (hostname !== '127.0.0.1') throw new Error('The accessibility spec runs only on loopback');
  await context.route('**/*', (route) => {
    const { origin: requestOrigin, pathname } = new URL(route.request().url());
    const method = route.request().method();
    if (requestOrigin === origin && method === 'GET') {
      if (pathname === sessionPath)
        return route.fulfill({ status: 503, json: { errorCode: 'TEST_BACKEND_OFFLINE' } });
      if (!/^\/api(?:\/|$)/.test(pathname)) return route.continue();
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
    if (await target.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(target).toBeFocused();
}

async function expectTextFits(text: Locator, container: Locator) {
  const bounds = await container.boundingBox();
  if (!bounds) throw new Error('Missing text container bounds');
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
    if (!context) throw new Error('Cannot sample computed colors');
    const layers: string[] = [];
    const style = getComputedStyle(element);
    // Inset outlines sit on the control; external outlines sit on the surrounding surface.
    let surface =
      property === 'outlineColor' && parseFloat(style.outlineOffset) >= 0 ? element.parentElement : element;
    for (; surface; surface = surface.parentElement)
      layers.unshift(getComputedStyle(surface).backgroundColor);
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
  const fits = await dialog.evaluate((element) => {
    const { top, right, bottom, left } = element.getBoundingClientRect();
    return top >= 0 && left >= 0 && bottom <= innerHeight && right <= innerWidth;
  });
  expect(fits, `${name} fits inside the viewport`).toBe(true);
  return { dialog, trigger, close };
}

async function dismissInfoDialog(page: Page, dialog: Locator, trigger: Locator) {
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
}

async function expectDemoNote(page: Page) {
  await expect(page.getByRole('note')).toHaveText(
    'Демо: вымышленные данные, не результат проверки вашего образа',
  );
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
          const hero = page.getByRole('region', { name: /ОБРАЗ НЕ ЗНАЧИТ БЕЗОПАСНО/ });
          await expect(hero.getByRole('heading', { level: 1 })).toBeVisible();
          await expect(hero.getByText(/Запуск — после входа, при наличии доступа/)).toBeVisible();
          const preview = hero.getByRole('region', { name: 'Предпросмотр отчёта об образе' });
          await expect(preview.getByText('Иллюстрация, не результат проверки')).toBeVisible();
          await expect(hero.getByText('Публичные образы Docker Hub · Linux amd64', { exact: true })).toBeVisible();
          const packages = preview.getByRole('button', { name: 'Пакеты', exact: true });
          await tabTo(page, packages);
          await expectFocusRing(packages);
          await page.keyboard.press('Enter');
          await expect(packages).toHaveAttribute('aria-pressed', 'true');
          await expect(preview.getByRole('status')).toContainText('2.3.0');
          await expect(preview.getByText('Иллюстрация, не результат проверки')).toBeVisible();
          const target = preview.getByRole('button', { name: 'Цель', exact: true });
          await target.click();
          await expect(target).toHaveAttribute('aria-pressed', 'true');
          await expect(preview.getByRole('status')).toContainText('linux/amd64');
          const demo = hero.getByRole('link', { name: 'Пример отчёта' });
          await expect(demo).toHaveAttribute('href', demoReportPath);
          await expect(hero.getByRole('link', { name: 'Проверить образ' })).toHaveAttribute(
            'href',
            '/scans/new',
          );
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
            if (i > 0) expect(line.top).toBeGreaterThanOrEqual(lines[i - 1].bottom - 1);
          }

          const signal = page.getByText('Тег может меняться. Дайджест фиксирует образ.', { exact: true });
          await signal.scrollIntoViewIfNeeded();
          await expect(signal).toBeVisible();
          const pulse = page.locator('.home-signal-strip__pulse');
          await expect(pulse.locator('xpath=ancestor::*[@aria-hidden="true"]').first()).toHaveCount(1);
          if (motion === 'reduce') await expectStill(pulse);
          else await expect(pulse).toHaveCSS('animation-name', 'home-signal-strip-travel');

          const questions = page.getByRole('region', { name: 'Вопросы о проверке' });
          const supported = questions.locator('summary').filter({ hasText: 'Какие образы можно проверить?' });
          const withoutAi = questions.locator('summary').filter({ hasText: 'Можно ли проверить образ без ИИ?' });
          await tabTo(page, supported);
          await page.keyboard.press('Enter');
          await expect(questions.getByText(/Приватные образы/)).toBeVisible();
          await tabTo(page, withoutAi);
          await page.keyboard.press('Space');
          await expect(questions.getByText(/Данные отправляются внешней модели только с вашего согласия/)).toBeVisible();
          await expect(questions.getByText(/Приватные образы/)).toBeHidden();

          const tabs = page.getByRole('tablist', { name: 'Ракурсы исследования образа' });
          const image = tabs.getByRole('tab', { name: 'Образ', exact: true });
          const panel = page.getByRole('tabpanel');
          await tabTo(page, image);
          await expectFocusRing(image);
          await expectContrast(image, 3, 'outlineColor');
          await expect(image).toHaveAttribute('aria-selected', 'true');
          await expect(panel).toContainText('Схема слоёв · вымышленный пример');
          await page.keyboard.press('ArrowRight');
          const secrets = tabs.getByRole('tab', { name: 'Секреты', exact: true });
          await expect(secrets).toBeFocused();
          await expect(secrets).toHaveAttribute('aria-selected', 'true');
          await expect(panel).toContainText(/Подтвердите совпадение/);
          await expect(panel).toContainText('Схема проверки · не результат анализа');
          await page.keyboard.press('ArrowRight');
          const coverage = tabs.getByRole('tab', { name: 'Покрытие', exact: true });
          await expect(coverage).toBeFocused();
          await expect(coverage).toHaveAttribute('aria-selected', 'true');
          await expect(panel).toContainText(/список пакетов не заменяет проверку уязвимостей/);
          await expect(panel).toContainText('Схема покрытия · не результат проверки');
          await expectTextFits(panel.getByText(/Отчёт показывает находки/), panel);
          const diagram = panel.locator('.home__explore-diagram');
          await expect(diagram).toHaveAttribute('aria-hidden', 'true');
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
          await demo.focus();
          await page.keyboard.press('Enter');
          await expect(page).toHaveURL(demoReportPath);
          await expectDemoNote(page);
        });

        test('demo history and create: current navigation, one-stop rows, scope and disabled launch', async ({
          page,
        }, testInfo) => {
          await page.goto('/demo/scans');
          await expectDemoNote(page);
          await expect(page.getByRole('heading', { name: 'Мои проверки', level: 1 })).toBeVisible();
          const nav = scanNav(page);
          const listLink = nav.getByRole('link', { name: 'Мои проверки', exact: true });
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

          const records = page.getByRole('link', { name: /^Открыть отчёт:/ });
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
          await expect(search).toHaveAccessibleDescription(/В демо поиск отключён.*без запросов и запуска/);
          const checks = form.getByRole('group', { name: /Проверки/ });
          await expect(checks.getByRole('checkbox')).toHaveCount(4);
          await expect(checks.getByRole('checkbox', { checked: true })).toHaveCount(1);
          await expect(checks.getByRole('checkbox', { name: /Возможные секреты/ })).toBeChecked();
          await expect(checks.getByText(/не работающий контейнер и не сервер/)).toBeVisible();
          await expect(
            form.getByRole('definition').filter({ hasText: /Публичный Docker Hub\s*Linux amd64 · образ/ }),
          ).toBeVisible();
          await expect(form.getByText(/Пустой результат не гарантирует безопасность/)).toBeVisible();
          await expect(submit(page)).toBeDisabled();
          await expect(submit(page)).toHaveAccessibleDescription('Демо: запуск реальной проверки отключён.');

          const manual = form.getByText('Указать адрес вручную', { exact: true });
          await manual.focus();
          await expectFocusRing(manual);
          await page.keyboard.press('Enter');
          const reference = form.getByRole('textbox', { name: 'Адрес образа в Docker Hub' });
          await expect(reference).toBeVisible();
          await page.keyboard.press('Tab');
          await expectFocusRing(reference);
          await reference.fill('nginx:1.24');
          await expect(reference).toHaveAccessibleDescription(/nginx:1.24.*Не вводите пароли, токены/);
          await page.keyboard.press('Tab');
          await expectFocusRing(form.getByRole('button', { name: 'Использовать адрес' }));
          await page.keyboard.press('Enter');
          await expect(form.getByRole('complementary', { name: 'Перед запуском' })).toContainText(
            /library\/nginx:1\.24/,
          );
          const confirm = form.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ });
          await confirm.focus();
          await page.keyboard.press('Space');
          await expect(confirm).toBeChecked();
          await expect(submit(page)).toBeDisabled();
          await expect(
            form.getByText(/Точная проверенная сборка появится в отчёте после подтверждения сервером/),
          ).toBeVisible();
          const limits = page.getByRole('button', { name: 'Ограничения проверки' });
          await page.keyboard.press('Shift+Tab');
          await expect(limits.and(page.locator(':focus-visible'))).toBeFocused();
          // Keep this soft so a missing ring does not mask the dialog and launch-guard checks.
          await expect
            .soft(limits, 'Limits trigger has a visible keyboard focus indicator')
            .toHaveCSS('outline-style', 'solid');
          const { dialog, trigger, close } = await openInfoDialog(page, 'Ограничения проверки');
          await expect(
            dialog.getByText(/не исследует Dockerfile, права работающего контейнера или сервер/),
          ).toBeVisible();
          await expect(
            dialog.getByText(/Перед передачей данных внешнему провайдеру запросим согласие/),
          ).toBeVisible();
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
          const overview = page.getByRole('region', { name: 'Есть находки для проверки' });
          await expect(overview.getByText('Результаты неполны.')).toBeVisible();
          await expect(
            overview.getByText(/Неизвестно — не значит ноль; отсутствие находок не гарантирует безопасность/),
          ).toBeVisible();
          await expect(
            overview.getByText('Возможные секреты', { exact: true }).locator('..').getByRole('definition'),
          ).toHaveText('1 находка');
          await expect(
            overview.getByText('Уязвимости пакетов', { exact: true }).locator('..').getByRole('definition'),
          ).toHaveText('Не удалось проверить');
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
          const caution = coverage.getByText(
            /«Выполнено» означает завершение проверки, а не гарантию безопасности/,
          );
          await expect(caution).toBeVisible();
          // Let the native toggle event synchronize the controlled disclosure before testing its anchor.
          await outcomes.locator('..').evaluate((element) => {
            element.addEventListener('toggle', () => {
              if (!element.hasAttribute('open')) element.setAttribute('data-test-closed', '');
            });
          });
          await outcomes.focus();
          await page.keyboard.press('Enter');
          await expect(outcomes.locator('..')).toHaveAttribute('data-test-closed', '');
          await expect(caution).toBeHidden();
          const coverageLink = reportNav(page).getByRole('link', { name: 'Что проверено' });
          await expect(coverageLink).toHaveAttribute('href', '#scan-a1-coverage');
          await coverageLink.focus();
          await page.keyboard.press('Enter');
          await expect(page).toHaveURL(`${demoReportPath}#scan-a1-coverage`);
          await expect(caution).toBeVisible();
          await expect(coverage.getByText('Сканер недоступен', { exact: true })).toBeVisible();
          const technical = coverage.getByText('Технические данные · Secrets', { exact: true });
          const version = coverage.getByText('scanner демо-версия', { exact: true });
          await expect(version).toBeHidden();
          await technical.focus();
          await expectFocusRing(technical);
          await page.keyboard.press('Enter');
          await expect(version).toBeVisible();
          await expect(technical).toBeFocused();

          const progressDisclosure = page.getByText('Подробности · ход завершённой проверки', {
            exact: true,
          });
          const progress = page.getByRole('group', { name: 'Ход сканирования partial-demo', exact: true });
          await expect(progress).toBeHidden();
          await progressDisclosure.focus();
          await expectFocusRing(progressDisclosure);
          await page.keyboard.press('Enter');
          await expect(progress).toContainText('Итог скана: Частичный результат');
          await expect(progress).toContainText('Завершено с неполными результатами');
          await expect(progress).toContainText('Получены результаты: 3 из 3. Выполнено проверок: 1.');
          await expect(progress.getByRole('progressbar')).toHaveCount(0);
          await expect(progress).not.toContainText('100%');
          await expect(progressDisclosure).toBeFocused();

          const { dialog, trigger, close } = await openInfoDialog(page, 'Данные проверки');
          await expect(dialog.getByText('Этап: не предоставлен', { exact: true })).toBeVisible();
          await expect(
            dialog.getByText('Закреплённая цель: Ещё не подтверждено', { exact: true }),
          ).toBeVisible();
          await expect(dialog.getByText('Частичный результат', { exact: true })).toBeVisible();
          await page.keyboard.press('Shift+Tab');
          await expect(close).toBeFocused();
          await dismissInfoDialog(page, dialog, trigger);
          await expectFocusRing(trigger);
          await expect(page.getByText('Этап: не предоставлен', { exact: true })).toBeHidden();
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

    test('fail closed with accessible headings when the session service is unavailable or signed out', async ({
      baseURL,
      context,
      page,
    }) => {
      let signedOut = false;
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
      async function expectProtectedShell(title: string) {
        const heading = main.getByRole('heading', { name: title, level: 1, exact: true });
        await expect(main).toHaveCount(1);
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
        await expect(heading).toBeVisible();
        await expect(page).toHaveTitle(`${title} — OCI / VISION`);
        const skip = page.getByRole('link', { name: 'Перейти к содержимому' });
        await skip.focus();
        await expectFocusRing(skip);
        await page.keyboard.press('Enter');
        await expectFocusRing(heading);
        await expect(page.getByRole('link', { name: /^Открыть отчёт:/ })).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'Проверок пока нет' })).toHaveCount(0);
        await expect(page.getByRole('form', { name: 'Параметры скана' })).toHaveCount(0);
        await expect(reportNav(page)).toHaveCount(0);
        await expectNoOverflow(page, width);
      }

      for (const { path, title } of [
        { path: '/scans', title: 'Мои проверки' },
        { path: '/scans/new', title: 'Новая проверка' },
        { path: '/scans/00000000-0000-4000-8000-000000000038', title: 'Отчёт по образу' },
      ]) {
        const isHistory = path === '/scans';
        signedOut = false;
        if (!isHistory) await page.goto(path);
        await expect(main.getByRole('alert')).toHaveText(sessionUnavailable);
        await expectProtectedShell(title);
        await expect(main.getByRole('link', { name: 'Перейти ко входу' })).toHaveAttribute('href', '/login');
        const retry = main.getByRole('button', { name: 'Повторить проверку сессии' });
        await expect(retry).toBeEnabled();

        signedOut = true;
        await retry.focus();
        await expectFocusRing(retry);
        if (isHistory) {
          await page.keyboard.press('Enter');
        } else {
          await page.reload();
        }
        await expect(main.getByRole('status')).toHaveText('Вход не выполнен или сессия истекла.');
        await expectProtectedShell(title);
        const login = main.getByRole('link', { name: isHistory ? 'Войти' : 'войдите', exact: true });
        await expect(login).toHaveAttribute('href', '/login');
        if (isHistory) {
          await expect(main.getByRole('link', { name: 'Создать аккаунт' })).toHaveAttribute('href', '/register');
        } else {
          await expect(main.getByRole('link', { name: 'Демо без входа' })).toHaveAttribute('href', '/demo/scans');
        }
        await page.keyboard.press('Tab');
        await expectFocusRing(login);
        if (width >= 1280) {
          await login.hover();
          await expectContrast(login, 4.5);
        }
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL('/login');
        expect(await page.evaluate(() => window.history.state?.usr?.returnTo)).toBe(path);
      }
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
    const listLink = scanNav(page).getByRole('link', { name: 'Мои проверки' });
    await tabTo(page, listLink);
    await expectFocusRing(listLink);
    await expectContrast(listLink, 4.5);
    await expectContrast(listLink, 3, 'outlineColor');
    await expectContrast(page.getByRole('note').getByText(/Демо:/), 4.5);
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

test('unknown long route ID does not overflow or render a confirmed report at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(`/demo/scans/sha256:${'a'.repeat(128)}`);
  await expect(page.getByRole('alert')).toHaveText(/Его существование и доступность не подтверждены/);
  await expect(page.getByText('Образ не подтверждён', { exact: true })).toBeVisible();
  await expect(reportNav(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Данные проверки' })).toHaveCount(0);
  await expectNoOverflow(page, 320);
});

test('unknown long internal stage is replaced with readable status in the 320px history row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/demo/scans/new');
  await page.evaluate(async () => {
    const { demoScans } = await import('/src/shared/api/scans/fixtureScanTransport.ts');
    const running = demoScans.find((scan: { scanId: string }) => scan.scanId === 'running-demo');
    if (!running) throw new Error('Missing running demo');
    running.stage = 'unbroken-' + 's'.repeat(280);
  });
  await page.getByRole('link', { name: 'К списку', exact: true }).click();
  const row = page.getByRole('link', { name: /Открыть отчёт: .*running-demo/ });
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
  await page.goto('/demo/scans/new');
  await page.evaluate(async () => {
    const { demoScans, fixtureScanTransport } = await import('/src/shared/api/scans/fixtureScanTransport.ts');
    const status = demoScans[0].perCheck?.vuln;
    if (!status || demoScans[0].scanId !== 'partial-demo')
      throw new Error('Missing partial demo vulnerability outcome');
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
  await page.getByRole('link', { name: 'Посмотреть пример отчёта' }).click();
  await expect(page).toHaveURL(demoReportPath);
  const coverage = page.getByRole('complementary', { name: 'Границы отчёта' });
  await expect(coverage.getByText('База уязвимостей недоступна', { exact: true })).toBeVisible();
  await expect(coverage.getByText('Сканер недоступен', { exact: true })).toHaveCount(0);
  const overview = page.getByRole('region', { name: 'Есть находки для проверки' });
  await expect(
    overview.getByText('Уязвимости пакетов', { exact: true }).locator('..').getByRole('definition'),
  ).toHaveText('Не удалось проверить');
});
