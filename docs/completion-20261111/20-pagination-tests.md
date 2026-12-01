# 20 — Pagination regression test maintenance — 2026-11-11

## Result and owned scope

**PASS: 120/120 tests in the two authorized files, 0 failed/skipped; scoped ESLint PASS.** Exactly two focused Vitest invocations were used, within the three-run cap. No full-suite, backend/native/live/provider/deployment acceptance claimed.

Only these test files changed:
- `tests-vite/ui/scans/reportPaging.test.tsx`
- `tests-vite/ui/scans/task39Report.test.tsx`

This new report and ignored evidence were also written. No other source/test file, parser, API ID mask, production behavior or configuration was changed. No Flownix/Git/Docker/live/network/provider operation. Refactor58 production remains frozen; parent alone owns deployment/integration.

## Baseline before edits

Both complete current files were copied before any edit into `test-results/completion20261111-pagination/baseline/`; no HEAD/reset or overwrite of existing work.

| File | Original bytes | Original SHA256 |
|---|---:|---|
| `reportPaging.test.tsx` | 64145 | `2ed2d20958f02011f3219fcbf5ef13db19e21ec516a308d5d5676c9ef8c3db2a` |
| `task39Report.test.tsx` | 21193 | `17802c5b8b30dfb9c7d6dfb51e60f2989ed0e5c651f94a74fd97c4ce1e65b4e2` |

`baseline-manifest.json` records capture time and337 non-test frontend/API source hashes. All337 hashes and inventory paths matched after maintenance, including the frozen production decoder/pager/refactor source. This is a scoped source-tree preservation check, not a Git cleanliness or whole-repository freeze claim.

## Actual before/after cases

| File | Fresh baseline | Updated final |
|---|---|---|
| reportPaging | 48 pass /38 fail /86 total | **86 pass /0 fail** |
| task39Report | 8 pass /26 fail /34 total | **34 pass /0 fail** |
| Total | 56 pass /64 fail /120 total | **120 pass /0 fail** |

Runner elapsed: baseline55.424s, updated7.926s; both child deadlines110s, enclosing bounds120s. Timing primarily reflects eliminating failed-element waits, not a production-performance improvement. Expanded case names match exactly before/after; no cases were renamed away, removed, skipped or filtered. No third focused run was needed.

The fresh baseline independently reproduces report18's completed-file38+26 failures. Its incomplete/timed-out root run remains historical evidence and was not rerun or relabeled green. Large full-ui JSON/log files were not dumped; compact saved offsets and targeted source reads informed triage.

## Diagnosis of all64 original failures

Every original failed title is mapped to its final passed result in `case-triage.json`.

| Cases | Count | Actual cause and bounded repair |
|---|---:|---|
| reportPaging: CVE sort/focus reset; independent datasets; digest/platform/checkedAt/scope/scanId/count resets; ScanDetail owner remount | 9 | Old text next-button selectors and25-row CVE query/cursor coordinates no longer match intentional fixed CVE7 numbered navigation. Scope selectors to the actual named top navigator; update only CVE fixtures/query/cache coordinates while preserving focus, abort, exact fetch/cursor/query/owner keys and late-data rejection. |
| reportPaging: C4 Back/forward thirteen-field matrix; benign reordered replay; retained-snapshot access/scope controls | 29 | Same obsolete CVE navigation and old25→1 fixture. Retain every mutation/fingerprint/content/retention/recovery assertion; use legitimate7→1 CVE coordinates and exact1–7/8–8 ranges. Both numbered navigation bars and all their buttons must be present and disabled during historical retention. |
| task39Report: visible saved DB warnings/clocks, direct receipt mismatch, cross-page receipt drift | 3 | The fixture asserted incoming limit25 before it could decode/render the real limit7 response. Match the actual request/metadata limit7 and preserve timestamp/warning/receipt tests; numbered control replaces only the removed old next label. |
| task39Report: all authorized decoder→pager P2 cases | 23 | HTTP fixture required limit25, blocking the original decoder/receipt/replay/access scenarios. Update exact limit7, coherent7→7→1 coordinates and valid synthetic report-v1 cursors. All receipt mutations, recovery cursor arrays, current-owner rejection, no-recovery-fetch and full-content replay controls remain. |

