import { expect, type Page } from '@playwright/test';
import { expectDemo, inspectScene, openScene, routes, test } from './scan-scene-task-28.fixture';

const baseline = process.env.SCENE_BASELINE === '1';
// Keep new reference captures separate from the historical screenshots in docs.
const output = 'test-results/scan-scene-task-28';

test('320px long image name wraps within the record on the way from create to report', async ({ page }) => {
  test.skip(baseline, 'Capture only the three reference scenes at each width');
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/demo/scans/new');
  await expectDemo(page, routes[1]);
  const target = `unbroken-${'s'.repeat(280)}`;
  await page.evaluate(async (label) => {
    const { demoScans } = await import('/src/shared/api/scans/fixtureScanTransport.ts');
    demoScans[0].targetLabel = label;
  }, target);
  await page.getByRole('link', { name: 'К списку' }).press('Enter');
  await expectDemo(page, routes[0]);
  const link = page.getByRole('link', { name: `Открыть отчёт: ${target}, ID partial-demo` });
  const heading = link.getByRole('heading', { level: 2 });
  await expect(heading).toHaveText(target);
  const fragments = await heading.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);

    return [...range.getClientRects()].map(
      (rect) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1,
    );
  });
  expect(fragments.length).toBeGreaterThan(2);
  expect(fragments.every(Boolean)).toBe(true);
  await link.press('Enter');
  await expectDemo(page, routes[2]);
});

async function checkCard(page: Page, reduced: boolean) {
  const card = page.locator('.scan-a1__magic');
  const link = card.getByRole('link');
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS('outline-style', 'solid');
  const box = await card.boundingBox();

  if (!box) {
    throw new Error('Missing MagicCard geometry');
  }

  const gradient = () =>
    card.evaluate(async (element) => {
      await new Promise(requestAnimationFrame);

      return getComputedStyle(element).backgroundImage;
    });
  const initial = await gradient();
  expect(initial).toContain('radial-gradient');
  await page.mouse.move(box.x + 15, box.y + 15);

  if (!reduced) {
    await expect.poll(gradient).not.toBe(initial);
  }

  const first = await gradient();
  await page.mouse.move(box.x + box.width - 15, box.y + box.height - 15);

  if (reduced) {
    expect(first).toBe(initial);
    expect(await gradient()).toBe(initial);
    await expect(card.locator('.scan-a1__spotlight')).toHaveCSS('display', 'none');
  } else {
    await expect.poll(gradient).not.toBe(first);
  }

  await page.mouse.move(0, 0);
  await expect.poll(gradient).toBe(initial);
  await card.dispatchEvent('pointermove', { pointerType: 'touch', clientX: box.x + 40, clientY: box.y + 15 });
  expect(await gradient()).toBe(initial);
}

for (const width of [320, 375, 1280]) {
  if (baseline) {
    for (const route of routes) {
      test(`ScanScene ${route.variant} ${width}: baseline`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const scene = await openScene(page, route);
        await scene.screenshot({ path: `${output}/before-${route.variant}-${width}.png` });
      });
    }

    continue;
  }

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    for (const route of routes) {
      const { variant, path } = route;
      const name = `${variant} ${width} ${reducedMotion}`;
      test(`ScanScene ${name}: static geometry`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion });
        const { scene } = await inspectScene(page, route);

        if (variant === 'list') {
          await checkCard(page, reducedMotion === 'reduce');
        }

        await scene.screenshot({ path: `${output}/after-${variant}-${width}-${reducedMotion}.png` });
      });

      test(`Demo ${name}: immediate facts and keyboard`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion });
        await page.goto(path);
        await expectDemo(page, route);

        if (reducedMotion === 'reduce') {
          await page.screenshot({
            path: `${output}/page-${variant}-${width}.png`,
            fullPage: true,
            animations: 'disabled',
          });
        }

        if (variant === 'list') {
          await page.keyboard.press('Enter');
          await expectDemo(page, routes[2]);
        } else {
          const title = variant === 'create' ? 'Ограничения проверки' : 'Данные проверки';
          const trigger = page.getByRole('button', { name: title });
          await trigger.press('Enter');
          const dialog = page.getByRole('dialog', { name: title });
          await expect(dialog).toBeVisible();
          await expect(dialog).toContainText(
            variant === 'create' ? 'Результаты поиска могут быть неточными' : 'partial-demo',
          );
          await page.keyboard.press('Escape');
          await expect(dialog).toBeHidden();
          await expect(trigger).toBeFocused();

          if (variant === 'detail') {
            const filter = page.getByRole('combobox', { name: 'Показать находки' });
            await filter.press('Enter');
            await expect(page.getByRole('option', { name: 'Все категории', selected: true })).toBeFocused();
            await page.keyboard.press('ArrowDown');
            await expect(page.getByRole('option', { name: 'Уязвимости пакетов' })).toBeFocused();
            await page.keyboard.press('Escape');
            await expect(page.getByRole('listbox')).toHaveCount(0);
            await expect(filter).toBeFocused();
          }
        }
      });
    }
  }
}
