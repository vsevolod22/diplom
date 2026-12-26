import { randomBytes } from 'node:crypto';
import { expect, test as base, type Locator, type Page, type Route } from '@playwright/test';
import { z } from 'zod';

const authPath = '/api/v1/auth';
const me = `GET ${authPath}/me`;
const readiness = `GET ${authPath}/password-reset/status`;
const chatConsentPath = `${authPath}/chat-consent`;
const readChatConsent = `GET ${chatConsentPath}`;
const putChatConsent = `PUT ${chatConsentPath}`;
const scans = 'GET /api/v1/browser/scans';
const widths = [320, 375, 768, 1024, 1280, 1440];
const owner = { id: 'browser-auth-fixture', email: 'browser-auth@example.invalid' };
const credentials = { email: owner.email, password: 'я'.repeat(6) }; // 12 UTF-8 bytes
const newPassword = ' synthetic-new-password ';
const resetToken = 'expired-fixture_'.padEnd(43, 'x');
const validToken = 'valid-fixture_'.padEnd(43, 'y');
const privateScan = {
  scanId: '11111111-2222-4333-8444-555555555555',
  state: 'completed',
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
  targetLabel: `docker.io/synthetic/image:${'long-synthetic-tag-'.repeat(5)}latest`,
};

const json = (route: Route, status: number, body: object) => route.fulfill({ status, json: body });
const ready = (route: Route) => json(route, 200, { available: true, delivery: 'configured' });
const unconfigured = (route: Route) =>
  json(route, 200, {
    available: false,
    reason: 'DELIVERY_NOT_CONFIGURED',
    action: 'CONTACT_OPERATOR',
  });
const chatConsentSchema = z.strictObject({
  subject: z.string(),
  policyVersion: z
    .string()
    .length(64)
    .regex(/^[0-9a-f]+$/)
    .nullable(),
  revision: z
    .string()
    .length(32)
    .regex(/^[0-9a-f]+$/)
    .nullable(),
});
type ChatConsent = z.infer<typeof chatConsentSchema>;
const savedChatConsent: ChatConsent = {
  subject: owner.id,
  policyVersion: 'a'.repeat(64),
  revision: '1'.repeat(32),
};

const chatConsentJson = (route: Route, status: number, body: object) =>
  route.fulfill({ status, json: body, headers: { 'cache-control': 'no-store' } });

type Exchange = { key: string; query: string; body: unknown };
type Reply = (route: Route, exchange: Exchange) => Promise<void>;
type SyntheticApi = {
  replies: Map<string, Reply>;
  requests: Exchange[];
  writes: () => Exchange[];
  signedIn: boolean;
  chatConsent: ChatConsent;
};

function allowChatConsentWrites(api: SyntheticApi) {
  api.replies.set(putChatConsent, (route, { query, body }) => {
    const request = route.request();
    const url = new URL(request.url());

    if (query) {
      return chatConsentJson(route, 400, { errorCode: 'INVALID_INPUT' });
    }

    if (request.headers().origin !== url.origin) {
      return chatConsentJson(route, 403, { errorCode: 'INVALID_ORIGIN' });
    }

    if (request.headers()['content-type'] !== 'application/json') {
      return chatConsentJson(route, 415, { errorCode: 'INVALID_CONTENT_TYPE' });
    }

    if (!api.signedIn) {
      return chatConsentJson(route, 401, { errorCode: 'UNAUTHORIZED' });
    }

    const input = chatConsentSchema.safeParse(body);

    if (!input.success) {
      return chatConsentJson(route, 400, { errorCode: 'INVALID_INPUT' });
    }

    if (input.data.subject !== owner.id) {
      return chatConsentJson(route, 403, { errorCode: 'SUBJECT_MISMATCH' });
    }

    if (input.data.revision !== api.chatConsent.revision) {
      return chatConsentJson(route, 409, { errorCode: 'CHAT_CONSENT_CHANGED' });
    }

    api.chatConsent = { ...input.data, revision: randomBytes(16).toString('hex') };

    return chatConsentJson(route, 200, api.chatConsent);
  });
}

const test = base.extend<{ api: SyntheticApi }>({
  api: async ({ baseURL, context, page }, run) => {
    const origin = new URL(baseURL ?? '');

    if (
      origin.protocol !== 'http:' ||
      origin.hostname !== '127.0.0.1' ||
      !origin.port ||
      ['8080', '8081'].includes(origin.port)
    ) {
      throw new Error('Synthetic auth tests require an isolated loopback frontend, never live :8080/:8081');
    }

    const requests: Exchange[] = [];
    const unexpected: string[] = [];
    const pageErrors: string[] = [];
    const api: SyntheticApi = {
      requests,
      replies: new Map(),
      signedIn: false,
      chatConsent: { subject: owner.id, policyVersion: null, revision: null },
      writes: () => requests.filter(({ key }) => !key.startsWith('GET ')),
    };
    api.replies.set(me, (route) => (api.signedIn ? json(route, 200, owner) : route.fulfill({ status: 401 })));
    api.replies.set(readiness, ready);
    api.replies.set(`GET ${authPath}/report-preferences`, (route) =>
      json(route, 200, {
        subject: owner.id,
        language: 'original',
        autoSummary: false,
        revision: null,
      }),
    );
    api.replies.set(readChatConsent, (route, { query }) => {
      if (query || route.request().postData() !== null) {
        return chatConsentJson(route, 400, { errorCode: 'INVALID_INPUT' });
      }

      if (!api.signedIn) {
        return chatConsentJson(route, 401, { errorCode: 'UNAUTHORIZED' });
      }

      return chatConsentJson(route, 200, api.chatConsent);
    });
    api.replies.set(`GET ${authPath}/ai-usage`, (route) => route.fulfill({ status: 503 }));
    api.replies.set(scans, (route) => json(route, 200, { scans: [], nextCursor: null }));
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const key = `${method} ${url.pathname}`;

      if (
        url.origin === origin.origin &&
        !url.pathname.startsWith('/api/') &&
        method === 'GET' &&
        !request.url().includes(resetToken) &&
        !request.url().includes(validToken)
      ) {
        return route.continue();
      }

      const reply = api.replies.get(key);

      if (
        url.origin !== origin.origin ||
        !reply ||
        url.hash ||
        request.url().includes(resetToken) ||
        request.url().includes(validToken)
      ) {
        unexpected.push(url.origin === origin.origin ? key : `${method} off-origin`);

        return route.abort();
      }

      let body: unknown;
      try {
        body = request.postDataJSON();
      } catch {
        if (key !== putChatConsent && key !== readChatConsent) {
          unexpected.push(key);

          return route.abort();
        }

        body = request.postData();
      }
      const exchange = { key, query: url.search, body };
      requests.push(exchange);

      return reply(route, exchange);
    });
    await run(api);
    expect(unexpected, 'unexpected requests blocked before they reached a server').toEqual([]);
    expect(pageErrors, 'uncaught browser errors').toEqual([]);
  },
});

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string, level = 1) =>
  main(page).getByRole('heading', { name, level, exact: true });
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });
const link = (scope: Page | Locator, name: string) => scope.getByRole('link', { name, exact: true });
const errorToast = (page: Page, message: string) =>
  page.locator('[data-sonner-toast][data-type="error"]').getByText(message, { exact: true });
const recheckOnFocus = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
const field = (scope: Page | Locator, name: string) => scope.getByLabel(name, { exact: true });
const email = (page: Page) => field(main(page), 'Email');
const password = (page: Page) => field(main(page), 'Пароль');
const resetSubmit = (page: Page) => button(main(page), 'Сохранить новый пароль');
const recoverySubmit = (page: Page) => button(main(page), 'Запросить восстановление');
const changeDisclosure = (page: Page) =>
  main(page).locator('summary').getByText('Сменить пароль', { exact: true }).locator('..');
const reportDisclosure = (page: Page) => main(page).locator('#account-report-preferences');
const post = (action: string) => `POST ${authPath}/${action}`;
const submitted = (action: string, body: unknown): Exchange => ({ key: post(action), query: '', body });

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let attempt = 0; attempt < 24; attempt++) {
    if (await target.evaluate((el) => el === document.activeElement)) {
      return;
    }

    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

async function fits(page: Page, targets: Locator[]) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    .toBeLessThanOrEqual(0);
  for (const target of targets) {
    await expect(target).toBeVisible();
    const box = await target.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-0.5);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 0.5);
  }
}

async function fillCredentials(page: Page, secret = credentials.password) {
  await email(page).fill(owner.email.toUpperCase());
  await password(page).fill(secret);
}

const agreementCheckbox = (page: Page) =>
  main(page).getByRole('checkbox', { name: 'Принимаю пользовательское соглашение', exact: true });

function holdReply(reply: Reply) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  return {
    release,
    reply: async (route: Route, exchange: Exchange) => {
      await gate;
      await reply(route, exchange);
    },
  };
}

