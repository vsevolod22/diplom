import assert from 'node:assert/strict';
import { after, before, test as nodeTest } from 'node:test';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { chromium, expect as playwrightExpect } from '@playwright/test';

// node --test tests-vite/ui/scans/sbomPendingFocus.browser.mjs
// Bounded, synthetic component fixture only; never starts the app or reads its env.
const test = (name, run, options) => nodeTest(name, options, run);
const root = fileURLToPath(new URL('../../../', import.meta.url));
const folder = resolve(root, 'test-results/scan-select-sbom-focus');
const variant = process.env.SBOM_FOCUS_VARIANT ?? 'production';
assert(['baseline', 'production'].includes(variant));
const sourcePath = resolve(
  root,
  'src/features/scans/report/ui/controls/SbomReportControls/SbomReportControls.tsx',
);
const focusSourcePath = resolve(root, 'src/features/scans/report/ui/controls/useReportControlFocus.ts');
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve('vite/package.json'))('esbuild');
const expect = playwrightExpect.configure({ timeout: 700 });
const receipt = {
  variant,
  startedAt: new Date().toISOString(),
  tests: [],
  errors: [],
  denied: [],
  scope:
    'actual components; trusted keyboard Enter submit and Radix options; synthetic only, no SR/live claim',
};
let server, browser, context, watchdog;

const entry = `
import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {ScanReportSections} from '@/features/scans/report/sections';
import {SbomReportControls} from '@/features/scans/report/controls';
import {ScanSelect} from '@/shared/ui/fields/ScanSelect';
const digest='sha256:'+'a'.repeat(64), image='registry-1.docker.io/library/alpine@'+digest, checkedAt='2026-11-02T00:00:00.000Z';
const checked={check:'sbom',coverage:'image',outcome:'checked',scannerVersion:'synthetic',checkedAt,componentCount:1};
const status={scanId:'synthetic-focus-only',state:'completed',digest,imageReference:image,platform:'linux/amd64',checks:['sbom'],perCheck:{sbom:checked}};
const initialQuery={view:'report-v1',limit:25,sort:'name:asc',ecosystem:null,name:null};
const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
window.probe={trace:[],focus:[],keys:[],release:null,reject:null,update:null,owner:null};
for(const type of ['focusin','focusout'])document.addEventListener(type,e=>window.probe.focus.push({type,tag:e.target.tagName}));
document.addEventListener('keydown',e=>window.probe.keys.push({key:e.key,tag:e.target.tagName,trusted:e.isTrusted}));
window.fetch=()=>{throw new Error('Application fetch forbidden in synthetic focus regression')};
function Integrated(){
 const [owner,setOwner]=useState('owner-a');
 const [mounted,setMounted]=useState(true);
 window.probe.owner=()=>setOwner('owner-b');
 window.probe.unmount=()=>setMounted(false);
 const transport={kind:'live',capabilities:{list:true},sbom:async(id,cursor,signal,query)=>{
  window.probe.trace.push({owner,cursor:cursor??null,query:{...query}});
  const result={...checked,image,platform:'linux/amd64',os:{name:'alpine',version:'3.21'},components:[{ecosystem:'apk',name:'synthetic-library',version:'1.0'}],nextCursor:null,page:{version:1,limit:query.limit,offset:0,returnedCount:1,totalCount:1,matchedCount:1,sort:query.sort,filters:{ecosystem:query.ecosystem??null,name:query.name??null}}};
  if(window.probe.trace.length!==2)return result;
  return new Promise((resolve,reject)=>{window.probe.release=()=>resolve(result);window.probe.reject=()=>reject(new Error('Synthetic read failed'))});
 }};
 return <QueryClientProvider client={client}>{mounted?<ScanReportSections status={status} transport={transport} scope={['live-scans',1,owner]} demo={false} filter="all" onResetFilter={()=>{}}/>:null}</QueryClientProvider>;
}
function Controlled(){
 const [state,setState]=useState({query:initialQuery,disabled:false,outerDisabled:false,owner:'owner-a',mounted:true});
 window.probe.update=update=>setState(previous=>({...previous,...update,query:update.query?{...previous.query,...update.query}:previous.query}));
 return <fieldset id="outer-controls" disabled={state.outerDisabled}>{state.mounted?<SbomReportControls key={state.owner} query={state.query} disabled={state.disabled} onChange={query=>{window.probe.trace.push({query:{...query}});setState(previous=>({...previous,query,disabled:true}))}}/>:null}</fieldset>;
}
function KeyboardSelect(){
 const [value,setValue]=useState('one');
 return <><ScanSelect aria-label="Keyboard selector" value={value} options={[{value:'one',label:'Alpha'},{value:'two',label:'Beta'}]} onValueChange={next=>{window.probe.trace.push({value:next});setValue(next)}}/><button id="after-selector">After selector</button></>;
}
const params=new URL(location.href).searchParams;
createRoot(document.getElementById('root')).render(params.get('selector')==='1'?<KeyboardSelect/>:params.get('controlled')==='1'?<Controlled/>:<Integrated/>);
`;

