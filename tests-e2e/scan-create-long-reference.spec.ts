import { expect, test, type Locator, type TestInfo } from '@playwright/test';

const repository = `synthetic${'n'.repeat(110)}/${'r'.repeat(120)}`;
const manualReference = `${repository}@sha256:${'a'.repeat(64)}`;
const invalidReference = `${manualReference.slice(0, -1)}z`;
const reference = `registry-1.docker.io/${manualReference}`;
const secretCheck = { imageReference: reference, checks: ['secret'] };
const policy = {
  pageSize: 12,
  maxPages: 5,
  maxCandidates: 60,
  maxActivePerProcess: 8,
  maxActivePerSubject: 2,
  maxRequestsPerSubject: 30,
  rateWindowMs: 60000,
  maxSessions: 1024,
  maxRateEntries: 1024,
  scope: 'process-local',
};

function responseGate() {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });

  return { pending, release };
}

async function checkGeometry(form: Locator, state: string, testInfo: TestInfo) {
  const geometry = await form.evaluate(async (root) => {
    await document.fonts.ready;
    const viewportWidth = document.documentElement.clientWidth;
    const documentWidth = document.documentElement.scrollWidth;
    const formBounds = root.getBoundingClientRect();
    const failures: string[] = [];
    const fits = (inner: { left: number; right: number }, outer: { left: number; right: number }) =>
      inner.left >= outer.left - 1 && inner.right <= outer.right + 1;
    const label = (element: Element) =>
      element.id || `${element.tagName}.${element.getAttribute('class') ?? ''}`;

    if (!fits(formBounds, { left: 0, right: viewportWidth })) {
      failures.push('form exceeds viewport');
    }

    for (let ancestor = root.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (['hidden', 'clip'].includes(getComputedStyle(ancestor).overflowX)) {
        failures.push(`ancestor masks overflow: ${label(ancestor)}`);
      }
    }
    // Ignore intentionally offscreen announcements and native input text scrolling,
    // but keep the input box, buttons, and all visible form sections in the check.
    for (const element of root.querySelectorAll<HTMLElement>('*')) {
      if (
        !(element instanceof HTMLElement) ||
        !element.getClientRects().length ||
        element.closest('.sr-only')
      ) {
        continue;
      }

      const section = element.closest('section, fieldset, aside');
      const bounds = element.getBoundingClientRect();
      const sectionBounds = section?.getBoundingClientRect() ?? formBounds;
      const left = Math.max(formBounds.left, sectionBounds.left);
      const right = Math.min(formBounds.right, sectionBounds.right);

      if (!fits(bounds, { left, right })) {
        const overrun = Math.round(Math.max(left - bounds.left, bounds.right - right));
        failures.push(`${label(element)} exceeds ${section ? label(section) : 'form'} by ${overrun}px`);
      }
    }

    const textLines: Record<string, number> = {};
    const wrappedText = {
      selected: root.querySelector('#scan-launch-selection .workbench-v2__reference'),
      invalidError: root.querySelector('#image-reference-error[role="alert"]'),
    };
    for (const [name, element] of Object.entries(wrappedText)) {
      if (!element) {
        continue;
      }

      const range = document.createRange();
      range.selectNodeContents(element);
      const rects = [...range.getClientRects()];
      textLines[name] = new Set(rects.map((rect) => rect.top)).size;
      for (
        let container: Element | null = element;
        container && root.contains(container);
        container = container.parentElement
      ) {
        const css = getComputedStyle(container);

        if (
          ['hidden', 'clip'].includes(css.overflowX) ||
          css.textOverflow === 'ellipsis' ||
          css.webkitLineClamp !== 'none'
        ) {
          failures.push(`${name} may be clipped by ${label(container)}`);
        }
      }

      if (rects.some((rect) => !fits(rect, element.getBoundingClientRect()) || !fits(rect, formBounds))) {
        failures.push(`${name} text exceeds its container/form`);
      }
    }
    const unzoomedViewportWidth = viewportWidth / document.documentElement.currentCSSZoom;

    return {
      viewportWidth,
      unzoomedViewportWidth,
      documentWidth,
      formWidth: formBounds.width,
      textLines,
      failures,
    };
  });
  await testInfo.attach(`${state}-geometry`, {
    body: JSON.stringify(geometry, null, 2),
    contentType: 'application/json',
  });
  expect.soft(geometry.failures, `${state}: ${JSON.stringify(geometry)}`).toEqual([]);
  expect
    .soft(geometry.documentWidth, `${state}: horizontal document overflow`)
    .toBeLessThanOrEqual(geometry.viewportWidth);

  if (state !== 'invalid') {
    expect.soft(geometry.textLines.selected, `${state}: selected reference wraps`).toBeGreaterThan(1);
  }

  if (state === 'invalid') {
    // The short error fits on one line on wider screens; the range checks still verify all its text.
    const minimumLines = geometry.unzoomedViewportWidth <= 375 ? 2 : 1;
    expect
      .soft(geometry.textLines.invalidError, `${state}: error fits or wraps for the available width`)
      .toBeGreaterThanOrEqual(minimumLines);
  }
}