test('optional registration outage and clearly labelled guest demo at 320px, without scan traffic', async ({
  page,
  api,
}) => {
  api.replies.set(post('register'), (route) => json(route, 503, {}));
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/register');
  await expect(heading(page, 'Создать аккаунт')).toBeVisible();
  const demo = link(main(page), 'Посмотреть пример без входа');
  await expect(demo).toHaveAttribute('href', '/demo/scans');
  await fillCredentials(page);
  await agreementCheckbox(page).check();
  await button(main(page), 'Создать аккаунт').click();
  const failure = errorToast(page, 'Не удалось создать аккаунт. Попробуйте позже.');
  await expect(failure).toBeVisible();
  await expect(failure).toBeInViewport();
  await expect(main(page).getByRole('alert')).toHaveCount(0);
  await fits(page, [demo]);
  await demo.click();
  await expect(page).toHaveURL('/demo/scans');
  await expect(main(page).getByRole('note')).toHaveText('Демо');
  await expect(
    main(page)
      .getByRole('link', { name: /^Открыть отчёт:/ })
      .first(),
  ).toBeVisible();
  await fits(page, [heading(page, 'Примеры проверок')]);
  expect(api.writes()).toEqual([submitted('register', credentials)]);
  expect(api.requests.filter(({ key }) => /\/api\/v1\/(?:browser\/)?scans/.test(key))).toEqual([]);
});

test('email blur keeps the first click on recovery and the agreement row at 320px', async ({ page, api }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/login');
  await email(page).fill('draft@');
  const forgot = link(main(page), 'Забыли пароль?');
  await forgot.scrollIntoViewIfNeeded();
  const target = await forgot.boundingBox();

  if (!target) {
    throw new Error('Recovery link is missing');
  }

  await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
  await expect(field(main(page), 'Email аккаунта')).toHaveValue('draft@');
  await page.goBack();
  await expect(email(page)).toHaveValue('draft@');
  // Back can restore the bottom offset before the wheel event even arrives.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  const wheel = await page.evaluateHandle(() => {
    const state = { finished: false };
    const onScrollEnd = () => {
      if (window.scrollY > 0) {
        state.finished = true;
        document.removeEventListener('scrollend', onScrollEnd);
      }
    };
    document.addEventListener('scrollend', onScrollEnd);

    return state;
  });
  await page.mouse.wheel(0, 2400);
  await expect.poll(() => wheel.evaluate((state) => state.finished)).toBe(true);
  await wheel.dispose();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.scrollY > 0 && window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1,
      ),
    )
    .toBe(true);
  await link(main(page), 'Зарегистрироваться').click();
  await expect(heading(page, 'Создать аккаунт')).toBeInViewport({ ratio: 1 });
  await expect(email(page)).toBeInViewport({ ratio: 1 });
  await email(page).fill('draft@');
  const checkbox = agreementCheckbox(page);
  await checkbox.scrollIntoViewIfNeeded();
  const box = await checkbox.boundingBox();

  if (!box) {
    throw new Error('Agreement checkbox is missing');
  }

  await page.mouse.click(box.x + box.width / 2, box.y + box.height + 5);
  await expect(checkbox).toBeChecked();
  await expect(email(page)).toHaveAttribute('aria-invalid', 'true');
  await checkbox.press('Tab');
  await expect(link(main(page), 'пользовательское соглашение')).toBeFocused();
  expect(api.writes()).toEqual([]);
});

test('registration requires the agreement and opens it as a normal linked page', async ({ page, api }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/register');
  await expect(password(page)).toHaveAccessibleDescription(/Рекомендации для надёжности/);
  await expect(password(page)).not.toHaveAccessibleDescription(/Введено символов/);
  await expect(button(main(page), 'Создать аккаунт')).toBeEnabled();
  await fillCredentials(page);
  const guide = main(page).locator('#auth-password-guide');
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('От 16 символов');
  await expect(guide.getByRole('status')).toHaveText('Слабый пароль');
  await expect(password(page)).toHaveAttribute('type', 'password');
  await button(main(page), 'Показать пароль').click();
  await expect(password(page)).toHaveAttribute('type', 'text');
  await expect(button(main(page), 'Скрыть пароль')).toHaveAttribute('aria-pressed', 'true');
  await button(main(page), 'Скрыть пароль').click();
  await expect(password(page)).toHaveAttribute('type', 'password');
  await fits(page, [guide]);
  await button(main(page), 'Создать аккаунт').click();
  const alert = main(page).getByRole('alert');
  await expect(alert).toHaveText('Примите пользовательское соглашение, чтобы создать аккаунт.');
  await expect(agreementCheckbox(page)).toBeFocused();
  await expect(agreementCheckbox(page)).not.toBeChecked();
  expect(api.writes()).toEqual([]);
  await fits(page, [alert, agreementCheckbox(page)]);
  await link(main(page), 'пользовательское соглашение').click();
  await expect(page).toHaveURL('/agreement');
  await expect(page.getByRole('heading', { name: 'Пользовательское соглашение', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Принять и продолжить' })).toHaveCount(0);
  await fits(page, [page.getByRole('heading', { name: 'Пользовательское соглашение', level: 1 })]);
  await page.getByRole('link', { name: 'Вернуться' }).click();
  await expect(page).toHaveURL('/register');
  await expect(heading(page, 'Создать аккаунт')).toBeVisible();
  await expect(email(page)).toHaveValue(owner.email.toUpperCase());
  await expect(password(page)).toHaveValue('');
  await expect(main(page)).not.toContainText(/при перезагрузке|после перезагрузки/i);
  expect(api.writes()).toEqual([]);
});

for (const width of widths) {
  test.describe(`synthetic responsive ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const entry of [
      {
        path: '/login',
        action: 'login',
        name: 'Вход',
        title: 'Вход',
        submit: 'Войти',
        autocomplete: 'current-password',
      },
      {
        path: '/register',
        action: 'register',
        name: 'Создать аккаунт',
        title: 'Регистрация',
        submit: 'Создать аккаунт',
        autocomplete: 'new-password',
      },
    ]) {
      test(`${entry.path} keyboard order and visible validation`, async ({ page, api }) => {
        await page.goto(entry.path);
        const title = heading(page, entry.name);
        await expect(page).toHaveTitle(`${entry.title} — OCI / VISION`);
        await expect(title).toBeVisible();
        await page.keyboard.press('Tab');
        await expect(link(page, 'Перейти к содержимому')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(title).toBeFocused();
        await tabTo(page, email(page));
        await page.keyboard.press('Tab');
        await expect(password(page)).toBeFocused();
        await expect(password(page)).toHaveAttribute('autocomplete', entry.autocomplete);
        await page.keyboard.press('Tab');
        const reveal = button(main(page), 'Показать пароль');
        await expect(reveal).toBeFocused();
        await page.keyboard.press('Tab');

        if (entry.action === 'register') {
          await expect(agreementCheckbox(page)).toBeFocused();
          await page.keyboard.press('Space');
          await expect(agreementCheckbox(page)).toBeChecked();
          await expect(button(main(page), entry.submit)).toBeEnabled();
          await fillCredentials(page);
        }

        const submit = button(main(page), entry.submit);
        await tabTo(page, submit);
        await expect(submit).toBeFocused();
        await fits(page, [
          title,
          email(page),
          password(page),
          reveal,
          ...(entry.action === 'register' ? [agreementCheckbox(page)] : []),
          submit,
          link(main(page), 'Посмотреть пример без входа'),
        ]);
        await fillCredentials(page, 'short');
        await submit.press('Enter');
        const validation = main(page).getByRole('alert');
        await expect(validation).toHaveText('Пароль слишком короткий.');
        await expect(password(page)).toBeFocused();
        await expect(password(page)).toHaveAttribute('aria-invalid', 'true');
        await expect(password(page)).toHaveAccessibleDescription(/^Пароль слишком короткий\./);
        await expect(password(page)).not.toHaveAccessibleDescription(/Введено символов|Добавьте символов/);
        await fits(page, [validation, submit]);
        await email(page).fill('another@example.test');
        await password(page).fill('still short');
        await expect(password(page)).toHaveAttribute('aria-invalid', 'true');
        await password(page).fill(credentials.password);
        await expect(password(page)).not.toHaveAttribute('aria-invalid');

        await email(page).fill('local@intranet');
        await submit.press('Enter');
        await expect(email(page)).toBeFocused();
        await expect(email(page)).toHaveAttribute('aria-invalid', 'true');
        await expect(email(page)).toHaveAccessibleDescription(/Введите корректный email/);
        await expect(password(page)).not.toHaveAttribute('aria-invalid', 'true');
        expect(api.writes()).toEqual([]);
      });
    }

    test('/forgot-password keyboard access in ready and unavailable states', async ({ page, api }) => {
      await page.goto('/forgot-password');
      const input = field(main(page), 'Email аккаунта');
      await expect(input).toBeEnabled();
      await tabTo(page, input);
      await page.keyboard.press('Tab');
      await expect(recoverySubmit(page)).toBeFocused();
      await fits(page, [heading(page, 'Восстановить доступ'), input, recoverySubmit(page)]);
      api.replies.set(readiness, unconfigured);
      await page.reload();
      const unavailable = main(page).locator('#recovery-availability');
      await expect(unavailable).toBeVisible();
      await expect(unavailable).toContainText('Отправка писем для восстановления недоступна.');
      await expect(button(unavailable, 'Проверить доступность')).toBeEnabled();
      await expect(page.locator('[data-sonner-toast][data-type="error"]')).toHaveCount(0);
      const signIn = link(main(page), 'Вернуться ко входу');
      await tabTo(page, signIn);
      await expect(recoverySubmit(page)).toBeDisabled();
      await fits(page, [unavailable, signIn, input, recoverySubmit(page)]);
      expect(api.writes()).toEqual([]);
    });

    test('/reset-password confirm form', async ({ page, api }) => {
      await page.goto(`/reset-password#token=${validToken}`);
      await expect(page).toHaveURL('/reset-password');
      const input = field(main(page), 'Новый пароль');
      await expect(input).toBeEnabled();
      await tabTo(page, input);
      await page.keyboard.press('Tab');
      const confirmation = field(main(page), 'Повторите новый пароль');
      await expect(confirmation).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(resetSubmit(page)).toBeFocused();
      await fits(page, [heading(page, 'Задать новый пароль'), input, confirmation, resetSubmit(page)]);
      expect(api.writes()).toEqual([]);
    });

    test('/account replaces a confirmed guest route with login', async ({ page, api }) => {
      await page.goto('/account');
      await expect(page).toHaveURL('/login');
      expect(await page.evaluate(() => history.state.usr)).toEqual({ returnTo: '/account' });
      const signIn = button(main(page), 'Войти');
      await tabTo(page, signIn);
      const demo = link(main(page), 'Посмотреть пример без входа');
      await fits(page, [heading(page, 'Вход'), signIn, link(main(page), 'Зарегистрироваться'), demo]);
      expect((await demo.boundingBox())?.height).toBeGreaterThanOrEqual(24);
      await expect(heading(page, 'Безопасность', 2)).toHaveCount(0);
      expect(api.writes()).toEqual([]);
    });

    test('/account confirmed, with security and report preferences expanded', async ({ page, api }) => {
      api.signedIn = true;
      await page.goto('/account');
      await expect(main(page).getByText(owner.email, { exact: true })).toBeVisible();
      await expect(main(page).getByText('Лимиты временно недоступны.', { exact: true })).toBeVisible();
      await tabTo(page, changeDisclosure(page));
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      const current = field(main(page), 'Текущий пароль');
      await expect(current).toBeFocused();
      await tabTo(page, reportDisclosure(page));
      await page.keyboard.press('Space');
      await page.keyboard.press('Tab');
      const language = field(main(page), 'Язык исходных описаний уязвимостей');
      await expect(language).toBeFocused();
      await expect(language).toHaveValue('original');
      await expect(language).toBeEnabled();
      await fits(page, [
        heading(page, 'Аккаунт'),
        current,
        field(main(page), 'Повторите новый пароль'),
        button(main(page).getByRole('form', { name: 'Смена пароля' }), 'Сменить пароль'),
        language,
        field(main(page), 'Автоматический ИИ-разбор'),
        button(main(page), 'Сохранить настройки отчётов'),
      ]);
      expect(api.writes()).toEqual([]);
    });

    test('/scans replaces a confirmed guest route with login', async ({ page, api }) => {
      await page.goto('/scans');
      await expect(page).toHaveURL('/login');
      expect(await page.evaluate(() => history.state.usr)).toEqual({ returnTo: '/scans' });
      const signIn = button(main(page), 'Войти');
      await tabTo(page, signIn);
      await fits(page, [heading(page, 'Вход'), signIn, link(main(page), 'Зарегистрироваться')]);
      await expect(main(page).getByRole('link', { name: /^Открыть отчёт:/ })).toHaveCount(0);
      expect(api.requests.map(({ key }) => key)).toEqual([me]);
    });

    test('/scans confirmed empty history', async ({ page, api }) => {
      api.signedIn = true;
      await page.goto('/scans');
      await expect(heading(page, 'Проверок пока нет', 2)).toBeVisible();
      const history = main(page).getByRole('region', { name: 'Мои проверки' });
      const create = link(history, 'Новая проверка');
      await expect(history.locator('a[href="/scans/new"]')).toHaveCount(1);
      await expect(create).toHaveAttribute('href', '/scans/new');
      await tabTo(page, create);
      await expect(create.and(page.locator(':focus-visible'))).toBeFocused();
      await fits(page, [heading(page, 'Мои проверки'), create]);
      expect(api.requests.filter(({ key }) => key === scans)).toEqual([
        { key: scans, query: '?limit=50', body: null },
      ]);
      expect(api.writes()).toEqual([]);
    });

    test('/scans confirmed history with a long synthetic image label', async ({ page, api }) => {
      api.signedIn = true;
      api.replies.set(scans, (route) => json(route, 200, { scans: [privateScan], nextCursor: null }));
      await page.goto('/scans');
      const report = main(page).getByRole('link', {
        name: `Открыть отчёт: ${privateScan.targetLabel}, ID ${privateScan.scanId}`,
        exact: true,
      });
      await expect(report).toHaveAttribute('href', `/scans/${privateScan.scanId}`);
      await tabTo(page, report);
      await fits(page, [heading(page, 'Мои проверки'), report]);
      expect(api.writes()).toEqual([]);
    });
  });
}