before(
  async () => {
    await mkdir(folder, { recursive: true });
    receipt.sourceSha256 = createHash('sha256')
      .update(await readFile(sourcePath))
      .digest('hex');
    receipt.focusSourceSha256 = createHash('sha256')
      .update(await readFile(focusSourcePath))
      .digest('hex');
    const built = await esbuild.build({
      stdin: { contents: entry, resolveDir: root, sourcefile: 'sbom-focus-memory-entry.tsx', loader: 'tsx' },
      bundle: true,
      write: false,
      outdir: 'memory-build',
      platform: 'browser',
      format: 'esm',
      jsx: 'automatic',
      alias: { '@': resolve(root, 'src') },
      define: { 'process.env.NODE_ENV': '"production"' },
      loader: { '.css': 'css', '.svg': 'text' },
      logLevel: 'silent',
    });
    const js = built.outputFiles.find((file) => file.path.endsWith('.js')).text;
    const css = built.outputFiles.find((file) => file.path.endsWith('.css')).text;
    receipt.bundleSha256 = createHash('sha256').update(js).digest('hex');
    server = createServer((req, res) => {
      const pathname = new URL(req.url, 'http://synthetic.invalid').pathname;

      if (req.method !== 'GET' || !['/', '/probe.js', '/probe.css'].includes(pathname)) {
        receipt.denied.push(req.method + ' ' + pathname);
        res.writeHead(404);
        res.end();

        return;
      }

      res.setHeader(
        'Content-Type',
        pathname === '/' ? 'text/html' : pathname === '/probe.css' ? 'text/css' : 'application/javascript',
      );
      res.end(
        pathname === '/'
          ? '<html lang="ru"><meta charset="utf-8"><link rel="icon" href="data:,"><title>Synthetic SBOM focus</title><link rel="stylesheet" href="/probe.css"><button id="outside">Другое действие</button><div id="root"></div><div id="reading-area" style="height:80px">Обычный текст вне управления</div><script type="module" src="/probe.js"></script></html>'
          : pathname === '/probe.css'
            ? css
            : js,
      );
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const port = server.address().port;
    assert(![8080, 8081].includes(port));
    receipt.origin = 'http://127.0.0.1:' + port;
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-background-networking', '--disable-component-update', '--no-default-browser-check'],
    });
    receipt.browser = browser.version();
    context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false, hasTouch: true });
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());

      if (
        url.origin !== receipt.origin ||
        route.request().method() !== 'GET' ||
        !['/', '/probe.js', '/probe.css'].includes(url.pathname)
      ) {
        receipt.denied.push(route.request().method() + ' ' + url.pathname);

        return route.abort();
      }

      return route.continue();
    });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    watchdog = setTimeout(() => {
      void context?.close();
    }, 50000);
  },
  { timeout: 15000 },
);

after(async () => {
  clearTimeout(watchdog);
  await context?.close();
  await browser?.close();

  if (server?.listening) {
    await new Promise((done) => server.close(done));
  }

  // The release manifest is an additional preservation guard, not a test prerequisite.
  const manifestText = await readFile(resolve(folder, 'baseline-manifest.json'), 'utf8').catch((error) => {
    if (error.code === 'ENOENT') {
      return null;
    }

    throw error;
  });
  const manifest = manifestText ? JSON.parse(manifestText) : { files: {} };
  receipt.releaseManifestPresent = manifestText !== null;
  receipt.protectedDrift = [];
  for (const [path, expected] of Object.entries(manifest.files)) {
    if (resolve(root, path) === sourcePath) {
      continue;
    }

    const actual = createHash('sha256')
      .update(await readFile(resolve(root, path)))
      .digest('hex');

    if (actual !== expected) {
      receipt.protectedDrift.push(path);
    }
  }
  receipt.sourceUnchangedDuringRun =
    receipt.sourceSha256 ===
    createHash('sha256')
      .update(await readFile(sourcePath))
      .digest('hex');
  receipt.completedAt = new Date().toISOString();
  await writeFile(resolve(folder, 'browser-' + variant + '.json'), JSON.stringify(receipt, null, 2) + '\n');
  assert(receipt.sourceUnchangedDuringRun);
  assert.deepEqual(receipt.protectedDrift, []);
  assert.deepEqual(receipt.errors, []);
  assert.deepEqual(receipt.denied, []);
});

