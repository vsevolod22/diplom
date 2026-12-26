import { expect, test as base, type Page } from '@playwright/test';

export const test = base.extend({
  serviceWorkers: 'block',
  page: async ({ page, baseURL }, run) => {
    const blocked: string[] = [];
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());

      if (url.origin === baseURL && !/^\/api(?:\/|$)/.test(url.pathname)) {
        return route.continue();
      }

      blocked.push(url.href);

      return route.abort();
    });
    await run(page);
    expect(blocked).toEqual([]);
  },
});

export const routes = [
  { variant: 'list', path: '/demo/scans', heading: 'Примеры проверок', emphasis: 'свой контекст.' },
  { variant: 'create', path: '/demo/scans/new', heading: 'Новая проверка', emphasis: 'границы.' },
  {
    variant: 'detail',
    path: '/demo/scans/partial-demo',
    heading: 'Отчёт по образу',
    emphasis: 'по существу.',
  },
] as const;
type SceneRoute = (typeof routes)[number];

export async function openScene(page: Page, { variant }: SceneRoute) {
  await page.goto(`/tests-e2e/scan-scene-task-28.html?variant=${variant}`);
  const scene = page.locator(`.scan-a1__scene--${variant}`);
  await expect(scene).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));

  return scene;
}

export async function inspectScene(page: Page, route: SceneRoute) {
  const { variant, emphasis } = route;
  const scene = await openScene(page, route);
  await expect(scene).toHaveAttribute('aria-hidden', 'true');
  await expect(scene.locator('.scan-a1__passport-title strong')).toHaveText(emphasis);
  const art = scene.locator(`[data-scan-scene-art="${variant}"]`);
  await expect(art).toHaveCSS('opacity', '1');
  await expect(art).toHaveCSS('transform', 'none');
  await expect(scene.locator('canvas, button, a, input, [tabindex], [role], [data-scan-glow]')).toHaveCount(
    0,
  );
  const before = await art.boundingBox();
  const geometry = await scene.evaluate(async (root) => {
    await new Promise(requestAnimationFrame);
    const bounds = root.getBoundingClientRect();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const failures: string[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;

      if (!node.textContent?.trim()) {
        continue;
      }

      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (
          rect.left < bounds.left - 1 ||
          rect.right > bounds.right + 1 ||
          rect.top < bounds.top - 1 ||
          rect.bottom > bounds.bottom + 1
        ) {
          failures.push(node.textContent);
        }
      }
    }

    return { failures, height: bounds.height, animations: root.getAnimations({ subtree: true }).length };
  });
  expect(geometry.failures).toEqual([]);
  expect(geometry.animations).toBe(0);
  expect(await art.boundingBox()).toEqual(before);

  if (variant === 'detail') {
    expect(geometry.height).toBe(170);
  }

  if (variant === 'list') {
    const footer = await scene.locator('.scan-a1__passport-footer').boundingBox();
    const cta = await page.locator('.scan-a1__intro-cta').boundingBox();

    if (!footer || !cta) {
      throw new Error('Missing footer / CTA');
    }

    expect(footer.y + footer.height).toBeLessThanOrEqual(cta.y);
  }

  await expectFitsViewport(page);

  return { scene, geometry };
}

async function expectFitsViewport(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

export async function expectDemo(page: Page, { variant, path, heading }: SceneRoute) {
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();

  if (variant === 'list') {
    const records = page.getByRole('link', { name: /^(Открыть отчёт|Ход проверки):/ });
    await expect(records).toHaveCount(4);
    await expect(records.first()).toContainText('Частичный результат');
    await expect(records.first()).toContainText('Есть непроверенные области');
    await expect(records.last()).toContainText('Поиск секретов');
    await records.first().focus();
    await expect(records.first()).toHaveCSS('outline-style', 'solid');
  } else if (variant === 'create') {
    await expect(page.getByRole('button', { name: 'Запуск недоступен' })).toBeDisabled();
  } else {
    await expect(page.getByText('Частичный результат', { exact: true })).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Итоги проверки' })
        .getByText('Не удалось проверить · Сканер недоступен', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Результаты Уязвимости' }).getByText('SCAN_UNAVAILABLE'),
    ).toBeVisible();
  }

  await expect(page.locator('.scan-a1__scene, .scan-a1__index')).toHaveCount(0);
  await expectFitsViewport(page);
}
