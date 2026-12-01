# Scan detail stale snapshot — final focused verification

After Astra two-file source freeze. Sol changed only new test assumptions; no production edits.

- `pnpm exec vitest run tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx --maxWorkers=1 --no-file-parallelism`: **8/8PASS**,1.86s,8cases493ms.
- ESLint exact new test:PASS.
- TypeScript program rooted only at newtest + imports, projectoptions/noEmit/incremental=false: **0diagnostics**. No root typecheck/fullsuite.

Verified: background503 preserves accepted completed snapshot/findings; network error retains authoritative activeprogress; stale warning visible and stale mutations disabled/absent;401/403hidecacheddata;owner/session change rejects late oldreply;scanId/digest/platform mismatch failclosed;overallcheckedvuln shows OS/Nodeunsupported evidence or explicit unavailable;partial-demoSecretscount/SBOMoutcomes consistent across list/status/endpoints.

Initial run7PASS/1FAIL: test incorrectly scoped OS/node evidence to overall vulnerability outcome tile. Actual source places it in a separate labelled region INSIDE the same coverage details. Corrected selector now requires this exact containment, two labelled subresults, both supplied reasons or both explicit unavailable statements. Not a product failure or weakened requirement. ScopedTS initially found own mock return literal widening; changed to exact vi.fn<ScanTransport['results']>,noany/no contract changes.

No production defects reproduced in exact8-case scope. No browser/native/provider/scanner/network/Docker/deploy activity. Existing baseline/preparation evidence preserved at tests-e2e/scan-detail-stale-prepared-sol-20261102.md and tests-e2e/test-results/report-stale-sol-baseline-20261102/. Taskclosure/commits not performed. Test lane frozen.
