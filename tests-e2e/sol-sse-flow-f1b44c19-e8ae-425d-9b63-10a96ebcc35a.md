# Independent SSE / user-flow verification — 2026-11-01

Agent: GPT-6.1-Sol, Zed. Scope: tests only; no production edits, no API/server test execution, no commit. Existing dirty work was retained. TASK42 was not loaded wholesale; TASK46 context and current project policy were read. Existing task statuses were not changed.

## Reproduction and narrow correction

Command: `node --test tests-e2e/public-sse-recovery-live.test.mjs`

Before: 42/44 PASS, exactly two failures:

1. Line 82 expected old one-line `defaultValues: { imageReference: '', checks: ['secret'] }`. Current ScanCreatePage has initialIntent-aware defaults, with the same empty reference/secret defaults for a fresh form. The pinned-example eligibility fallback still exists. Corrected assertion checks the actual defaultValues block and both fresh-form defaults; bootstrap mutation guard tests remain unchanged.
2. Old line 323 asserted that the refetchInterval source slice did not contain `realtime`, but its end marker `const requested` no longer exists. JavaScript slice consequently captured the rest of the file, including the legitimate realtime effect. Corrected extraction ends at the actual callback boundary. The polling interval and no-realtime-dependency assertions remain. Controlled real transport fallback proof still runs.

Only test implementation edited: `tests-e2e/public-sse-recovery-live.test.mjs` (already untracked in the user's dirty working tree; left untracked). No runtime runner changes.

After: 44/44 PASS; 0 fail/skip/cancel.

## Controlled / mock flow results

- `pnpm exec vitest run tests-vite/ui/scans/ScanProgressPanel.test.tsx tests-vite/ui/scans/ScanPages.test.tsx tests-vite/ui/scans/ScanChatPanel.test.tsx`: 148/148 PASS.
- `pnpm exec vitest run tests-vite/ui/scans/liveScans.test.tsx tests-vite/ui/scans/pendingCreateRemount.test.tsx tests-vite/ui/scans/sessionLaunchRecovery.test.tsx tests-vite/ui/scans/reportPaging.test.tsx tests-vite/ui/scans/llmSummaryPage.test.tsx tests-vite/ui/scans/publicChatUi.test.tsx`: 218/218 PASS.
- `pnpm exec playwright test --config tests-e2e/playwright.config.ts frontend-review.report.spec.ts --output tests-e2e/test-results/sol-sse-flow-20261101-1954 --reporter=line`: 13/13 PASS.
- `pnpm exec playwright test --config tests-e2e/playwright.config.ts --output tests-e2e/test-results/sol-sse-flow-all-20261101-1956 --reporter=line`: 49/49 PASS. Includes the preceding 13 tests; not additive.

Playwright uses the existing envDir:false / no-proxy test Vite config, synthetic API replies and blocked non-local requests. These results are controlled/mock evidence, NOT native AI acceptance. Browser report coverage includes durable legacy summary restore across reload with zero mutations; chat coverage is controlled, not live provider generation.

## Actual bounded NON-AI native8081 SSE run

Reviewed runner before execution: fixed origin http://127.0.0.1:8081; browser proxy/resolver restrict outbound destinations; all /llm/ POSTs rejected before mutation admission; GET allowlist; one registration/scan maximum; no cancellation; fresh account with automation off; 600000ms internal global bound; evidence exclusive-create + exclusive link, retaining stage. No public automation runner execution. Imported helpers were read, not run as their entrypoints.

Command:

`node tests-e2e/public-sse-recovery-live.mjs --run --ack-coordinator-readygo --ack-source-deployed --ack-no-llm-posts --attempt-id f1b44c19-e8ae-425d-9b63-10a96ebcc35a`

Actual UTC interval: 2026-11-01T16:53:19.588Z through 16:54:26.563Z (~67 seconds). Exit code 0.

- All 8 cases PASS: registration, launch, first_stream, ui_recovery, wire_replay, snapshot, exhausted_replay, safety.
- Scan: `93661a9d-eecc-4d94-b294-37b9155a7444`; terminalState completed.
- One account / one launch; 89 reads; blockedRequests=0, pageErrors=0.
- Offline→online UI recovery: two actual UI GET observations, authoritative progress/route/DOM match, method get-snapshot. One UI stream connection before and after; do not relabel this as proof of a newly established SSE connection.
- Wire connections=3; observed events=3; cursor136→138; exclusive replay, decoded terminal snapshot agreement and empty terminal replay verified.
- llmPostsDispatched=0, autoSummaryOptIn=false, cancelPosts=0, syntheticResponses=false, lifecycleOperations=0, credentialsPersisted=false.
- Browser closed; nativeScanMayRemainActive=false. No server data cleanup; the new account/scan remain.

Native immutable evidence: `tests-e2e/test-results/public-sse-recovery-f1b44c19-e8ae-425d-9b63-10a96ebcc35a.json` and retained `.json.stage`.

## Limits / handoff to Astra

No newly demonstrated production defect in the exercised scope. The two offline failures were stale assertions, not evidence of product defects.

Native reload/chat and successful native generated-summary durability were NOT tested. The inspected product smoke runner would write evidence to docs/**, outside this lane's write scope, so it was not used. The actual SSE runner has no reload/chat case. Mock reload/chat PASS does not establish native AI PASS. Historical provider quality FAIL/UNKNOWN and TASK42/46 acceptance limitations remain unchanged; no LLM/provider generation request or budget was spent by this lane.

No 8080 requests, Docker lifecycle/deployment/refresh, secret/private-env access, historical artifact deletion/overwrite or commit. No production/server-api test edits. Browser/test-tool normal shutdown is not runtime stand cleanup.

Results recorded as [review] comments on existing DIP-TASK-42 and DIP-TASK-46; statuses unchanged.