for (const { width, zoom } of [
  { width: 320, zoom: 1 },
  { width: 375, zoom: 1 },
  { width: 768, zoom: 1 },
  { width: 1024, zoom: 1 },
  { width: 1280, zoom: 1 },
  { width: 1440, zoom: 1 },
  // CSS zoom enlarges layout and text, but doesn't change viewport media queries like browser zoom.
  { width: 1280, zoom: 2 },
]) {
  test(`manual long references at ${width}px, ${zoom * 100}% CSS zoom`, async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const reducedMotion = width === 320;
    await page.emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
    await page.clock.install();
    const initialValidation = responseGate();
    const checkValidation = responseGate();
    const refreshValidation = responseGate();
    const launchValidation = responseGate();
    const admission = responseGate();
    const eligibilityRequests: unknown[] = [];
    const launches: unknown[] = [];
    const unexpected: string[] = [];
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    // No browser request can reach a live backend; only same-origin Vite asset reads go through.
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();

      if (url.origin !== baseURL) {
        unexpected.push(`${method} off-origin`);

        return route.abort();
      }

      if (!/^\/api(?:\/|$)/.test(url.pathname) && ['GET', 'HEAD'].includes(method)) {
        return route.continue();
      }

      if (url.pathname === '/api/v1/auth/me' && method === 'GET') {
        return route.fulfill({
          json: { id: 'long-reference-browser-test', email: 'layout@example.invalid' },
        });
      }

      if (url.pathname === '/api/v1/browser/scans/images/eligibility' && method === 'POST') {
        const body = request.postDataJSON();
        eligibilityRequests.push(body);
        const gate = [initialValidation, checkValidation, null, refreshValidation, launchValidation][
          eligibilityRequests.length - 1
        ];

        if (gate) {
          await gate.pending;
        }

        const eligible = body.imageReference === reference;

        return route.fulfill({
          json: {
            imageReference: body.imageReference,
            eligible,
            eligibility: eligible ? 'public-hub-profile' : 'unsupported',
            allowedCheckSets: eligible ? [body.checks] : [],
            reason: eligible ? 'READY' : 'UNSUPPORTED_SCAN',
          },
        });
      }

      if (url.pathname === '/api/v1/browser/scans/images' && method === 'GET') {
        return route.fulfill({
          json: { items: [], loaded: 0, pages: 1, nextCursor: null, state: 'terminal', policy },
        });
      }

      if (url.pathname.startsWith('/api/v1/browser/runtime/') && method === 'GET') {
        return route.fulfill({ status: 503, json: { errorCode: 'RUNTIME_UNAVAILABLE' } });
      }

      if (url.pathname === '/api/v1/browser/scans' && method === 'POST') {
        launches.push(request.postDataJSON());
        await admission.pending;

        return route.fulfill({
          status: 429,
          headers: { 'retry-after': '60' },
          json: { errorCode: 'SCAN_CAPACITY', retryAfterSeconds: 60 },
        });
      }

      unexpected.push(`${method} ${url.pathname}`);

      return route.abort();
    });

    try {
      await page.goto('/scans/new');

      if (zoom !== 1) {
        await page.evaluate((value) => {
          document.documentElement.style.zoom = String(value);
        }, zoom);
      }

      const form = page.getByRole('form', { name: 'Параметры скана' });
      const confirmation = form.getByRole('region', { name: '3 Подтверждение' });
      const submit = confirmation.getByRole('button', {
        name: /^(Запустить проверку|Проверка доступности…)$/,
      });
      const image = form.getByRole('region', { name: '1 Образ' });
      const manualToggle = image.locator('summary').filter({ hasText: /^Указать адрес вручную$/ });
      const input = image.getByRole('textbox', { name: 'Адрес образа в Docker Hub' });
      const definition = (label: string) =>
        confirmation.getByText(label, { exact: true }).locator('..').getByRole('definition');
      const status = confirmation.locator('#scan-launch-help');
      const waitStatus = confirmation.getByRole('status', { name: 'Ожидание сервера' });
      const countdown = confirmation.locator('#scan-launch-wait');
      async function launchAnnouncements() {
        // Catalog feedback and the optional history lookup announce different actions.
        const statuses = form
          .getByRole('status')
          .and(form.locator(':not([aria-label="Состояние поиска Docker Hub"])'))
          .filter({ hasText: /\S/ });
        const lookup = form.getByRole('button', { name: 'Найти активный запуск', exact: true });

        if ((await lookup.count()) === 0) {
          return statuses;
        }

        const describedBy = await lookup.getAttribute('aria-describedby');
        expect(describedBy).toMatch(/^\S+$/);
        const lookupStatus = form.locator(`[id=${JSON.stringify(describedBy)}]`);
        await expect(form.getByRole('status').and(lookupStatus)).toHaveCount(1);

        return statuses.and(form.locator(`:not([id=${JSON.stringify(describedBy)}])`));
      }

      const spinner = submit.locator('.scan-create-page__spinner');
      const secret = form.getByRole('checkbox', { name: /^Возможные секреты/ });
      const sbom = form.getByRole('checkbox', { name: /^Состав образа/ });
      const expectSelection = async (checks: string) => {
        const selected = definition('Выбранный образ');
        await expect(selected).toBeVisible();
        await expect(selected).toHaveText(reference);
        await expect(image.getByText(`Выбранный адрес: ${reference}`, { exact: true })).toBeVisible();
        await expect(
          confirmation.getByText(reference, { exact: true }).filter({ visible: true }),
        ).toHaveCount(1);
        await expect(definition('Выбранные проверки')).toHaveText(checks);
        const summaryPrecedesLaunch = await selected.evaluate(
          (element, button) =>
            !!button &&
            !!(element.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING) &&
            element.getBoundingClientRect().bottom <= button.getBoundingClientRect().top,
          await submit.elementHandle(),
        );
        expect(summaryPrecedesLaunch).toBe(true);
      };
      const expectLaunchStatus = async (message: string) => {
        await expect(status).toBeVisible();
        await expect(status).toContainText(message);
        const announcements = await launchAnnouncements();
        await expect(announcements).toHaveCount(1);
        await expect(announcements).toContainText(message);
        await expect(submit).toHaveAttribute('aria-busy', 'true');
        await expect(confirmation.getByRole('alert')).toHaveCount(0);
        await expect(countdown).toHaveClass('sr-only');
        await expect(submit).toHaveAccessibleDescription(message);
      };
      const checking = 'Проверяем доступность…';

      await expect(form.getByRole('heading', { name: 'Перед запуском' })).toHaveCount(0);
      await expect(status).toBeEmpty();
      await expect(submit).toBeDisabled();
      await expect(confirmation.getByRole('checkbox')).toHaveCount(0);
      await expect(secret).toBeChecked();
      await expect(sbom).not.toBeChecked();
      await expect(spinner).toHaveCount(0);

      await test.step('reject malformed digest from the keyboard without contacting scan APIs', async () => {
        await manualToggle.focus();
        await page.keyboard.press('Space');
        await input.scrollIntoViewIfNeeded();
        await expect(manualToggle).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(input).toBeFocused();
        await page.keyboard.insertText(invalidReference);
        await page.keyboard.press('Enter');
        await expect(input).toBeFocused();
        await expect(input).toHaveValue(invalidReference);
        await expect(input).toHaveAttribute('aria-invalid', 'true');
        await expect(image.getByRole('alert')).toContainText('Укажите публичный образ Docker Hub');
        await expect(input).toHaveAccessibleDescription(/Укажите публичный образ Docker Hub/);
        await expect(submit).toBeDisabled();
        await checkGeometry(form, 'invalid', testInfo);
        expect(eligibilityRequests).toEqual([]);
        expect(launches).toEqual([]);
      });

      await test.step('normalize the valid digest and require fresh eligibility for each selection', async () => {
        await page.keyboard.press('End');
        await page.keyboard.press('Backspace');
        await page.keyboard.insertText('a');
        await page.keyboard.press('Enter');
        await expect(input).toHaveValue(reference);
        await expect(input).toHaveAttribute('aria-invalid', 'false');
        await expect(image.getByRole('alert')).toHaveCount(0);
        await expectSelection('Поиск секретов');
        await expect.poll(() => eligibilityRequests).toEqual([secretCheck]);
        await expectLaunchStatus(checking);
        await expect(spinner).toBeVisible();
        await expect(spinner).toHaveAttribute('aria-hidden', 'true');
        await expect(spinner).toHaveCSS('animation-name', reducedMotion ? 'none' : 'spin');
        await page.keyboard.press('Enter');
        await expect(input).toBeFocused();
        await expect(submit).toBeDisabled();
        await expect(spinner).toBeVisible();
        await checkGeometry(form, 'checking-selection', testInfo);
        expect(eligibilityRequests).toEqual([secretCheck]);
        expect(launches).toEqual([]);

        initialValidation.release();
        await expect(status).toBeEmpty();
        await expect(submit).toBeEnabled();
        await expect(input).toBeFocused();
        await expect(spinner).toHaveCount(0);
        await sbom.check();
        await expectSelection('Поиск секретов, Состав пакетов (SBOM)');
        await expect(submit).toBeDisabled();
        await expect
          .poll(() => eligibilityRequests)
          .toEqual([secretCheck, { ...secretCheck, checks: ['secret', 'sbom'] }]);
        await expect(spinner).toBeVisible();
        await expect(sbom).toBeFocused();
        await expect(submit).toBeDisabled();
        await expectLaunchStatus(checking);
        checkValidation.release();
        await expect(status).toBeEmpty();
        await expect(submit).toBeEnabled();
        await expect(spinner).toHaveCount(0);
        await sbom.uncheck();
        await expect
          .poll(() => eligibilityRequests)
          .toEqual([secretCheck, { ...secretCheck, checks: ['secret', 'sbom'] }, secretCheck]);
        await expect(confirmation.getByRole('checkbox')).toHaveCount(0);
        await expect(submit).toBeEnabled();
        await expect(status).toBeEmpty();
        await expect(spinner).toHaveCount(0);
        await page.clock.runFor(300);
        expect(eligibilityRequests).toHaveLength(3);
        expect(launches).toEqual([]);

        const search = image.getByRole('combobox', { name: 'Репозиторий Docker Hub' });
        await search.fill('no-matching-image');
        await expect(image.getByRole('status', { name: 'Состояние поиска Docker Hub' })).toContainText(
          'Репозитории не найдены',
        );
        await expectSelection('Поиск секретов');
        await expect(submit).toBeEnabled();
        await search.clear();
        await checkGeometry(form, 'valid', testInfo);
        const screenshot = testInfo.outputPath('form.png');
        await form.screenshot({ path: screenshot });
        await testInfo.attach('valid-form', { path: screenshot, contentType: 'image/png' });
      });

      await test.step('open the read-only limits sheet and return keyboard focus', async () => {
        const limits = confirmation.getByRole('button', { name: 'Ограничения проверки' });
        await limits.press('Enter');
        const sheet = page.getByRole('dialog', { name: 'Ограничения проверки' });
        await expect(sheet).toBeVisible();
        await expect(sheet).toHaveAttribute('data-presentation', 'sheet');
        await expect(sheet.locator('a[href="/agreement#scans"]')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(sheet).toHaveCount(0);
        await expect(limits).toBeFocused();
        await expect(submit).toBeEnabled();
        expect(eligibilityRequests).toHaveLength(3);
        expect(launches).toEqual([]);
      });

      await test.step('refresh eligibility on focus without launching, moving focus or changing selection', async () => {
        await sbom.focus();
        await page.clock.fastForward(5_001);
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await expect.poll(() => eligibilityRequests).toHaveLength(4);
        await expectLaunchStatus(checking);
        await expect(spinner).toBeVisible();
        await expect(submit).toBeDisabled();
        await expect(sbom).toBeFocused();
        await expect(sbom).not.toBeChecked();
        refreshValidation.release();
        await expect(submit).toBeEnabled();
        await expect(sbom).toBeFocused();
        await expect(spinner).toHaveCount(0);
        expect(eligibilityRequests).toHaveLength(4);
        expect(launches).toEqual([]);
      });

      await test.step('recheck the expired preview before a single mocked launch and wait for a manual retry', async () => {
        await page.clock.fastForward(30_001);
        expect(eligibilityRequests).toHaveLength(4);
        expect(launches).toEqual([]);
        await submit.focus();
        await expect(submit).toBeFocused();
        await page.keyboard.press('Enter');
        await page.keyboard.press('Enter');
        const expectedValidation = [
          secretCheck,
          { ...secretCheck, checks: ['secret', 'sbom'] },
          secretCheck,
          secretCheck,
          secretCheck,
        ];
        await expect.poll(() => eligibilityRequests).toEqual(expectedValidation);
        await expectLaunchStatus(checking);
        await expect(spinner).toBeVisible();
        await expect(form).not.toHaveAttribute('aria-busy', 'true');
        await expect(submit).toBeDisabled();
        await expect(submit).toBeFocused();
        expect(launches).toEqual([]);

        launchValidation.release();
        const expectedLaunch = [
          {
            ...secretCheck,
            scope: 'image',
            idempotencyKey: expect.stringMatching(/^[\da-f-]{36}$/),
          },
        ];
        await expect.poll(() => launches).toEqual(expectedLaunch);
        await expectLaunchStatus('Ждём подтверждения запуска…');
        await expect(spinner).toBeVisible();
        await expect(submit).toBeDisabled();
        await expect(submit).toBeFocused();
        await page.keyboard.press('Enter');
        admission.release();
        const refusal = 'Скан не создан. Достигнут лимит запуска сканов.';
        await expect(waitStatus).toHaveText(refusal);
        await expect(await launchAnnouncements()).toHaveCount(1);
        await expect(status).toBeEmpty();
        await expect(countdown).toBeVisible();
        await expect(countdown).toHaveText(
          /^Скан не создан\. Достигнут лимит запуска сканов\. Повтор через \d+ с\.$/,
        );
        await expect(form.getByText(refusal, { exact: true })).toHaveCount(1);
        await expect(confirmation.getByRole('alert')).toHaveCount(0);
        await expect(submit).toHaveAttribute(
          'aria-describedby',
          'scan-launch-wait-reason scan-launch-wait-countdown',
        );
        await expect(submit).toHaveAccessibleDescription(/Достигнут лимит запуска сканов.*Повтор через/);
        const announcedWait = (await waitStatus.textContent())!;
        const initialCountdown = (await countdown.textContent())!;
        await page.clock.runFor(1_100);
        await expect(countdown).not.toHaveText(initialCountdown);
        await expect(waitStatus).toHaveText(announcedWait);
        await expect(spinner).toHaveCount(0);
        await expect(submit).toBeDisabled();
        await expect(submit).toBeFocused();
        await page.keyboard.press('Enter');
        expect(launches).toEqual(expectedLaunch);
        expect(eligibilityRequests).toEqual(expectedValidation);
        await page.clock.fastForward(61_000);
        await expect(waitStatus).toHaveText(`${refusal} Можно повторить вручную.`);
        await expect(await launchAnnouncements()).toHaveCount(1);
        await expect(countdown).toHaveText(`${refusal} Можно повторить вручную.`);
        await expect(submit).toHaveAttribute('aria-describedby', 'scan-launch-wait-reason');
        await expect(submit).toHaveAccessibleDescription(`${refusal} Можно повторить вручную.`);
        await expect(submit).toBeEnabled();
        await expect(submit).toBeFocused();
        await expect(page).toHaveURL('/scans/new');
        expect(launches).toEqual(expectedLaunch);
        expect(eligibilityRequests).toEqual(expectedValidation);
      });
    } finally {
      initialValidation.release();
      checkValidation.release();
      refreshValidation.release();
      launchValidation.release();
      admission.release();
    }
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}

