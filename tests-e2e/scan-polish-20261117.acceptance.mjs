// New, bounded, synthetic Chromium acceptance. Never attaches to an existing server/provider.
// Only this filename family and fresh browser-* evidence directories may be written.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer as tcpServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react-swc';
import svgr from 'vite-plugin-svgr';
import { chromium, expect as baseExpect } from '@playwright/test';
import {
  owner,
  binding,
  scanId,
  rootPath,
  reportPath,
  dataset,
  status,
  contextFor,
  historyFor,
  validateFixtures,
} from './release-ux.fixtures.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const folder = join(
  root,
  'test-results/scan-polish-20261117',
  `browser-${new Date().toISOString().replace(/[:.]/g, '-')}`,
);
const expect = baseExpect.configure({ timeout: 5000 });
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const result = {
  startedAt: new Date().toISOString(),
  mode: 'Synthetic actual app routes + production SummaryScope/client; component-only progress and unused ReportAccordion explicitly separate',
  rows: [],
  requests: [],
  denied: [],
  mockFailures: [],
  escapedApi: [],
  pageErrors: [],
  screenshots: [],
  blockedLocalViteSockets: 0,
  cleanup: {},
  limitations: [
    'No live provider, API, Docker, deployment, secret-file reads, or live acceptance claims.',
    'Headless Chromium viewports and emulated reduced motion; not a physical phone, OS assistive technology, or pixel parity.',
    'Current HTTP status parser intentionally exposes no numeric percent. Numeric progress is a controlled genuine-snapshot component probe, not a fabricated HTTP percentage.',
    'ReportAccordion has no production caller; its real component is exercised only in the explicitly labeled renderer.',
    'Chromium 147 interpolates native ::details-content but omits those pseudo-element transitions from element/subtree getAnimations(). Disclosure evidence therefore uses real rAF heights/opacity, recording absent animation objects/events rather than fabricating them; other motion requires running getAnimations/currentTime/keyframes.',
    'Synthetic gates hold native API promises, never add product delays or alter CSS durations/playback/currentTime.',
  ],
  fenceTestLinks: [
    {
      path: 'tests-vite/ui/scans/llmSummary.test.tsx',
      cases: [
        'StrictMode mount replay makes only one summary POST',
        'a failed automatic attempt is retained across focus, reconnect and remount; only explicit retry can send again',
        'post-response policy change withholds generated text',
        'fresh preference identity fences recovery publication even before storage notification',
      ],
    },
    {
      path: 'tests-vite/ui/scans/summaryRecoveryClient.test.ts',
      cases: [
        'fences a late missing response as SESSION, not null, after logout',
        'aborts an in-progress response stream on identity change',
      ],
    },
    {
      path: 'tests-vite/ui/scans/summaryPresentationPolish.test.tsx',
      cases: ['pending semantics, source disclosure, no retry on diagnostics/remount'],
    },
    {
      path: 'tests-vite/ui/scans/scanJourneyMotion.test.tsx',
      cases: ['401/403 private-list removal; truthful progress; native details retain request owner'],
    },
  ],
};
let server,
  browser,
  origin,
  stopped = false;
const contexts = new Set();
const releases = new Set();

const disclosure = {
  provider: 'ModuleAPI',
  model: 'gpt-5.4-mini',
  monetaryLimit: 'uncapped',
  lifetimeUserCostMicros: 5000000,
  requestBudgetMicros: null,
  userBudgetMicros: null,
  scanBudgetMicros: null,
  retention: 'unknown',
  operatorApprovedRouting: true,
  providerComplianceNotProvenByDeclaration: true,
  zeroDataRetentionVerified: false,
  tariffVerified: false,
  costBasis: 'moduleapi-server-estimated-configured-rates-not-invoice',
  estimatedPrice: { unit: 'microUSD-per-million-tokens', input: 750000, output: 4500000 },
  data: 'Sanitized scanner findings, package names, installed and reported fixed versions, and coverage; no raw evidence or credentials.',
};
const summaryContext = {
  ...binding,
  enabled: true,
  policyVersion: 'c'.repeat(64),
  summaryResultRead: true,
  disclosure,
};
const sourceFact = {
  check: 'secret',
  findingId: 'secret-0-1',
  severity: 'UNKNOWN',
  ruleId: 'rule-0000000000000000',
  line: 1,
  evidenceRef: 'result-0-secret-1',
};
const inertText =
  'Сверьте находку с исходным отчётом. <img src=x onerror="alert(1)"> **Не команда** [ссылка](https://invalid.example)';
const reply = {
  ...binding,
  hypotheses: [{ kind: 'hypothesis', text: inertText, citations: ['secret-0-1'] }],
  scannerFacts: [sourceFact],
};
const counters = {
  limits: { input: 10000, output: 10000, costMicros: null },
  used: { input: 10000, output: 10000, costMicros: 100000 },
  held: { input: 0, output: 0, costMicros: 0 },
  carried: { input: 0, output: 0, costMicros: 0 },
  remaining: { input: 0, output: 0, costMicros: null },
  warning: true,
  exhausted: true,
};
const summaryUsage = {
  ...binding,
  available: true,
  integrationEnabled: true,
  quotaEnabled: true,
  monetaryLimit: 'uncapped',
  lifetimeBudget: { limitMicros: 5000000, usedMicros: 1000000, heldMicros: 500000, remainingMicros: 3500000 },
  reason: 'ready',
  window: { start: 0, end: 86400000 },
  signals: [],
  admission: { status: 'fits', reserve: { input: 2048, output: 2048, costMicros: 30000 }, signals: [] },
  user: counters,
  scan: counters,
};
const scans = Array.from({ length: 9 }, (_, index) => ({
  scanId: index ? `00000000-0000-4000-8000-${String(index + 100).padStart(12, '0')}` : scanId,
  digest: binding.digest,
  platform: binding.platform,
  state: 'completed',
  targetLabel: `library/synthetic-image-${index}`,
}));

