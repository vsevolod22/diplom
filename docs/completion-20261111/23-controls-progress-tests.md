# 23 — Controls/progress/stale-snapshot test maintenance — 2026-11-11

## Scope / result
Writes ONLY: `tests-vite/ui/scans/reportViewControls.test.tsx`, `ScanProgressPanel.test.tsx`, `scanDetailStaleSnapshot.test.tsx` (same directory), and this new report.
Production, including refactor57, remains frozen. No other source/test/config/evidence files written; no Git/Flownix/Docker/live/provider operations.
Exactly THREE bounded focused Vitest runs; no full suite. Closed synthetic transports/fetch mocks only.

| File | Baseline PASS / FAIL | Run2 PASS / FAIL | Final run3 PASS / FAIL | Cases |
|---|---:|---:|---:|---:|
| reportViewControls.test.tsx | 9 / 19 | 28 / 0 | **28 / 0** | 28 |
| ScanProgressPanel.test.tsx | 63 / 5 | 68 / 0 | **68 / 0** | 68 |
| scanDetailStaleSnapshot.test.tsx | 9 / 1 | 9 / 1 | **10 / 0** | 10 |
| Total | **81 / 25** | **105 / 1** | **106 / 0** | **106** |

Final: zero skipped/todo; all three runs zero unhandled errors. Scoped ESLint exit0 after final edit.
Run2's sole failure was an added assumption that coverage starts closed; actual `coverageOpen` starts true. Final test explicitly verifies open → closed → open, without skipping evidence assertions.

## Changes and preserved invariants
- CVE fixtures now return seven-row pages and structurally valid report-v1 cursors. Offset decoding validates unchanged synthetic `v/q/r`; retries assert the exact cursor, not just any second page.
- Numbered CVE navigation is scoped to the named top pager; both top/bottom pagers, current page, exact ranges/totals, matched20 vs whole30 and filtered zero are asserted.
- CVE size is intentionally fixed7. The existing size5/reset scenario now exercises SBOM (25 → 5), including opaque cursor25, first-page reset and unchanged CVE page2. No page-size/count coverage was deleted to obtain green.
- SBOM/Secrets canonical API/filter/query keys remain checked; CVE query-bound400/409, C4 content drift/recovery, access loss, same-selection reset and old-scope fences still execute.
- Late old-owner payload is now otherwise valid7-row data, so it cannot be rejected merely for obsolete limit25. Pending controls assert actual sort/severity/quick-filter disablement.
- Compact list intentionally has stage/status rather than a progressbar. Tests require real SBOM stage, no fabricated percentages/zero counters, no cached-detail stage/count leakage and no N+1 GETs; detail still checks exact1/3 checked and2 unresolved.
- Updated status retry/loading copy; retained exact GET counts, explicit retry and no optimistic progress. Existing timer/focus/session/SSE/late-terminal/completed-only100 assertions remain intact.
- Updated report h1 and coverage summary. OS/Node incomplete evidence and unknown≠zero assertions remain; added positive assertion that stale report category controls are disabled.

## Exact original failing-case matrix
All titles below are the baseline titles; every listed case was FAIL before and PASS in final run3. The other81 cases also remain PASS.
C = reportViewControls; P = ScanProgressPanel; S = scanDetailStaleSnapshot.