for (const entry of [
  { path: '/login', action: 'login', name: 'Войти' },
  { path: '/register', action: 'register', name: 'Создать аккаунт' },
]) {
  test(`${entry.path}: invalid email and UTF-8 password never submit`, async ({ page, api }) => {
    await page.goto(entry.path);
    await email(page).fill('invalid-email');
    await password(page).fill(credentials.password);
    await button(main(page), entry.name).click();
    await expect(email(page)).toBeFocused();
    await expect(email(page)).toHaveAccessibleDescription(/Введите корректный email/);
    expect(await email(page).evaluate((el: HTMLInputElement) => el.validity.typeMismatch)).toBe(true);
    for (const invalid of ['я'.repeat(5), 'я'.repeat(65)]) {
      await fillCredentials(page, invalid);
      await password(page).press('Enter');
      await expect(main(page).getByRole('alert')).toHaveText(
        invalid.length === 5 ? 'Пароль слишком короткий.' : 'Пароль слишком длинный.',
      );
      await expect(password(page)).toHaveAccessibleDescription(
        invalid.length === 5 ? /^Пароль слишком короткий\./ : /^Пароль слишком длинный\./,
      );
    }
    expect(api.writes()).toEqual([]);
  });

  test(`${entry.path}: verified keyboard submission returns to ordinary /scans`, async ({ page, api }) => {
    const verification = holdReply((route) => json(route, 200, owner));
    const response = holdReply((route) => {
      api.signedIn = true;
      api.replies.set(me, verification.reply);

      return json(route, entry.action === 'register' ? 201 : 200, owner);
    });
    api.replies.set(post(entry.action), response.reply);
    await page.goto('/scans');
    await expect(page).toHaveURL('/login');

    if (entry.action === 'register') {
      const register = link(main(page), 'Зарегистрироваться');
      await tabTo(page, register);
      await page.keyboard.press('Enter');
    }

    await expect(page).toHaveURL(entry.path);
    expect(await page.evaluate(() => history.state.usr)).toEqual({ returnTo: '/scans' });
    await expect(page.locator('#site-content')).toBeFocused();
    await fillCredentials(page);

    if (entry.action === 'register') {
      await agreementCheckbox(page).check();
    }

    await password(page).press('Enter');
    try {
      await expect(button(main(page), entry.name)).toBeDisabled();
      await expect(email(page)).toBeDisabled();
      await expect(password(page)).toBeFocused();
      await expect(main(page).locator('[aria-live="polite"]')).toHaveText(
        entry.action === 'register' ? 'Создаём аккаунт…' : 'Входим в аккаунт…',
      );
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(entry.path);
    } finally {
      response.release();
    }
    const requestsAfterPost = () => {
      const keys = api.requests.map(({ key }) => key);
      const mutation = keys.indexOf(post(entry.action));

      return mutation === -1 ? [] : keys.slice(mutation + 1);
    };
    try {
      await expect.poll(requestsAfterPost).toEqual([me]);
      await expect(page).toHaveURL(entry.path);
      await expect(email(page)).toBeDisabled();
    } finally {
      verification.release();
    }
    await expect(page).toHaveURL('/scans');
    await expect(heading(page, 'Проверок пока нет', 2)).toBeVisible();
    expect(api.writes()).toEqual([submitted(entry.action, credentials)]);
    expect(requestsAfterPost()[0]).toBe(me);
    expect(requestsAfterPost().indexOf(scans)).toBeGreaterThan(0);
  });
}