The originally passing stripped-v2-receipt test could previously encounter the fixture's wrong-query assertion before its intended boundary. Correcting that positive prerequisite now allows the real unchanged decoder/status-identity path to handle the stripped receipt; it is not evidence that the old fixture was valid.

## Contract and guard preservation

- **CVE7 is intentional, not a parser change.** `ScanReportSections` requests limit7 and configures numberedPageSize7. Two-page fixtures now contain7+1 rows/total8; task39's three-page fixture remains three pages, now7+7+1/total15. All statuses, metadata, offsets, returned counts and totals agree.
- **SBOM/Secrets remain25**, including their opaque cursor fixtures, totals26, row ranges and existing controls. Standalone pager cases retain their own original scalar-page contract.
- Synthetic CVE cursors use `{v:1,q,r,o}` with explicit fixed64-hex query/snapshot hashes and offsets7/14. Only encoding of test coordinates is generated; no backend/frontend normalizer invents expected response metadata or grants authority. Exact cursor sequences remain asserted; a new decode assertion checks the7-offset token's unchanged hashes.
- Added direct finding-list child counts7 then1, exact1–7/8–8 ranges and numbered `aria-current=page` assertions. Descendant action bullets are not counted as finding rows.
- All13 C4 mutation definitions and the exact `changeC4Row` implementation are byte-identical; all26 directional mutation cases execute. Benign object-order acceptance, oversized fingerprint rejection, Secrets content mutations, scanner mismatch, unknown-vs-zero, failed-count honesty and absence of rejected/foreign data remain covered.
- The complete receipt mutation matrix is byte-identical. Exact API scan UUID/path checks are unchanged; no ID masks or parser/schema rules were rewritten.
- Disabled-navigation checks are nonvacuous: each specifically named top/bottom navigator must exist, contain more than two numbered controls, and every control must be disabled. No empty old-label query can pass that check.
- Original heading/card/disclosure expectations did not require cosmetic rewrites after restoring legitimate fixture coordinates; no production UI was rolled back to satisfy old tests.

## Reproduction and evidence

From repository root, the updated run used:

```sh
node --import ./test-results/completion20261111-full-ui/network-guard.mjs \
  ./node_modules/vitest/vitest.mjs run --no-cache --maxWorkers=1 --no-file-parallelism \
  --reporter=default --reporter=json \
  --outputFile=./test-results/completion20261111-pagination/updated-results.json \
  tests-vite/ui/scans/reportPaging.test.tsx tests-vite/ui/scans/task39Report.test.tsx
```

Both runs used the previously reviewed offline native-transport preload and emitted zero network-denial markers. This is not a complete worker/network census or a native-browser claim. Test HTTP responses are synthetic fetch doubles; no provider operation is inferred.

Scoped lint: `./node_modules/.bin/eslint tests-vite/ui/scans/reportPaging.test.tsx tests-vite/ui/scans/task39Report.test.tsx` — exit0, no diagnostics,20s bound, no fix/cache. No build/full typecheck run for test-only maintenance.

Ignored evidence directory `test-results/completion20261111-pagination/` contains baseline bytes/manifest, `baseline-{results.json,run.log,triage.json,receipt.json}`, `updated-{results.json,run.log,triage.json,receipt.json}`, exact `case-triage.json`, replacement-count receipt, both unified patches, `eslint.log` and `final-verification.json`. Failed baseline results are retained.

Final hashes:
- reportPaging: `7f5e05e8c6b43c4c26c465f4b8aa88ac053cf230b8eca4eef5864b3dd7748d6f`
- task39Report: `1a917914db9d95fbb653fd5a47c75d97e44fcfd83f08910a167c8eb01170c5e6`

## Parent handoff

**No remaining failure or demonstrated production regression in this exact owned group.** All64 baseline failures are explained by the current CVE7/numbered-navigation fixture contract and pass without production repair. Unowned/root-suite failures remain separate; this result does not declare the complete UI suite green or authorize deployment/tracker changes.
