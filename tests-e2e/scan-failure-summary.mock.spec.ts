import { expect, test } from '@playwright/test';
import { presentImageFailure } from '../src/shared/api/scans/imageFailure';

const scansPath = '/api/v1/browser/scans';
const failedId = '00000000-0000-4000-8000-000000000001';
const partialId = '00000000-0000-4000-8000-000000000002';
const noDetailId = '00000000-0000-4000-8000-000000000003';
const failureDetail = { reason: 'REGISTRY_RATE_LIMITED', stage: 'download' } as const;
const vuln = { check: 'vuln', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_FAILED', failureDetail };
const sbom = {
  check: 'sbom', coverage: 'image', outcome: 'checked', componentCount: 1,
  scannerVersion: '0.69.3', checkedAt: '2026-01-01T00:00:00Z',
};
const statuses = [
  { scanId: failedId, state: 'failed', checks: ['vuln'], perCheck: { vuln }, result: vuln },
  { scanId: partialId, state: 'partial', checks: ['sbom', 'vuln'], perCheck: { sbom, vuln }, result: null },
  { scanId: noDetailId, state: 'failed', result: null },
];
// Terminal control rows avoid the history's independent active-scan polling.
const scans = [
  ...statuses,
  { scanId: '00000000-0000-4000-8000-000000000004', state: 'completed' },
  { scanId: '00000000-0000-4000-8000-000000000005', state: 'cancelled' },
].map(({ scanId, state }, i) => ({
  scanId, state, targetLabel: `library/alpine:fixture-${i}`, platform: 'linux/amd64', digest: `sha256:${String(i).repeat(64)}`,
}));

test('loads unfinished scan reasons on activation and groups run links at 320px', async ({ context, page, baseURL }) => {
  const reads: string[] = [];
  const unexpected: string[] = [];
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', route => {
    const request = route.request();
    const { origin, pathname } = new URL(request.url());
    if (origin === baseURL && request.method() === 'GET') {
      if (!pathname.startsWith('/api/')) return route.continue();
      if (pathname === '/api/v1/auth/me')
        return route.fulfill({ json: { id: 'summary-owner', email: 'summary@example.invalid' } });
      if (pathname === '/api/v1/auth/report-preferences')
        return route.fulfill({ json: { subject: 'summary-owner', language: 'ru', autoSummary: false, revision: 'fixture' } });
      if (pathname === scansPath) return route.fulfill({ json: { scans, nextCursor: null } });
      const status = statuses.find(({ scanId }) => pathname === `${scansPath}/${scanId}`);
      if (status) {
        reads.push(status.scanId);
        return route.fulfill({ json: status });
      }
    }
    unexpected.push(`${request.method()} ${request.url()}`);
    return route.abort();
  });

  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/scans');
  const toggle = page.getByRole('button', { name: 'Почему проверки не завершились?', exact: true });
  const region = page.getByRole('region', { name: 'Причины незавершённых проверок', exact: true });
  const title = presentImageFailure(failureDetail).title;
  await expect(page.getByRole('status', { name: 'Загрузка списка проверок' })).toContainText('Загружено проверок: 5');
  await expect(toggle).toBeVisible();
  // Use real tab navigation: programmatic focus would also work on a button removed from the tab order.
  for (let i = 0; i < 50 && !(await toggle.evaluate(el => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(toggle).toBeFocused();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeHidden();
  await expect(region.getByRole('link')).toHaveCount(0);
  expect(reads).toEqual([]);
  await page.keyboard.press('Enter');

  const heading = region.getByRole('heading', { name: title, exact: true });
  await expect(heading).toBeVisible();
  // Bind the title, stage, count and run list to the same group without depending on card classes or order.
  const group = heading.locator('xpath=ancestor::*[.//a][1]');
  await expect(group).toContainText('Запусков: 2');
  await expect(group).toContainText('Загрузка образа');
  const linkTo = (id: string) => page.locator(`a[href="/scans/${id}"]`);
  await expect(group.locator(`a[href="/scans/${noDetailId}"]`)).toHaveCount(0);
  const knownRuns = group.getByRole('list').filter({ has: linkTo(failedId) });
  await expect(knownRuns.getByRole('link')).toHaveCount(2);
  await expect(knownRuns.locator(`a[href="/scans/${failedId}"]`)).toBeVisible();
  await expect(knownRuns.locator(`a[href="/scans/${partialId}"]`)).toBeVisible();
  const unknownRuns = region.getByRole('list').filter({ has: linkTo(noDetailId), hasNot: linkTo(failedId) });
  await expect(unknownRuns.getByRole('link')).toHaveCount(1);
  await expect(unknownRuns.getByRole('link')).toHaveAttribute('href', `/scans/${noDetailId}`);
  await expect(region.getByRole('link')).toHaveCount(3);

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await region.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect([...reads].sort()).toEqual([failedId, partialId, noDetailId].sort());
  expect(unexpected).toEqual([]);
});