for (const failure of [
  { action: 'login', status: 401, text: 'Неверный email или пароль.', name: 'Войти' },
  { action: 'login', status: 429, text: 'Слишком много попыток', name: 'Войти' },
  {
    action: 'login',
    status: 503,
    text: 'Не удалось войти. Попробуйте позже.',
    name: 'Войти',
  },
  {
    action: 'register',
    status: 409,
    text: 'Не удалось создать аккаунт. Попробуйте войти.',
    name: 'Создать аккаунт',
  },
]) {
  test(`/${failure.action}: ${failure.status} stays on form with exact error and one attempt`, async ({
    page,
    api,
  }) => {
    api.replies.set(post(failure.action), (route) => json(route, failure.status, {}));
    await page.goto(`/${failure.action}`);
    await fillCredentials(page);

    if (failure.action === 'register') {
      await agreementCheckbox(page).check();
    }

    await password(page).press('Enter');

    if (failure.status === 429) {
      const notice = page.locator('[data-sonner-toast][data-type="error"]');
      await expect(notice).toContainText(failure.text);
      await expect(notice).toContainText(/(59|60) с/);
      await expect(main(page).getByRole('timer')).toHaveCount(0);
      await button(main(page), failure.name).click();
    } else {
      await expect(errorToast(page, failure.text)).toBeVisible();
      await expect(main(page).getByRole('alert')).toHaveCount(0);
      await expect(button(main(page), failure.name)).toBeEnabled();
    }

    await expect(page).toHaveURL(`/${failure.action}`);
    expect(api.writes()).toEqual([submitted(failure.action, credentials)]);
  });
}

test('/login: Retry-After shows the remaining time on click and expires without a second POST', async ({
  page,
  api,
}) => {
  await page.clock.install();
  api.replies.set(post('login'), (route) =>
    route.fulfill({ status: 429, headers: { 'Retry-After': '20' }, json: { errorCode: 'RATE_LIMITED' } }),
  );
  await page.goto('/login');
  await fillCredentials(page);
  const submit = button(main(page), 'Войти');
  const notice = page.locator('[data-sonner-toast][data-type="error"][data-removed="false"]');
  await submit.click();
  await expect(notice).toContainText(/(19|20) с/);
  await notice.getByRole('button', { name: 'Закрыть уведомление' }).click();
  await page.clock.fastForward(10_000);
  await expect(notice).toHaveCount(0);
  await submit.click();
  await expect(notice).toContainText(/\b(9|10) с/);
  // Run the ticks at the deadline and Sonner's exit frames before the next manual attempt.
  await page.clock.runFor(11_000);
  await expect(page.locator('[data-sonner-toast][data-type="success"]')).toContainText(/снова|повторить/);
  await expect(page.locator('[data-sonner-toast][data-type="error"]')).toHaveCount(0);
  await expect(main(page).getByRole('timer')).toHaveCount(0);
  expect(api.writes()).toEqual([submitted('login', credentials)]);
  await submit.click();
  await expect.poll(() => api.writes()).toHaveLength(2);
  await expect(submit).toBeEnabled();
  expect(api.requests.at(-1)?.key).toBe(me);
  await page.clock.runFor(800);
  await expect(notice).toHaveCount(1);
  await expect(notice).toContainText(/(19|20) с/);
  expect(api.writes()).toEqual([submitted('login', credentials), submitted('login', credentials)]);
});

test('/login: successful POST without verified session must not redirect', async ({ page, api }) => {
  api.replies.set(post('login'), (route) => json(route, 200, owner));
  await page.goto('/login');
  await fillCredentials(page);
  await password(page).press('Enter');
  await expect(errorToast(page, 'Не удалось подтвердить вход.')).toBeVisible();
  await expect(main(page).getByRole('alert')).toHaveCount(0);
  await expect(page).toHaveURL('/login');
  expect(api.writes()).toEqual([submitted('login', credentials)]);
  expect(api.requests.at(-1)?.key).toBe(me);
});

test('/forgot-password: pending → unavailable → focus recheck → generic 202 receipt', async ({
  page,
  api,
}) => {
  const pending = holdReply(unconfigured);
  api.replies.set(readiness, pending.reply);
  api.replies.set(post('password-reset/request'), (route) => json(route, 202, { status: 'accepted' }));
  await page.goto('/login');
  const forgot = link(main(page), 'Забыли пароль?');
  await tabTo(page, forgot);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/forgot-password');
  try {
    await expect(main(page).getByRole('status')).toHaveText('Проверяем восстановление…');
    await expect(recoverySubmit(page)).toBeDisabled();
  } finally {
    pending.release();
  }
  const unavailable = main(page).locator('#recovery-availability');
  await expect(unavailable).toContainText('Отправка писем для восстановления недоступна.');
  await expect(button(unavailable, 'Проверить доступность')).toBeEnabled();
  await expect(page.locator('[data-sonner-toast][data-type="error"]')).toHaveCount(0);
  await expect(recoverySubmit(page)).toBeDisabled();
  expect(api.writes()).toEqual([]);
  api.replies.set(readiness, ready);
  await recheckOnFocus(page);
  const input = field(main(page), 'Email аккаунта');
  await expect(input).toBeEnabled();
  await tabTo(page, input);
  await input.fill(owner.email.toUpperCase());
  await input.press('Enter');
  const receipt = main(page).getByRole('status');
  await expect(receipt).toHaveText('Запрос принят. Проверьте входящие и папку «Спам».');
  await expect(receipt).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(link(main(page), 'Вернуться ко входу')).toBeFocused();
  await expect(recoverySubmit(page)).toHaveCount(0);
  expect(api.requests.filter(({ key }) => key === readiness)).toHaveLength(2);
  expect(api.writes()).toEqual([submitted('password-reset/request', { email: owner.email })]);
});

test('/forgot-password: recovery completion does not take focus from another control', async ({
  page,
  api,
}) => {
  const pending = holdReply((route) => json(route, 202, { status: 'accepted' }));
  api.replies.set(post('password-reset/request'), pending.reply);
  await page.goto('/forgot-password');
  const input = field(main(page), 'Email аккаунта');
  const signIn = link(main(page), 'Вернуться ко входу');
  await input.fill(owner.email);
  try {
    await input.press('Enter');
    await expect(input).toBeFocused();
    await expect(input).toHaveAttribute('readonly');
    await expect(main(page).locator('[aria-live="polite"]')).toHaveText('Запрашиваем восстановление…');
    await page.keyboard.press('Enter');
    await tabTo(page, signIn);
  } finally {
    pending.release();
  }
  await expect(main(page).getByRole('status')).toContainText('Запрос принят.');
  await expect(signIn).toBeFocused();
  expect(api.writes()).toEqual([submitted('password-reset/request', { email: owner.email })]);
});

test('/forgot-password: probe failure, unavailable service, invalid email and submit-time outage', async ({
  page,
  api,
}) => {
  api.replies.set(readiness, (route) => route.abort('failed'));
  await page.goto('/forgot-password');
  const availability = main(page).locator('#recovery-availability');
  await expect(availability).toContainText('Не удалось проверить доступность восстановления.');
  await expect(button(availability, 'Проверить доступность')).toBeEnabled();
  await expect(page.locator('[data-sonner-toast][data-type="error"]')).toHaveCount(0);
  await expect(recoverySubmit(page)).toBeDisabled();
  api.replies.set(readiness, (route) =>
    json(route, 200, {
      available: false,
      reason: 'AUTH_UNAVAILABLE',
      action: 'CONTACT_OPERATOR',
    }),
  );
  await button(availability, 'Проверить доступность').click();
  await expect(availability).toContainText('Сервис аккаунтов временно недоступен.');
  await expect(button(availability, 'Проверить доступность')).toBeEnabled();
  await expect(page.locator('[data-sonner-toast][data-type="error"]')).toHaveCount(0);
  await expect(recoverySubmit(page)).toBeDisabled();
  api.replies.set(readiness, ready);
  await recheckOnFocus(page);
  const input = field(main(page), 'Email аккаунта');
  await input.fill('local@intranet'); // HTML accepts this; the product requires a dotted domain.
  await input.press('Enter');
  await expect(main(page).getByRole('alert')).toHaveText(
    'Введите корректный email: до 254 символов для адреса на латинице.',
  );
  await input.fill('still-invalid');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(api.writes()).toEqual([]);
  api.replies.set(post('password-reset/request'), (route) => {
    api.replies.set(readiness, unconfigured);

    return json(route, 503, { errorCode: 'PASSWORD_RESET_UNAVAILABLE' });
  });
  await input.fill(owner.email);
  await input.press('Enter');
  await expect(errorToast(page, 'Восстановление пароля сейчас недоступно.')).toBeVisible();
  await expect(main(page).getByRole('alert')).toHaveCount(0);
  await expect(recoverySubmit(page)).toBeDisabled();
  await expect(link(main(page), 'Вернуться ко входу')).toBeFocused();
  api.replies.set(readiness, ready);
  await recheckOnFocus(page);
  await expect(recoverySubmit(page)).toBeEnabled();
  expect(api.writes()).toEqual([submitted('password-reset/request', { email: owner.email })]);
});

