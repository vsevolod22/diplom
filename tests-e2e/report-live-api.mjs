// Run: node tests-e2e/report-live-api.mjs
// Synthetic seeded report + current UI + real Nest/auth/SQLite over loopback HTTP.
// Not Trivy, deployment, scanner admission, provider/LLM or live-data acceptance.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const file = fileURLToPath(import.meta.url);
const root = resolve(dirname(file), '..');
const apiRequire = createRequire(join(root, 'server/api/package.json'));
const password = 'synthetic-report-password-1234';
const ownerEmail = 'report-owner@example.com';
const otherEmail = 'report-other@example.com';
const count = 61;
const safeEnv = Object.fromEntries(
  ['PATH', 'HOME', 'TMPDIR', 'LANG', 'TZ', 'SystemRoot']
    .filter((key) => process.env[key] !== undefined)
    .map((key) => [key, process.env[key]]),
);
const source = (path) => pathToFileURL(join(root, path)).href;

async function apiChild() {
  await import(apiRequire.resolve('reflect-metadata'));
  const { NestFactory } = await import(apiRequire.resolve('@nestjs/core'));
  const { AppModule } = await import(source('server/api/src/app.module.ts'));
  const { LedgerStore } = await import(source('server/api/src/ledger/ledger-store.ts'));
  const { normalizeAdvisory } = await import(source('server/api/src/worker/vuln-advisory.ts'));
  let app;
  let stop;
  const stopped = new Promise((resolveStop) => {
    stop = resolveStop;
  });
  process.on('message', (message) => {
    if (message === 'stop') {
      stop();
    }
  });
  process.once('disconnect', stop);
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  const timer = setTimeout(stop, 180_000);
  try {
    const listen = async () => {
      app = await NestFactory.create(AppModule, { logger: false });
      await app.listen(0, '127.0.0.1');

      return `http://127.0.0.1:${app.getHttpServer().address().port}`;
    };
    const registrationOrigin = await listen();
    const register = async (email) => {
      const response = await fetch(`${registrationOrigin}/api/v1/auth/register`, {
        method: 'POST',
        headers: { origin: process.env.AUTH_ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      assert.equal(response.status, 201);

      return response.json();
    };
    const owner = await register(ownerEmail),
      other = await register(otherEmail);
    // AuthStore fingerprints browser access at construction. Reopen the temporary
    // databases with the final enrollment before establishing browser sessions.
    await app.close();
    app = undefined;
    process.env.SCAN_BROWSER_ALLOWED_USER_IDS = `${owner.id},${other.id}`;
    const apiOrigin = await listen();
    const ledger = app.get(LedgerStore).ledger;
    const digest = `sha256:${'a'.repeat(64)}`;
    const image = `registry-1.docker.io/library/alpine@${digest}`;
    const scanId = ledger.enqueue({
      subject: owner.id,
      idempotencyKey: 'report-live-api',
      registry: 'registry-1.docker.io',
      repository: 'library/alpine',
      digest,
      platform: 'linux/amd64',
      checks: '["secret","sbom","vuln"]',
      scope: 'image',
    }).scanId;
    const job = ledger.claim();
    assert.equal(job.scanId, scanId);
    const provenanceRef = `target-${'b'.repeat(64)}`;
    const findings = Array.from({ length: count }, (_, i) => {
      const cveId = `CVE-2026-${String(i).padStart(4, '0')}`;
      const packageName = `pkg-${String(i).padStart(2, '0')}`;
      const advisory = normalizeAdvisory(
        {
          Title: `Synthetic issue ${i}`,
          Description:
            '<script>unsafe markup</script>Safe synthetic advisory https://example.invalid CANARY-private',
          Severity: i < 31 ? 'LOW' : 'HIGH',
          SeveritySource: 'nvd',
          DataSource: { ID: 'nvd' },
        },
        provenanceRef,
        cveId,
      );
      assert.ok(!JSON.stringify(advisory).includes('CANARY'));

      return {
        findingId: `vuln-${createHash('sha256')
          .update(JSON.stringify(['apk', provenanceRef, cveId, packageName, '1.2-r0']))
          .digest('hex')}`,
        cveId,
        ecosystem: 'apk',
        provenanceRef,
        packageName,
        installedVersion: '1.2-r0',
        fixedVersion: null,
        severity: i < 31 ? 'LOW' : 'HIGH',
        severitySources: ['nvd'],
        advisory,
      };
    });
    const outcomes = [
      {
        check: 'secret',
        outcome: 'checked',
        scannerVersion: '0.69.3',
        findings: Array.from({ length: count }, (_, i) => ({
          findingId: `secret-${i}-0`,
          ruleId: i < 31 ? 'rule-known' : 'rule-unknown',
          line: i < 31 ? i : null,
          evidenceRef: `result-${i}-secret-0`,
        })),
      },
      {
        check: 'sbom',
        outcome: 'checked',
        scannerVersion: '0.69.3',
        sbom: {
          image,
          platform: 'linux/amd64',
          os: { name: 'alpine', version: '3.20' },
          components: Array.from({ length: count }, (_, i) => ({
            ecosystem: i < 31 ? 'apk' : 'npm',
            name: `pkg-${String(i).padStart(2, '0')}`,
            version: '1',
          })),
        },
      },
      { check: 'vuln', outcome: 'checked', scannerVersion: '0.69.3', image, findings },
    ];
    assert.equal(ledger.finishCombined(scanId, job.attempts, outcomes, undefined, job.leaseToken), true);
    const { NGINX_ARCHIVE_TARGET } = await import(source('server/api/src/oci/bounded-image-archive.ts'));
    const seedCancellation = async (mode) => {
      const target =
        mode === 'archive' || mode === 'storage-error'
          ? NGINX_ARCHIVE_TARGET
          : {
              registry: 'registry-1.docker.io',
              repository: 'library/alpine',
              digest,
              platform: 'linux/amd64',
            };
      const id = ledger.enqueue({
        ...target,
        subject: owner.id,
        idempotencyKey: `cancel-${mode}`,
        checks: '["secret","sbom","vuln"]',
        scope: 'image',
      }).scanId;

      if (mode === 'storage-error') {
        const { default: Database } = await import(apiRequire.resolve('better-sqlite3'));
        const { consumeOne } = await import(source('server/api/src/worker/outbox-consumer.ts'));
        // This connection and trigger touch only the freshly created disposable ledger.
        const raw = new Database(process.env.SCAN_LEDGER_PATH);
        try {
          raw.exec(`CREATE TRIGGER reject_browser_checkpoint BEFORE INSERT ON scan_checkpoints
            WHEN NEW.scan_id = '${id}' AND NEW.check_name = 'sbom'
            BEGIN SELECT RAISE(ABORT, 'SYNTHETIC_STORAGE_CANARY'); END`);
          const envelope = {
            receipt: {
              ...target,
              layerDigests: [`sha256:${'a'.repeat(64)}`],
              diffIds: [`sha256:${'b'.repeat(64)}`],
              archiveSha256: `sha256:${'c'.repeat(64)}`,
              profileVersion: 'nginx-alpine-amd64-v1',
              resourcePolicyVersion: 'nginx-archive-resources-v1',
              checksVersion: 'trivy-0.69.3-archive-v1',
            },
            scannerVersion: '0.69.3',
            checkedAt: Date.now(),
            metrics: {
              wireBytes: 100,
              requests: 5,
              compressedBytes: 50,
              expandedBytes: 2048,
              entries: 1,
              archiveBytes: 4096,
              reservationPeak: 4096,
              scratchPeak: 4096,
            },
          };
          const neverScan = async () => {
            throw new Error('Unexpected real scanner invocation');
          };
          await assert.rejects(
            consumeOne(
              ledger,
              { timeoutMs: 1000, dbDir: dirname(process.env.SCAN_LEDGER_PATH), archivePolicy: 'proof' },
              neverScan,
              Date.now(),
              neverScan,
              neverScan,
              async (_checks, options) => {
                assert.equal(
                  options.onCheckpoint('secret', {
                    ...envelope,
                    secret: { outcome: 'checked', findings: outcomes[0].findings },
                  }),
                  true,
                );
                options.onCheckpoint('sbom', {
                  ...envelope,
                  sbom: {
                    outcome: 'checked',
                    sbom: {
                      ...outcomes[1].sbom,
                      image: `${target.registry}/${target.repository}@${target.digest}`,
                    },
                  },
                });
                throw new Error('Checkpoint storage failure was swallowed');
              },
            ),
            (error) =>
              error.code === 'SQLITE_CONSTRAINT_TRIGGER' && error.message === 'SYNTHETIC_STORAGE_CANARY',
          );
          assert.equal(ledger.state(id, owner.id), 'running');
          assert.equal(ledger.archiveResult(id, owner.id), undefined);
          assert.equal(ledger.result(id, owner.id), undefined);
          assert.deepEqual(
            ledger.events(id, owner.id, null).map((event) => event.state),
            ['queued', 'running'],
          );
          assert.deepEqual(raw.prepare('SELECT check_name FROM scan_checkpoints WHERE scan_id = ?').all(id), [
            { check_name: 'secret' },
          ]);
        } finally {
          raw.exec('DROP TRIGGER IF EXISTS reject_browser_checkpoint');
          raw.close();
        }

        return { id, mode };
      }

      const claim = ledger.claim();
      assert.equal(claim.scanId, id);

      if (mode === 'ordinary') {
        assert.equal(ledger.checkpointCombined(claim, outcomes[0]), true);
        assert.equal(ledger.checkpointCombined(claim, outcomes[2]), true);
      } else if (mode === 'archive') {
        assert.equal(
          ledger.checkpointArchive(claim, 'sbom', {
            receipt: {
              ...target,
              layerDigests: [`sha256:${'a'.repeat(64)}`],
              diffIds: [`sha256:${'b'.repeat(64)}`],
              archiveSha256: `sha256:${'c'.repeat(64)}`,
              profileVersion: 'nginx-alpine-amd64-v1',
              resourcePolicyVersion: 'nginx-archive-resources-v1',
              checksVersion: 'trivy-0.69.3-archive-v1',
            },
            scannerVersion: '0.69.3',
            checkedAt: Date.now(),
            metrics: {
              wireBytes: 100,
              requests: 5,
              compressedBytes: 50,
              expandedBytes: 2048,
              entries: 1,
              archiveBytes: 4096,
              reservationPeak: 4096,
              scratchPeak: 4096,
            },
            sbom: {
              outcome: 'checked',
              sbom: {
                ...outcomes[1].sbom,
                image: `${target.registry}/${target.repository}@${target.digest}`,
              },
            },
          }),
          true,
        );
      }

      return { id, mode };
    };
    const cancellations = [];
    for (const mode of ['ordinary', 'archive', 'empty']) {
      cancellations.push(await seedCancellation(mode));
    }
    // Respect the real per-owner active-scan cap: seed the fourth case only after browser cancellations.
    process.on('message', async (message) => {
      if (message !== 'seed-storage-error') {
        return;
      }

      try {
        process.send({ cancellation: await seedCancellation('storage-error') });
      } catch (error) {
        process.send({ fixtureError: String(error) });
      }
    });
    process.send({ apiOrigin, scanId, count, cancellations });
    await stopped;
  } finally {
    clearTimeout(timer);

    if (app) {
      await app.close();
    }

    if (process.connected) {
      process.disconnect();
    }
  }
}

async function managed() {
  const { chromium, expect: baseExpect } = await import('@playwright/test');
  const expect = baseExpect.configure({ timeout: 7000 });
  const { createServer } = await import('vite');
  const [{ default: react }, { default: tailwindcss }, { default: svgr }, { default: tsconfigPaths }] =
    await Promise.all([
      import('@vitejs/plugin-react-swc'),
      import('@tailwindcss/vite'),
      import('vite-plugin-svgr'),
      import('vite-tsconfig-paths'),
    ]);
  const directory = await mkdtemp(join(tmpdir(), 'report-live-api-'));
  const sockets = new Set(),
    errors = [],
    egress = [],
    receipts = [],
    checks = [];
  let api, vite, browser, apiOrigin, origin;
  let childClosed;
  const started = Date.now();
  const allocator = net.createServer();
  let abort;
  const aborted = new Promise((_, reject) => {
    abort = () => reject(new Error('Managed integration deadline/signal'));
  });
  const timer = setTimeout(abort, 180_000);
  process.once('SIGTERM', abort);
  process.once('SIGINT', abort);
  const closedPort = (address) =>
    new Promise((resolveClosed) => {
      if (!address) {
        return resolveClosed(true);
      }

      const url = new URL(address),
        socket = net.connect({ host: '127.0.0.1', port: Number(url.port) });
      socket.once('connect', () => {
        socket.destroy();
        resolveClosed(false);
      });
      socket.once('error', () => resolveClosed(true));
      socket.setTimeout(1000, () => {
        socket.destroy();
        resolveClosed(false);
      });
    });
  try {
    await Promise.race([
      aborted,
      (async () => {
        await new Promise((resolveListen) => allocator.listen(0, '127.0.0.1', resolveListen));
        const port = allocator.address().port;
        await new Promise((resolveClose) => allocator.close(resolveClose));
        origin = `http://127.0.0.1:${port}`;
        api = spawn(process.execPath, ['--import', apiRequire.resolve('tsx/esm'), file, '--api-child'], {
          cwd: join(root, 'server/api'),
          env: {
            ...safeEnv,
            NODE_ENV: 'test',
            AUTH_DB_PATH: join(directory, 'auth.sqlite'),
            SCAN_LEDGER_PATH: join(directory, 'ledger.sqlite'),
            AUTH_ORIGIN: origin,
            AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
            SCAN_ANALYST_REVIEWS_ENABLED: 'true',
          },
          stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
        });
        childClosed = once(api, 'close');
        const ready = await Promise.race([
          once(api, 'message').then(([value]) => value),
          childClosed.then(([code]) => {
            throw new Error(`API fixture exited before readiness (${code})`);
          }),
        ]);
        apiOrigin = ready.apiOrigin;
        const scanPath = `/api/v1/browser/scans/${ready.scanId}`;
        vite = await createServer({
          root,
          configFile: false,
          envDir: false,
          cacheDir: join(directory, 'vite-cache'),
          optimizeDeps: { entries: ['index.html'] },
          plugins: [tailwindcss(), react(), svgr(), tsconfigPaths()],
          server: {
            host: '127.0.0.1',
            port,
            strictPort: true,
            hmr: false,
            proxy: { '/api/v1': { target: apiOrigin, changeOrigin: false } },
          },
        });
        vite.httpServer.on('connection', (socket) => {
          sockets.add(socket);
          socket.once('close', () => sockets.delete(socket));
        });
        await vite.listen();
        browser = await chromium.launch({ headless: true });
        const newContext = async () => {
          const context = await browser.newContext({
            viewport: { width: 1280, height: 900 },
            reducedMotion: 'reduce',
            serviceWorkers: 'block',
          });
          // No mocked HTTP: only block non-loopback browser egress; every app/API request continues untouched.
          await context.route('**/*', (route) => {
            const url = new URL(route.request().url());

            if (url.origin === origin) {
              return route.continue();
            }

            egress.push(url.origin);

            return route.abort();
          });
          context.on('page', (page) => {
            page.setDefaultTimeout(7000);
            page.on('pageerror', (error) => errors.push(error.message));
          });

          return context;
        };
        const context = await newContext(),
          page = await context.newPage();
        const login = async (target, email) => {
          await target.goto(`${origin}/login`);
          await target.getByLabel('Email', { exact: true }).fill(email);
          await target.getByLabel('Пароль', { exact: true }).fill(password);
          const response = target.waitForResponse(
            (r) => r.url() === `${origin}/api/v1/auth/login` && r.request().method() === 'POST',
          );
          const [loginResponse] = await Promise.all([
            response,
            target.getByRole('button', { name: 'Войти', exact: true }).click(),
          ]);
          assert.equal(loginResponse.status(), 200);
          await expect(target).toHaveURL(`${origin}/account`);
          const identity = target.getByRole('region', { name: 'Email аккаунта', exact: true });
          await expect(identity.getByText(email, { exact: true })).toBeVisible();
        };
        await login(page, ownerEmail);
        const cookie = (await context.cookies(origin)).find((value) => value.name === 'demo_session');
        assert.ok(cookie?.httpOnly && cookie.sameSite === 'Lax');
        const specs = [
          {
            kind: 'vuln',
            label: 'Уязвимости',
            section: '#scan-report-vulnerabilities',
            rows: 'ul.scan-vuln-list > li',
            limit: 7,
            sort: 'severity:desc',
            unsaved: /Уязвимости: завершённый результат не сохранён/,
          },
          {
            kind: 'sbom',
            label: 'Пакеты',
            section: 'details[aria-label="Пакеты SBOM"]',
            rows: 'ul.scan-report-inventory > li',
            limit: 25,
            sort: 'name:asc',
            unsaved: /Состав пакетов не сохранён до отмены/,
          },
          {
            kind: 'results',
            label: 'Возможные секреты',
            section: '#scan-report-secrets',
            rows: 'ul.scan-report-inventory > li',
            limit: 25,
            sort: 'ruleId:asc',
            unsaved: /Результат поиска секретов не сохранён до отмены/,
          },
        ];
        const sectionOf = (spec) => page.locator(spec.section);
        const reveal = async (spec) => {
          const section = sectionOf(spec);

          if (spec.kind === 'sbom') {
            await section.locator(':scope > summary').click();
          }

          return section;
        };
        const select = async (section, label, option) => {
          await section.getByRole('combobox', { name: label, exact: true }).click();
          await page.getByRole('option', { name: option, exact: true }).click();
        };
        const turn = (spec, direction, position = 'снизу') => {
          const name =
            spec.kind === 'vuln'
              ? direction === 'next'
                ? 'Следующая страница'
                : 'Предыдущая страница'
              : `${direction === 'next' ? 'Далее' : 'Назад'} · ${spec.label}${position === 'сверху' ? ' · сверху' : ''}`;

          return sectionOf(spec)
            .getByRole('navigation', { name: `Пагинация ${spec.label} · ${position}`, exact: true })
            .getByRole('button', { name, exact: true });
        };
        const rowsOf = (spec, value) => (spec.kind === 'sbom' ? value.components : value.findings);
        const rowId = (spec, row) => (spec.kind === 'sbom' ? row.name : row.findingId);
        const verify = async (spec, wire) => {
          assert.equal(wire.status(), 200);
          assert.equal(wire.headers()['cache-control'], 'no-store');
          const value = await wire.json();
          const section = sectionOf(spec),
            rows = rowsOf(spec, value);
          assert.equal(value.page.version, 1);
          assert.equal(value.page.totalCount, count);
          await expect(section.locator('.scan-report-pages')).toHaveAttribute('aria-busy', 'false');
          await expect(section.getByRole('alert')).toHaveCount(0);
          await expect(section.locator(spec.rows)).toHaveCount(rows.length);
          await expect(section.locator('.scan-report-pages__status')).toContainText(
            `Совпадений во всём отчёте ${spec.label}: ${value.page.matchedCount}`,
          );
          const text = await section.locator(spec.rows).allTextContents();
          rows.forEach((row, index) =>
            assert.ok(
              text[index].includes(
                spec.kind === 'vuln' ? row.cveId : spec.kind === 'sbom' ? row.name : `ID: ${row.findingId}`,
              ),
            ),
          );
          receipts.push({ kind: spec.kind, ...value.page, nextCursor: value.nextCursor !== null });

          return value;
        };
        const reportReply = (spec, expected = {}, hasCursor) =>
          page.waitForResponse((r) => {
            const url = new URL(r.url());

            return (
              url.origin === origin &&
              url.pathname === `${scanPath}/${spec.kind}` &&
              r.request().method() === 'GET' &&
              url.searchParams.get('view') === 'report-v1' &&
              (hasCursor === undefined || url.searchParams.has('cursor') === hasCursor) &&
              Object.entries(expected).every(([key, value]) => url.searchParams.get(key) === String(value))
            );
          });
        const verifyFirstPage = async (spec, wire) => {
          assert.equal(new URL(wire.url()).searchParams.has('cursor'), false);
          const value = await verify(spec, wire);
          assert.equal(value.page.offset, 0);
          assert.equal(value.page.limit, spec.limit);
          assert.ok(Object.values(value.page.filters).every((filter) => filter === null));

          return value;
        };
        const change = async (spec, action, expected, hasCursor = false) => {
          const response = reportReply(spec, expected, hasCursor).catch((cause) => {
            throw new Error(
              `No ${spec.kind} report-v1 response for ${JSON.stringify(expected)} (cursor: ${hasCursor})`,
              { cause },
            );
          });
          const [wire] = await Promise.all([response, action()]);

          return verify(spec, wire);
        };
        const [initialReplies] = await Promise.all([
          Promise.all(specs.map((spec) => reportReply(spec))),
          page.goto(`${origin}/scans/${ready.scanId}`),
        ]);
        for (const [index, spec] of specs.entries()) {
          const section = await reveal(spec);
          const initial = await verifyFirstPage(spec, initialReplies[index]);
          await section.getByText(`Фильтры и сортировка · ${spec.label}`, { exact: true }).click();
          for (const limit of spec.kind === 'vuln' ? [spec.limit] : [5, 10, 25, 50]) {
            let value =
              spec.kind === 'vuln'
                ? initial
                : await change(
                    spec,
                    () => select(section, `Строк на странице · ${spec.label}`, String(limit)),
                    { limit, sort: spec.sort },
                  );
            const firstIds = rowsOf(spec, value).map((row) => rowId(spec, row));
            value = await change(spec, () => turn(spec, 'next', 'сверху').click(), { limit }, true);
            assert.equal(value.page.offset, limit);
            value = await change(spec, () => turn(spec, 'back').click(), { limit });
            assert.equal(value.page.offset, 0);
            assert.deepEqual(
              rowsOf(spec, value).map((row) => rowId(spec, row)),
              firstIds,
            );
            const ids = [...firstIds];
            for (let offset = limit; value.nextCursor && offset < count; offset += limit) {
              value = await change(spec, () => turn(spec, 'next').click(), { limit }, true);
              assert.equal(value.page.offset, offset);
              ids.push(...rowsOf(spec, value).map((row) => rowId(spec, row)));
            }
            assert.equal(value.nextCursor, null);
            assert.equal(ids.length, count);
            assert.equal(new Set(ids).size, count);
            await expect(turn(spec, 'next')).toBeDisabled();
            checks.push(`${spec.label}: limit=${limit}, complete unique traversal + top-next/bottom-back`);
          }
        }
        const [cve, sbom, secret] = specs;
        const cveSection = sectionOf(cve);
        const severity = (label) => select(cveSection, 'Уровень опасности · Уязвимости', label);
        let value = await change(cve, () => severity('Высокий'), { severity: 'HIGH' });
        assert.equal(value.page.matchedCount, 30);
        assert.ok(value.findings.every((row) => row.severity === 'HIGH'));
        assert.equal(value.findings.length, cve.limit);
        await cveSection.getByRole('button', { name: 'Подробности проверки' }).click();
        const details = page.getByRole('dialog', { name: 'Проверки уязвимостей' });
        await expect(
          details.getByRole('region', { name: 'Приоритет разбора · текущая страница' }),
        ).toContainText(`Уточнить версию или оценку: ${cve.limit}`);
        await details.getByRole('button', { name: 'Закрыть подробности' }).click();
        checks.push(
          'CVE triage counts the visible page, not all HTTP matches, and does not infer a fix where none is reported',
        );
        const reviewedFinding = value.findings[0];
        const reviewPath = `${scanPath}/vuln/${reviewedFinding.findingId}/review`;
        const reviewedRow = (targetPage) =>
          targetPage.locator('#scan-report-vulnerabilities li.scan-vuln-row').filter({
            has: targetPage.getByText(reviewedFinding.cveId, { exact: true }),
          });
        const openReview = async (targetPage) => {
          const panel = reviewedRow(targetPage).locator('.finding-analyst-review');
          await panel.getByText('Решение аналитика', { exact: true }).click();

          return panel;
        };
        const reviewReply = (targetPage, method) =>
          targetPage.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === reviewPath && response.request().method() === method,
          );
        const reviewPanel = await openReview(page);
        await expect(reviewPanel.getByRole('status')).toContainText('Решение ещё не принято');
        const reviewReason = 'Учебное решение: проверить пакет при пересборке образа';
        await reviewPanel.getByRole('combobox', { name: 'Решение' }).click();
        await page.getByRole('option', { name: 'Временное исключение', exact: true }).click();
        await reviewPanel.getByLabel('Причина', { exact: true }).fill(reviewReason);
        const reviewDate = reviewPanel.getByLabel('Дата пересмотра (UTC)', { exact: true });
        const tomorrow = await reviewDate.getAttribute('min');
        assert.match(tomorrow ?? '', /^\d{4}-\d{2}-\d{2}$/);
        await reviewDate.fill(tomorrow);
        const [savedDecision] = await Promise.all([
          reviewReply(page, 'POST'),
          reviewPanel.getByRole('button', { name: 'Сохранить решение' }).click(),
        ]);
        assert.equal(savedDecision.status(), 200);
        assert.equal(savedDecision.headers()['cache-control'], 'no-store');
        await expect(reviewPanel.getByRole('status')).toContainText('Действует временное исключение');
        await expect(reviewPanel.getByText(reviewReason, { exact: true })).toBeVisible();
        await expect(
          reviewedRow(page).getByText(reviewedFinding.cveId, { exact: true }).first(),
        ).toBeVisible();
        await expect(cveSection.locator('li.scan-vuln-row')).toHaveCount(cve.limit);
        const persistedReview = await context.request.get(`${origin}${reviewPath}`);
        assert.equal(persistedReview.status(), 200);
        const storedReview = await persistedReview.json();
        assert.equal(storedReview.history[0].reason, reviewReason);
        checks.push(
          'Analyst review: verified report row, explicit expiring decision persisted with history; original CVE row and page count unchanged',
        );

        const deadlinePage = await context.newPage();
        try {
          await deadlinePage.clock.install();
          await deadlinePage.goto(`${origin}/scans/${ready.scanId}`);
          const [deadlineReply, clockPanel] = await Promise.all([
            reviewReply(deadlinePage, 'GET'),
            openReview(deadlinePage),
          ]);
          const { evaluatedAt } = await deadlineReply.json();
          await expect(clockPanel.getByRole('status')).toContainText('Действует временное исключение');
          const untilMidnight = Date.parse(`${tomorrow}T00:00:00.000Z`) - evaluatedAt;
          assert.ok(untilMidnight > 0);
          await deadlinePage.clock.fastForward(untilMidnight + 1000);
          await expect(clockPanel.getByRole('status')).toContainText('Срок пересмотра наступил');
          await expect(clockPanel.getByText(reviewReason, { exact: true })).toBeVisible();
          await expect(
            reviewedRow(deadlinePage).getByText(reviewedFinding.cveId, { exact: true }).first(),
          ).toBeVisible();
          checks.push(
            'Analyst review: browser clock crossing UTC midnight marks the exception due, without removing its history or CVE',
          );
        } finally {
          await deadlinePage.close();
        }

        value = await change(cve, () => select(cveSection, 'Сортировка · Уязвимости', 'Сначала низкие'), {
          sort: 'severity:asc',
          severity: 'HIGH',
        });
        assert.equal(value.page.offset, 0);
        value = await change(cve, () => severity('Все уровни опасности'), { sort: 'severity:asc' });
        assert.equal(value.findings[0].severity, 'LOW');
        assert.ok(value.findings[0].advisory);
        assert.ok(!JSON.stringify(value).includes('CANARY'));
        const advisoryCard = cveSection.locator('li.scan-vuln-row').first();
        const advisoryDetails = advisoryCard.locator('details').filter({
          has: page.getByText('Подробности · описание уязвимости и источники', { exact: true }),
        });
        await advisoryDetails.locator(':scope > summary').click();
        await expect(advisoryDetails).toHaveAttribute('open', '');
        await expect(advisoryDetails.getByText(/Safe synthetic advisory/)).toBeVisible();
        assert.ok(!(await cveSection.innerText()).includes('CANARY'));
        const sbomSection = sectionOf(sbom);
        value = await change(sbom, () => select(sbomSection, 'Тип пакетов', 'npm'), { ecosystem: 'npm' });
        assert.equal(value.page.matchedCount, 30);
        value = await change(sbom, () => select(sbomSection, 'Сортировка · Пакеты', 'Имя: Я → А'), {
          sort: 'name:desc',
          ecosystem: 'npm',
        });
        assert.equal(value.components[0].name, 'pkg-60');
        const packageName = sbomSection.getByRole('combobox', { name: 'Название пакета', exact: true });
        const applyName = () => sbomSection.getByRole('button', { name: 'Найти пакет', exact: true }).click();
        await packageName.fill('PKG-5');
        value = await change(sbom, applyName, { name: 'pkg-5', ecosystem: 'npm' });
        assert.equal(value.page.filters.name, 'pkg-5');
        assert.equal(value.page.matchedCount, 10);
        const secretSection = sectionOf(secret);
        const linePresence = (label) => select(secretSection, 'Номер строки', label);
        const secretSort = (label) => select(secretSection, 'Сортировка · Возможные секреты', label);
        const ruleId = secretSection.getByRole('textbox', { name: 'Код правила', exact: true });
        const applyRule = () =>
          secretSection.getByRole('button', { name: 'Найти по правилу', exact: true }).click();
        value = await change(secret, () => linePresence('Неизвестен'), { linePresence: 'unknown' });
        assert.equal(value.page.matchedCount, 30);
        assert.ok(value.findings.every((row) => row.line === null));
        await ruleId.fill('rule-unknown');
        value = await change(secret, applyRule, { ruleId: 'rule-unknown', linePresence: 'unknown' });
        assert.equal(value.page.matchedCount, 30);
        await change(secret, () => secretSort('Строка: по убыванию'), {
          sort: 'line:desc',
          ruleId: 'rule-unknown',
        });
        checks.push(
          'Global severity, ecosystem + normalized ASCII name, ruleId + unknown-line filters; all three sort controls; normalized advisory decoded/rendered',
        );
        value = await change(cve, () => severity('Не определён'), { severity: 'UNKNOWN' });
        assert.equal(value.page.matchedCount, 0);
        assert.equal(value.nextCursor, null);
        await expect(cveSection.getByText(/По выбранному фильтру находок нет/)).toBeVisible();
        await expect(cveSection.getByRole('navigation')).toHaveCount(0);
        value = await change(cve, () => severity('Все уровни опасности'), { sort: 'severity:asc' });
        assert.equal(value.page.offset, 0);
        assert.equal(value.page.matchedCount, count);
        await packageName.fill('no-such-package');
        value = await change(sbom, applyName, { name: 'no-such-package', ecosystem: 'npm' });
        assert.equal(value.page.matchedCount, 0);
        assert.equal(value.nextCursor, null);
        await expect(sbomSection.getByText(/Пакетов с такими параметрами нет/)).toBeVisible();
        await expect(sbomSection.getByRole('navigation')).toHaveCount(0);
        value = await change(
          sbom,
          () => sbomSection.getByRole('button', { name: 'Сбросить название', exact: true }).click(),
          { ecosystem: 'npm' },
        );
        assert.equal(value.page.offset, 0);
        assert.equal(value.page.matchedCount, 30);
        assert.equal(value.page.filters.name, null);
        await expect(packageName).toHaveValue('');
        await ruleId.fill('no-such-rule');
        value = await change(secret, applyRule, { ruleId: 'no-such-rule', linePresence: 'unknown' });
        assert.equal(value.page.matchedCount, 0);
        assert.equal(value.nextCursor, null);
        await expect(secretSection.getByText(/По выбранному фильтру находок нет/)).toBeVisible();
        await expect(secretSection.getByRole('navigation')).toHaveCount(0);
        value = await change(
          secret,
          () => secretSection.getByRole('button', { name: 'Сбросить правило', exact: true }).click(),
          { linePresence: 'unknown' },
        );
        assert.equal(value.page.offset, 0);
        assert.equal(value.page.matchedCount, 30);
        assert.equal(value.page.filters.ruleId, null);
        await expect(ruleId).toHaveValue('');
        checks.push(
          'All categories: global zero matches retain whole totals, hide empty pagers and recover first pages through real filter reset controls',
        );
        value = await change(secret, () => linePresence('Известен'), {
          linePresence: 'known',
          sort: 'line:desc',
        });
        assert.equal(value.page.matchedCount, 31);
        assert.deepEqual(
          value.findings.map((row) => row.line),
          Array.from({ length: 31 }, (_, i) => 30 - i),
        );
        await expect(secretSection.getByText('Строка 0', { exact: true })).toBeVisible();
        value = await change(secret, () => secretSort('Строка: по возрастанию'), {
          linePresence: 'known',
          sort: 'line:asc',
        });
        assert.deepEqual(
          value.findings.map((row) => row.line),
          Array.from({ length: 31 }, (_, i) => i),
        );
        for (const sort of ['line:asc', 'line:desc']) {
          value = await change(
            secret,
            () => (sort === 'line:asc' ? linePresence('Все строки') : secretSort('Строка: по убыванию')),
            { sort },
          );
          assert.equal(value.page.matchedCount, count);
          assert.equal(value.page.filters.linePresence, null);
          assert.deepEqual(
            value.findings.slice(0, 31).map((row) => row.line),
            Array.from({ length: 31 }, (_, i) => (sort === 'line:asc' ? i : 30 - i)),
          );
          assert.ok(value.findings.slice(31).length > 0);
          assert.ok(value.findings.slice(31).every((row) => row.line === null));
        }
        checks.push(
          'Secrets: line zero is known and rendered; numeric ascending/descending order keeps unknown lines last',
        );
        const [reloadReplies] = await Promise.all([
          Promise.all(specs.map((spec) => reportReply(spec))),
          page.reload(),
        ]);
        for (const [index, spec] of specs.entries()) {
          await reveal(spec);
          await verifyFirstPage(spec, reloadReplies[index]);
        }
        checks.push(
          'Reload: real owner cookie retained; fresh report-v1 first pages, default filters/limits, no persisted opaque cursor',
        );
        const restoredReview = await openReview(page);
        await expect(restoredReview.getByText(reviewReason, { exact: true })).toBeVisible();
        const staleTab = await context.newPage();
        try {
          await staleTab.goto(`${origin}/scans/${ready.scanId}`);
          const staleReview = await openReview(staleTab);
          await expect(staleReview.getByRole('status')).toContainText('Действует временное исключение');
          const followUpReason = 'Учебное решение: вернуть находку в отслеживание';
          const staleReason = 'Учебный черновик из вкладки со старой версией';
          const fillTrack = async (panel, reason) => {
            await panel.getByLabel('Причина', { exact: true }).fill(reason);
            const date = panel.getByLabel('Дата пересмотра (UTC)', { exact: true });
            const minimum = await date.getAttribute('min');
            assert.match(minimum ?? '', /^\d{4}-\d{2}-\d{2}$/);
            await date.fill(minimum);
          };
          await fillTrack(restoredReview, followUpReason);
          const [savedTrack] = await Promise.all([
            reviewReply(page, 'POST'),
            restoredReview.getByRole('button', { name: 'Сохранить решение' }).click(),
          ]);
          assert.equal(savedTrack.status(), 200);
          assert.deepEqual(
            (await savedTrack.json()).history.map((entry) => entry.decision),
            ['exception', 'track'],
          );
          await expect(restoredReview.getByRole('status')).toContainText('Находка отслеживается');
          await fillTrack(staleReview, staleReason);
          const [staleWrite] = await Promise.all([
            reviewReply(staleTab, 'POST'),
            staleReview.getByRole('button', { name: 'Сохранить решение' }).click(),
          ]);
          assert.equal(staleWrite.status(), 409);
          await expect(staleReview.getByRole('status')).toContainText('Конфликт версий');
          await expect(staleReview.getByLabel('Причина', { exact: true })).toHaveValue(staleReason);
          await expect(staleReview.getByRole('button', { name: 'Сохранить решение' })).toHaveAttribute(
            'aria-disabled',
            'true',
          );
          await staleReview.getByRole('button', { name: 'Обновить историю' }).click();
          const history = staleReview.getByRole('list', { name: 'История решений' });
          await expect(history.getByRole('listitem')).toHaveCount(2);
          await expect(history).toContainText(followUpReason);
          await expect(history).not.toContainText(staleReason);
          checks.push(
            'Analyst review: reload retains history; second tab cannot overwrite a newer decision; refresh keeps both committed revisions',
          );
        } finally {
          await staleTab.close();
        }
        const anonymous = await newContext(),
          anonymousPage = await anonymous.newPage();
        await anonymousPage.goto(`${origin}/login`);
        for (const suffix of [
          '',
          '/vuln?view=report-v1',
          '/sbom?view=report-v1',
          '/results?view=report-v1',
        ]) {
          const response = await anonymous.request.get(`${origin}${scanPath}${suffix}`);
          assert.equal(response.status(), 401);
        }
        await anonymousPage.goto(`${origin}/scans/${ready.scanId}`);
        await expect(anonymousPage.getByRole('link', { name: 'войдите', exact: true })).toBeVisible();
        await expect(anonymousPage.locator('.scan-vuln-row')).toHaveCount(0);
        checks.push(
          'Anonymous: status + three real report endpoints 401; UI login-required guard, no report rows',
        );
        const foreign = await newContext(),
          foreignPage = await foreign.newPage();
        await login(foreignPage, otherEmail);
        const foreignReview = await foreign.request.get(`${origin}${reviewPath}`);
        assert.equal(foreignReview.status(), 404);
        assert.ok(!(await foreignReview.text()).includes(reviewReason));
        assert.equal((await anonymous.request.get(`${origin}${reviewPath}`)).status(), 401);
        checks.push('Analyst review: foreign account and guest receive no history from the real API');
        for (const suffix of [
          '',
          '/vuln?view=report-v1&cursor=malformed',
          '/sbom?view=report-v1',
          '/results?view=report-v1',
        ]) {
          const response = await foreign.request.get(`${origin}${scanPath}${suffix}`);
          assert.equal(response.status(), 404);
          assert.ok(!(await response.text()).includes('CVE-2026'));
        }
        const denied = foreignPage.waitForResponse((r) => new URL(r.url()).pathname === scanPath);
        await foreignPage.goto(`${origin}/scans/${ready.scanId}`);
        assert.equal((await denied).status(), 404);
        await expect(foreignPage.getByRole('alert')).toContainText('Не удалось получить данные скана');
        await expect(foreignPage.locator('.scan-vuln-row')).toHaveCount(0);
        checks.push(
          'Foreign enrolled account: status + all report endpoints 404 (including malformed cursor); no owner rows in UI',
        );
        for (const scenario of [...ready.cancellations, { mode: 'storage-error' }]) {
          const mode = scenario.mode;
          let id = scenario.id;

          if (mode === 'storage-error') {
            const seeded = once(api, 'message');
            api.send('seed-storage-error');
            const [reply] = await seeded;
            assert.equal(reply.fixtureError, undefined);
            assert.equal(reply.cancellation.mode, mode);
            id = reply.cancellation.id;
          }

          const path = `/api/v1/browser/scans/${id}`;
          const saved =
            mode === 'ordinary'
              ? ['secret', 'vuln']
              : mode === 'archive'
                ? ['sbom']
                : mode === 'storage-error'
                  ? ['secret']
                  : [];
          await page.goto(`${origin}/scans/${id}`);
          await expect(page.getByRole('button', { name: 'Отменить скан', exact: true })).toBeVisible();
          await expect(page.locator('.scan-vuln-row')).toHaveCount(0);

          if (mode === 'storage-error') {
            const response = await context.request.get(`${origin}${path}`);
            assert.equal(response.status(), 200);
            const snapshot = await response.json();
            assert.equal(snapshot.state, 'running');
            assert.ok(Object.values(snapshot.perCheck).every((value) => value === null));
            for (const spec of specs) {
              const section = sectionOf(spec);
              await expect(section.locator(spec.rows)).toHaveCount(0);
              await expect(section.getByText(/Полный итог.*: 0|SCAN_FAILED/)).toHaveCount(0);
            }
            await expect(page.locator('body')).not.toContainText('SYNTHETIC_STORAGE_CANARY');
          }

          await page.getByRole('button', { name: 'Отменить скан', exact: true }).click();
          const confirmation = page.getByRole('alertdialog', { name: 'Отменить скан?', exact: true });
          const [cancelled] = await Promise.all([
            page.waitForResponse(
              (r) => r.url() === `${origin}${path}/cancel` && r.request().method() === 'POST',
            ),
            confirmation.getByRole('button', { name: 'Подтвердить отмену', exact: true }).click(),
          ]);
          assert.equal(cancelled.status(), 200);
          await expect(
            page.getByText(
              saved.length
                ? /Сканирование отменено\. Сохранены результаты завершённых проверок/
                : /Сканирование отменено\. Сохранённых результатов завершённых проверок нет/,
            ),
          ).toBeVisible();
          await expect(page.getByText('Скан отменён; realtime остановлен')).toBeVisible();
          const beforeReload = await (await context.request.get(`${origin}${path}`)).json();
          assert.equal(beforeReload.state, 'cancelled');
          assert.deepEqual(
            Object.keys(beforeReload.perCheck).filter((key) => beforeReload.perCheck[key] !== null),
            saved,
          );
          const isSaved = (spec) => saved.includes(spec.kind === 'results' ? 'secret' : spec.kind);
          for (const spec of specs) {
            const section = await reveal(spec);

            if (!isSaved(spec)) {
              await expect(section.getByText(spec.unsaved)).toBeVisible();
              await expect(section.locator(spec.rows)).toHaveCount(0);
              continue;
            }

            await expect(section.locator(spec.rows)).toHaveCount(spec.limit);
            for (let offset = spec.limit; offset < count; offset += spec.limit) {
              await turn(spec, 'next', 'сверху').click();
              const end = Math.min(offset + spec.limit, count);
              await expect(section.getByText(`Строки ${offset + 1}–${end}`, { exact: true })).toBeVisible();
              await expect(section.locator(spec.rows)).toHaveCount(end - offset);
            }
            await expect(turn(spec, 'next', 'сверху')).toBeDisabled();
            await expect(
              section.getByText(`Совпадений во всём отчёте ${spec.label}: ${count}`, { exact: true }),
            ).toBeVisible();
          }
          const eventReply = await context.request.get(`${origin}${path}/events`, {
            headers: { accept: 'text/event-stream' },
          });
          assert.equal(eventReply.status(), 200, `${mode}: SSE replay HTTP status`);
          assert.match(eventReply.headers()['content-type'], /^text\/event-stream\b/);
          const events = await eventReply.text();
          const hints = [...events.matchAll(/^data: (.+)$/gm)].map(([, data]) => JSON.parse(data));
          assert.deepEqual(
            hints.map((hint) => hint.state),
            ['queued', 'running', 'cancelled'],
            `${mode}: SSE replay states`,
          );
          assert.ok(hints.every((hint) => hint.scanId === id));
          assert.doesNotMatch(events, /SYNTHETIC_STORAGE_CANARY/);
          await page.reload();
          await expect(page.getByText('Скан отменён; realtime остановлен')).toBeVisible();
          assert.deepEqual(await (await context.request.get(`${origin}${path}`)).json(), beforeReload);
          for (const spec of specs.filter(isSaved)) {
            const section = await reveal(spec);
            await expect(section.locator(spec.rows)).toHaveCount(spec.limit);
          }
          for (const suffix of [
            '',
            '/results?view=report-v1',
            '/sbom?view=report-v1',
            '/vuln?view=report-v1',
            '/events',
          ]) {
            assert.equal((await foreign.request.get(`${origin}${path}${suffix}`)).status(), 404);
            assert.equal((await anonymous.request.get(`${origin}${path}${suffix}`)).status(), 401);
          }
          await foreignPage.goto(`${origin}/scans/${id}`);
          await expect(foreignPage.getByRole('alert')).toContainText('Не удалось получить данные скана');
          await expect(foreignPage.locator('.scan-report-sections')).toHaveCount(0);
          await anonymousPage.goto(`${origin}/scans/${id}`);
          await expect(anonymousPage.getByRole('link', { name: 'войдите', exact: true })).toBeVisible();
          await expect(anonymousPage.locator('.scan-report-sections')).toHaveCount(0);
          await expect(page.locator('body')).not.toContainText('SYNTHETIC_STORAGE_CANARY');
          checks.push(
            `Cancellation ${mode}: real button/POST + GET, saved subset ${saved.join(',') || 'none'}, all saved pages, unknown siblings, SSE, reload and HTTP/UI owner fences`,
          );

          if (mode === 'storage-error') {
            checks.push(
              'Storage error: real consumer propagates SQLite failure after Secrets checkpoint; running/unknown before cancel, retained Secrets only afterwards, no fabricated failed/zero outcome or raw error in UI',
            );
          }
        }
        await page.goto(`${origin}/account`);
        await page.getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click();
        await expect(page).toHaveURL(/\/login$/);
        await page.goto(`${origin}/scans/${ready.scanId}`);
        await expect(page.getByRole('link', { name: 'войдите', exact: true })).toBeVisible();
        await expect(page.locator('.scan-vuln-row')).toHaveCount(0);
        checks.push('Real HTTP logout revokes owner session; revisiting report cannot republish owner cache');
        assert.deepEqual(errors, []);
        assert.deepEqual(egress, []);
      })(),
    ]);
  } finally {
    clearTimeout(timer);
    process.removeListener('SIGTERM', abort);
    process.removeListener('SIGINT', abort);

    if (allocator.listening) {
      await new Promise((resolveClose) => allocator.close(resolveClose));
    }

    if (browser) {
      await browser.close();
    }

    for (const socket of sockets) {
      socket.destroy();
    }

    if (vite) {
      await vite.close();
    }

    if (api && api.exitCode === null && api.signalCode === null) {
      if (api.connected) {
        api.send('stop');
      } else {
        api.kill('SIGTERM');
      }

      const killTimer = setTimeout(() => api.kill('SIGKILL'), 5000);
      try {
        await childClosed;
      } finally {
        clearTimeout(killTimer);
      }
    }

    await rm(directory, { recursive: true, force: true });
    assert.ok(await closedPort(origin), 'Vite loopback listener leaked');
    assert.ok(await closedPort(apiOrigin), 'Nest loopback listener leaked');
    console.log(
      JSON.stringify({
        cleanup: 'PASS',
        browserClosed: !!browser,
        apiExitCode: api?.exitCode,
        listenersClosed: true,
        temporarySqliteAndCacheRemoved: true,
      }),
    );
  }
  console.log(
    JSON.stringify(
      {
        status: 'PASS',
        scope: 'DIP39/41 synthetic seeded report / real ephemeral Nest HTTP + SQLite / current UI',
        durationMs: Date.now() - started,
        browser: browser.version(),
        checks,
        confirmedReportPages: receipts.length,
        browserErrors: errors.length,
        externalBrowserRequests: egress.length,
        mockedHttp: false,
        docker: false,
        actualTrivy: false,
        deployment: false,
        llmCalls: 0,
      },
      null,
      2,
    ),
  );
}

if (process.argv.includes('--api-child')) {
  await apiChild();
} else if (process.argv.includes('--managed')) {
  await managed();
} else {
  // Re-exec before importing Vite/Nest/browser libraries, excluding private env, NODE_OPTIONS and keys.
  const child = spawn(process.execPath, [file, '--managed'], {
    cwd: root,
    env: safeEnv,
    stdio: 'inherit',
    detached: true,
  });
  const killOwnedGroup = () => {
    if (!child.pid) {
      return;
    }

    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      /* Owned process group already exited. */
    }
  };
  let hardStop;
  const terminate = () => {
    child.kill('SIGTERM');
    hardStop ??= setTimeout(killOwnedGroup, 5000);
  };
  const deadline = setTimeout(terminate, 230_000);
  process.once('SIGTERM', terminate);
  process.once('SIGINT', terminate);
  try {
    const [code] = await once(child, 'close');
    process.exitCode = code ?? 1;

    if (code !== 0) {
      killOwnedGroup();
    }
  } finally {
    clearTimeout(deadline);
    clearTimeout(hardStop);
    process.removeListener('SIGTERM', terminate);
    process.removeListener('SIGINT', terminate);

    if (child.exitCode === null && child.signalCode === null) {
      killOwnedGroup();
    }
  }
}
