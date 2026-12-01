# Scan detail stale snapshot — initial test preparation, NOT execution

Scope: test-only; source author Astra owns ScanDetailPage.tsx and fixtureScanTransport.ts. No source edits or suite execution while author changes source. No browser/live/backend/provider/scanner/Docker/deploy activity.

## Baseline preserved before new test

`tests-e2e/test-results/report-stale-sol-baseline-20261102/`:
- ScanDetailPage.before.tsx (read-only copy of production source)
- fixtureScanTransport.before.ts
- ScanProgressPanel.before.test.tsx
- ScanPages.before.test.tsx

The new test file had no predecessor. Existing tests were not edited.

## Initial source observations, not runtime reproduction

Initial ScanDetailPage.tsx read:
- Status query retains TanStack cached data, but main snapshot/reference/report gates use scan.isSuccess (e.g. lines197,200,230). Background503/network changes query status toerror and hides accepted content. Expected new retention cases would fail this baseline; no RED run claimed.
- Query identity checks only scanId initially; baseline does not compare accepted digest/platform on refresh. New identity tests require hide/failclosed instead of stale fallback for mismatch.
- liveCoverage projection lines168–176 does not carry OS/node evidence; coverage tile lines349–379 renders only overall outcome/reason/technical metadata. Overall checked vuln can conceal incomplete subcoverage in that details section.

Initial fixtureScanTransport.ts read:
- partial-demo status checkedSecrets has no findingCount; endpoint includes one secretfinding, coverage also lacks findingCount.
- partial-demo status/endpoint SBOM arefailed but baseCoverage SBOM isunsupported. This is inconsistent, not proof ofzero.

No allegedly failing runtime test has been reported as reproduced: observations above are source-backed baseline defects/inconsistencies awaiting author's patch and final focused test execution.

## Prepared exact8 cases

New `tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx`:
1. Background503 preserves verified completed snapshot and findings, visible stale warning, no stale mutation actions.
2. Background network error preserves active authoritative progress, disables/removes cancel authority, warning/no mutation.
3–4. Actual401/403 refresh hides cached private snapshot even while QueryCache retains data; stale fallback forbidden.
5. Owner/session replacement removes prior data and late old-owner success cannot revive it.
6. Refresh scanId/digest/platform mismatch each failsclosed, never treated as recoverable network stale state.
7. Coverage details show OS/node unsupported reason OR explicit unavailable data even if overall vulnchecked.
8. partial-demo Secrets count agrees between status/list/coverage/findings; SBOM status/coverage/endpoint outcome agrees.

No mocked ScanDetailPage or report/coverage implementation. Synthetic injected transport + no-provider metadata responses only. Unknown POSTs throw. UI labels for new stale warning/subcoverage use semantic checks until author's wording handoff; retained data and action/fence requirements remain strict.

## Validation / handoff

`pnpm exec eslint tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx` — PASS.

Vitest NOT RUN, TypeScript integration NOT RUN. Do not label cases PASS/RED yet. Final command after source-ready:

`pnpm exec vitest run tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx --maxWorkers=1 --no-file-parallelism`

No fullsuite or deploy test-owner files touched. Writes only this new8-case test, this evidence and baseline copies. Ready for final rerun once author freezes source; task lifecycle untouched.