async function manifest() {
  const paths = [
    'index.html',
    'package.json',
    'pnpm-lock.yaml',
    'vite.config.ts',
    'tests-e2e/ui-polish-acceptance.mjs',
    'tests-e2e/release-ux.fixtures.mjs',
  ];
  async function walk(path) {
    for (const entry of (await readdir(join(root, path), { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const next = `${path}/${entry.name}`;

      if (entry.isDirectory()) {
        await walk(next);
      } else if (entry.isFile()) {
        paths.push(next);
      }
    }
  }

  await walk('src');
  const files = {};
  for (const path of paths.sort()) {
    files[path] = sha256(await readFile(join(root, path)));
  }

  return { sha256: sha256(JSON.stringify(files)), files };
}

function gate() {
  let resolveGate;
  const promise = new Promise((done) => {
    resolveGate = done;
  });
  const release = () => {
    clearTimeout(timer);
    resolveGate();
    releases.delete(release);
  };
  const timer = setTimeout(release, 12000);
  releases.add(release);

  return { promise, release };
}

async function ephemeralPort() {
  const probe = tcpServer();
  try {
    await new Promise((done, fail) => {
      probe.once('error', fail);
      probe.listen(0, '127.0.0.1', done);
    });
    const port = probe.address().port;
    assert(![8080, 8081].includes(port));

    return port;
  } finally {
    if (probe.listening) {
      await new Promise((done) => probe.close(done));
    }
  }
}

async function frames(page, count = 3) {
  await page.evaluate(
    (n) =>
      new Promise((done) => {
        let remaining = n;
        const tick = () => (--remaining <= 0 ? done() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    count,
  );
}

async function tabTo(page, target, maximum = 150) {
  for (let count = 0; count <= maximum; count++) {
    if (await target.evaluate((element) => document.activeElement === element)) {
      return count;
    }

    await page.keyboard.press('Tab');
  }
  throw Error(`Keyboard target not reached: ${target}`);
}

async function geometry(page) {
  const value = await page.evaluate(() => ({
    width: innerWidth,
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    zoom: getComputedStyle(document.documentElement).zoom,
  }));
  assert(value.scrollWidth <= value.width + 1, `Horizontal overflow ${JSON.stringify(value)}`);

  return value;
}

async function screenshot(page, row, name) {
  const path = join(folder, `${row.key}-${name}.png`);
  await page.screenshot({ path, timeout: 5000 });
  const bytes = await readFile(path);
  result.screenshots.push({
    path: path.slice(root.length + 1),
    bytes: bytes.length,
    sha256: sha256(bytes),
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  });
}

async function check(page, row, name, action) {
  if (stopped) {
    throw Error('Whole-run deadline reached');
  }

  const item = { name, passed: false };
  row.checks.push(item);
  try {
    item.evidence = await action();
    item.passed = true;
    console.log(`PASS ${row.key}/${name}`);
  } catch (error) {
    item.error = String(error.stack ?? error).slice(0, 5000);
    console.error(`FAIL ${row.key}/${name}: ${item.error}`);
    await screenshot(page, row, `FAIL-${name}`).catch(() => {});
  }
}

// Passive frame sampling: never pause, seek, slow down, restart, or synthesize an animation.
function installMotionObserver() {
  const selector = [
    '.scan-summary-panel__pending',
    '.scan-summary-panel__empty',
    '.scan-summary-panel__result',
    '.scan-summary-panel__failure',
    '.scan-summary-progress',
    '.scan-summary-progress__indicator',
    '.scan-summary-explanation',
    '.scan-summary-panel__recommendation',
    '.scan-journey-list > header',
    '.scan-journey-list .workbench-v2__records > li',
    '.workbench-v2--create > header',
    '.workbench-v2--create .workbench-v2__form > *',
    '.scan-journey-overview',
    '.scan-journey-overview > section',
    '.scan-journey-overview .scan-report-overview__counts > div',
    '.scan-journey-sections details',
    '.scan-journey-sections .scan-vuln-list > li',
    '.scan-journey-disclosure',
    '.scan-progress-panel__fill',
    '.scan-report-guide__content',
  ].join(',');
  const samples = [];
  const ids = new WeakMap();
  let nextId = 1;
  const started = performance.now();
  window.__scanPolish = { samples, events: [], stopped: false };
  for (const type of ['transitionrun', 'transitionstart', 'transitionend', 'transitioncancel']) {
    document.addEventListener(
      type,
      (event) => {
        if (event.target instanceof Element && event.target.matches('.scan-summary-explanation')) {
          window.__scanPolish.events.push({
            type,
            at: performance.now(),
            property: event.propertyName,
            pseudo: event.pseudoElement,
            elapsedTime: event.elapsedTime,
          });
        }
      },
      true,
    );
  }
  function tick(now) {
    if (window.__scanPolish.stopped || now - started > 45000 || samples.length >= 6000) {
      return;
    }

    for (const element of document.querySelectorAll(selector)) {
      // Query both APIs honestly; Chromium can omit native ::details-content transitions.
      const animations = element
        .getAnimations({ subtree: element.tagName === 'DETAILS' })
        .filter(
          (animation) =>
            animation.playState === 'running' &&
            animation.currentTime !== null &&
            Number(animation.effect.getTiming().duration) > 1,
        );

      if (!animations.length && !element.matches('.scan-summary-explanation')) {
        continue;
      }

      if (!ids.has(element)) {
        ids.set(element, nextId++);
      }

      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const pseudo = element.tagName === 'DETAILS' ? getComputedStyle(element, '::details-content') : null;
      samples.push({
        at: now,
        id: ids.get(element),
        tag: element.tagName,
        className: element.className || element.parentElement?.className || '',
        state: element.getAttribute('data-state'),
        listIndex: element.tagName === 'LI' ? [...element.parentElement.children].indexOf(element) + 1 : null,
        opacity: Number(style.opacity),
        transform: style.transform,
        height: box.height,
        pseudo: pseudo
          ? { height: pseudo.height, opacity: pseudo.opacity, contentVisibility: pseudo.contentVisibility }
          : null,
        animations: animations.map((animation) => ({
          name: animation.animationName ?? animation.transitionProperty,
          currentTime: animation.currentTime,
          playState: animation.playState,
          timing: {
            duration: animation.effect.getTiming().duration,
            delay: animation.effect.getTiming().delay,
            iterations: animation.effect.getTiming().iterations,
          },
          progress: animation.effect.getComputedTiming().progress,
          frames: animation.effect.getKeyframes().map((frame) => ({
            offset: frame.computedOffset,
            opacity: frame.opacity,
            transform: frame.transform,
            height: frame.height,
            contentVisibility: frame.contentVisibility,
          })),
        })),
      });
    }
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}

async function motionEvidence(page, row, target, kind = 'entrance', after = 0) {
  await frames(page, 4);
  const samples = await page.evaluate(
    ({ target, after }) =>
      window.__scanPolish.samples.filter((sample) => sample.at >= after && sample.className.includes(target)),
    { target, after },
  );

  if (target === 'scan-summary-explanation') {
    const events = await page.evaluate(
      (after) => window.__scanPolish.events.filter((event) => event.at >= after),
      after,
    );
    const runningAnimations = samples.flatMap((sample) => sample.animations);
    const intermediate = samples.filter(
      (sample) => Number(sample.pseudo?.opacity) > 0 && Number(sample.pseudo?.opacity) < 1,
    );

    if (row.motion === 'reduce') {
      assert.equal(runningAnimations.length, 0, 'Reduced disclosure still has motion-duration animations');
      assert.equal(intermediate.length, 0, 'Reduced disclosure still interpolates opacity');

      return { target, reducedMotion: true, measuredFrames: samples.length, intermediateFrames: 0, events };
    }

    assert(intermediate.length >= 2, 'No actual intermediate native disclosure opacity/height frames');
    assert(
      new Set(intermediate.map((sample) => sample.pseudo.height)).size >= 2,
      'Native disclosure height did not interpolate',
    );
    assert(
      intermediate.some((sample, index) => index && sample.at > intermediate[index - 1].at),
      'Native disclosure rAF time did not advance',
    );
    const heights = intermediate.map((sample) => parseFloat(sample.pseudo.height));
    assert(
      heights.every(Number.isFinite) && Math.max(...heights) - Math.min(...heights) > 5,
      'Disclosure changes are not meaningful intermediate pixel heights',
    );

    return {
      target,
      evidenceAPI:
        'Passive rAF computed ::details-content geometry/opacity; current Chromium omits pseudo animation objects/events',
      getAnimationsCount: runningAnimations.length,
      intermediate: intermediate.slice(0, 8),
      last: samples.at(-1),
      events,
    };
  }

  if (row.motion === 'reduce') {
    assert.equal(samples.length, 0, `Reduced-motion element still animated: ${target}`);

    return { target, reducedMotion: true, runningSamples: 0 };
  }

  assert(samples.length >= 2, `No observed running frames: ${target}`);
  const groups = new Map();
  for (const sample of samples) {
    if (!groups.has(sample.id)) {
      groups.set(sample.id, []);
    }

    groups.get(sample.id).push(sample);
  }
  const valid = [...groups.values()].find(
    (group) =>
      group.length >= 2 &&
      group.some((sample) =>
        sample.animations.some(
          (animation) => animation.currentTime > 0 && animation.progress > 0 && animation.progress < 1,
        ),
      ) &&
      (kind === 'height'
        ? new Set(group.map((sample) => sample.height.toFixed(2))).size > 1
        : kind === 'transform'
          ? new Set(group.map((sample) => sample.transform)).size > 1
          : group.some((sample) => sample.opacity > 0 && sample.opacity < 1 && sample.transform !== 'none') &&
            new Set(group.map((sample) => sample.opacity.toFixed(4))).size > 1),
  );
  assert(valid, `No genuine intermediate ${kind} values: ${target}`);
  assert(
    valid.some(
      (sample, index) =>
        index && sample.animations[0].currentTime > valid[index - 1].animations[0].currentTime,
    ),
    `currentTime did not advance: ${target}`,
  );

  return { target, sampledFrames: samples.length, intermediate: valid.slice(0, 8), last: valid.at(-1) };
}

async function fixture(row, outcome = 'success') {
  const context = await browser.newContext({
    viewport: { width: row.width, height: 900 },
    reducedMotion: row.motion,
    serviceWorkers: 'block',
  });
  contexts.add(context);
  await context.addInitScript(installMotionObserver);
  await context.routeWebSocket('**/*', (socket) => {
    const url = new URL(socket.url());

    if (url.host === new URL(origin).host && ['ws:', 'wss:'].includes(url.protocol)) {
      result.blockedLocalViteSockets++;
    } else {
      result.denied.push({ row: row.key, reason: 'unexpected-websocket' });
    }

    socket.close();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  page.setDefaultNavigationTimeout(18000);
  page.on('pageerror', (error) => result.pageErrors.push({ row: row.key, message: error.message }));
  const initial = gate(),
    post = gate(),
    list = gate();
  const data = {
    armed: false,
    posts: [],
    currentContext: structuredClone(summaryContext),
    saved: null,
    subject: owner,
    listStatus: 200,
    initial,
    post,
    list,
  };
  row.posts = data.posts;
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const deny = (reason) => {
      result.denied.push({
        row: row.key,
        reason,
        method: request.method(),
        path: url.origin === origin ? url.pathname : 'external',
      });

      return route.abort();
    };

    if (url.origin !== origin) {
      return deny('external');
    }

    const json = (body, code = 200) =>
      route.fulfill({
        status: code,
        contentType: 'application/json',
        body: JSON.stringify(body),
        headers: { 'Cache-Control': 'no-store' },
      });

    if (request.method() === 'POST' && url.pathname === `${rootPath}/llm/summary`) {
      try {
        assert(data.armed && data.posts.length === 0, 'Unarmed or duplicate summary POST');
        data.armed = false;
        const body = request.postDataJSON();
        assert.deepEqual(body, {
          reportVersion: binding.reportVersion,
          consent: { accepted: true, policyVersion: summaryContext.policyVersion },
        });
        data.posts.push({ body, path: url.pathname, syntheticOnly: true });
        await post.promise;

        if (outcome === 'error') {
          return json({ errorCode: 'LLM_HISTORY_CONFLICT' }, 409);
        }

        if (outcome === 'report') {
          data.currentContext = { ...data.currentContext, reportVersion: 'd'.repeat(64) };
        }

        if (outcome === 'policy') {
          data.currentContext = { ...data.currentContext, policyVersion: 'd'.repeat(64) };
        }

        // A late old-session HTTP response is not also an independently recovered owner cache.
        if (!['owner', 'session'].includes(outcome)) {
          data.saved = reply;
        }

        return json(reply);
      } catch (error) {
        result.mockFailures.push({ row: row.key, error: String(error.stack ?? error) });

        return route.abort();
      }
    }

    if (request.method() !== 'GET') {
      return deny('mutation-outside-explicitly-armed-summary');
    }

    if (!url.pathname.startsWith('/api/')) {
      return route.continue();
    }

    result.requests.push({ row: row.key, method: request.method(), path: url.pathname, search: url.search });

    if (url.pathname === '/api/v1/auth/me') {
      return json({ id: data.subject, email: 'synthetic@example.invalid' });
    }

    if (url.pathname === '/api/v1/browser/scans') {
      await list.promise;

      return data.listStatus === 200
        ? json({ scans, nextCursor: null })
        : json({ errorCode: 'FORBIDDEN' }, data.listStatus);
    }

    if (url.pathname === rootPath) {
      return json(status);
    }

    if (url.pathname === `${rootPath}/llm/context`) {
      await initial.promise;

      return json(data.currentContext);
    }

    if (url.pathname === `${rootPath}/llm/summary`) {
      return data.saved ? json(data.saved) : json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404);
    }

    if (url.pathname === `${rootPath}/llm/usage`) {
      return json(summaryUsage);
    }

    if (url.pathname === `${rootPath}/llm/chat/context`) {
      return json({ ...contextFor(true), enabled: false, policyVersion: null, disclosure: null });
    }

    if (url.pathname === `${rootPath}/llm/history`) {
      return json(historyFor(true));
    }

    if (url.pathname === `${rootPath}/llm/chat/usage`) {
      return json({ ...binding, available: false, admission: { status: 'unavailable' } });
    }

    const kind = ['results', 'sbom', 'vuln'].find((value) => url.pathname === `${rootPath}/${value}`);

    return kind ? json(dataset(kind, url)) : deny('unexpected-API');
  });

  return {
    page,
    data,
    close: async () => {
      initial.release();
      post.release();
      list.release();
      const motion = await page
        .evaluate(() => {
          window.__scanPolish.stopped = true;

          return { samples: window.__scanPolish.samples, transitionEvents: window.__scanPolish.events };
        })
        .catch(() => ({ samples: [], transitionEvents: [] }));
      const path = join(folder, `${row.key}-motion.json`);
      await writeFile(path, JSON.stringify(motion, null, 2) + '\n');
      row.motionArtifact = path.slice(root.length + 1);
      await context.close();
      contexts.delete(context);
    },
  };
}

async function goto(page, path) {
  await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
}

async function expectState(page, state) {
  await expect(page.locator('.scan-summary-panel')).toHaveAttribute('data-state', state);
}

async function activate(page, target) {
  await target.focus();
  await expect(target).toBeFocused();
  await page.keyboard.press('Enter');
}

async function startSummary(page, data) {
  data.initial.release();
  await expectState(page, 'empty');
  const button = page.getByRole('button', { name: 'Включить авторазбор ModuleAPI', exact: true });
  await expect(button).toBeEnabled();
  data.armed = true;
  await activate(page, button);
  await expect.poll(() => data.posts.length).toBe(1);
  await expect(page.locator('.scan-summary-progress')).toHaveAttribute('data-phase', 'generation');
}

async function lifecycleEvents(page) {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await frames(page, 8);
}

async function composed(row) {
  const { page, data, close } = await fixture(row);
  try {
    await goto(page, reportPath);
    await expectState(page, 'loading');
    await check(page, row, 'composed-waiting-context-honest-entrance', async () => {
      const panel = page.locator('.scan-summary-panel');
      await expect(panel).toHaveAttribute('aria-busy', 'true');
      await expect(page.locator('.scan-summary-progress')).toHaveAttribute('data-phase', 'context');
      const progress = panel.getByRole('progressbar', { name: 'Подготовка ИИ-отчёта' });
      assert.equal(await progress.getAttribute('value'), null);
      assert.equal(await progress.getAttribute('aria-valuenow'), null);
      assert(!/\d+\s*%/.test(await panel.innerText()));
      assert.equal(data.posts.length, 0);
      const motion = await motionEvidence(page, row, 'scan-summary-panel__pending');
      await page.locator('.scan-summary-panel__pending').scrollIntoViewIfNeeded();
      await screenshot(page, row, 'summary-waiting');

      return { motion, geometry: await geometry(page), posts: data.posts.length };
    });
    await check(page, row, 'composed-overview-real-counts-motion', async () => {
      await expect(page.locator('.scan-journey-overview')).toHaveAttribute('data-terminal', 'true');
      await expect(page.locator('.scan-journey-overview')).toContainText('1 находка');
      await expect(page.locator('.scan-journey-sections')).toBeAttached();

      return motionEvidence(page, row, 'scan-journey-overview');
    });
    data.initial.release();
    await expectState(page, 'empty');
    await check(page, row, 'composed-empty-privacy-optin-no-post', async () => {
      const panel = page.locator('.scan-summary-panel');
      const terms = panel.getByLabel('Условия ModuleAPI');
      await expect(terms).toBeVisible();
      await expect(terms).toContainText('Браузер не повторяет POST автоматически');
      await expect(terms).toContainText('неизвестны');
      await expect(panel.getByRole('link', { name: 'Лимиты ИИ — в аккаунте' })).toBeVisible();
      assert.equal(data.posts.length, 0);
      const motion = await motionEvidence(page, row, 'scan-summary-panel__empty');
      await page.locator('.scan-summary-panel__empty').scrollIntoViewIfNeeded();
      await screenshot(page, row, 'summary-empty');

      return { motion, geometry: await geometry(page), posts: 0 };
    });
    await check(page, row, 'composed-optin-generation-only-one-armed-post', async () => {
      const button = page.getByRole('button', { name: 'Включить авторазбор ModuleAPI', exact: true });
      const tabs = await tabTo(page, button);
      data.armed = true;
      await page.keyboard.press('Enter');
      await expect.poll(() => data.posts.length).toBe(1);
      await expect(page.locator('.scan-summary-progress')).toHaveAttribute('data-phase', 'generation');
      const progress = page.locator('.scan-summary-panel progress');
      assert.equal(await progress.getAttribute('value'), null);
      await lifecycleEvents(page);
      assert.equal(data.posts.length, 1);

      return { tabs, posts: data.posts, pendingPhase: 'generation', geometry: await geometry(page) };
    });
    data.post.release();
    await expectState(page, 'result');
    await check(page, row, 'composed-pending-cue-runs-only-while-pending', async () => {
      const motion = await motionEvidence(page, row, 'scan-summary-progress__indicator');
      await expect(page.locator('.scan-summary-progress')).toHaveCount(0);
      const remaining = await page
        .locator('.scan-summary-panel')
        .evaluate(
          (element) =>
            element
              .getAnimations({ subtree: true })
              .filter((animation) => animation.animationName === 'summary-pending-pulse').length,
        );
      assert.equal(remaining, 0);

      return { motion, terminalPendingAnimations: remaining };
    });
    await check(page, row, 'composed-success-entrance-verified-sources-inert-text', async () => {
      const motion = await motionEvidence(page, row, 'scan-summary-panel__result');

      const prose = page.locator('.scan-summary-panel__prose');
      assert.equal(await prose.textContent(), inertText);
      assert.equal(await prose.locator('img, script, a, strong').count(), 0);
      await expect(page.locator('.scan-summary-panel .report-remediation')).toHaveAttribute(
        'data-finding-id',
        'secret-0-1',
      );
      const reads = result.requests
        .filter((request) => request.row === row.key)
        .map((request) => request.path);
      assert(reads.includes(`${rootPath}/results`) && reads.includes(`${rootPath}/vuln`));

      return {
        motion,
        realSourceCollectionReads: reads.filter((path) => /\/(results|vuln)$/.test(path)),
        posts: data.posts.length,
      };
    });
    await check(page, row, 'composed-summary-disclosure-keyboard-motion', async () => {
      const details = page.locator('.scan-summary-explanation'),
        toggle = details.locator('summary');
      await expect(details).not.toHaveAttribute('open', '');
      row.disclosureSupport = await details.evaluate((element) => ({
        interpolateSize: CSS.supports('interpolate-size: allow-keywords'),
        pseudo: CSS.supports('selector(details::details-content)'),
        discrete: CSS.supports('transition-behavior: allow-discrete'),
        closed: {
          height: element.getBoundingClientRect().height,
          pseudoHeight: getComputedStyle(element, '::details-content').height,
          transition: getComputedStyle(element, '::details-content').transition,
        },
      }));
      const before = await page.evaluate(() => performance.now());
      await activate(page, toggle);
      await expect(details).toHaveAttribute('open', '');
      await frames(page, 2);
      row.disclosureSupport.open = await details.evaluate((element) => ({
        height: element.getBoundingClientRect().height,
        pseudoHeight: getComputedStyle(element, '::details-content').height,
        pseudoOpacity: getComputedStyle(element, '::details-content').opacity,
        directAnimations: element.getAnimations().length,
        subtreeAnimations: element.getAnimations({ subtree: true }).map((animation) => ({
          name: animation.animationName ?? animation.transitionProperty,
          currentTime: animation.currentTime,
          frames: animation.effect.getKeyframes(),
        })),
      }));
      await frames(page, 7);
      const motion = await motionEvidence(page, row, 'scan-summary-explanation', 'height', before);
      await expect(page.locator('.scan-summary-panel__prose')).toBeVisible();
      await expect(toggle).toBeFocused();
      await screenshot(page, row, 'summary-success-expanded');
      const closeBefore = await page.evaluate(() => performance.now());
      await page.keyboard.press('Enter');
      await expect(details).not.toHaveAttribute('open', '');
      await frames(page, 7);
      const closeMotion = await motionEvidence(page, row, 'scan-summary-explanation', 'height', closeBefore);
      await expect(toggle).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(details).toHaveAttribute('open', '');
      assert.equal(data.posts.length, 1);

      return { motion, closeMotion, geometry: await geometry(page), posts: 1, nativeKeyboard: true };
    });
    await check(page, row, 'composed-source-navigation-keyboard-focus', async () => {
      const details = page.locator('.scan-summary-explanation');

      if (!(await details.evaluate((element) => element.open))) {
        await activate(page, details.locator('summary'));
      }

      const link = details.getByRole('link', { name: 'Открыть раздел «Возможные секреты»' });
      const tabs = await tabTo(page, link, 15);
      await frames(page, 20);
      await screenshot(page, row, 'summary-source-card-keyboard');
      await page.keyboard.press('Enter');
      const target = page.locator('#scan-report-secrets-heading');
      await expect(target).toBeVisible();
      await expect(target).toBeFocused();
      assert.equal(data.posts.length, 1);

      return { tabs, target: 'scan-report-secrets-heading', geometry: await geometry(page), posts: 1 };
    });
    await check(page, row, 'composed-success-lifecycle-no-duplicate', async () => {
      await lifecycleEvents(page);
      assert.equal(data.posts.length, 1);

      return { posts: 1, events: ['focus', 'online', 'visibilitychange'] };
    });
  } finally {
    await close();
  }
}

async function failure(row) {
  const { page, data, close } = await fixture(row, 'error');
  try {
    await goto(page, reportPath);
    await startSummary(page, data);
    data.post.release();
    await expectState(page, 'error');
    await check(page, row, 'composed-error-entrance-passive-diagnostics', async () => {
      const alert = page.locator('.scan-summary-panel').getByRole('alert');
      await expect(alert).toContainText('Конфликт сохранения');
      const motion = await motionEvidence(page, row, 'scan-summary-panel__failure');
      const details = page.locator('.scan-summary-panel__diagnostics');
      await expect(details).not.toHaveAttribute('open', '');
      await activate(page, details.locator('summary'));
      await expect(details).toContainText('LLM_HISTORY_CONFLICT');
      await expect(
        page.locator('.scan-summary-panel').getByRole('button', { name: 'Повторить разбор' }),
      ).toBeEnabled();
      await lifecycleEvents(page);
      assert.equal(data.posts.length, 1);
      await screenshot(page, row, 'summary-error-diagnostics');

      return { motion, geometry: await geometry(page), posts: 1 };
    });
    await check(page, row, 'composed-error-spa-remount-no-auto-retry', async () => {
      data.list.release();
      await activate(page, page.locator('a[href="/scans"]').first());
      await expect(page.locator('.scan-journey-list .workbench-v2__records > li')).toHaveCount(9);
      await activate(page, page.locator(`.workbench-v2__records a[href="${reportPath}"]`));
      await expectState(page, 'error');
      await lifecycleEvents(page);
      assert.equal(data.posts.length, 1);

      return { actualSpaUnmountRemount: true, posts: 1, noExplicitRetry: true };
    });
  } finally {
    await close();
  }
}

async function journey(row) {
  const { page, data, close } = await fixture(row);
  try {
    await goto(page, '/scans');
    await expect(page.locator('.scan-journey-list')).toBeVisible();
    data.list.release();
    await expect(page.locator('.workbench-v2__records > li')).toHaveCount(9);
    await check(page, row, 'composed-list-first-six-only-running-entrances', async () => {
      const motion = await motionEvidence(page, row, 'workbench-v2__records');
      const rows = await page.locator('.workbench-v2__records > li').evaluateAll((elements) =>
        elements.map((element, index) => ({
          index: index + 1,
          name: getComputedStyle(element).animationName,
          animations: element.getAnimations().map((animation) => animation.animationName),
          links: element.querySelectorAll('a').length,
          nested: !!element.querySelector('a a, a button'),
        })),
      );
      assert(rows.every((item) => item.links === 1 && !item.nested));
      assert(rows.slice(6).every((item) => item.name === 'none' && item.animations.length === 0));

      if (row.motion !== 'reduce') {
        assert(rows.slice(0, 6).every((item) => item.name === 'scan-journey-enter'));
      } else {
        assert(rows.every((item) => item.name === 'none'));
      }

      const sampledIndexes = await page.evaluate(() =>
        [
          ...new Set(
            window.__scanPolish.samples
              .filter((sample) => sample.className.includes('workbench-v2__records'))
              .map((sample) => sample.listIndex),
          ),
        ].sort(),
      );
      assert.deepEqual(sampledIndexes, row.motion === 'reduce' ? [] : [1, 2, 3, 4, 5, 6]);
      const detailGets = result.requests.filter(
        (request) => request.row === row.key && request.path.startsWith(rootPath),
      );
      assert.equal(detailGets.length, 0);
      await screenshot(page, row, 'scan-list');

      return { motion, rows, sampledIndexes, detailGets: 0, geometry: await geometry(page) };
    });
    await check(page, row, 'composed-list-403-drops-private-rows', async () => {
      data.listStatus = 403;
      await activate(page, page.getByRole('button', { name: 'Обновить список', exact: true }));
      await expect(page.locator('.workbench-v2__records > li')).toHaveCount(0);
      await expect(page.getByRole('alert')).toContainText('недоступны этому аккаунту');

      return { deniedRead: 403, retainedPrivateRows: 0, posts: data.posts.length };
    });
    await goto(page, '/scans/new');
    await expect(page.locator('.workbench-v2--create')).toBeVisible();
    await check(page, row, 'composed-create-entrances-no-start-mutation', async () => {
      const form = page.getByRole('form', { name: 'Параметры скана' });
      await expect(form).toHaveAttribute('aria-busy', 'false');
      const motion = await motionEvidence(page, row, 'workbench-v2__section');
      const summary = page.getByText('Указать адрес вручную', { selector: 'summary' });
      await activate(page, summary);
      await expect(page.getByRole('textbox', { name: 'Адрес образа в Docker Hub' })).toBeVisible();
      await expect(summary).toBeFocused();
      assert.equal(data.posts.length, 0);
      await screenshot(page, row, 'scan-create');

      return { motion, geometry: await geometry(page), posts: 0, nativeManualDisclosure: true };
    });
  } finally {
    await close();
  }
}

async function componentProbe(row) {
  const { page, close } = await fixture(row);
  try {
    await goto(page, '/tests-e2e/scan-polish-20261117.renderer.html');
    const fill = page.locator('.scan-progress-panel__fill'),
      progress = page.getByRole('progressbar');
    await expect(progress).toHaveAttribute('value', '20');
    await frames(page, 3);
    await check(
      page,
      row,
      'component-progress-real-snapshot-native-immediate-visual-intermediate',
      async () => {
        const before = await page.evaluate(() => performance.now());
        await activate(page, page.getByRole('button', { name: 'Server snapshot 65' }));
        await expect(progress).toHaveAttribute('value', '65');
        await expect(progress).toHaveAttribute('aria-valuetext', /65%/);
        const early = await fill.evaluate((element) => ({
          transform: getComputedStyle(element).transform,
          scale: new DOMMatrixReadOnly(getComputedStyle(element).transform).a,
          value: document.querySelector('progress').value,
          hiddenMirror: element.parentElement.getAttribute('aria-hidden'),
        }));
        assert.equal(early.value, 65);
        assert.equal(early.hiddenMirror, 'true');

        if (row.motion === 'reduce') {
          assert(Math.abs(early.scale - 0.65) < 0.001);
        } else {
          assert(
            early.scale >= 0.2 && early.scale < 0.65,
            `Visual did not retain the truthful old value before interpolating: ${JSON.stringify(early)}`,
          );
        }

        await frames(page, 8);
        const motion = await motionEvidence(page, row, 'scan-progress-panel__fill', 'transform', before);

        if (row.motion !== 'reduce') {
          const scales = motion.intermediate.map((sample) =>
            Number(sample.transform.match(/^matrix\(([^,]+)/)?.[1]),
          );
          assert(
            scales.some((scale) => scale > 0.2 && scale < 0.65),
            `No interpolated 20→65 scale: ${scales}`,
          );
          motion.intermediateScales = scales;
        }

        await expect
          .poll(() =>
            fill.evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).a),
          )
          .toBeCloseTo(0.65, 3);
        await expect(page.getByRole('button', { name: 'Server snapshot 65' })).toBeFocused();
        await screenshot(page, row, 'progress-determinate');

        return { explicitlyComponentOnly: true, early, motion };
      },
    );
    await check(page, row, 'component-indeterminate-only-pending-removed-on-failure', async () => {
      const before = await page.evaluate(() => performance.now());
      await activate(page, page.getByRole('button', { name: 'Server snapshot unknown' }));
      assert.equal(await progress.getAttribute('value'), null);
      await expect(page.locator('.scan-progress-panel__track')).toHaveAttribute('data-indeterminate', 'true');
      await frames(page, 6);
      const motion = await motionEvidence(page, row, 'scan-progress-panel__fill', 'transform', before);
      await screenshot(page, row, 'progress-indeterminate');
      await activate(page, page.getByRole('button', { name: 'Server snapshot failed' }));
      await expect(page.locator('.scan-progress-panel__track')).toHaveCount(0);
      await expect(progress).toHaveCount(0);
      await expect(page.locator('.scan-progress-panel')).toContainText('Нет результата');

      return { motion, terminalMovingTracks: 0, fabricatedCompletion: false };
    });
    await check(page, row, 'component-unused-reportaccordion-smooth-keyboard-open-close', async () => {
      const trigger = page.getByRole('button', { name: 'Факты проверки — component probe' });
      const region = page.locator('.scan-report-guide__content');
      const before = await page.evaluate(() => performance.now());
      await activate(page, trigger);
      await expect(trigger).toHaveAttribute('aria-expanded', 'true');
      await frames(page, 7);
      const openMotion = await motionEvidence(page, row, 'scan-report-guide__content', 'height', before);
      await expect(region).toBeVisible();
      await expect(trigger).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: 'Источник component probe' })).toBeFocused();
      await trigger.focus();
      const closeBefore = await page.evaluate(() => performance.now());
      await page.keyboard.press('Space');
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
      await frames(page, 4);
      const closeMotion = await motionEvidence(
        page,
        row,
        'scan-report-guide__content',
        'height',
        closeBefore,
      );
      await expect(page.getByRole('link', { name: 'Источник component probe' })).toBeHidden();
      await expect(trigger).toBeFocused();
      await screenshot(page, row, 'progress-accordion-component');

      return { explicitlyComponentOnly: true, openMotion, closeMotion, geometry: await geometry(page) };
    });
  } finally {
    await close();
  }
}

async function fences(row, fence) {
  const { page, data, close } = await fixture(row, fence);
  try {
    await goto(page, reportPath);
    await startSummary(page, data);
    await check(page, row, `composed-${fence}-late-summary-withheld`, async () => {
      if (fence === 'owner' || fence === 'session') {
        const subject = fence === 'owner' ? 'synthetic-different-owner' : owner;
        await page.evaluate(async (subject) => {
          const driver = await import('/tests-e2e/scan-polish-20261117.session.ts');
          driver.changeSyntheticSession(subject);
        }, subject);
        await expect(page.locator('.scan-summary-panel')).toHaveCount(0);
      }

      data.post.release();
      await frames(page, 15);

      if (fence === 'report' || fence === 'policy') {
        await expectState(page, 'error');
      }

      await expect(page.locator('.scan-summary-panel__result')).toHaveCount(0);
      await expect(page.locator('.scan-summary-panel__prose')).toHaveCount(0);
      await lifecycleEvents(page);
      assert.equal(data.posts.length, 1);
      await screenshot(page, row, `${fence}-fence`);

      return {
        fence,
        actualSummaryClient: true,
        actualSummaryScope: true,
        posts: 1,
        stalePublication: false,
        sessionDriver:
          fence === 'owner' || fence === 'session'
            ? 'real transitionScanSession via synthetic test driver, not a live login'
            : undefined,
      };
    });
  } finally {
    await close();
  }
}

async function qualify() {
  result.sourceBefore = await manifest();
  result.runnerSha256 = sha256(await readFile(fileURLToPath(import.meta.url)));
  for (const link of result.fenceTestLinks) {
    link.sha256 = sha256(await readFile(join(root, link.path)));
    link.executedByThisRunner = false;
  }
  const port = await ephemeralPort();
  origin = `http://127.0.0.1:${port}`;
  result.origin = origin;
  server = await createServer({
    root,
    configFile: false,
    envDir: false,
    envPrefix: [],
    clearScreen: false,
    cacheDir: join(folder, 'vite-cache'),
    plugins: [tailwindcss(), react(), svgr()],
    resolve: { alias: { '@': join(root, 'src') } },
    optimizeDeps: { entries: ['index.html', 'tests-e2e/scan-polish-20261117.renderer.html'] },
    server: { host: '127.0.0.1', port, strictPort: true, hmr: false, proxy: {}, open: false },
  });
  server.middlewares.use((request, response, next) => {
    if (request.url?.startsWith('/api/')) {
      result.escapedApi.push(request.url.split('?')[0]);
      response.writeHead(503);
      response.end('SYNTHETIC_ONLY_NO_BACKEND');
    } else {
      next();
    }
  });
  await server.listen();
  result.fixtureValidation = await validateFixtures(server);
  const contract = await server.ssrLoadModule('/src/shared/api/scans/llmSummaryClient.ts');
  contract.summaryContextSchema.parse(summaryContext);
  contract.summaryReplySchema.parse(reply);
  const usage = await server.ssrLoadModule('/src/shared/api/scans/llmUsageClient.ts');
  usage.usageSchema.parse(summaryUsage);
  assert(usage.usageMatchesDisclosure(summaryUsage, disclosure));
  const transport = await server.ssrLoadModule('/src/shared/api/scans/scanTransport.ts');
  transport.parseCurrentList({ scans, nextCursor: null });
  result.summaryFixtureValidation =
    'Production summary context/reply/usage/disclosure and scan list schemas accepted synthetic fixtures.';
  // Deliberately do not inherit application/provider environment into Chromium.
  browser = await chromium.launch({
    headless: true,
    timeout: 20000,
    env: {},
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-domain-reliability',
      '--no-proxy-server',
    ],
  });
  result.browser = browser.version();
  for (const width of [320, 375, 1280]) {
    for (const motion of ['no-preference', 'reduce']) {
      for (const [name, action] of [
        ['summary', composed],
        ['failure', failure],
        ['journey', journey],
        ['components', componentProbe],
      ]) {
        const row = { key: `${width}-${motion}-${name}`, width, motion, checks: [] };
        result.rows.push(row);
        try {
          await action(row);
        } catch (error) {
          row.error = String(error.stack ?? error).slice(0, 5000);
          console.error(`ROW FAIL ${row.key}: ${row.error}`);
        }
      }
    }
  }
  for (const fence of ['report', 'policy', 'owner', 'session']) {
    const row = {
      key: `1280-no-preference-fence-${fence}`,
      width: 1280,
      motion: 'no-preference',
      checks: [],
    };
    result.rows.push(row);
    try {
      await fences(row, fence);
    } catch (error) {
      row.error = String(error.stack ?? error).slice(0, 5000);
    }
  }
}

async function cleanup() {
  for (const release of [...releases]) {
    release();
  }
  for (const context of contexts) {
    await context.close().catch(() => {});
  }
  contexts.clear();

  if (browser) {
    await browser.close();
    result.cleanup.browserClosed = true;
  }

  if (server) {
    await server.close();
    result.cleanup.serverClosed = true;
  }
}

await mkdir(folder, { recursive: true });
let timer;
const deadline = new Promise((_, fail) => {
  timer = setTimeout(() => {
    stopped = true;
    fail(Error('WHOLE_RUN_DEADLINE_240_SECONDS'));
  }, 240000);
});
try {
  await Promise.race([qualify(), deadline]);
} catch (error) {
  result.fatal = String(error.stack ?? error).slice(0, 6000);
} finally {
  stopped = true;
  clearTimeout(timer);
  await cleanup().catch((error) => {
    result.cleanup.error = String(error);
  });
  result.sourceAfter = await manifest();
  result.sourceChanges = [
    ...new Set([...Object.keys(result.sourceBefore?.files ?? {}), ...Object.keys(result.sourceAfter.files)]),
  ].filter((path) => result.sourceBefore?.files[path] !== result.sourceAfter.files[path]);
  result.sourceStable = result.sourceChanges.length === 0;
  const checks = result.rows.flatMap((row) => row.checks);
  result.summary = {
    total: checks.length,
    passed: checks.filter((check) => check.passed).length,
    failed: checks.filter((check) => !check.passed).length,
    rowFailures: result.rows.filter((row) => row.error).map((row) => ({ key: row.key, error: row.error })),
    syntheticSummaryPosts: result.rows.reduce((total, row) => total + (row.posts?.length ?? 0), 0),
  };
  result.passed =
    !result.fatal &&
    checks.length === 106 &&
    result.summary.passed === 106 &&
    !result.summary.rowFailures.length &&
    result.sourceStable &&
    !result.denied.length &&
    !result.mockFailures.length &&
    !result.escapedApi.length &&
    !result.pageErrors.length;
  result.finishedAt = new Date().toISOString();
  await writeFile(join(folder, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  const report = [
    `# Synthetic Chromium scan polish acceptance`,
    ``,
    `- Passed: ${result.passed}`,
    `- Checks: ${result.summary.passed}/${result.summary.total}; failures: ${result.summary.failed}`,
    `- Source stable: ${result.sourceStable}`,
    `- Chromium: ${result.browser ?? 'not launched'}`,
    `- Unexpected/denied requests: ${result.denied.length}; escaped API: ${result.escapedApi.length}`,
    `- Synthetic summary POSTs: ${result.summary.syntheticSummaryPosts}`,
    ``,
    `## Scope and limitations`,
    ...result.limitations.map((text) => `- ${text}`),
    ``,
    `## Failures`,
    ...result.rows.flatMap((row) => [
      ...(row.error ? [`- ${row.key}: ${row.error}`] : []),
      ...row.checks
        .filter((check) => !check.passed)
        .map((check) => `- ${row.key}/${check.name}: ${check.error}`),
    ]),
    ``,
    `## Screenshots`,
    ...result.screenshots.map((image) => `- ${image.path}`),
    ``,
    `Full assertions, passive running-animation frame evidence, request ledger and before/after source hashes: result.json and *-motion.json.`,
    ``,
  ].join('\n');
  await writeFile(join(folder, 'report.md'), report);
  console.log(
    JSON.stringify(
      {
        folder: folder.slice(root.length + 1),
        passed: result.passed,
        summary: result.summary,
        sourceStable: result.sourceStable,
        sourceChanges: result.sourceChanges,
        denied: result.denied,
        mockFailures: result.mockFailures,
        escapedApi: result.escapedApi,
        pageErrors: result.pageErrors,
        cleanup: result.cleanup,
        fatal: result.fatal,
      },
      null,
      2,
    ),
  );
  process.exitCode = result.passed ? 0 : 1;
}
