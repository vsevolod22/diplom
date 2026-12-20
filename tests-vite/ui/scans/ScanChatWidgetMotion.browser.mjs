import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { chromium, expect as playwrightExpect } from '@playwright/test';

// Actual widget + CSS, isolated retained-panel stand-in; no composer/backend/env.
const root = fileURLToPath(new URL('../../../', import.meta.url));
const folder = resolve(root, 'test-results/release-final-20261114/widget-motion');
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve('vite/package.json'))('esbuild');
const expect = playwrightExpect.configure({ timeout: 1500 });
const paths = [
  'src/features/report-chat/ui/ScanChatWidget/ScanChatWidget.tsx',
  'src/features/report-chat/ui/ScanChatWidget/scan-chat-widget.css',
];
const receipt = {
  startedAt: new Date().toISOString(),
  cases: [],
  errors: [],
  denied: [],
  scope: 'actual widget/CSS; mock retained panel; no real composer, API, env or live site',
};
let server, browser, context, watchdog;

const panel = `
import React,{useState,useEffect} from 'react';
export function ScanChatPanel(){
 const [draft,setDraft]=useState('');
 useEffect(()=>{window.probe.mounts++;return()=>{window.probe.unmounts++}},[]);
 return <div><div role="textbox" aria-label="Вопрос чату" contentEditable suppressContentEditableWarning onInput={e=>setDraft(e.currentTarget.textContent)}>{draft}</div><button>Действие панели</button></div>;
}`;
const entry = `
import React,{createRef} from 'react';
import {createRoot} from 'react-dom/client';
import {ScanChatWidget} from '@/features/report-chat';
window.probe={mounts:0,unmounts:0,pauseMotion:true,events:[]};
window.fetch=()=>{throw new Error('Application fetch forbidden in widget motion fixture')};
const controlRef=createRef();
window.probe.open=()=>controlRef.current.open();
for(const type of ['transitionrun','transitionend','transitioncancel'])document.addEventListener(type,event=>{
 if(!event.target.matches('.scan-chat-widget'))return;
 window.probe.events.push({type,property:event.propertyName,hidden:event.target.hidden});
 if(type==='transitionrun'&&window.probe.pauseMotion)for(const animation of event.target.getAnimations())animation.pause();
});
createRoot(document.getElementById('root')).render(<ScanChatWidget controlRef={controlRef} status={{}} transport={{}}/>);
`;

before(
  async () => {
    await mkdir(folder, { recursive: true });
    receipt.sourceHashes = Object.fromEntries(
      await Promise.all(
        paths.map(async (path) => [
          path,
          createHash('sha256')
            .update(await readFile(resolve(root, path)))
            .digest('hex'),
        ]),
      ),
    );
    let replacements = 0;
    const built = await esbuild.build({
      stdin: {
        contents: entry,
        resolveDir: root,
        sourcefile: 'widget-motion-memory-entry.tsx',
        loader: 'tsx',
      },
      outfile: 'probe.js',
      bundle: true,
      write: false,
      platform: 'browser',
      format: 'esm',
      jsx: 'automatic',
      alias: { '@': resolve(root, 'src') },
      define: { 'process.env.NODE_ENV': '"production"' },
      loader: { '.css': 'css' },
      logLevel: 'silent',
      plugins: [
        {
          name: 'isolated-retained-panel',
          setup(build) {
            build.onLoad({ filter: /ScanChatPanel\.tsx$/ }, (args) => {
              assert.equal(
                resolve(args.path),
                resolve(root, 'src/features/report-chat/ui/ScanChatPanel/ScanChatPanel.tsx'),
              );
              replacements++;

              return { contents: panel, loader: 'tsx', resolveDir: root };
            });
          },
        },
      ],
    });
    assert.equal(replacements, 1);
    const js = built.outputFiles.find((file) => file.path.endsWith('.js')).text;
    const css = built.outputFiles.find((file) => file.path.endsWith('.css')).text;
    receipt.bundleSha256 = createHash('sha256').update(js).update(css).digest('hex');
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
        pathname === '/' ? 'text/html' : pathname.endsWith('.js') ? 'application/javascript' : 'text/css',
      );
      res.end(
        pathname === '/probe.js'
          ? js
          : pathname === '/probe.css'
            ? css
            : '<html lang="ru"><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/probe.css"><title>Isolated widget motion</title><button id="report">Отчёт</button><div id="root"></div><script type="module" src="/probe.js"></script></html>',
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
    context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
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
    }, 45000);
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

  receipt.sourceDrift = [];
  for (const [path, hash] of Object.entries(receipt.sourceHashes ?? {})) {
    if (
      createHash('sha256')
        .update(await readFile(resolve(root, path)))
        .digest('hex') !== hash
    ) {
      receipt.sourceDrift.push(path);
    }
  }
  receipt.completedAt = new Date().toISOString();
  await writeFile(resolve(folder, 'browser.json'), JSON.stringify(receipt, null, 2) + '\n');
  assert.deepEqual(receipt.sourceDrift, []);
  assert.deepEqual(receipt.errors, []);
  assert.deepEqual(receipt.denied, []);
});

