import { expect, it } from 'vitest';

import { filterForReportSource, reportAnchor } from '@/features/scans/report/navigation/reportAnchors';

it.each(['findings', 'coverage', 'ai'])('selects the %s tab without moving focus', (tab) => {
  expect(reportAnchor(`#scan-tab-${tab}`)).toStrictEqual({ tab });
});

it.each([
  ['scan-a1-ai', 'ai'],
  ['scan-a1-coverage', 'coverage'],
  ['report-coverage-heading', 'coverage'],
])('preserves the focus target for #%s', (focusId, tab) => {
  expect(reportAnchor(`#${focusId}`)).toStrictEqual({ tab, focusId });
});

it.each(['#scan-summary-context', '#scan-summary-paragraph-2', '#scan-summary-paragraph-2-sources'])(
  'lets the summary own focus for %s',
  (hash) => {
    expect(reportAnchor(hash)).toStrictEqual({ tab: 'ai' });
  },
);

it.each([
  ['all', 'scan-a1-findings', 'scan-a1-findings', 'all', 'all'],
  ['vuln', 'scan-report-vulnerabilities', 'scan-report-vulnerabilities-heading', 'cve', 'vulnerability'],
  ['secret', 'scan-report-secrets', 'scan-report-secrets-heading', 'secret', 'secret'],
  ['config', 'scan-report-config', 'scan-report-config-heading', 'all', 'all'],
] as const)(
  'maps the %s source and its heading to findings and the existing filters',
  (category, target, focusId, live, demo) => {
    const anchor = { tab: 'findings', focusId, category };
    expect(reportAnchor(`#${target}`)).toStrictEqual(anchor);
    expect(reportAnchor(`#${focusId}`)).toStrictEqual(anchor);
    expect(filterForReportSource(category, false)).toBe(live);
    expect(filterForReportSource(category, true)).toBe(demo);
  },
);

it.each(['', '#unknown', '#scan-summary-paragraph-0', '#scan-report-chat'])(
  'leaves non-report anchors or separately handled fragments alone: %j',
  (hash) => {
    expect(reportAnchor(hash)).toBeNull();
  },
);