async function scenario(name, width, controlled, body, interaction = 'keyboard-option') {
  const page = await context.newPage();
  const row = { name, width, interaction, status: 'running' };
  receipt.tests.push(row);
  page.on('pageerror', (error) => receipt.errors.push(error.message));
  try {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(receipt.origin + (controlled ? '/?controlled=1' : '/'), { waitUntil: 'load' });

    if (!controlled) {
      await page.locator('details[aria-label="Пакеты SBOM"] > summary').click();
    }

    await page.locator('details.scan-report-filters > summary').click();
    const sort = page.getByRole('combobox', { name: 'Сортировка · Пакеты', exact: true });
    const input = page.getByRole('combobox', { name: 'Название пакета', exact: true });
    await expect(sort).toBeEnabled();
    await input.fill('unapplied-package');

    if (interaction === 'keyboard-option') {
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(sort).toBeFocused();
    } else {
      // Reach the input with native Tab, not focus() or a simulated change/submit.
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(input).toBeFocused();
    }

    await sort.evaluate((element) => {
      window.probe.original = element;
      window.probe.input = document.querySelector('input');
      window.probe.beforeY = scrollY;
    });
    const start = async () => {
      if (interaction === 'keyboard-Enter') {
        assert.equal(await page.evaluate(() => window.probe.trace.length), 1);
        await page.keyboard.press('Enter');
      } else {
        await page.keyboard.press('Enter');
        const menu = page.getByRole('listbox');
        await expect(menu).toBeVisible();
        const appearance = await menu.evaluate((element) => {
          const bounds = element.getBoundingClientRect();

          return {
            background: getComputedStyle(element).backgroundColor,
            withinViewport:
              bounds.left >= 0 &&
              bounds.right <= innerWidth &&
              bounds.top >= 0 &&
              bounds.bottom <= innerHeight,
          };
        });
        assert.deepEqual(appearance, { background: 'rgb(27, 27, 36)', withinViewport: true });
        await page.keyboard.press('Home');
        await expect(page.getByRole('option', { name: 'Имя: А → Я', exact: true })).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(page.getByRole('option', { name: 'Имя: Я → А', exact: true })).toBeFocused();
        await page.keyboard.press('Enter');
      }

      await expect(sort).toBeDisabled();
      row.pending = await page.evaluate(() => ({
        active: document.activeElement.tagName,
        fieldsetDisabled: document.querySelector('.scan-report-view-controls').disabled,
        sameSelect: window.probe.original === document.querySelectorAll('[role="combobox"]')[1],
        sameInput: window.probe.input === document.querySelector('input'),
      }));
      assert.deepEqual(row.pending, {
        active: 'BODY',
        fieldsetDisabled: true,
        sameSelect: true,
        sameInput: true,
      });
      await expect(input).toHaveValue('unapplied-package');
    };
    const settle = async (fail = false) => {
      await page.evaluate(
        ({ controlled, fail }) => {
          if (controlled) {
            window.probe.update({ disabled: false });
          } else if (fail) {
            window.probe.reject();
          } else {
            window.probe.release();
          }
        },
        { controlled, fail },
      );
      await expect(sort).toBeEnabled();

      if (!controlled) {
        await expect(page.locator('.scan-report-pages')).toHaveAttribute('aria-busy', 'false');
      }

      row.settled = await page.evaluate(() => ({
        active: document.activeElement.tagName,
        ownSortFocused: document.activeElement === window.probe.original,
        ownInputFocused: document.activeElement === window.probe.input,
      }));
    };
    await body({ page, sort, input, start, settle, row });
    row.status = 'pass';
  } catch (error) {
    row.status = 'fail';
    row.error = error.message;
    throw error;
  } finally {
    Object.assign(
      row,
      await page
        .evaluate(() => ({ trace: window.probe.trace, keys: window.probe.keys, focus: window.probe.focus }))
        .catch(() => ({ trace: null })),
    );
    await page.close();
  }
}