async function scenario(name, width, reducedMotion, run) {
  const page = await context.newPage();
  const row = { name, width, reducedMotion, status: 'running' };
  receipt.cases.push(row);
  page.on('pageerror', (error) => receipt.errors.push(error.message));
  try {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion });
    await page.goto(receipt.origin, { waitUntil: 'load' });
    await expect.poll(() => page.evaluate(() => window.probe?.mounts)).toBe(1);
    assert.equal(await page.evaluate(() => CSS.supports('transition-behavior', 'allow-discrete')), true);
    const widget = page.locator('.scan-chat-widget');
    const launcher = page.getByRole('button', { name: 'Открыть чат по отчёту' });
    const editor = page.locator('[role="textbox"]');
    await editor.evaluate((element) => {
      window.probe.editor = element;
    });
    const paused = () =>
      expect
        .poll(() =>
          widget.evaluate((element) =>
            element.getAnimations().some((animation) => animation.playState === 'paused'),
          ),
        )
        .toBe(true);
    const sample = (progress) =>
      widget.evaluate((element, progress) => {
        // Reversed CSS transitions may be shorter than their original duration.
        for (const animation of element.getAnimations()) {
          animation.currentTime = Number(animation.effect.getComputedTiming().duration) * progress;
        }
        const style = getComputedStyle(element);

        return {
          display: style.display,
          opacity: Number(style.opacity),
          transform: style.transform,
          pointerEvents: style.pointerEvents,
          inert: element.inert,
          ariaHidden: element.getAttribute('aria-hidden'),
        };
      }, progress);
    const finish = () =>
      widget.evaluate(async (element) => {
        window.probe.pauseMotion = false;
        const animations = element.getAnimations();
        for (const animation of animations) {
          animation.finish();
        }
        await Promise.allSettled(animations.map((animation) => animation.finished));
      });
    await run({ page, widget, launcher, editor, row, paused, sample, finish });
    assert.equal(await page.evaluate(() => window.probe.mounts), 1);
    assert.equal(await page.evaluate(() => window.probe.unmounts), 0);
    assert.equal(await editor.evaluate((element) => element === window.probe.editor), true);
    row.status = 'pass';
  } catch (error) {
    row.status = 'fail';
    row.error = error.stack;
    throw error;
  } finally {
    row.events = await page.evaluate(() => window.probe.events).catch(() => []);
    await page.close();
  }
}

