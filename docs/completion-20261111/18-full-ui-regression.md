# 18 — Root UI regression: single bounded run — 2026-11-11

## Result: TIMEOUT; not an all-green or complete-suite result

Executed exactly one root Vitest invocation, without a name/path filter:

```sh
pnpm exec vitest run --maxWorkers=2 --no-file-parallelism
```

Read `vitest.config.ts` first: jsdom by default; includes only `tests-vite/**/*.{test,spec}.{ts,tsx}` and `src/**/*.{test,spec}.{ts,tsx}`. This is not the backend/API suite. Existing Node23.11.0/pnpm were used; no install or dependency change.

- Start: **2026-11-11T00:54:10.755867Z**.
- Finish: **2026-11-11T00:59:06.005424Z**.
- Elapsed: **295.248 seconds**. Tool budget300,000ms; child deadline295,000ms reserved five seconds for cleanup/evidence capture.
- Child was terminated with SIGTERM at the deadline; runner exit **124**, child return code **−15**. Its process group, not any parent deployment/build process, was targeted.
- **No rerun.** Vitest did not emit a final `Test Files`/`Tests` summary. Full-suite selected/executed totals are therefore **UNAVAILABLE**, not zero.

### Exact partial counts from completed-file progress records

| Completed evidence only | Passed | Failed | Skipped/todo | Total |
|---|---:|---:|---:|---:|
| Test files with a completion record | **33** | **17** | — | **50** |
| Tests in those completed files | **1,016** | **206** | **0 / 0** | **1,222** |

These counts come from the original per-file completion lines, not a manufactured final aggregate. The frozen source-path inventory contains88 filename candidates matching the configured test suffixes, including hidden review-directory candidates;38 have no completion record. That static inventory is **not** a Vitest discovery/selection receipt, and those files must not be called skipped, passing or never started. BlockNote has no completed case receipt in this run; no Chromium qualification is claimed.

## Every observed failing file

Counts below are exact. Diagnoses are observations from sanitized assertion output, with obvious presentation mismatches identified; they are **not** a verdict that every failure is stale or that production behavior is correct. No repair was performed.

All paths below are relative to the repository root.

| Failing file | Pass | Fail | Observed mismatch / likely first triage |
|---|---:|---:|---|
| `tests-vite/ui/scans/liveScans.test.tsx` | 67 | **39** | Old eligibility-ready sentence, old report heading/stage copy, CVE-row selector and former stale-data text not found. Many failures stop at presentation queries before business assertions. |
| `tests-vite/ui/scans/reportPaging.test.tsx` | 48 | **38** | Old `Далее · Уязвимости` button/pager expectations no longer match the current CVE navigation. Preserve cursor/query/identity assertions when reviewing selectors and page sizes. |
| `tests-vite/ui/scans/publicChatUi.test.tsx` | 7 | **21** | Repeated missing `Обновить историю` control. Review current chat UI/control location and fixture opening state; do not discard manual-read/no-auto-send assertions. |
| `tests-vite/ui/scans/chatRecoveryDrafts.test.tsx` | 0 | **18** | Same missing history-refresh control blocks recovery/draft scenarios before substantive checks. |
| `tests-vite/ui/scans/task39Report.test.tsx` | 8 | **26** | Queries for saved DB-warning copy, former stale-data banner and CVE rows fail. Receipt/coverage behavior versus relocated or changed presentation remains to be distinguished. |
| `tests-vite/ui/scans/llmSummaryPage.test.tsx` | 3 | **16** | Old chat-help sentence is missing in summary/chat integration scenarios. |
| `tests-vite/ui/scans/publicImageProfile.test.tsx` | 5 | **2** | Former eligibility-retry button and inline resource-limit text are not found. |
| `tests-vite/ui/scans/reportViewControls.test.tsx` | 9 | **19** | Old top CVE-next label and25-row range assumptions; filtered-empty pager-presence assertion also differs. Check current CVE7/numbered pager contract rather than restoring obsolete UI. |
| `tests-vite/ui/DemoAuthPage.test.tsx` | 9 | **3** | Old home/guest-demo link names are missing; one late-logout/unmount scenario requires separate behavior-versus-selector review. |
| `tests-vite/ui/scans/websiteBCreateFailures.test.tsx` | 3 | **1** | Stops at the same old eligibility-ready sentence before the failure-detail scenario. |
| `tests-vite/ui/scans/ScanChatWidget.test.tsx` | 0 | **9** | Known agent9 group: widget assertions, including history-refresh/control expectations. Reserved for agent9, not edited here. |
| `tests-vite/ui/scans/reportSourceNavigationChat.test.tsx` | 0 | **4** | Known agent9 group: technical-details presence expectation, old historical-source copy and refresh control. Reserved for agent9. |
| `tests-vite/ui/scans/ScanProgressPanel.test.tsx` | 63 | **5** | Former retry-status label and list progressbar expectations fail; list-row progress presentation has changed. |
| `tests-vite/ui/scans/configScans.test.tsx` | 8 | **1** | Old checkbox accessible-name regex `/Настройки ·/` does not match current label composition. |
| `tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx` | 9 | **1** | Old coverage disclosure summary `Подробности · что удалось проверить` is missing. |
| `tests-vite/ui/scans/productUsabilityDialogs.test.tsx` | 2 | **2** | Expected history/create heading queries are absent; inspect actual heading/name structure before altering behavior. |
| `tests-vite/ui/scans/llmParagraphSources.test.tsx` | 14 | **1** | Clear source-attribution copy mismatch: expected former current-report sentence, received explicit current-report/not-AI attribution with retained package/version facts. |

