import { expect } from '@playwright/test';
import { expectDemo, inspectScene, routes, test } from './scan-scene-task-28.fixture';

const cases = [
  ...[320, 1024, 1280, 1440].map((width) => ({ width, reducedMotion: 'no-preference' as const })),
  { width: 320, reducedMotion: 'reduce' as const },
];
const fallback = {
  background: 'rgb(20, 19, 36)',
  ink: 'rgb(250, 248, 255)',
  surface: 'rgb(33, 31, 52)',
  accent: 'rgb(209, 255, 94)',
  muted: 'rgb(198, 192, 214)',
};
const detail = {
  background: 'rgb(11, 12, 17)',
  ink: 'rgb(247, 247, 244)',
  surface: 'rgb(22, 23, 28)',
  accent: 'rgb(213, 251, 87)',
  muted: 'rgb(182, 183, 193)',
};

for (const { width, reducedMotion } of cases) {
  for (const route of routes) {
    const { variant, path } = route;
    const name = `${variant}-${width}-${reducedMotion}`;
    const output = 'test-results/scan-scene-task-28-palette';
    test(`ScanScene ${name}: static passport and A1 palette`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion });
      const { scene, geometry } = await inspectScene(page, route);
      const colors = variant === 'detail' ? detail : fallback;
      await expect(scene).toHaveCSS('background-color', colors.background);
      await expect(scene).toHaveCSS('color', colors.ink);
      const scope = scene.locator('.scan-a1__passport-scope');
      await expect(scope).toHaveCSS('background-color', colors.surface);
      await expect(scope).toHaveCSS('border-top-color', 'rgb(96, 91, 116)');
      const emphasis = scene.locator('.scan-a1__passport-title strong');
      await expect(emphasis).toHaveCSS('background-color', colors.accent);
      await expect(emphasis).toHaveCSS('color', colors.background);
      await expect(scene.locator('.scan-a1__passport-label').first()).toHaveCSS('color', colors.accent);
      await expect(scene.locator('.scan-a1__passport-footer')).toHaveCSS('color', colors.muted);
      await scene.screenshot({ path: `${output}/${name}.png` });
      await testInfo.attach('geometry', { body: JSON.stringify(geometry), contentType: 'application/json' });
      await scene.evaluate((root) => (root as HTMLElement).style.setProperty('--a1-accent', '#e0ff80'));
      await expect(emphasis).toHaveCSS('background-color', 'rgb(224, 255, 128)');
    });

    test(`Demo ${name}: facts and unclipped controls`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion });
      await page.goto(path);
      await expectDemo(page, route);
      const clippedButtons = await page.getByRole('button').evaluateAll((buttons) =>
        buttons
          .filter((button) => {
            const rect = button.getBoundingClientRect();

            if (!rect.width || !rect.height) {
              return false;
            }

            return (
              rect.left < -1 ||
              rect.right > window.innerWidth + 1 ||
              button.scrollWidth > button.clientWidth + 1
            );
          })
          .map((button) => button.textContent),
      );
      expect(clippedButtons).toEqual([]);
      await page.screenshot({ path: `${output}/page-${name}.png`, fullPage: true, animations: 'disabled' });
    });
  }
}

test('320px: disabled launch and navigation to the example report', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/demo/scans/new');
  await expectDemo(page, routes[1]);
  await page.getByRole('link', { name: 'Посмотреть пример отчёта' }).click();
  await expectDemo(page, routes[2]);
});
