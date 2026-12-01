# Final auth/report/loading focused handoff

## Commands and actual results

- `pnpm exec vitest run tests-vite/ui/loadingProfileReport.test.tsx --maxWorkers=1 --no-file-parallelism -t 'background identity GET'`: 1 PASS, 6 skipped, after preferences owner-controlled freeze1292194. Open security and report-preferences contexts restore for same owner, all three password draft values preserved, pending private controls hidden, different owner clears draft and security context. POST0. This supersedes only the previous same-owner preferences FAIL, not historical results.
- `pnpm exec vitest run tests-vite/ui/loadingProfileReport.test.tsx --maxWorkers=1 --no-file-parallelism -t 'DLA is'`: 1 PASS, 7 skipped. New one-case regression: DLA-3500-1 explicitly labelled Debian bulletin/not CVE, no cve.org/NVD links; neighboring real CVE retains NVD link. Overview2 findings is not labelled2 unique CVEs. No API calls.
- `node tests-e2e/loading-profile-report-final.mock.mjs`: PASS375 and PASS1280. Current-worktree Vite-served UI; all API intercepted; synthetic authenticated profile and built-in demo report. Not deployed/native or production-bundle verification.

## Count/scope
This continuation ran only two selected component cases plus two viewport scenarios (four scenarios), not a file/full suite. Across the evolving component plan there are now8 authored cases plus4 previously selected stale cases =12 distinct component cases. The explicitly requested final browser acceptance is two viewport scenarios bundling loader/profile/report, not an extra broad test matrix. No stale cases rerun here.

## Geometry and visual review
At900px height, whole-report count dl:
-375: top541,bottom704.
-1280: top660,bottom782.
Both fully above fold. All six screenshots reviewed: synthetic-loader/profile/report at375/1280. Profile controls readable with closed security/preferences sections; partial demo visibly incomplete, singular1 находка and unavailable/not-requested entries remain distinct. No document horizontal overflow, page errors, unexpected/external requests.

Loader screenshot uses actual lazy-route Suspense/shared RouteLoading: hold delivery of `/src/pages/auth/DemoAuthPage.tsx`, assert polite status/no fabricated percent, capture, then release module. No replacement loading markup or private native data. It verifies current-worktree served UI, not a separately built dist bundle.

Browser GET /auth/me1 per width; POST0, scan/providerPOST0. Browser/Vite closed in finally.

## Evidence
`tests-e2e/test-results/loading-profile-report-final-0d4137e0-3274-48a0-b91f-b48dc6925e3e/results.json`
Screenshots in same directory: synthetic-loader-375.png, synthetic-loader-1280.png, synthetic-profile-375.png, synthetic-profile-1280.png, synthetic-report-375.png, synthetic-report-1280.png.

No production changes, native account, live POST, scans, Docker/deploy or fullsuite. Focus/no-focus-steal real-DOM regression remains separately verified by prior `auth-background-focus-e4fd4373-26ac-4f56-ac8b-fe1aa5c73e18` run; not claimed as rerun here. No new failures in these focused final runs. No diagnosis of real scanner findings/eligibility implied by demo fixtures.