Agent9's known scope is **13 = 9 widget + 4 source-navigation cases**. The remaining **193 failures in15 other files** are additional observed debt, not silently assigned to that narrow lane or declared fixed. Sample failure titles, diagnostics and exact log line numbers are in `failure-index.json`; all captured failing cases and per-file completion records are in `partial-results.json`.

## Isolation, source freeze and timing attribution

- Inherited environment was replaced by explicit non-secret test settings. No private environment/credential/state file was read by this lane.
- A process-local preload denies external HTTP/TLS/DNS/socket destinations, app API paths and ports8080/8081. The existing BlockNote child alone is permitted to bind/connect its own ephemeral loopback fixture ports; its Chromium code also retains an exact-origin/no-API route fence. No guard/config/source/test change was made to obtain a pass.
- The saved log contains **zero network-denial markers**. The exit audit has only one record because timeout-killed workers do not reliably execute exit handlers; it is **not** a complete worker/network census. No live API/provider result is inferred. This run produced no BlockNote completion or native-scan evidence.
- Before/after SHA-256 snapshots of **202 public source/test/config/fixture files** match exactly: **0 changed during the run**. Source/test files were neither repaired nor rewritten. Parent build CPU load was possible but not measured; the timeout is not attributed solely to CPU load. Repeated failed element waits visibly account for substantial elapsed time.
- Preserve this timing boundary for later agent9/other maintenance: these results describe the frozen bytes during00:54:10–00:59:06UTC. Subsequent fixes are different evidence and must not overwrite/relabel this run.

## Retained evidence

Directory: `test-results/completion20261111-full-ui/` (ignored).

- `run-started.json`: exact command, timing/budget and clean environment key names.
- `result.json`: process/timeout receipt. Its final totals are null because Vitest never printed them; its empty final-FAIL-block list must **not** be interpreted as zero failures.
- `partial-results.json`: exact completed-file counts, all completed file records, captured case diagnostics, unfinished filename candidates and log offsets.
- `failure-index.json`: compact17-file handoff with sample root-cause evidence.
- `full-ui.sanitized.log`: complete captured stdout/stderr, **198,056 lines**; URLs/auth/token-shaped material sanitized before persistence. No raw log was saved.
- `source-before.json` / `source-after.json`, `network-audit.jsonl`, once-only runner/guard and `evidence-sha256.json` preserve reproduction/integrity context.

Log SHA-256: `f396f6b1902ba632cba4bb0eb167258af891593afffc4c525b4cd8486a7fa4f2`.

Process receipt SHA-256: `d57ddbb9fc3e063eda0c516d061b2d2a678fb07f0c88ed496ae81fae9eb0b15b`.

Failure index SHA-256: `54b0ea3a68519d4eede8e1d97a3a888a832cbd0762a3ef72f7e77d0cb0e640c6`.

**Outcome:** root UI regression remains failing/incomplete. No fixes, all-green claim, second full run, source/test/config edit, Git mutation, Flownix mutation, Docker, deployment or live/provider operation. This report was created only after the run and its saved-log analysis.
