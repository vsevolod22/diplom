# Focused friendly-report redesign acceptance — source/mock only

No native account/scanner/provider calls. Production/API tests/stand lifecycle untouched. This follows d6's13-file report-ready handoff and ba0's progress-ready handoff; not a deployment acceptance.

## Targeted UI results

47 distinct targeted tests PASS:
- reportFriendlyRedesign10: visible why/action with conservative missing-source advice; no invented fix/safety; exact published totals/unknown/nonchecked distinctions; fact-bound action order and exact category/coverage callbacks; active unpublished outcomes cannot become terminal counts/actions.
- progressHonestyRedesign8: no elapsed-work percent, unknown stage indeterminate, no local timer/raw stage name, resolved outcomes do not mean completed100, completed-only100.
- existing authRevalidationGate10: actual helper/account/live gate pending/stalled/401/superseded response, no cached-owner/private leakage and unrelated cache preservation.
- existing reportPaging4 selected batch4 regressions: same exact DOM focused control survives sort/query reset; first-page reset and exact cursor requests retained; unapplied package-name draft survives sort, applies only by explicit action and clears on owner scope replacement.
- existing vulnAdvisoryCard5: contributor/source provenance, source-specific severity/fix, conflicts, sixteen-assessment limitation, canonical IDs and sensitive-text sanitization retained. Updated human warning text and explicit technical-details disclosure only; no assertion skips/removal of data/security expectations.
- existing ScanProgressPanel3 selected queued/running/cancelling cases: updated intentionally removed approximate0% contract to indeterminate/current lifecycle+unknown outcomes; no invented stage/ETA.
- existing openAiBrowser7 selected cases: old free opt-in cannot send paid automatically; exact capped/uncapped consent; changed policy/price/money-mode invalidates grant; owner restoration byGET with no grant/POST. All provider traffic in these tests is mocked.

Commands used Vitest --maxWorkers=1 --no-file-parallelism with exact files/name patterns. No full UI/root build/test suite. Scoped ESLint7edited TS/TSX files PASS; diagnostics edited test files clean.

The new report baseline previously had a real RED: no visible risk/next-action explanation. After d6, why/action is visible before raw disclosure; exact conservative advice includes "Сверьте версии..." for missing/conflicting source, rather than fabricated assured upgrade. Initial follow-up selector failure expected legacy CVE labels; corrected to new Уязвимости UX without weakening coverage.

## Browser: functionality passes; above-the-fold layout FAIL remains

Dedicated config friendly-report.mock.config.ts, only2 Chromium cases375/1280, one worker, actual frontend route, fully synthetic intercepted API. No external API/network to native8081/8080. NonGET API requests blocked; screenshots/trace/video off by default, explicit local viewport screenshots contain only synthetic fixture data. Unique output directories retain prior evidence; no artifact cleanup.

Both viewport cases completed functional assertions: running unknown work indeterminate; partial warning uncollapsed; completed100; cards show why/action before technical details; exact versions preserved; default technical IDs/hash hidden from main innerText; overview six findings remains6 with page5/page1; explicit action links reveal secrets/vulnerabilities and coverage; filter page size/sort keeps original focused DOM control and resets pagination; AI follows scanner sections; paid OpenAI consent reachable by keyboard with explicit help, no generation; new owner plus403 removes old report/paid button. Overflow0, API mutations0, unexpected requests0, browser pageErrors0.

Before adding the fold assertion, these2 cases passed. Final same two tests now deliberately FAIL only the measured above-the-fold checks (soft assertions let all functional checks complete):

| Viewport | Height | Outcome heading top | Counts top/bottom | Final result |
| --- | --- | --- | --- | --- |
|375|900|1061|1327/1741|FAIL heading and counts below first screen|
|1280|900|884|1021/1120|FAIL counts below first screen|

Concrete production UX blocker: completed progress/outcome/checklist panel stays fully expanded inside the lead before ScanReportOverview, pushing useful counts below viewport. Mobile first screen is mostly header/identity/progress; desktop lead reserves height for the tall terminal checklist. This contradicts the new above-the-fold outcome/counts claim. No product patch in this lane; d6/ba0 own the layout/component fix. Keep assertions, do not relabel this as full PASS. Useful native behavior from the previous independent journey is not evidence that this mocked/source layout passes.

Final synthetic screenshots:
- tests-e2e/test-results/friendly-report-055b766a-f633-40bf-8174-c4867c797fa6/friendly-report.mock-frien-8a694--collapsed-technical-detail/synthetic-report-375.png
- tests-e2e/test-results/friendly-report-a545cb15-6f07-41ca-87e6-08112af12f58/friendly-report.mock-frien-1333e--collapsed-technical-detail/synthetic-report-1280.png

A prior diagnostic pair under friendly-report-40b23c93-782e-4741-84df-4c14ee2c5c99 was visually read and showed the same layout; preserved. Screenshots/data are synthetic, no private account or findings.

## Writes

Only frontend test/evidence files: tests-vite/ui/scans/reportFriendlyRedesign.test.tsx, reportPaging.test.tsx, vulnAdvisoryCard.test.tsx, ScanProgressPanel.test.tsx; tests-e2e/friendly-report.mock.spec.ts/.config.ts; this report and synthetic test outputs. Existing progressHonestyRedesign/authRevalidationGate/openAiBrowser tests run as scoped above; not product edits. No commit, full suite, live/paid, Docker, deploy or cleanup.