for (const sample of [
  { label: 'missing token', suffix: '' },
  { label: 'malformed fragment', suffix: '#token=too-short' },
  { label: 'extra fragment fields', suffix: `#token=${validToken}&extra=1` },
  { label: 'query token', suffix: '?token=query-placeholder' },
]) {
  test(`/reset-password: ${sample.label} is scrubbed and cannot submit`, async ({ page, api }) => {
    await page.goto(`/reset-password${sample.suffix}`);
    await expect(page).toHaveURL('/reset-password');
    await expect(resetSubmit(page)).toHaveCount(0);
    const requestNew = link(main(page), 'Запросить новую ссылку');
    await tabTo(page, requestNew);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/forgot-password');
    expect(api.writes()).toEqual([]);
  });
}

test('/reset-password: field errors persist until corrected, and a pending failure keeps focus', async ({
  page,
  api,
}) => {
  const pending = holdReply((route) => json(route, 429, { errorCode: 'RATE_LIMITED' }));
  api.replies.set(post('password-reset/confirm'), pending.reply);
  await page.goto(`/reset-password#token=${validToken}`);
  const next = field(main(page), 'Новый пароль');
  const confirmation = field(main(page), 'Повторите новый пароль');
  await expect(next).toHaveAccessibleDescription('');
  await next.fill('я'.repeat(65));
  await expect(main(page).getByRole('alert')).toHaveCount(0);
  await resetSubmit(page).click();
  await expect(main(page).getByRole('alert')).toHaveText('Пароль слишком длинный.');
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute('aria-invalid', 'true');
  await expect(next).toHaveAccessibleDescription('Пароль слишком длинный.');
  await next.fill(newPassword);
  await expect(next).not.toHaveAttribute('aria-invalid');
  await confirmation.fill('different passphrase');
  await confirmation.press('Enter');
  await expect(confirmation).toBeFocused();
  await confirmation.fill('still different');
  await expect(confirmation).toHaveAccessibleDescription('Пароль и его повтор не совпадают.');
  expect(api.writes()).toEqual([]);
  await confirmation.fill(newPassword);
  try {
    await confirmation.press('Enter');
    await button(page.getByRole('dialog'), 'Сменить пароль и выйти').click();
    await expect(resetSubmit(page)).toBeFocused();
    await expect(main(page).locator('[aria-live="polite"]')).toHaveText('Сохраняем новый пароль…');
    await page.keyboard.press('Enter');
  } finally {
    pending.release();
  }
  await expect(page.locator('[data-sonner-toast][data-type="error"]')).toContainText(/(59|60) с/);
  await expect(main(page).getByRole('timer')).toHaveCount(0);
  await confirmation.press('Enter');
  await expect(confirmation).toBeFocused();
  await expect(confirmation).toHaveValue(newPassword);
  expect(api.writes()).toEqual([submitted('password-reset/confirm', { token: validToken, newPassword })]);
});

test('/reset-password: expired response retires token; mismatch and reload cannot replay', async ({
  page,
  api,
}) => {
  api.replies.set(post('password-reset/confirm'), (route) =>
    json(route, 400, { errorCode: 'INVALID_RESET_TOKEN' }),
  );
  await page.goto(`/reset-password#token=${resetToken}`);
  await expect(page).toHaveURL('/reset-password');
  await expect(heading(page, 'Задать новый пароль')).toBeVisible();
  const confirmation = field(main(page), 'Повторите новый пароль');
  await field(main(page), 'Новый пароль').fill(newPassword);
  await confirmation.fill('mismatched-passphrase');
  await confirmation.press('Enter');
  await expect(main(page).getByRole('alert')).toHaveText('Пароль и его повтор не совпадают.');
  expect(api.writes()).toEqual([]);
  await confirmation.fill(newPassword);
  await confirmation.press('Enter');
  await button(page.getByRole('dialog'), 'Сменить пароль и выйти').click();
  await expect(
    errorToast(page, 'Пароль не сохранён. Ссылка недействительна или уже использована.'),
  ).toBeVisible();
  await expect(main(page).getByText('Откройте ссылку из письма.', { exact: true })).toHaveCount(0);
  await expect(resetSubmit(page)).toHaveCount(0);
  expect(await page.content()).not.toContain(resetToken);
  expect(
    await page.evaluate(() => JSON.stringify([history.state, { ...localStorage }, { ...sessionStorage }])),
  ).not.toContain(resetToken);
  await page.reload();
  await expect(link(main(page), 'Запросить новую ссылку')).toBeVisible();
  await expect(resetSubmit(page)).toHaveCount(0);
  expect(api.writes()).toEqual([submitted('password-reset/confirm', { token: resetToken, newPassword })]);
});

test('/reset-password: successful confirmation clears the session and redirects to login', async ({
  page,
  api,
}) => {
  api.signedIn = true;
  api.replies.set(post('password-reset/confirm'), (route) => {
    api.signedIn = false;

    return route.fulfill({ status: 204 });
  });
  await page.goto(`/reset-password#token=${validToken}`);
  await expect(page).toHaveURL('/reset-password');
  await field(main(page), 'Новый пароль').fill(newPassword);
  const confirmation = field(main(page), 'Повторите новый пароль');
  await confirmation.fill(newPassword);
  await confirmation.press('Enter');
  await button(page.getByRole('dialog'), 'Сменить пароль и выйти').click();
  await expect(page).toHaveURL('/login');
  await expect(main(page).getByRole('status')).toHaveText(
    'Пароль изменён, прежние сессии этого аккаунта завершены. Войдите с новым паролем.',
  );
  await page.goto('/account');
  await expect(page).toHaveURL('/login');
  expect(api.writes()).toEqual([submitted('password-reset/confirm', { token: validToken, newPassword })]);
});