async function expectCatalogTextInset(field: Locator, state: string, placeholder: boolean) {
  await expect(field).toHaveValue(placeholder ? '' : /.+/);
  const geometry = await field.evaluate((input: HTMLInputElement) => {
    const wrapper = input.parentElement!;
    const search = wrapper.querySelector('.lucide-search')!.getBoundingClientRect();
    const chevron = wrapper.querySelector('.scan-image-discovery__chevron')!.getBoundingClientRect();
    const bounds = input.getBoundingClientRect();
    const style = getComputedStyle(input);
    const zoom = input.currentCSSZoom;
    const left = bounds.left + (parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)) * zoom;
    const right = bounds.right - (parseFloat(style.borderRightWidth) + parseFloat(style.paddingRight)) * zoom;

    return {
      leftGap: left - search.right,
      rightGap: chevron.left - right,
      placeholder: input.matches(':placeholder-shown'),
    };
  });
  expect(geometry.placeholder, state).toBe(placeholder);
  expect.soft(geometry.leftGap, `${state}: text clears the magnifier`).toBeGreaterThan(0);
  expect.soft(geometry.rightGap, `${state}: text clears the chevron`).toBeGreaterThan(0);
}

for (const { motion, width, zoom } of [
  { motion: 'no-preference', width: 375, zoom: 1 },
  { motion: 'reduce', width: 375, zoom: 1 },
  { motion: 'reduce', width: 1280, zoom: 1 },
  { motion: 'reduce', width: 1280, zoom: 2 },
] as const) {
  test(`catalog combobox inset, keyboard and explicit step scrolling (${width}px, ${zoom * 100}% CSS zoom, ${motion})`, async ({
    page,
    context,
    baseURL,
  }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.setViewportSize({ width, height: 700 });
    await page.addInitScript(() => {
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (options) {
        if (typeof options === 'object' && (this.id === 'image-search' || this.id === 'confirmation-title')) {
          document.documentElement.dataset.stepScroll = `${this.id}:${options.behavior}`;
        }

        original.call(this, options);
      };
    });
    await page.clock.install();
    const catalog: { query: string | null; repository: string | null; cursor: string | null }[] = [];
    const preflights: unknown[] = [];
    const unexpected: string[] = [];
    const typedTagResponse = responseGate();
    const reference = 'registry-1.docker.io/acme/helper:ReleaseCandidate';
    const item = (name: string, kind: 'repository' | 'tag') => ({
      label: name,
      reference: `registry-1.docker.io/${name}`,
      kind,
      tagConfirmed: kind === 'tag',
      scannable: false,
      eligibility: 'public-hub-profile',
      reason: 'Requires preflight',
      checks: { secret: false, sbom: false, vuln: 'unsupported' },
    });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();

      if (url.origin !== baseURL) {
        unexpected.push(`${method} off-origin`);

        return route.abort();
      }

      if (!/^\/api(?:\/|$)/.test(url.pathname) && ['GET', 'HEAD'].includes(method)) {
        return route.continue();
      }

      if (url.pathname === '/api/v1/auth/me' && method === 'GET') {
        return route.fulfill({ json: { id: 'catalog-combobox-test', email: 'catalog@example.invalid' } });
      }

      if (url.pathname.startsWith('/api/v1/browser/runtime/') && method === 'GET') {
        return route.fulfill({ status: 503, json: { errorCode: 'RUNTIME_UNAVAILABLE' } });
      }

      if (url.pathname === '/api/v1/browser/scans/images' && method === 'GET') {
        const entry = {
          query: url.searchParams.get('q'),
          repository: url.searchParams.get('repository'),
          cursor: url.searchParams.get('cursor'),
        };
        catalog.push(entry);

        if (entry.repository === 'acme/helper' && entry.query === 'ReleaseCandidate') {
          await typedTagResponse.pending;
        }

        const items =
          entry.repository === null
            ? [
                item('acme/toolbox:latest', 'repository'),
                ...Array.from({ length: 10 }, (_, index) =>
                  item(`acme/fixture-${index}:latest`, 'repository'),
                ),
                item('acme/helper:latest', 'repository'),
              ]
            : [item('acme/helper:1.24', 'tag'), item('acme/helper:ReleaseCandidate', 'tag')];

        return route.fulfill({
          json: { items, loaded: items.length, pages: 1, nextCursor: null, state: 'terminal', policy },
        });
      }

      if (url.pathname === '/api/v1/browser/scans/images/eligibility' && method === 'POST') {
        const body = request.postDataJSON();
        preflights.push(body);

        return route.fulfill({
          json: {
            imageReference: body.imageReference,
            eligible: false,
            eligibility: 'unsupported',
            allowedCheckSets: [],
            reason: 'UNSUPPORTED_SCAN',
          },
        });
      }

      unexpected.push(`${method} ${url.pathname}`);

      return route.abort();
    });

    await page.goto('/scans/new');

    if (zoom !== 1) {
      await page.evaluate((value) => {
        document.documentElement.style.zoom = String(value);
      }, zoom);
    }

    const form = page.getByRole('form', { name: 'Параметры скана' });
    const repos = form.getByRole('combobox', { name: 'Репозиторий Docker Hub' });
    const tags = form.getByRole('combobox', { name: 'Версия образа (тег)' });
    const list = form.getByRole('listbox');
    const activeOption = async (field: Locator, option: Locator) => {
      const id = await option.getAttribute('id');
      expect(id).toBeTruthy();
      await expect(field).toHaveAttribute('aria-activedescendant', id!);
      await expect(option).toHaveAttribute('data-highlighted', 'true');
      await expect(field).toBeFocused();
    };

    await expect(repos).toHaveAttribute('placeholder', 'nginx или nginx:alpine');
    await expectCatalogTextInset(repos, 'repository placeholder', true);
    const manualToggle = form.locator('summary').filter({ hasText: /^Указать адрес вручную$/ });
    const manualField = form.getByRole('textbox', { name: 'Адрес образа в Docker Hub' });
    await manualToggle.click();
    await expect(manualField).toBeVisible();
    await expect(manualField).toHaveCSS('padding-inline-start', '14px');
    await expect(manualField).toHaveCSS('padding-inline-end', '14px');
    await manualToggle.click();
    await expect(manualField).toBeHidden();

    await repos.focus();
    await repos.press('Enter');
    await expect(repos).toHaveAttribute('aria-expanded', 'false');
    await repos.fill('catalog');
    await expectCatalogTextInset(repos, 'typed repository query', false);
    await expect(list.getByRole('option')).toHaveCount(12);
    await expect(repos).toHaveAttribute('aria-controls', 'image-search-options');
    await repos.press('ArrowDown');
    await activeOption(repos, list.getByRole('option', { name: /^acme\/toolbox/ }));
    await repos.press('Escape');
    await expect(repos).toBeFocused();
    await expect(repos).toHaveValue('catalog');
    await expect(repos).not.toHaveAttribute('aria-activedescendant');
    await expect(list).toHaveCount(0);
    await repos.scrollIntoViewIfNeeded();
    const chevron = await repos.locator('..').locator('.scan-image-discovery__chevron').boundingBox();
    expect(chevron).not.toBeNull();
    await page.mouse.click(chevron!.x + chevron!.width / 2, chevron!.y + chevron!.height / 2);
    await expect(repos).toBeFocused();
    await expect(list.getByRole('option')).toHaveCount(12);
    await repos.press('Tab');
    const clearSearch = form.getByRole('button', { name: 'Очистить поиск' });
    await expect(clearSearch).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(form.getByText('Тестовые образы', { exact: true })).toBeFocused();
    await expect(list).toHaveCount(0);
    await page.keyboard.press('Shift+Tab');
    await expect(clearSearch).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(repos).toBeFocused();
    await expect(list.getByRole('option')).toHaveCount(12);
    await page.clock.fastForward(500);
    expect(catalog).toEqual([{ query: 'catalog', repository: null, cursor: null }]);
    expect(preflights).toEqual([]);

    await repos.press('ArrowUp');
    await activeOption(repos, list.getByRole('option', { name: /^acme\/helper/ }));
    expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await repos.press('Enter');
    await expect(tags).toBeFocused();
    await expectCatalogTextInset(tags, 'tag placeholder', true);
    await expect(page.locator('html')).toHaveAttribute(
      'data-step-scroll',
      `image-search:${motion === 'reduce' ? 'instant' : 'smooth'}`,
    );
    await expect(list.getByRole('option')).toHaveCount(2);
    await expect(list.getByRole('option', { name: /^latest/ })).toHaveCount(0);
    expect(preflights).toEqual([]);
    await tags.press('ArrowDown');
    await activeOption(tags, list.getByRole('option', { name: /^1\.24/ }));
    await tags.press('ArrowDown');
    await activeOption(tags, list.getByRole('option', { name: /^ReleaseCandidate/ }));
    const imeEnterAllowed = await tags.evaluate((element) =>
      element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }),
      ),
    );
    expect(imeEnterAllowed).toBe(true);
    await expect(list.getByRole('option', { selected: true })).toHaveCount(0);
    expect(preflights).toEqual([]);
    await tags.press('Enter');
    await expect(tags).toBeFocused();
    await expect(tags).toHaveValue('ReleaseCandidate');
    await expect(list).toHaveCount(0);
    await expect.poll(() => preflights).toEqual([{ imageReference: reference, checks: ['secret'] }]);
    await tags.click();
    const selectedTag = list.getByRole('option', { selected: true });
    await expect(selectedTag).toHaveText(/ReleaseCandidate/);
    await selectedTag.click();
    await expect(tags).toBeFocused();
    await expect(tags).toHaveValue('ReleaseCandidate');
    await expect(list).toHaveCount(0);
    await tags.press('Enter');
    await tags.fill('Bad/Tag');
    await expectCatalogTextInset(tags, 'typed tag query', false);
    await expect(tags).toHaveAttribute('aria-invalid', 'true');
    await expect(list).toHaveCount(0);
    await page.clock.fastForward(500);
    expect(catalog).toEqual([
      { query: 'catalog', repository: null, cursor: null },
      { query: '', repository: 'acme/helper', cursor: null },
    ]);
    expect(preflights).toEqual([{ imageReference: reference, checks: ['secret'] }]);

    const next = form.getByRole('button', { name: 'К подтверждению' });
    await next.focus();
    await next.press('Enter');
    const confirmation = form.getByRole('heading', { name: '3 Подтверждение' });
    await expect(confirmation).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute(
      'data-step-scroll',
      `confirmation-title:${motion === 'reduce' ? 'instant' : 'smooth'}`,
    );
    await page.keyboard.press('Tab');
    const launch = form.getByRole('button', { name: 'Запустить проверку' });
    await expect(launch).toBeDisabled();
    await expect(form.getByRole('button', { name: 'Ограничения проверки' })).toBeFocused();
    const back = form.getByRole('button', { name: 'Назад к репозиториям' });
    await back.press('Enter');
    await expect(repos).toBeFocused();
    await expect(repos).toHaveValue('catalog');
    await expect(page.locator('html')).toHaveAttribute(
      'data-step-scroll',
      `image-search:${motion === 'reduce' ? 'instant' : 'smooth'}`,
    );
    await expect(list.getByRole('option')).toHaveCount(12);
    expect(catalog).toHaveLength(2);
    await activeOption(repos, list.getByRole('option', { name: /^acme\/helper/ }));

    await test.step('highlight the matching tag without duplicating the address action or launching a scan', async () => {
      await repos.press('Enter');
      await expect(tags).toBeFocused();
      await tags.fill('ReleaseCandidate');
      await expect
        .poll(() => catalog.at(-1))
        .toEqual({ query: 'ReleaseCandidate', repository: 'acme/helper', cursor: null });
      const manualAction = form.getByRole('button', { name: 'Использовать введённый адрес' });
      await expect(manualAction).toHaveCount(0);
      typedTagResponse.release();
      const exact = list.getByRole('option').first();
      await expect(exact).toHaveAccessibleName('ReleaseCandidate');
      await expect(exact).toHaveAttribute('data-exact', 'true');
      await expect(exact.locator('.sid__option-badge')).toHaveCount(0);
      await expect(manualAction).toHaveCount(0);
      await exact.click();
      await expect(form.getByText(`Выбранный адрес: ${reference}`, { exact: true })).toBeVisible();
      await expect(tags).toBeFocused();
      await expect(list).toHaveCount(0);
      await expect(form.getByRole('button', { name: 'Измените образ или набор проверок' })).toBeDisabled();
    });
    expect(unexpected).toEqual([]);
  });
}