| ID | Exact baseline case title | Before → final |
|---|---|---|
| C01 | loads all saved cancelled datasets, pages them independently and reloads without discarding results | FAIL → PASS |
| C02 | preserves top/bottom pagers; page-size5 resets cursors, truthful range and totals | FAIL → PASS |
| C03 | uses matched count for checked filtered pagination and whole report for coverage; zero matches is not zero report | FAIL → PASS |
| C04 | sends independent global SBOM name/ecosystem and meaningful Secrets rule/line/sort controls | FAIL → PASS |
| C05 | clears rows/history and retries FIRST on query-bound 400/REPORT_CURSOR_QUERY_MISMATCH | FAIL → PASS |
| C06 | clears rows/history and retries FIRST on query-bound 409/REPORT_CURSOR_STALE | FAIL → PASS |
| C07 | ordinary503 retains last confirmed rows and retries attempted opaque cursor; selection after error resets first | FAIL → PASS |
| C08 | C4 remains content-only last-confirmed historical retention; failed recovery retains it, selection discards it | FAIL → PASS |
| C09 | clears even retained C4 historical snapshot on metadata failure | FAIL → PASS |
| C10 | clears even retained C4 historical snapshot on access failure | FAIL → PASS |
| C11 | clears even retained C4 historical snapshot on stale failure | FAIL → PASS |
| C12 | clears even retained C4 historical snapshot on query failure | FAIL → PASS |
| C13 | clears even retained C4 historical snapshot on invalid-json failure | FAIL → PASS |
| C14 | does not downgrade malformed v2 on revisited cursor; strictly clears and first-recovers | FAIL → PASS |
| C15 | unchanged Back/forward revisit and subject-remount isolation preserve existing fences | FAIL → PASS |
| C16 | reapplying the SAME selection resets history even after an error | FAIL → PASS |
| C17 | disables controls while pending | FAIL → PASS |
| C18 | ordinary network failure retains confirmation and same-cursor retry | FAIL → PASS |
| C19 | unknown nonchecked totals do not become zero or no-match claims | FAIL → PASS |
| P01 | offers an explicit retry after the first GET fails, without duplicate requests or optimistic progress | FAIL → PASS |
| P02 | uses the same presentation on list/detail and performs no N+1 detail GETs for list counters | FAIL → PASS |
| P03 | native list remains indeterminate, never borrowing a percentage from detail cache | FAIL → PASS |
| P04 | list GET 401 hides all prior progress and does not request individual scan details | FAIL → PASS |
| P05 | list GET 403 hides all prior progress and does not request individual scan details | FAIL → PASS |
| S01 | coverage details preserve OS/node incomplete evidence or explicit unavailable despite overall checked vuln | FAIL → PASS |

Renamed without changing case counts:
- C02 → `preserves dual seven-row CVE pagers and independent SBOM page-size5 cursor reset, ranges and totals`.
- P02 → `uses the same real stage on compact list/detail, keeps exact detail counters and performs no N+1 detail GETs`.
- P03 → `native compact list keeps unknown progress, never borrowing a percentage, stage or counts from detail cache`.

## Baseline/final bytes and freeze
SHA-256 captured before any test edits, then after final edits:

| File | Before | Final |
|---|---|---|
| reportViewControls.test.tsx | `ec44549f411ab8c392d21ce1673f6b157a188926fcfa990c14ec9ed0b117500d` | `bc4beab638c3f017956cb5c79ae7a65147d0480151d1e6757a69b03a70ef95f6` |
| ScanProgressPanel.test.tsx | `2959bd4db83ff19587741db231987eda0d3eadbce05950ec291b2cc8c84e6f15` | `430564301d61c59024bfe6fc327addfa0b0974e59db86bb8f2b3492ba7321640` |
| scanDetailStaleSnapshot.test.tsx | `671f474ecdfc2081a5590edb54774ae497f0f16612ce350cce31756a3872e19e` | `6cbc9ba10b8f526af1c671ee9ea9465e032254d6f570b319f18f2a1fc444b6f8` |

Production fingerprint unchanged: `5e133edd27b3675791f75ac00c66e45a444cb30d1241778dc4c957768ed751b7` (SHA-256 of concatenated path+bytes, in order): `src/pages/scans/{ScanListPage,ScanDetailPage,ScanReportSections,ReportViewControls,CursorReportPager}.tsx`, `src/features/scans/ScanProgressPanel.tsx`, `src/features/scans/scanProgressPresentation.ts`, `src/features/scans/ScanChatPanel.tsx`, `src/features/scans/chat/{ChatView.tsx,chatPresentation.ts,useScanChat.ts}`.

## Runner / limits
All three invocations used programmatic `startVitest('test', [], …)` with `config:false`, explicit include of ONLY these three test paths, jsdom, watch/cache false, maxWorkers1, fileParallelism false, testTimeout10000; Vite `envDir:false`, `tsconfigPaths()` and automatic JSX. Terminal deadline120000ms each; no timeout occurred. A read-only custom reporter printed case/file counts and failure messages to the terminal; no snapshots were updated or artifacts created.
Scoped lint: `node_modules/.bin/eslint tests-vite/ui/scans/reportViewControls.test.tsx tests-vite/ui/scans/ScanProgressPanel.test.tsx tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx` → exit0.
No actual production bug exposed by this group after expectation/fixture maintenance. No broader-suite, browser, deployment or provider verification is claimed. Parent retains deployment/status ownership.
