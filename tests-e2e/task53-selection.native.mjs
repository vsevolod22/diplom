import { chromium, expect } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

// One fresh RAM-only account. No scan, provider, preferences or automation mutation is permitted.
const origin = 'http://127.0.0.1:8081';
const images = '/api/v1/browser/scans/images';
const id = randomUUID();
const evidence = `tests-e2e/task53-native-${id}.md`;
const owner = { email: `task53-${id}@example.invalid`, password: randomBytes(32).toString('base64url') };
const state = {
  deployment: 'deploy-6f72e3683d0b0c16e725e9fe91425e03',
  syntheticResponses: false,
  cases: {},
  http: {},
  blocked: [],
  pageErrors: 0,
  scanPOST: 0,
  providerPOST: 0,
  closed: false,
};
let browser,
  stage = 'start',
  accounts = 0,
  reads = 0,
  posts = 0;
const started = Date.now();
const pending = new Set();
const responses = [];
function observe(promise) {
  pending.add(promise);
  promise
    .catch(() => {
      state.responseObservationErrors = (state.responseObservationErrors ?? 0) + 1;
    })
    .finally(() => pending.delete(promise));
}

async function step(name, action) {
  stage = name;
  try {
    state.cases[name] = { result: 'PASS', ...(await action()) };

    return true;
  } catch (error) {
    state.cases[name] = {
      result: 'FAIL',
      reason:
        error instanceof assert.AssertionError
          ? 'ASSERTION'
          : error?.name === 'TimeoutError'
            ? 'TIMEOUT'
            : 'ASSERTION_OR_RUNNER',
      message: String(error?.message ?? '')
        .split('\n')[0]
        .replace(/task53-[a-f0-9-]+@example.invalid/g, '[own-account]')
        .slice(0, 180),
    };

    return false;
  }
}