for (const path of ['/account', '/scans']) {
  test(`${path}: pending session hides private UI; rechecks after failure and redirects on 401`, async ({
    page,
    api,
  }) => {
    const pending = holdReply((route) => route.fulfill({ status: 503 }));
    api.replies.set(me, pending.reply);
    await page.goto(path);
    try {
      if (path === '/account') {
        await expect(page.getByText('Проверяем вход…', { exact: true })).toBeVisible();
      } else {
        await expect(page.getByRole('main', { name: 'Загрузка страницы' })).toBeVisible();
      }

      await expect(page.getByRole('heading', { name: 'Безопасность' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Проверок пока нет' })).toHaveCount(0);
    } finally {
      pending.release();
    }
    await expect(
      errorToast(page, path === '/account' ? 'Не удалось проверить вход.' : 'Не удалось проверить сессию'),
    ).toBeVisible();
    await expect(page).toHaveURL(path);
    api.replies.set(me, (route) => route.fulfill({ status: 401 }));
    await recheckOnFocus(page);
    await expect(page).toHaveURL('/login');
    expect(await page.evaluate(() => history.state.usr)).toEqual({ returnTo: path });
    expect(api.requests.map(({ key }) => key)).toEqual(path === '/account' ? [me, me] : [me, me, me]);
  });
}

for (const width of [320, 1280]) {
  test(`/account: server-backed report preferences recover and persist at ${width}px`, async ({
    page,
    api,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    api.signedIn = true;
    const path = `${authPath}/report-preferences`;
    const read = `GET ${path}`;
    const write = `PUT ${path}`;
    const original = { subject: owner.id, language: 'original', autoSummary: false, revision: null };
    const saved = { ...original, language: 'ru', revision: 'report-automation-v4-remediation' };
    const loadFailure = holdReply((route) => route.fulfill({ status: 503 }));
    api.replies.set(read, loadFailure.reply);
    await page.goto('/account');
    const panel = main(page).getByRole('region', { name: 'Настройки отчётов', exact: true });
    const language = field(panel, 'Язык исходных описаний уязвимостей');
    const summary = field(panel, 'Автоматический ИИ-разбор');
    const save = button(panel, 'Сохранить настройки отчётов');
    const retry = button(panel, 'Загрузить настройки');
    const consent = panel.getByRole('checkbox', { name: /для перевода$/ });
    await tabTo(page, reportDisclosure(page));
    await page.keyboard.press('Enter');
    try {
      await expect(panel.getByRole('status')).toHaveText('Загружаем настройки…');
      await expect(language).toBeDisabled();
      await expect(save).toBeDisabled();
    } finally {
      loadFailure.release();
    }
    await expect(errorToast(page, 'Не удалось загрузить настройки.')).toBeVisible();
    api.replies.set(read, (route) => json(route, 200, original));
    await tabTo(page, retry);
    await page.keyboard.press('Enter');
    await expect(language).toBeEnabled();
    await expect(language).toBeFocused();
    await expect(summary).toHaveValue('off');
    await expect(panel.getByRole('link', { name: 'Условия перевода' })).toHaveAttribute(
      'href',
      '/agreement#translation',
    );
    await expect(panel.getByRole('link', { name: 'Условия ИИ-разбора' })).toHaveAttribute(
      'href',
      '/agreement#summary',
    );
    await expect(panel).not.toContainText(/OpenRouter|ModuleAPI|OpenAI/);
    expect(api.writes()).toEqual([]);

    await language.selectOption('ru');
    await expect(language).toHaveValue('ru');
    await expect(save).toBeDisabled();
    await consent.check();
    expect(api.writes()).toEqual([]);
    await fits(page, [language, summary, save]);
    const failedSave = holdReply((route) => route.fulfill({ status: 503 }));
    api.replies.set(write, failedSave.reply);
    await tabTo(page, save);
    await page.keyboard.press('Enter');
    try {
      const pending = panel.getByRole('status');
      await expect(pending).toHaveText('Сохраняем настройки…');
      await expect(pending).toBeFocused();
      await expect(language).toBeDisabled();
      await expect(language).toHaveValue('ru');
    } finally {
      failedSave.release();
    }
    await expect(errorToast(page, 'Не удалось проверить сохранение.')).toBeVisible();
    await expect(retry).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(language).toBeFocused();
    await expect(language).toHaveValue('ru');
    await expect(
      errorToast(page, 'Язык: оригинал. Изменения не сохранены. Сохраните ещё раз.'),
    ).toBeVisible();
    const submission = { key: write, query: '', body: saved };
    expect(api.writes()).toEqual([submission]);

    api.replies.set(write, (route) => {
      api.replies.set(read, (nextRoute) => json(nextRoute, 200, saved));

      return json(route, 200, saved);
    });
    await expect(consent).not.toBeChecked();
    await consent.check();
    await tabTo(page, save);
    await page.keyboard.press('Enter');
    await expect(panel.getByRole('status')).toHaveText('Настройки сохранены.');
    await expect(save).toBeFocused();
    await page.reload();
    await tabTo(page, reportDisclosure(page));
    await page.keyboard.press('Enter');
    await expect(language).toBeEnabled();
    await expect(language).toHaveValue('ru');
    await expect(summary).toHaveValue('off');
    await reportDisclosure(page).press('Enter');
    await expect(reportDisclosure(page)).toContainText('Язык описаний: Русский');
    await expect(reportDisclosure(page)).toContainText('Автоматический ИИ-разбор: Выключен');
    await expect(panel).toBeHidden();
    expect(api.writes()).toEqual([submission, submission]);
  });
}

const consentPanel = (page: Page) =>
  main(page).getByRole('region', { name: 'Согласие на ИИ-чат', exact: true });
const consentSaved = 'Согласие сохранено.';
const consentRevoked = 'Согласие не сохранено.';
const consentRead: Exchange = { key: readChatConsent, query: '', body: null };
const revokeSubmission = (revision: ChatConsent['revision']): Exchange => ({
  key: putChatConsent,
  query: '',
  body: { subject: owner.id, policyVersion: null, revision },
});

test('/account: saved chat consent is explicitly revoked and stays revoked after reload', async ({
  page,
  api,
}) => {
  api.signedIn = true;
  api.chatConsent = { ...savedChatConsent };
  allowChatConsentWrites(api);
  const chatRequests: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());

    if (pathname.includes('/llm/chat')) {
      chatRequests.push(`${request.method()} ${pathname}`);
    }
  });
  await page.goto('/account');
  const panel = consentPanel(page);
  const status = panel.getByRole('status');
  const revoke = button(panel, 'Отозвать согласие на ИИ-чат');
  await expect(status).toHaveText(consentSaved);
  await expect(revoke).toBeEnabled();
  expect(api.writes()).toEqual([]);

  await tabTo(page, revoke);
  const beforeRevoke = api.requests.length;
  await page.keyboard.press('Enter');
  await expect(status).toHaveText(consentRevoked);
  await expect(revoke).toHaveCount(0);
  const submission = revokeSubmission(savedChatConsent.revision);
  expect(
    api.requests.slice(beforeRevoke).filter(({ key }) => key === putChatConsent || key === readChatConsent),
  ).toEqual([submission, consentRead]);
  expect(api.chatConsent).toEqual({
    subject: owner.id,
    policyVersion: null,
    revision: expect.stringMatching(/^[0-9a-f]{32}$/),
  });
  expect(api.chatConsent.revision).not.toBe(savedChatConsent.revision);

  const beforeReload = api.requests.length;
  await page.reload();
  await expect(status).toHaveText(consentRevoked);
  await expect(revoke).toHaveCount(0);
  expect(api.requests.slice(beforeReload)).toContainEqual(consentRead);
  expect(api.writes()).toEqual([submission]);
  expect(chatRequests).toEqual([]);
});

test('/account: stale chat-consent revoke re-reads without retrying the write', async ({ page, api }) => {
  api.signedIn = true;
  api.chatConsent = { ...savedChatConsent };
  allowChatConsentWrites(api);
  await page.goto('/account');
  const panel = consentPanel(page);
  const status = panel.getByRole('status');
  const revoke = button(panel, 'Отозвать согласие на ИИ-чат');
  await expect(status).toHaveText(consentSaved);
  // Another session saved the same policy after this page read the original revision.
  const refreshed = { ...savedChatConsent, revision: '2'.repeat(32) };
  api.chatConsent = refreshed;

  const beforeRevoke = api.requests.length;
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) => reply.request().method() === 'PUT' && new URL(reply.url()).pathname === chatConsentPath,
    ),
    revoke.click(),
  ]);
  expect(response.status()).toBe(409);
  expect(await response.json()).toEqual({ errorCode: 'CHAT_CONSENT_CHANGED' });
  const staleSubmission = revokeSubmission(savedChatConsent.revision);
  await expect.poll(() => api.requests.slice(beforeRevoke)).toContainEqual(consentRead);
  await expect(status).toHaveText(consentSaved);
  await expect(revoke).toBeEnabled();
  expect(api.chatConsent).toEqual(refreshed);
  expect(api.writes()).toEqual([staleSubmission]);

  await revoke.click();
  await expect(status).toHaveText(consentRevoked);
  expect(api.writes()).toEqual([staleSubmission, revokeSubmission(refreshed.revision)]);
});

test('/account: private draft and keyboard focus survive a same-owner check, but not session expiry', async ({
  page,
  api,
}) => {
  api.signedIn = true;
  await page.clock.install();
  await page.goto('/account');
  await tabTo(page, changeDisclosure(page));
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  const current = field(main(page), 'Текущий пароль');
  await expect(current).toBeFocused();
  await page.keyboard.insertText(credentials.password);
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  const checking = main(page).getByRole('region', { name: 'Проверка входа' }).getByRole('status');
  const sameOwner = holdReply((route) => json(route, 200, owner));
  api.replies.set(me, sameOwner.reply);
  try {
    await page.clock.fastForward(30_001);
    await expect(checking).toHaveText('Проверяем вход…');
    await expect(main(page).getByText(owner.email, { exact: true })).toHaveCount(0);
    await expect(current).toHaveCount(0);
  } finally {
    sameOwner.release();
  }
  await expect(current).toHaveValue(credentials.password);
  await expect(current).toBeFocused();
  expect(
    await current.evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd]),
  ).toEqual([credentials.password.length - 2, credentials.password.length]);
  api.replies.set(me, (route) => route.fulfill({ status: 401 }));
  await page.clock.fastForward(30_001);
  await expect(page).toHaveURL('/login');
  await expect(current).toHaveCount(0);
  await expect(main(page).getByText(owner.email, { exact: true })).toHaveCount(0);
  // A later confirmed /me for the same owner must not resurrect the expired draft.
  api.replies.set(post('login'), (route) => {
    api.signedIn = true;
    api.replies.set(me, (checkRoute) => json(checkRoute, 200, owner));

    return json(route, 200, owner);
  });
  await fillCredentials(page);
  await button(main(page), 'Войти').click();
  await expect(page).toHaveURL('/account');
  await expect(changeDisclosure(page).locator('..')).not.toHaveAttribute('open', '');
  await tabTo(page, changeDisclosure(page));
  await page.keyboard.press('Enter');
  await expect(current).toHaveValue('');
  expect(api.writes()).toEqual([submitted('login', credentials)]);
});

test('/scans: ScanShell logout returns to login and blocks private history on Back', async ({
  page,
  api,
}) => {
  api.signedIn = true;
  api.replies.set(scans, (route) => json(route, 200, { scans: [privateScan], nextCursor: null }));
  const logout = holdReply((route) => {
    api.signedIn = false;

    return route.fulfill({ status: 204 });
  });
  api.replies.set(post('logout'), logout.reply);

  await page.goto('/scans');
  const reports = page.getByRole('link', { name: /^Открыть отчёт:/ });
  await expect(reports.filter({ hasText: privateScan.targetLabel })).toBeVisible();
  const scansBeforeLogout = api.requests.filter(({ key }) => key === scans);
  expect(scansBeforeLogout).toHaveLength(1);

  try {
    await button(main(page), 'Выйти').click();
    await expect(button(main(page), 'Выходим…')).toBeDisabled();
    await expect(page).toHaveURL('/scans');
  } finally {
    logout.release();
  }
  await expect(page).toHaveURL('/login');
  await expect(heading(page, 'Вход')).toBeVisible();
  await expect(reports).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL('/login');
  await expect(reports).toHaveCount(0);
  expect(api.requests.filter(({ key }) => key === scans)).toEqual(scansBeforeLogout);
  expect(api.writes()).toEqual([submitted('logout', {})]);
});

