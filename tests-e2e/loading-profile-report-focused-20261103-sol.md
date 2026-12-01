# Loading/profile/report focused verification — 2026-11-03

## Scope
Tests/artifacts only. Six new Vitest cases + four selected existing stale cases + two viewport browser scenarios = twelve distinct cases. No full suite, production changes, deployment, native accounts/scans, Docker or secret reads. Browser uses current-worktree Vite with envDir:false and no proxy; all API requests intercepted. Synthetic authenticated account, not a native authenticated journey.

## Commands/results

`pnpm exec vitest run tests-vite/ui/loadingProfileReport.test.tsx --maxWorkers=1 --no-file-parallelism`

Final: 5 PASS, 1 FAIL. Failed case has two soft assertions for the same confirmed copy defect: singular is `1 находок`, expected `1 находка`. Other assertions in that case execute: failed vuln stays unknown, checked config zero stays zero, partial warning visible, correct secret/coverage callbacks invoked. Loading announcement, pending/anonymous identity, verified account disclosures/confirmation reset, login duplicate lock/error draft preservation, legacy unknown counts PASS.

Initial test setup corrected: RouteLoading moved from app/routes to shared/ui during preparation; import now matches actual file. Sentinel explicitly uses infinite GC because default gcTime:0 legitimately removed an inactive test-only cache entry. Neither was reported as a production defect.

`pnpm exec vitest run tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx --maxWorkers=1 --no-file-parallelism -t 'background503|fatal coded503|same-session cache remount|owner/session replacement'`

4 PASS, 6 SKIPPED. Recoverable stale preservation/actions disabled, fatal coded503/no resurrection, same-session remount, owner/late-response fence.

`node tests-e2e/loading-profile-report.mock.mjs`

Completed both widths; exit1 records real assertions, not a runner selector crash. At each width one exact intercepted change-password POST returns mocked401 INVALID_CREDENTIALS; confirmation required before POST, reset after attempt, draft retained. No live POST, scan POST or provider POST. No unexpected API/external request, pageerror or horizontal overflow. Browser and Vite closed in finally.

## Observed current-worktree defects for report owner

1. `src/pages/scans/ScanReportOverview.tsx:4-8,69`: static unit `находок` produces `1 находок`. Repro synthetic partial status with checked secret findingCount1; also actual built-in partial-demo route at375/1280. Expected proper Russian singular/plural. Tests intentionally remain red.
2. `/demo/scans/partial-demo`,375x900: whole overview counts extend below first fold. Measured dl top813,bottom1012 vs viewport900. Desktop1280x900 top699,bottom821 passes. Screenshot shows demo banner/nav/intro above overview; do not fix by hiding incompleteness or weakening fold assertion. Expected whole count group fits first screen under agreed contract. Ownership spans report/layout; no unverified single-line CSS attribution.

## Browser evidence
`tests-e2e/test-results/loading-profile-report-mock-4b1941c1-bd2e-42d8-837b-14f53fe8cd03/results.json`
Safe synthetic screenshots in same directory: synthetic-account-375/1280.png, synthetic-demo-375/1280.png. Visually reviewed demo375, demo1280 and account375. Account screenshot captures scrolled expanded form, not account initial-fold acceptance.

## Limits
No claim of complete auth recovery/registration/security suite. No new native audit or diagnosis of the user's real failed image; built-in demo failure is synthetic, not scanner evidence. Landing narrow text/login orphan-word fixes were not re-audited in this bounded scenario. Existing test files/historical evidence untouched. No commits.