try {
  browser = await chromium.launch({
    headless: true,
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--no-first-run',
      '--proxy-server=http://public-product-denied.invalid:1',
      '--proxy-bypass-list=<-loopback>;127.0.0.1:8081',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    acceptDownloads: false,
  });
  const deadline = setTimeout(() => {
    void browser.close().catch(() => {});
  }, 180000);
  deadline.unref();
  await context.route('**/*', async (route) => {
    const r = route.request(),
      url = new URL(r.url()),
      method = r.method();
    const deny = async (reason) => {
      state.blocked.push({ path: url.pathname, method, reason });
      await route.abort();
    };

    if (url.origin !== origin || Date.now() - started > 175000) {
      return deny('origin/deadline');
    }

    if (method === 'GET') {
      if (++reads > 250) {
        return deny('read-budget');
      }

      if (
        url.pathname.startsWith('/api/') &&
        ![images, '/api/v1/auth/me'].includes(url.pathname) &&
        !url.pathname.startsWith('/api/v1/browser/runtime/')
      ) {
        return deny('read-path');
      }

      return route.continue();
    }

    if (method !== 'POST') {
      return deny('method');
    }

    if (
      url.pathname === '/api/v1/auth/register' &&
      accounts === 0 &&
      JSON.stringify(r.postDataJSON()) === JSON.stringify(owner)
    ) {
      accounts++;

      return route.continue();
    }

    if (url.pathname === `${images}/eligibility` && ++posts <= 20) {
      const body = r.postDataJSON();

      if (
        typeof body.imageReference === 'string' &&
        /^registry-1\.docker\.io\/[a-z0-9._/-]+(?::[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}|@sha256:[a-f0-9]{64})$/.test(
          body.imageReference,
        ) &&
        JSON.stringify(body.checks) === '["secret"]' &&
        Object.keys(body).length === 2
      ) {
        return route.continue();
      }
    }

    return deny('mutation-denied');
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', () => state.pageErrors++);
  page.on('response', (response) =>
    observe(
      (async () => {
        const request = response.request(),
          url = new URL(response.url());

        if (!url.pathname.startsWith('/api/')) {
          return;
        }

        const key = `${request.method()} ${url.pathname} ${response.status()}`;
        state.http[key] = (state.http[key] ?? 0) + 1;

        if (url.pathname === images || url.pathname === `${images}/eligibility`) {
          let body;
          try {
            body = await response.json();
          } catch {
            return;
          }
          responses.push({
            path: url.pathname,
            repository: url.searchParams.get('repository'),
            q: url.searchParams.get('q'),
            cursor: url.searchParams.has('cursor'),
            status: response.status(),
            body,
            target: request.method() === 'POST' ? request.postDataJSON().imageReference : null,
          });
        }
      })(),
    ),
  );
  async function resultFor(action, predicate) {
    const from = responses.length;
    await action();
    await expect.poll(() => responses.slice(from).find(predicate), { timeout: 15000 }).toBeTruthy();

    return responses.slice(from).find(predicate);
  }

  async function overflow() {
    const px = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(px <= 1);

    return px;
  }

  async function selectAndEligibility(button, target) {
    const receipt = await resultFor(
      () => button.click(),
      (item) => item.path.endsWith('/eligibility') && item.target === target,
    );
    await expect(page.getByRole('status').filter({ hasText: 'Выбранный адрес' })).toContainText(target);

    return {
      status: receipt.status,
      eligible: receipt.body.eligible ?? null,
      reason: receipt.body.reason ?? receipt.body.errorCode ?? null,
      target,
    };
  }

  let namespace;
  const registered = await step('register-own-account', async () => {
    await page.goto(`${origin}/register`);
    const status = await page.evaluate(
      async (body) =>
        (
          await fetch('/api/v1/auth/register', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
            credentials: 'same-origin',
            signal: AbortSignal.timeout(15000),
          })
        ).status,
      owner,
    );
    assert.equal(status, 201, `REGISTER_HTTP_${status}`);

    return { status, credentialsPersisted: false };
  });

  if (registered) {
    for (const width of [1280, 375]) {
      const ready = await step(`${width}:nginx-repository-tags`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${origin}/scans/new`);
        const search = page.getByRole('searchbox', { name: 'Репозиторий Docker Hub' });
        const repo = await resultFor(
          () => search.fill('nginx'),
          (item) => item.path === images && item.repository === null && item.q === 'nginx',
        );
        assert.equal(repo.status, 200);
        namespace ??= repo.body.items
          .map((item) => item.reference.slice('registry-1.docker.io/'.length).split(/[:@]/)[0])
          .find((value) => !value.startsWith('library/'));
        const tags = await resultFor(
          () => page.getByRole('button', { name: 'library/nginx Выбрать версию →', exact: true }).click(),
          (item) => item.repository === 'library/nginx' && item.q === '',
        );
        assert.equal(tags.status, 200);
        assert.ok(tags.body.items.length > 0);
        assert.ok(
          tags.body.items.every(
            (item) =>
              item.kind === 'tag' &&
              item.tagConfirmed &&
              item.reference.startsWith('registry-1.docker.io/library/nginx:'),
          ),
        );
        const item = tags.body.items[0],
          tag = item.reference.split(':').at(-1);
        const eligibility = await selectAndEligibility(
          page.getByRole('button', {
            name: `${tag} library/nginx · проверить доступность этой версии`,
            exact: true,
          }),
          item.reference,
        );

        return {
          qEmpty: true,
          actualTags: tags.body.items.length,
          eligibility,
          overflowPx: await overflow(),
        };
      });

      if (!ready) {
        continue;
      }

      if (width === 1280) {
        await step('1280:one-next-page', async () => {
          const more = page.getByRole('button', { name: 'Показать ещё', exact: true });

          if (!(await more.count())) {
            return { observed: false, reason: 'NO_NEXT_CURSOR' };
          }

          const next = await resultFor(
            () => more.click(),
            (item) => item.path === images && item.repository === 'library/nginx' && item.cursor,
          );
          assert.equal(next.status, 200);
          assert.equal(next.body.pages, 2);

          return { status: next.status, pages: next.body.pages, loaded: next.body.loaded };
        });
        for (const q of ['alpine', 'Alpine']) {
          await step(`filter:${q}`, async () => {
            const data = await resultFor(
              () => page.getByRole('searchbox', { name: 'Фильтр тегов' }).fill(q),
              (item) => item.path === images && item.repository === 'library/nginx' && item.q === q,
            );
            assert.equal(data.status, 200);

            return {
              sentCasePreserved: true,
              status: data.status,
              returned: data.body.items.length,
              tags: data.body.items.slice(0, 3).map((item) => item.reference.split(':').at(-1)),
            };
          });
        }
      }

      await step(`${width}:namespace-repository`, async () => {
        assert.ok(namespace, 'NO_NAMESPACE_RESULT_IN_NGINX_SEARCH');
        await page.getByRole('button', { name: 'Назад к репозиториям' }).click();
        const repo = await resultFor(
          () => page.getByRole('searchbox', { name: 'Репозиторий Docker Hub' }).fill(namespace),
          (item) => item.path === images && item.repository === null && item.q === namespace,
        );
        assert.equal(repo.status, 200);
        const tags = await resultFor(
          () => page.getByRole('button', { name: `${namespace} Выбрать версию →`, exact: true }).click(),
          (item) => item.repository === namespace && item.q === '',
        );
        assert.equal(tags.status, 200);
        assert.ok(tags.body.items.length > 0);

        return {
          repository: namespace,
          status: tags.status,
          actualTags: tags.body.items.length,
          overflowPx: await overflow(),
        };
      });
      await step(`${width}:shorthand`, async () => {
        await page.getByText('Указать адрес вручную', { exact: true }).click();
        const input = page.getByRole('textbox', { name: 'Адрес образа в Docker Hub' });
        const receipt = await resultFor(
          async () => {
            await input.fill('nginx:alpine');
            await page.getByRole('button', { name: 'Использовать адрес' }).click();
          },
          (item) =>
            item.path.endsWith('/eligibility') && item.target === 'registry-1.docker.io/library/nginx:alpine',
        );
        await expect(input).toHaveValue('registry-1.docker.io/library/nginx:alpine');

        return {
          status: receipt.status,
          reason: receipt.body.reason ?? receipt.body.errorCode ?? null,
          overflowPx: await overflow(),
        };
      });
      await step(`${width}:six-presets`, async () => {
        const group = page.getByRole('group', { name: 'Быстрый выбор · старые версии' });
        await expect(group.getByRole('button')).toHaveCount(6);
        const results = [];
        for (let index = 0; index < 6; index++) {
          const button = group.getByRole('button').nth(index);
          const label = await button.locator('strong').innerText();
          const receipt = await resultFor(
            () => button.click(),
            (item) => item.path.endsWith('/eligibility'),
          );
          results.push({
            label,
            status: receipt.status,
            eligible: receipt.body.eligible ?? null,
            reason: receipt.body.reason ?? receipt.body.errorCode ?? null,
          });
          await expect(
            page.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ }),
          ).not.toBeChecked();
          await expect(page.getByRole('button', { name: 'Запустить проверку', exact: true })).toBeDisabled();
        }

        return { results, overflowPx: await overflow() };
      });
    }
  }

  clearTimeout(deadline);
} catch {
  state.cases[stage] ??= { result: 'FAIL', reason: 'RUNNER_OR_BROWSER_FAILURE' };
} finally {
  await Promise.allSettled([...pending]);
  await browser?.close().catch(() => {});
  state.closed = true;
  state.elapsedMs = Date.now() - started;
  await writeFile(
    evidence,
    `# TASK53 bounded native picker smoke\n\nNo mocks. Origin ${origin}. One fresh own account, credentials/cookies RAM only. No private screenshots, trace, storage state or raw auth responses. Scan/provider POST hard-denied. Task left open.\n\n\`\`\`json\n${JSON.stringify(state, null, 2)}\n\`\`\`\n`,
    { flag: 'wx' },
  );
  console.log(JSON.stringify({ evidence, ...state }));
}
