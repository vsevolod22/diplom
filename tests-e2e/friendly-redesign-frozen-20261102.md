# Frozen friendly-report source — targeted acceptance

Follow-up to friendly-redesign-review-20261102.md. Preserve that historical RED and its screenshots. d6 reported source frozen: terminal progress moved after overview into closed details; mobile counts2x2. ba0 simplified presentation copy without changing evidence/terminal authority. This lane edited frontend tests only; no production changes, native/scanner/provider calls, Docker/deploy, commit or full suite.

## Final result

- Targeted UI:119/119 PASS across ScanProgressPanel68, scanProgressPresentation33, progressHonestyRedesign8, reportFriendlyRedesign10.
- Dedicated mocked Chromium:2/2 PASS,375/1280, workers1; actual frontend route with synthetic intercepted API only.
- Scoped ESLint4edited TS/TSX files PASS; diagnostics edited UI test files clean.

Commands:

`pnpm exec vitest run tests-vite/ui/scans/ScanProgressPanel.test.tsx tests-vite/ui/scans/scanProgressPresentation.test.ts tests-vite/ui/scans/progressHonestyRedesign.test.tsx tests-vite/ui/scans/reportFriendlyRedesign.test.tsx --maxWorkers=1 --no-file-parallelism --reporter=dot`

`pnpm exec playwright test --config tests-e2e/friendly-report.mock.config.ts --reporter=line`

## Assertions updated, guards retained

Old panel/presentation tests no longer expect local elapsed-time advancement/weighted heuristic floor or a timer. They now require unknown-work indeterminate, current-snapshot counts only, missing metadata not remembered as fresh, no local progress timer under StrictMode/reduced motion/scope changes, no raw internal stage, explicit finite server percentages preserved, premature100 never fabricated99, completed-only100 and non-success outcomes independent of completion. Security tests for polling, SSE hints, overlapping/late GET terminal monotonicity,401/403, owner/session/route fencing and no N+1 list reads remain in the same targeted panel suite.

Replaced obsolete estimated remaining-count prose with exact current unknown-outcome rows; completed/failed/cancelled semantics remain verified. CSS is now static, so no-animation/transition and forced-colors support replace an obsolete reduced-motion animation override. Config human why/action stays visible; exact scanner message/recommendation/version/rule/location/hash are asserted after explicit technical disclosures, not discarded. Terminal details default-hidden behavior uses actual visibility assertion in jsdom, not an unreliable assumption that hidden details descendants are absent from its role query.

Initial targeted run97PASS/4stale FAIL: accidental double punctuation, removed CSS transition expectation, jsdom closed-details role presence, old config section name. Corrected tests; final119PASS. No production defect was masked by these changes. Report overview copy assertions were aligned with frozen plain language while retaining whole-report/no-safety-guarantee, exact totals, unknown/nonchecked distinctions and action category behavior.

## Browser layout blocker resolved in mocked scope

Fold assertions unchanged: outcome heading top < viewport height; entire counts bottom <= viewport height. Height900 throughout.

| Width | Heading top | Counts top/bottom | Horizontal overflow | Result |
|---|---|---|---|---|
|375|520|604/804|0|PASS|
|1280|470|530/629|0|PASS|

Browser explicitly opens terminal details only to check partial/completed content, then closes them again and resets scroll to initial top before measuring default layout. No force-open for screenshots or relaxing/scroll-adjusting the fold thresholds. The old failed measurements375:1061/1327..1741 and1280:884/1021..1120 are retained in the previous report.

Both viewport cases also complete honest running progress, partial-warning rendering outside technical details, useful finding why/action, exact installed/fix facts, default collapsed raw IDs/hash, whole-report6 total preserved with page5/page1, exact action category and coverage reveal, focused-control identity across query resets, scanner-before-AI order, keyboard-accessible paid consent with help/no generation, and changed owner403 hiding previous report/consent. Browser API mutations0, unexpected requests0, pageErrors0. These remain mocked/source tests, NOT native/deployed/AI quality proof.

## Screenshots actually inspected

Only synthetic fixture data; no private account/user findings. Both images were opened and visually reviewed: mobile shows headline/counts2x2 in the first screen, desktop shows headline and all four counts plus first priority why/action, without the earlier terminal progress wall.

- tests-e2e/test-results/friendly-report-a995e1d6-217b-4125-a65d-03ef3dddc145/friendly-report.mock-frien-8a694--collapsed-technical-detail/synthetic-report-375.png
- tests-e2e/test-results/friendly-report-a995e1d6-217b-4125-a65d-03ef3dddc145/friendly-report.mock-frien-1333e--collapsed-technical-detail/synthetic-report-1280.png

New test output directories are unique; prior artifacts were not overwritten/cleaned. An earlier current-source browser attempt passed fold but stopped on the stale coverage-link label; corrected to «Что осталось непроверенным», retaining exact href/reveal assertion. Final2PASS.

## Freeze

Writes this increment: tests-vite/ui/scans/ScanProgressPanel.test.tsx, scanProgressPresentation.test.ts, reportFriendlyRedesign.test.tsx; tests-e2e/friendly-report.mock.spec.ts; this new evidence report plus unique test outputs. No source edits/deploy/provider calls. Test changes now frozen. Native NON-AI verification remains a separate later post-rollout step, not executed here.
