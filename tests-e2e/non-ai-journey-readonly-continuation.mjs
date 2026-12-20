// GET/UI-only continuation in the already-owned live browser; no registration/launch/mutation API.
export async function run({ page, scanId, missing, state, layout, ownStatus, readJson }) {
  const { tabTo } = await import('./non-ai-journey-audit.mjs');
  const active = () => state.phase !== 'expired';
  const step = async (name, action) => {
    state.phase = name;
    try {
      state.cases[name] = { status: 'PASS', ...(await action()) };
    } catch {
      state.cases[name] = { status: 'FAIL', reason: 'READONLY_UI_ASSERTION' };
    }
  };
  const { expect } = await import('@playwright/test');
  const { ORIGIN, SCANS, CHECKS } = await import('./public-product-live.mjs');

  if (!active() || !scanId) {
    return { status: 'BLOCKED', reason: 'NO_OWNED_SESSION' };
  }

  state.finished = false;
  const final = await ownStatus();
  state.observations.scan = {
    state: final.state,
    outcomes: Object.fromEntries(CHECKS.map((check) => [check, final.perCheck?.[check]?.outcome ?? null])),
  };
  state.cases.receipt_late_reconciled_get = {
    status: final.state === 'completed' ? 'PASS' : 'FAIL',
    allFourChecked: CHECKS.every((check) => final.perCheck?.[check]?.outcome === 'checked'),
  };
  state.cases.active_progress = { status: 'NOT_OBSERVED', reason: 'COMPLETED_BEFORE_CONTINUATION' };
  state.cases.actual_cancel = { status: 'NOT_RUN', reason: 'COMPLETED_OWN_SCAN_NO_CANCELLATION_NEEDED' };
  for (const width of [1280, 375]) {
    await step(`continued_report_reload_${width}`, async () => {
      await page.setViewportSize({ width, height: 900 });
      await page.reload();
      const group = page.getByRole('group', { name: `Ход сканирования ${scanId}`, exact: true });
      await expect(group).toBeVisible();
      await expect(group).toContainText('Прогресс: 100% — завершение подтверждено сервером.');
      const coverage = page.getByRole('region', { name: 'Проверки', exact: true });
      await expect(coverage).toBeVisible();
      await expect(coverage).toContainText('не гарантию безопасности');
      const region = page.getByRole('region', { name: 'Результаты Уязвимости', exact: true });
      await expect(region).toBeVisible();
      const select = region.getByRole('combobox').first();
      await expect(select).toBeVisible();
      await tabTo(page, select);
      await expect(select).toBeFocused();
      const hasOutline = await select.evaluate((element) => {
        const s = getComputedStyle(element);

        return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
      });
      state.observations[`continued_report_${width}`] = await layout(page);
      const sample = state.observations[`continued_report_${width}`];
      await expect(page.getByRole('button', { name: 'Отменить скан', exact: true })).toHaveCount(0);
      const after = await ownStatus();

      if (JSON.stringify(after) !== JSON.stringify(final)) {
        throw new Error('SNAPSHOT_CHANGED');
      }

      if (sample.overflow > 1) {
        throw new Error('OVERFLOW');
      }

      return {
        snapshotPreserved: true,
        keyboardFilterReachable: true,
        visibleFocusOutline: hasOutline,
        noActiveCancelOnTerminal: true,
        overflow: sample.overflow,
      };
    });
  }
  await step('continued_list_owned_record_mobile_keyboard', async () => {
    await page.goto(`${ORIGIN}/scans`);
    const link = page.locator(`a[href="/scans/${scanId}"]`);
    await expect(link).toHaveCount(1);
    const result = await readJson(SCANS);
    const items = Array.isArray(result.value) ? result.value : (result.value.scans ?? result.value.items);

    if (result.status !== 200 || !Array.isArray(items) || items.length !== 1 || items[0].scanId !== scanId) {
      throw new Error('OWN_LIST_MISMATCH');
    }

    const sample = await layout(page);
    state.observations.continued_list_mobile = sample;

    if (sample.overflow > 1) {
      throw new Error('OVERFLOW');
    }

    await tabTo(page, link);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('group', { name: `Ход сканирования ${scanId}`, exact: true })).toBeVisible();

    return { oneOwnedRecord: true, keyboardOpen: true, overflow: sample.overflow };
  });
  await step('continued_missing_scan_actual404', async () => {
    await page.goto(`${ORIGIN}/scans/${missing}`);
    await expect(page.getByRole('alert')).toContainText('Его существование и доступность не подтверждены');
    const value = await readJson(`${SCANS}/${missing}`);

    if (value.status !== 404) {
      throw new Error('NOT_404');
    }

    if (await page.getByRole('group', { name: `Ход сканирования ${scanId}`, exact: true }).count()) {
      throw new Error('OLD_REPORT_LEAK');
    }

    await page.goto(`${ORIGIN}/scans/${scanId}`);
    await expect(page.getByRole('group', { name: `Ход сканирования ${scanId}`, exact: true })).toBeVisible();

    return { actual404: true, noPreviousReportLeak: true, ownReportRecoverable: true };
  });
  state.finished = true;
  state.phase = 'diagnosis_window';

  return { completedReadonlyContinuation: true, cases: state.cases, observations: state.observations };
}