test('/scans: confirmed history is removed after session expiry', async ({ page, api }) => {
  api.signedIn = true;
  api.replies.set(scans, (route) => json(route, 200, { scans: [privateScan], nextCursor: null }));
  await page.clock.install();
  await page.goto('/scans');
  const report = main(page).getByRole('link', { name: /^Открыть отчёт:/ });
  await expect(report).toBeVisible();
  api.signedIn = false;
  await page.clock.fastForward(30_001);
  await expect(page).toHaveURL('/login');
  await expect(report).toHaveCount(0);
  await expect(main(page).getByRole('link', { name: 'Новая проверка', exact: true })).toHaveCount(0);
  expect(api.writes()).toEqual([]);
});

test('/scans: confirmed login without scan permission is not presented as an empty list', async ({
  page,
  api,
}) => {
  api.signedIn = true;
  api.replies.set(scans, (route) => route.fulfill({ status: 403 }));
  await page.goto('/scans');
  await expect(errorToast(page, 'Нет доступа к проверкам')).toBeVisible();
  await expect(link(main(page), 'Аккаунт')).toHaveAttribute('href', '/account');
  await expect(heading(page, 'Проверок пока нет', 2)).toHaveCount(0);
  expect(api.writes()).toEqual([]);
});

test('/scans SBOM watch: mark in detail, confirm in history, remove with keyboard', async ({ page, api }) => {
  api.signedIn = true;
  const { scanId } = privateScan;
  const detail = `/scans/${scanId}`;
  const read = `GET /api/v1/browser/scans/${scanId}`;
  const statusReads = () => api.requests.filter(({ key }) => key === read);
  const statusRead = { key: read, query: '', body: null };
  const storageKey = `diplom:sbom-watch:v1:${owner.id}`;
  const storedWatch = () => page.evaluate((key) => localStorage.getItem(key), storageKey);
  const running = { scanId, state: 'running', checks: ['sbom'], result: null };
  const published = holdReply((route) =>
    json(route, 200, {
      ...running,
      state: 'completed',
      result: {
        check: 'sbom',
        coverage: 'image',
        outcome: 'checked',
        componentCount: 1,
        checkedAt: '2026-01-01T00:00:00Z',
        scannerVersion: 'synthetic',
      },
    }),
  );
  api.replies.set(read, (route) => json(route, 200, running));
  await page.addInitScript(() => {
    // Keep detail SSE and its 2s polling out of the history GET count.
    Object.defineProperty(window, 'EventSource', { value: undefined });
    const setInterval = window.setInterval.bind(window);
    window.setInterval = (handler, delay, ...args) =>
      setInterval(handler, delay === 2_000 ? 60_000 : delay, ...args);
  });

  await page.goto(detail);
  await expect(heading(page, 'Ход проверки')).toBeVisible();
  const mark = button(main(page), 'Жду SBOM');
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-sonner-toast][data-type="success"]')).toContainText('Отметка сохранена.');
  await expect(main(page)).not.toContainText('Отметка сохранена.');
  expect(await storedWatch()).toBe(JSON.stringify([scanId]));
  expect(statusReads()).toEqual([statusRead]);

  const breadcrumb = main(page).getByRole('navigation', { name: 'Путь к отчёту', exact: true });
  const watch = main(page).getByRole('region', { name: 'Жду SBOM', exact: true });
  const row = watch.getByRole('listitem');
  const report = link(row, 'Открыть отчёт');
  api.replies.set(read, published.reply);
  try {
    await link(breadcrumb, 'Мои проверки').click();
    await expect(page).toHaveURL(/\/scans$/);
    await expect(row.getByText(scanId, { exact: true })).toBeVisible();
    await expect(row.getByRole('status')).toHaveText('Проверяем статус SBOM…');
    await expect(report).toHaveCount(0);
    await expect.poll(statusReads).toEqual([statusRead, statusRead]);
  } finally {
    published.release();
  }
  await expect(row.getByRole('status')).toHaveText('SBOM готов.');
  await expect(report).toHaveAttribute('href', detail);

  const remove = button(row, 'Снять отметку');
  await tabTo(page, remove);
  await page.keyboard.press('Enter');
  await expect(watch.getByRole('heading', { name: 'Жду SBOM', level: 2, exact: true })).toBeFocused();
  await expect(
    page.locator('[data-sonner-toast][data-type="success"]').filter({ hasText: 'Отметка снята.' }),
  ).toBeVisible();
  await expect(watch).not.toContainText('Отметка снята.');
  await expect(row).toHaveCount(0);
  expect(await storedWatch()).toBeNull();
  expect(statusReads()).toEqual([statusRead, statusRead]);
  expect(api.writes()).toEqual([]);
});

test('/scans/:uuid detail lifecycle: SSE hints defer to GET, cancellation confirms state before results', async ({
  page,
  api,
}) => {
  api.signedIn = true;
  const { scanId } = privateScan;
  const path = `/api/v1/browser/scans/${scanId}`;
  const read = `GET ${path}`;
  const cancel = `POST ${path}/cancel`;
  const snapshot = { scanId, state: 'running', checks: ['secret'], perCheck: { secret: null }, result: null };
  const runningReply: Reply = (route) => json(route, 200, snapshot);
  const hinted = holdReply(runningReply);
  const cancelled = holdReply((route) => json(route, 200, { ...snapshot, state: 'cancelled' }));
  api.replies.set(read, runningReply);
  api.replies.set(cancel, (route) => {
    api.replies.set(read, cancelled.reply);

    return json(route, 200, { scanId, state: 'cancelled' });
  });
  // The terminal report mounts the chat availability probe even with the chat closed.
  api.replies.set(`GET ${path}/llm/chat/context`, (route) =>
    json(route, 409, { errorCode: 'LLM_REPORT_UNAVAILABLE' }),
  );

  type DetailEvents = typeof EventSource & {
    instances: Array<EventTarget & { url: string; closeCalls: number }>;
  };
  await page.addInitScript(() => {
    // Keep the 2s polling timer idle here so only SSE and explicit invalidation can cause a status read.
    const setInterval = window.setInterval.bind(window);
    window.setInterval = (handler, delay, ...args) =>
      setInterval(handler, delay === 2_000 ? 60_000 : delay, ...args);
    class FakeEventSource extends EventTarget {
      static instances: FakeEventSource[] = [];
      closeCalls = 0;
      constructor(readonly url: string) {
        super();
        FakeEventSource.instances.push(this);
      }
      close() {
        this.closeCalls++;
      }
    }
    Object.defineProperty(window, 'EventSource', { value: FakeEventSource });
  });
  const streams = () =>
    page.evaluate(() =>
      (window.EventSource as DetailEvents).instances.map(({ url, closeCalls }) => ({ url, closeCalls })),
    );
  const emit = (type: 'open' | 'scan') =>
    page.evaluate(
      ({ type, scanId }) => {
        (window.EventSource as DetailEvents).instances[0].dispatchEvent(
          type === 'open'
            ? new Event('open')
            : new MessageEvent('scan', {
                data: JSON.stringify({ scanId, state: 'cancelled', percent: null }),
              }),
        );
      },
      { type, scanId },
    );
  const statusReads = () => api.requests.filter((entry) => entry.key === read && !entry.query).length;

  await page.goto(`/scans/${scanId}`);
  const running = main(page).getByText('Выполняется', { exact: true });
  const trigger = button(main(page), 'Отменить скан');
  const cancelledState = main(page).getByText('Отменён', { exact: true });
  const openStream = [{ url: `${path}/events`, closeCalls: 0 }];
  await expect(running).toBeVisible();
  await expect.poll(streams).toEqual(openStream);
  expect(statusReads()).toBe(1);
  await emit('open');
  await expect.poll(statusReads).toBe(2);

  api.replies.set(read, hinted.reply);
  try {
    await emit('scan');
    await expect.poll(statusReads).toBe(3);
    await expect(running).toBeVisible();
    await expect(trigger).toBeEnabled();
    await expect(cancelledState).toBeHidden();
    expect(await streams()).toEqual(openStream);
  } finally {
    hinted.release();
  }

  const dialog = page.getByRole('alertdialog', { name: 'Отменить скан?', exact: true });
  await trigger.click();
  await button(dialog, 'Продолжить сканирование').click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(api.writes()).toEqual([]);

  await trigger.click();
  const expectedWrite = [{ key: cancel, query: '', body: {} }];
  const loading = main(page).getByRole('status').filter({ hasText: 'Загружаем результаты…' });
  const overview = main(page).getByRole('region', { name: 'Итоги проверки' });
  const closedStream = [{ url: `${path}/events`, closeCalls: 1 }];
  try {
    await button(dialog, 'Подтвердить отмену').click();
    await expect.poll(api.writes).toEqual(expectedWrite);
    await expect.poll(statusReads).toBe(4);
    expect(api.requests.filter(({ key }) => key === read || key === cancel).map(({ key }) => key)).toEqual([
      read,
      read,
      read,
      cancel,
      read,
    ]);
    await expect(cancelledState).toBeVisible();
    await expect(running).toBeHidden();
    await expect(trigger).toHaveCount(0);
    await expect(heading(page, 'Ход проверки')).toBeFocused();
    await expect(loading).toBeVisible();
    await expect(overview).toHaveCount(0);
    await expect.poll(streams).toEqual(closedStream);
  } finally {
    cancelled.release();
  }

  await expect(overview).toBeVisible();
  await expect(loading).toHaveCount(0);
  await expect(cancelledState).toBeVisible();
  await expect(trigger).toHaveCount(0);
  expect(await streams()).toEqual(closedStream);
  expect(statusReads()).toBe(4);
  expect(api.writes()).toEqual(expectedWrite);
});

