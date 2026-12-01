# Friendly progress/report baseline and targeted regressions

Test-only work. No production/API-test/runner changes, native accounts/scans, provider calls, Docker or full suite.

## 4-to-100 reproduction

Read current ScanProgressPanel, scanProgressEstimate, scanProgressPresentation and existing progress tests. The prior model weights config8/secret45/sbom35/vuln180 plus acquisition60/finalization12 and advances from local observation time without a measured wire percentage. Completed lifecycle independently forces100. This makes a small elapsed estimate followed by100 plausible without incorrect server progress; visible outcome count is not elapsed-work fraction.

Independent read-only in-memory execution of committed HEAD estimator via TypeScript transpile (git show, no checkout/files/product rollback) reproduced wirePercent=null, displayed active floor4 after controlled20s and confirmedCompleted100 at21s. These durations are synthetic reproduction timing, NOT captured native timestamps; the helper used native-style four-check status/outcome sequence. Historical native matrix showed active<100 then completed/all4 but did not record an exact4 reading.

New progressHonestyRedesign.test.tsx uses actual parseCurrentStatus on queued/running/terminal DTOs, including valid config evidence. Initial test-fixture errors (incomplete config coverage/evidence; decoded object fed into wire parser without result:null) were corrected, not counted as production RED. Real prepatch RED captured unknown queued value0 and unknown running value59 from local observation; ba0 patch landed concurrently before the complete validated4-to100 UI case ran.

Current targeted progress8/8 PASS after ba0 changes: no fabricated elapsed value; queued/running unknown stages indeterminate; all4resolved while running is not completed100; unknown internal stage not exposed and no progress timer; completed alone100; partial/failed/cancelled not100 even if saved checks resolved. No root/full tests claimed.

## Report baseline / handoff pending

New reportFriendlyRedesign.test.tsx:2 tests. Corrected baseline result1PASS/1RED. HIGH finding shows CVE, package/versions and compatibility caveats, but no visible risk explanation or next action before technical details. Unknown/missing source/fix does not fabricate safety/fix and passes. This is the pending redesign contract, not a newly claimed regression after d6 handoff. Initial role query matched nested listitems and was corrected to select only the finding row; that fixture/query failure is not product evidence.

## Prepared mocked browser visual/layout check — NOT RUN

friendly-report.mock.config.ts + friendly-report.mock.spec.ts: one dedicated worker,2 viewport cases375/1280, actual frontend routes with fully synthetic intercepted API, unknown-stage running → partial → completed. Tests check indeterminate progress, completed-only100, partial visible without opening details, finding why/action visible before raw technical disclosure, no horizontal overflow, no mutations/external requests/pageerrors. Local frontend-only Vite port4197, envDirfalse/no proxy; no8080/8081/native/provider backend. All API requests intercepted, nonGET blocked; screenshots/trace/video off. Must wait for d6 ready handoff before executing, per user direction. No browser run has been claimed.

Scoped ESLint4files PASS; diagnostics new progress/report/UI browser spec clean. Writes: tests-vite/ui/scans/progressHonestyRedesign.test.tsx, tests-vite/ui/scans/reportFriendlyRedesign.test.tsx; tests-e2e/friendly-report.mock.config.ts, friendly-report.mock.spec.ts; this evidence file. Existing legacy assertions still describe removed heuristic behavior; no blanket replacements/skips/full-suite execution made. No commit.