for (const width of [375, 1280]) {
  test(
    `entry/exit paint, immediate inert/focus, retained draft and menu ownership ${width}`,
    { timeout: 8000 },
    () =>
      scenario(
        'lifecycle',
        width,
        'no-preference',
        async ({ page, widget, launcher, editor, row, paused, sample, finish }) => {
          await expect(widget).toHaveAttribute('inert', '');
          assert.equal(await widget.evaluate((element) => getComputedStyle(element).display), 'none');
          await launcher.focus();
          await page.keyboard.press('Enter');
          await paused();
          row.entry = await sample(0.5);
          assert.equal(row.entry.display, 'flex');
          assert(row.entry.opacity > 0 && row.entry.opacity < 1);
          assert.equal(row.entry.inert, false);
          assert.equal(row.entry.ariaHidden, 'false');
          await expect(editor).toBeFocused();
          assert.equal(
            await page
              .locator('.scan-chat-launcher')
              .evaluate((element) => getComputedStyle(element).display),
            'none',
          );
          await expect(page.locator('.scan-chat-launcher')).toHaveCount(1);
          await finish();
          assert.equal(
            await widget.evaluate((element) => getComputedStyle(element).transform),
            'none',
            'settled widget must not add a containing block for floating menus',
          );
          await editor.fill('**Retained** motion draft');
          // A controlled portal menu owns its first Escape, even though it unmounts.
          await editor.evaluate((element) => {
            const menu = document.createElement('div');
            menu.id = 'test-menu';
            menu.setAttribute('role', 'menu');
            document.body.append(menu);
            element.setAttribute('aria-controls', menu.id);
            element.addEventListener(
              'keydown',
              (event) => {
                if (event.key === 'Escape') {
                  menu.remove();
                  element.removeAttribute('aria-controls');
                  event.preventDefault();
                }
              },
              { once: true },
            );
          });
          await page.keyboard.press('Escape');
          await expect(widget).toHaveAttribute('aria-hidden', 'false');
          await expect(editor).toBeFocused();
          await page.evaluate(() => {
            window.probe.pauseMotion = true;
          });
          await page.keyboard.press('Escape');
          await paused();
          row.exit = await sample(0.5);
          assert.equal(row.exit.display, 'flex');
          assert(row.exit.opacity > 0 && row.exit.opacity < 1);
          assert.equal(row.exit.inert, true);
          assert.equal(row.exit.ariaHidden, 'true');
          assert.equal(row.exit.pointerEvents, 'none');
          await expect(page.locator('.scan-chat-launcher')).toBeFocused();
          await editor.evaluate((element) => element.focus());
          await expect(page.locator('.scan-chat-launcher')).toBeFocused();
          row.pointerBlocked = await widget.evaluate((element) => {
            const rect = element.getBoundingClientRect();

            return !element.contains(
              document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
            );
          });
          assert.equal(row.pointerBlocked, true);
          for (let index = 0; index < 4; index++) {
            await page.keyboard.press('Tab');
            assert.equal(await widget.evaluate((element) => element.contains(document.activeElement)), false);
          }
          await finish();
          assert.equal(await widget.evaluate((element) => getComputedStyle(element).display), 'none');
          await page.locator('.scan-chat-launcher').click();
          await expect(editor).toBeFocused();
          await expect(editor).toHaveText('**Retained** motion draft');
        },
      ),
  );

  test(`rapid reversals and obsolete transition ends cannot steal focus ${width}`, { timeout: 8000 }, () =>
    scenario(
      'rapid-toggle',
      width,
      'no-preference',
      async ({ page, widget, launcher, editor, row, paused, sample, finish }) => {
        await launcher.click();
        await paused();
        await sample(0.5);
        await editor.fill('Rapid retained draft');
        for (let index = 0; index < 6; index++) {
          await page.keyboard.press('Escape');
          await expect(widget).toHaveAttribute('inert', '');
          await expect(page.locator('.scan-chat-launcher')).toBeFocused();
          await paused();
          await sample(0.5);
          await page.keyboard.press('Enter');
          await expect(widget).not.toHaveAttribute('inert', '');
          await expect(editor).toBeFocused();
          await paused();
          await sample(0.5);
        }
        await page.locator('#report').focus();
        await finish();
        await expect(page.locator('#report')).toBeFocused();
        await expect(editor).toHaveText('Rapid retained draft');
        row.cancellations = await page.evaluate(
          () => window.probe.events.filter((event) => event.type === 'transitioncancel').length,
        );
        assert(row.cancellations > 0, 'actual interrupted CSS transitions must be observed');
      },
    ),
  );

  test(
    `reduced motion has no entry/exit animation or delayed interaction state ${width}`,
    { timeout: 8000 },
    () =>
      scenario('reduced-motion', width, 'reduce', async ({ page, widget, launcher, editor, row }) => {
        await launcher.click();
        await expect(editor).toBeFocused();
        row.openAnimations = await widget.evaluate((element) => element.getAnimations().length);
        assert.equal(row.openAnimations, 0);
        await page.keyboard.press('Escape');
        row.closed = await widget.evaluate((element) => ({
          animations: element.getAnimations().length,
          display: getComputedStyle(element).display,
          inert: element.inert,
          ariaHidden: element.getAttribute('aria-hidden'),
        }));
        assert.deepEqual(row.closed, { animations: 0, display: 'none', inert: true, ariaHidden: 'true' });
        await expect(page.locator('.scan-chat-launcher')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(editor).toBeFocused();
      }),
  );
}