for (const width of [375, 1280]) {
  test(
    `trusted keyboard selection cannot overwrite a newer SBOM query before cleanup ${width}`,
    () =>
      scenario('review-newer-query', width, true, async ({ page, sort, input }) => {
        await page.keyboard.press('Enter');
        await page.keyboard.press('Home');
        await expect(page.getByRole('option', { name: 'Имя: А → Я', exact: true })).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(page.getByRole('option', { name: 'Имя: Я → А', exact: true })).toBeFocused();
        await page.evaluate(() => {
          const observer = new MutationObserver(() => {
            if (document.querySelector('[role="listbox"]')) {
              return;
            }

            observer.disconnect();
            window.probe.beforeCleanup = window.probe.trace.map((call) => ({ ...call.query }));
            window.probe.update({ query: { sort: 'ecosystem:asc', name: 'fresh-package' }, disabled: false });
          });
          observer.observe(document.body, { childList: true, subtree: true });
        });
        await page.keyboard.press('Enter');
        await expect(sort).toHaveText('Экосистема: А → Я');
        await expect(page.getByText('Применённое название пакета: fresh-package')).toBeVisible();
        assert.deepEqual(await page.evaluate(() => window.probe.beforeCleanup), [
          { view: 'report-v1', limit: 25, sort: 'name:desc', ecosystem: null, name: null },
        ]);
        assert.equal(await page.evaluate(() => window.probe.trace.length), 1);
        await expect(input).toHaveValue('unapplied-package');
        await expect(sort).toBeEnabled();
      }),
    { timeout: 6000 },
  );

  test(
    `trusted closed typeahead commits now and cannot override an explicit option or Escape ${width}`,
    async () => {
      const page = await context.newPage();
      const row = {
        name: 'review-closed-typeahead',
        width,
        interaction: 'trusted-keyboard',
        status: 'running',
      };
      receipt.tests.push(row);
      page.on('pageerror', (error) => receipt.errors.push(error.message));
      try {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(receipt.origin + '/?selector=1');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        const trigger = page.getByRole('combobox', { name: 'Keyboard selector' });
        await expect(trigger).toBeFocused();
        await page.keyboard.press('b');
        const afterTypeahead = await page.evaluate(() => window.probe.trace.map((call) => call.value));
        await page.keyboard.press('Enter');
        await page.keyboard.press('Home');
        await expect(page.getByRole('option', { name: 'Alpha', exact: true })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(trigger).toHaveText('Alpha');
        await expect(trigger).toBeFocused();
        await expect(page.getByRole('listbox')).toHaveCount(0);
        assert.deepEqual(afterTypeahead, ['two']);
        assert.deepEqual(await page.evaluate(() => window.probe.trace.map((call) => call.value)), [
          'two',
          'one',
        ]);
        await page.keyboard.press('b');
        await expect(trigger).toHaveText('Beta');
        await expect(trigger).toHaveAttribute('aria-expanded', 'false');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Escape');
        await expect(trigger).toHaveText('Beta');
        await expect(trigger).toBeFocused();
        assert.deepEqual(await page.evaluate(() => window.probe.trace.map((call) => call.value)), [
          'two',
          'one',
          'two',
        ]);
        row.status = 'pass';
      } catch (error) {
        row.status = 'fail';
        row.error = error.message;
        throw error;
      } finally {
        Object.assign(
          row,
          await page
            .evaluate(() => ({ trace: window.probe.trace, keys: window.probe.keys }))
            .catch(() => ({})),
        );
        await page.close();
      }
    },
    { timeout: 6000 },
  );

  test(
    `touch ecosystem menu scrolls inside the dark viewport and resets all/null ${width}`,
    () =>
      scenario('ecosystem-scroll', width, true, async ({ page, sort, input }) => {
        const ecosystem = page.getByRole('combobox', { name: 'Тип пакетов', exact: true });
        await ecosystem.tap();
        const menu = page.getByRole('listbox');
        await expect(menu).toBeVisible();
        await expect(page.getByRole('option', { name: 'Все типы', exact: true })).toHaveAttribute(
          'aria-selected',
          'true',
        );
        const viewport = page.locator('.scan-select__viewport');
        assert.equal(await viewport.evaluate((element) => element.scrollHeight > element.clientHeight), true);
        const bounds = await menu.boundingBox();
        assert(bounds.width <= width - 24 && bounds.height <= 360);
        const last = page.getByRole('option').last();
        const lastLabel = await last.textContent();
        await last.scrollIntoViewIfNeeded();
        assert.equal(await viewport.evaluate((element) => element.scrollTop > 0), true);
        await last.tap();
        await expect(ecosystem).toBeDisabled();
        assert.equal(await page.evaluate(() => window.probe.trace[0].query.ecosystem), lastLabel);
        await page.evaluate(() => window.probe.update({ disabled: false }));
        await expect(ecosystem).toBeFocused();
        await expect(input).toHaveValue('unapplied-package');
        await ecosystem.tap();
        const all = page.getByRole('option', { name: 'Все типы', exact: true });
        await all.scrollIntoViewIfNeeded();
        await all.tap();
        await expect(sort).toBeDisabled();
        assert.equal(await page.evaluate(() => window.probe.trace[1].query.ecosystem), null);
      }),
    { timeout: 6000 },
  );

  for (const failure of [false, true]) {
    test(
      `keyboard Enter ${failure ? 'failed' : 'successful'} read restores input after native disabled blur ${width}`,
      () =>
        scenario(
          'keyboard-restore-' + (failure ? 'failed' : 'success'),
          width,
          false,
          async ({ page, input, start, settle, row }) => {
            await start();
            await settle(failure);
            await expect(input).toBeFocused();
            await expect(input).toHaveValue('unapplied-package');
            assert.equal(
              await input.evaluate(
                (element) => element === window.probe.input && scrollY === window.probe.beforeY,
              ),
              true,
            );
            const trace = await page.evaluate(() => window.probe.trace);
            assert.equal(trace.length, 2);
            assert.deepEqual(
              trace.map((call) => [call.owner, call.cursor, call.query.sort, call.query.name]),
              [
                ['owner-a', null, 'name:asc', null],
                ['owner-a', null, 'name:asc', 'unapplied-package'],
              ],
            );
            row.trustedSubmit = await page.evaluate(() =>
              window.probe.keys.some(
                (event) => event.key === 'Enter' && event.tag === 'INPUT' && event.trusted,
              ),
            );
            assert.equal(row.trustedSubmit, true);

            if (failure) {
              await expect(page.getByRole('button', { name: /Повторить загрузку/ })).toBeVisible();
            }
          },
          'keyboard-Enter',
        ),
      { timeout: 6000 },
    );
  }

  for (const failure of [false, true]) {
    test(
      `same owner/query ${failure ? 'failed' : 'successful'} sort read restores only its own disabled-focus loss ${width}`,
      () =>
        scenario(
          'sort-restore-' + (failure ? 'failed' : 'success'),
          width,
          false,
          async ({ page, sort, input, start, settle, row }) => {
            await start();
            await settle(failure);
            await expect(sort).toBeFocused();
            await expect(sort).toHaveText('Имя: Я → А');
            await expect(input).toHaveValue('unapplied-package');
            row.identity = await sort.evaluate((element) => ({
              sameSelect: element === window.probe.original,
              sameInput: document.querySelector('input') === window.probe.input,
              scrollUnchanged: scrollY === window.probe.beforeY,
            }));
            assert.deepEqual(row.identity, { sameSelect: true, sameInput: true, scrollUnchanged: true });
            const trace = await page.evaluate(() => window.probe.trace);
            assert.equal(trace.length, 2);
            assert.deepEqual(
              trace.map((call) => [call.owner, call.cursor, call.query.sort, call.query.name]),
              [
                ['owner-a', null, 'name:asc', null],
                ['owner-a', null, 'name:desc', null],
              ],
            );

            if (failure) {
              await expect(page.getByRole('button', { name: /Повторить загрузку/ })).toBeVisible();
            }
          },
        ),
      { timeout: 6000 },
    );
  }

  for (const action of ['focus-away-back-to-body', 'pointer-on-text', 'keyboard']) {
    test(
      `manual ${action} cancels deferred focus return ${width}`,
      () =>
        scenario(action, width, false, async ({ page, sort, start, settle }) => {
          await start();

          if (action === 'focus-away-back-to-body') {
            await page.locator('#outside').evaluate((element) => {
              element.focus();
              element.blur();
            });
          }

          if (action === 'pointer-on-text') {
            await page.locator('#reading-area').click();
          }

          if (action === 'keyboard') {
            await page.keyboard.press('Escape');
          }

          assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
          await settle();
          await expect(sort).not.toBeFocused();
        }),
      { timeout: 6000 },
    );
  }

  test(
    `owner replacement discards old read and focus target ${width}`,
    () =>
      scenario('owner-replacement', width, false, async ({ page, start }) => {
        await start();
        await page.evaluate(() => window.probe.owner());
        await expect.poll(() => page.evaluate(() => window.probe.original.isConnected)).toBe(false);
        await page.evaluate(() => window.probe.release());
        await expect(page.locator('details[aria-label="Пакеты SBOM"] .scan-report-pages')).toHaveAttribute(
          'aria-busy',
          'false',
        );
        assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
        // Inspect the replacement owner's correctly closed disclosures without focusing them.
        const fresh = page.locator('[role="combobox"]').nth(1);
        assert.equal(await fresh.evaluate((element) => element.matches(':disabled')), false);
        assert.equal(await fresh.evaluate((element) => element === document.activeElement), false);
        assert.equal(await page.locator('input').inputValue(), '');
        assert.equal(await fresh.evaluate((element) => element === window.probe.original), false);
      }),
    { timeout: 6000 },
  );

  test(
    `unmount cancels return after ignored-abort settlement ${width}`,
    () =>
      scenario('unmount', width, false, async ({ page, start }) => {
        await start();
        await page.evaluate(() => window.probe.unmount());
        await expect(page.locator('.scan-report-filters')).toHaveCount(0);
        await page.evaluate(() => window.probe.release());
        assert.equal(
          await page.evaluate(
            () => document.activeElement === document.body && !window.probe.original.isConnected,
          ),
          true,
        );
      }),
    { timeout: 6000 },
  );

  test(
    `query replacement while pending cannot inherit old focus lease ${width}`,
    () =>
      scenario('query-replacement', width, true, async ({ page, sort, start }) => {
        await start();
        await page.evaluate(() => window.probe.update({ query: { sort: 'ecosystem:asc' }, disabled: false }));
        await expect(sort).toBeEnabled();
        await expect(sort).toHaveText('Экосистема: А → Я');
        await expect(sort).not.toBeFocused();
        assert.equal(await sort.evaluate((element) => element === window.probe.original), true);
      }),
    { timeout: 6000 },
  );

  test(
    `stale ancestor prevents return and later reenabling is not a new lease ${width}`,
    () =>
      scenario('stale-ancestor', width, true, async ({ page, sort, start }) => {
        await start();
        await page.evaluate(() => window.probe.update({ outerDisabled: true, disabled: false }));
        await expect(page.locator('#outer-controls')).toHaveJSProperty('disabled', true);
        await expect(sort).toBeDisabled();
        await page.evaluate(() => window.probe.update({ outerDisabled: false }));
        await expect(sort).toBeEnabled();
        await expect(sort).not.toBeFocused();
      }),
    { timeout: 6000 },
  );

  test(
    `ancestor-only disabling is not owned pending ${width}`,
    () =>
      scenario('ancestor-only', width, true, async ({ page, sort }) => {
        await page.evaluate(() => window.probe.update({ outerDisabled: true }));
        await expect(sort).toBeDisabled();
        await page.evaluate(() => window.probe.update({ outerDisabled: false }));
        await expect(sort).toBeEnabled();
        await expect(sort).not.toBeFocused();
      }),
    { timeout: 6000 },
  );

  test(
    `already blurred control cannot acquire focus from unrelated pending ${width}`,
    () =>
      scenario('already-blurred', width, true, async ({ page, sort }) => {
        await sort.evaluate((element) => element.blur());
        await page.evaluate(() => window.probe.update({ disabled: true }));
        await expect(sort).toBeDisabled();
        await page.evaluate(() => window.probe.update({ disabled: false }));
        await expect(sort).toBeEnabled();
        await expect(sort).not.toBeFocused();
      }),
    { timeout: 6000 },
  );

  test(
    `closed disclosure cannot receive settlement focus ${width}`,
    () =>
      scenario('closed-details', width, true, async ({ page, sort, start }) => {
        await start();
        await page.locator('details.scan-report-filters').evaluate((element) => {
          element.open = false;
        });
        await page.evaluate(() => window.probe.update({ disabled: false }));
        assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
        await page.locator('details.scan-report-filters > summary').click();
        await expect(sort).not.toBeFocused();
      }),
    { timeout: 6000 },
  );
}