test('/account: report terms open at the translation section and reflow at 320px', async ({ page, api }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  api.signedIn = true;
  await page.goto('/account');
  await reportDisclosure(page).press('Enter');
  const terms = main(page).locator('a[href="/agreement#translation"]');
  await fits(page, [terms]);
  await terms.press('Enter');
  await expect(page).toHaveURL('/agreement#translation');
  await expect(main(page).locator('#translation')).toBeFocused();
  const sections = ['translation', 'chat', 'scans'].map((id) => main(page).locator(`#${id}`));
  await fits(page, sections);
  for (const description of sections) {
    const overflow = await description.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const box = element.getBoundingClientRect();
      const rects = Array.from(range.getClientRects());

      return Math.max(
        ...rects.map((rect) => rect.right - box.right),
        ...rects.map((rect) => box.left - rect.left),
      );
    });
    expect(overflow).toBeLessThanOrEqual(0.5);
  }
  await main(page).getByRole('link', { name: 'Вернуться' }).click();
  await expect(page).toHaveURL('/account');
  expect(api.writes()).toEqual([]);
});

test('/account: available budget details fit and can be opened at 320px', async ({ page, api }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  api.signedIn = true;
  api.replies.set(`GET ${authPath}/ai-usage`, (route) =>
    json(route, 200, {
      subject: owner.id,
      available: true,
      lifetimeBudget: {
        limitMicros: 10_000_000,
        usedMicros: 2_500_000,
        heldMicros: 1_000_000,
        remainingMicros: 6_500_000,
      },
    }),
  );
  await page.goto('/account');
  const budget = main(page).getByRole('region', { name: 'Лимиты ИИ' });
  const details = budget.locator('summary').filter({ hasText: 'Подробности лимита' });
  await tabTo(page, details);
  await page.keyboard.press('Enter');
  const exact = budget.getByText('$6.5', { exact: true });
  await fits(page, [details, exact]);
  expect((await details.boundingBox())?.height).toBeGreaterThanOrEqual(24);
  expect(api.writes()).toEqual([]);
});

test('/account: password validation points to the specific field without writing', async ({ page, api }) => {
  api.signedIn = true;
  await page.goto('/account');
  await changeDisclosure(page).press('Enter');
  const form = main(page).getByRole('form', { name: 'Смена пароля' });
  const current = field(form, 'Текущий пароль');
  const next = field(form, 'Новый пароль');
  const confirmation = field(form, 'Повторите новый пароль');
  const submit = button(form, 'Сменить пароль');
  const dialog = page.getByRole('dialog', { name: 'Сменить пароль?' });
  await expect(dialog).toHaveCount(0);
  await current.fill(credentials.password);
  await next.fill('я'.repeat(5) + 'a');
  await expect(next).not.toHaveAttribute('aria-invalid');
  await confirmation.fill(newPassword);
  await expect(next).toHaveAccessibleDescription('Пароль слишком короткий.');
  await submit.press('Enter');
  await expect(next).toBeFocused();
  await expect(dialog).toHaveCount(0);
  await next.fill(newPassword);
  await expect(next).not.toHaveAttribute('aria-invalid');
  await current.fill('short');
  await confirmation.fill('different passphrase');
  await submit.press('Enter');
  await expect(current).toBeFocused();
  await expect(current).toHaveAttribute('aria-invalid', 'true');
  await expect(current).toHaveAccessibleDescription('Пароль слишком короткий.');
  await current.fill(credentials.password);
  await expect(current).not.toHaveAttribute('aria-invalid');
  await expect(dialog).toHaveCount(0);
  await submit.press('Enter');
  await expect(confirmation).toBeFocused();
  await expect(confirmation).toHaveAccessibleDescription('Новый пароль и его повтор не совпадают.');
  await confirmation.fill(newPassword);
  await expect(confirmation).not.toHaveAttribute('aria-invalid');
  await submit.press('Enter');
  await expect(dialog).toHaveAccessibleDescription(/Все сеансы аккаунта завершатся/);
  await page.keyboard.press('Escape');
  await expect(submit).toBeFocused();
  expect(api.writes()).toEqual([]);
});

test('/account: keyboard confirmation is required per password attempt; wrong password then success', async ({
  page,
  api,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  api.signedIn = true;
  const rejected = holdReply((route) => json(route, 401, { errorCode: 'INVALID_CREDENTIALS' }));
  api.replies.set(post('change-password'), rejected.reply);
  await page.goto('/account');
  await tabTo(page, changeDisclosure(page));
  await page.keyboard.press('Enter');
  const form = main(page).getByRole('form', { name: 'Смена пароля' });
  await field(form, 'Текущий пароль').fill(credentials.password);
  await field(form, 'Новый пароль').fill(newPassword);
  await field(form, 'Повторите новый пароль').fill(newPassword);
  const dialog = page.getByRole('dialog', { name: 'Сменить пароль?' });
  const confirm = button(dialog, 'Сменить пароль и выйти');
  const submit = button(form, 'Сменить пароль');
  await submit.press('Enter');
  await expect(button(dialog, 'Отмена')).toBeFocused();
  expect(api.writes()).toEqual([]);
  await page.keyboard.press('Tab');
  await expect(confirm).toBeFocused();
  try {
    await page.keyboard.press('Enter');
    const pending = button(form, 'Меняем пароль…');
    await expect(pending).toBeFocused();
    await expect(pending).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Enter');
  } finally {
    rejected.release();
  }
  const alert = errorToast(page, 'Неверный текущий пароль.');
  await expect(alert).toBeVisible();
  await expect(alert).toBeInViewport();
  await expect(submit).toBeFocused();
  await expect(main(page).getByText(owner.email, { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  api.replies.set(post('change-password'), (route) => {
    api.signedIn = false;

    return route.fulfill({ status: 204 });
  });
  await submit.press('Enter');
  await expect(button(dialog, 'Отмена')).toBeFocused();
  await confirm.press('Enter');
  await expect(page).toHaveURL('/login');
  await expect(main(page).getByRole('status')).toHaveText(
    'Пароль изменён. Все сессии завершены — войдите с новым паролем.',
  );
  const attempt = submitted('change-password', { currentPassword: credentials.password, newPassword });
  expect(api.writes()).toEqual([attempt, attempt]);
});

for (const action of ['logout', 'revoke-all']) {
  test(`/account: ${action} clears confirmed account and private list access`, async ({ page, api }) => {
    api.signedIn = true;
    api.replies.set(post(action), (route) => {
      api.signedIn = false;

      return route.fulfill({ status: 204 });
    });
    await page.goto('/account');
    await expect(main(page).getByText(owner.email, { exact: true })).toBeVisible();

    if (action === 'logout') {
      const logout = button(main(page), 'Выйти из аккаунта');
      await tabTo(page, logout);
      await page.keyboard.press('Enter');
    } else {
      const disclosure = main(page)
        .locator('summary')
        .getByText('Выйти со всех устройств', { exact: true })
        .locator('..');
      await tabTo(page, disclosure);
      await page.keyboard.press('Enter');
      const form = main(page).getByRole('form', { name: 'Выход со всех устройств' });
      await field(form, 'Текущий пароль для выхода').fill(credentials.password);
      await form.getByRole('checkbox').press('Space');
      await page.keyboard.press('Tab');
      await expect(button(form, 'Выйти со всех устройств')).toBeFocused();
      await page.keyboard.press('Enter');
    }

    await expect(page).toHaveURL('/login');

    if (action === 'revoke-all') {
      await expect(main(page).getByRole('status')).toHaveText('Все сессии завершены. Войдите заново.');
    }

    await page.goto('/scans');
    await expect(page).toHaveURL('/login');
    expect(api.writes()).toEqual([
      submitted(action, action === 'logout' ? {} : { currentPassword: credentials.password }),
    ]);
    expect(api.requests.some(({ key }) => key === scans)).toBe(false);
  });
}
