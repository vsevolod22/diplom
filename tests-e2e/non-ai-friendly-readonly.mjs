// READ ONLY same owned session: no registration/create/cancel/generation, no screenshots.
import assert from 'node:assert/strict';
import { SCANS, CHECKS, loadContracts } from './public-product-live.mjs';
import { classifyRunnerFailure } from './non-ai-runner-failure.mjs';
export async function run({ page, state, layout, ownStatus, readJson, active, getScanId }) {
  const { expect } = await import('@playwright/test');
  const { decoder } = await loadContracts();
  assert.ok(active() && state.http.registerPOST === 1 && state.http.scanPOST === 1 && state.blocked === 0);
  const scanId = getScanId(),
    final = await ownStatus();
  assert.equal(final.state, 'completed');
  const allChecksChecked = CHECKS.every((check) => final.perCheck?.[check]?.outcome === 'checked');
  state.cases.normal_completed_reconciled = {
    status: allChecksChecked ? 'PASS' : 'FAIL',
    state: final.state,
    allChecksChecked,
  };
  state.cases.active_indeterminate = {
    status: 'NOT_VERIFIED',
    reason: 'INITIAL_ACTIVE_ASSERTION_NOT_RECORDED_NO_SECOND_SCAN',
  };
  const group = () => page.locator('.scan-progress-panel');
  const setCase = (name, status, extra = {}) => {
    state.cases[name] = { status, ...extra };
  };
  async function step(name, action) {
    state.phase = name;
    try {
      assert.ok(active());
      const result = await action();
      setCase(name, 'PASS', result);
    } catch (error) {
      const names = [
        'Error',
        'TypeError',
        'AssertionError',
        'TimeoutError',
        'ZodError',
        'ReportViewContractError',
      ];
      setCase(name, 'FAIL', {
        diagnostic: classifyRunnerFailure(error, 'unhandled'),
        errorClass: names.includes(error?.name) ? error.name : 'UNCLASSIFIED',
        sourceStage: state.observations.sourceStage ?? 'UNRECORDED',
      });
    }
  }

  const counts = {
    vuln: final.perCheck?.vuln?.findingCount ?? null,
    secret: final.perCheck?.secret?.findingCount ?? null,
    config: final.perCheck?.config?.findingCount ?? null,
    sbom: final.perCheck?.sbom?.componentCount ?? null,
  };
  state.observations.publishedCounts = counts;
  const expectedCounts = [counts.vuln, counts.secret, counts.config, counts.sbom];
  const terminalSummary = () => page.getByText('Подробности · ход завершённой проверки', { exact: true });
  for (const width of [375, 1280]) {
    await step(`saved_report_${width}`, async () => {
      await page.setViewportSize({ width, height: 900 });
      await page.reload();
      const overview = page.locator('.scan-report-overview');
      await expect(overview).toBeVisible();
      await expect(terminalSummary().locator('..')).not.toHaveAttribute('open');
      await page.evaluate(() => window.scrollTo(0, 0));
      const sample = await overview.evaluate((element) => {
        const heading = element.querySelector('h3').getBoundingClientRect(),
          cells = element.querySelector('dl').getBoundingClientRect();

        return {
          headingTop: Math.round(heading.top),
          countsTop: Math.round(cells.top),
          countsBottom: Math.round(cells.bottom),
          height: innerHeight,
          counts: [...element.querySelectorAll('dl > div')].map((item) => {
            const number = item.querySelector('dd strong')?.textContent;

            return number === undefined ? null : Number(number);
          }),
        };
      });
      const bounds = await layout(page);
      assert.ok(sample.headingTop >= 0 && sample.headingTop < 900 && sample.countsBottom <= 900);
      assert.ok(bounds.overflow <= 1);
      assert.deepEqual(sample.counts, expectedCounts);
      await terminalSummary().click();
      await expect(group()).toContainText('100% — проверка завершена.');
      await expect(group()).toHaveAttribute('data-state', 'completed');
      await terminalSummary().click();
      await expect(terminalSummary().locator('..')).not.toHaveAttribute('open');
      assert.deepEqual(await ownStatus(), final);

      return {
        ...sample,
        overflow: bounds.overflow,
        reloadSnapshotStable: true,
        terminal100OnlyInClosedByDefaultDetails: true,
      };
    });
  }
  await step('finding_why_action_and_source_versions', async () => {
    state.observations.sourceStage = 'http';
    const result = await readJson(`${SCANS}/${scanId}/vuln?view=report-v1&limit=25&sort=severity%3Adesc`);
    assert.equal(result.status, 200);
    state.observations.sourceStage = 'decode-report';
    const report = decoder.parseCurrentVuln(result.value, {
      view: 'report-v1',
      limit: 25,
      sort: 'severity:desc',
      severity: null,
    });
    assert.equal(report.outcome, 'checked');

    if (!report.findings.length) {
      return { finding: 'NOT_OBSERVED_NO_FINDINGS', whyAction: 'NOT_OBSERVED' };
    }

    state.observations.sourceStage = 'visible-card';
    const finding = report.findings[0],
      row = page.locator('.scan-vuln-row').first();
    await expect(row).toBeVisible();
    await expect(row.locator('.scan-vuln-row__headline')).toContainText(finding.packageName);
    await expect(row.getByText(/Почему важно\./)).toBeVisible();
    await expect(row.getByText(/Что сделать\./)).toBeVisible();
    await expect(
      row
        .locator('.scan-vuln-row__facts > div')
        .filter({ has: page.getByText('Установлено', { exact: true }) })
        .locator('dd'),
    ).toHaveText(finding.installedVersion);
    await expect(
      row
        .locator('.scan-vuln-row__facts > div')
        .filter({ has: page.getByText('Исправленная версия по отчёту', { exact: true }) })
        .locator('dd'),
    ).toHaveText(finding.fixedVersion ?? 'источник не указал');
    await expect(row.locator('details[open]')).toHaveCount(0);
    await row.locator(':scope > details > summary').click();
    await expect(row.getByText(`CVE ID: ${finding.cveId}`, { exact: true })).toBeVisible();
    state.observations.sourceStage = 'source-assessments';
    let assessments = 0;
    for (const assessment of finding.advisory?.assessments ?? []) {
      const source = row
        .getByLabel(`Источник ${assessment.source}`, { exact: true })
        .filter({ hasText: assessment.provenanceRef });
      await expect(source).toBeVisible();

      if (assessment.fixedVersion !== null) {
        await expect(source).toContainText(`исправление источника: ${assessment.fixedVersion}`);
      }

      assessments++;
    }
    await row.locator(':scope > details > summary').click();

    return {
      visibleWhyAndAction: true,
      installedAndReportedFixMatchServer: true,
      sourceAssessmentsCompared: assessments,
      rawSourceOnlyAfterDisclosure: true,
    };
  });
  setCase('cancel', 'NOT_RUN', { reason: 'ONE_NORMAL_SCAN_RESERVED_FOR_COMPLETED_RELOAD_NO_SECOND_SCAN' });

  state.phase = 'diagnosis_window';
  state.observations.readonlySameSession = true;
  state.cases.readonly_safety = {
    status:
      state.blocked === 0 && state.pageErrors === 0 && !state.observations.asyncFailure ? 'PASS' : 'FAIL',
    noExtraScan: state.http.scanPOST === 1,
    llmPOST: 0,
    cancelPOST: state.cancelPosts,
  };

  return {
    cases: state.cases,
    observations: state.observations,
    http: state.http,
    reads: state.reads,
    blocked: state.blocked,
    pageErrors: state.pageErrors,
  };
}
