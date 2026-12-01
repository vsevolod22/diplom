# Focused actual NON-AI public8081 journey audit

Attempt: 9e907260-f2c0-41ea-adc8-9ead696e3783. Actual native browser, not mock. Tasks44/45/47/10/22 read before execution. No product changes, Docker/deploy/CVE scheduler, 8080, secret/private-env files, screenshots, HAR, traces, storageState or raw user-data output. No full suites. No commit.

## Constraints / method

One new account, one normal native scan maximum. All summary/chat/translation and every other /llm/ POST rejected before permit/dispatch. Cancellation/preferences/logout POSTs also denied by this narrower runner; no scan retry. Fixed8081 origin + browser proxy/DNS fences; service workers blocked; same-origin no-store GETs only through allowlist. Account credentials and cookie context lived only in the bounded runner process, never persisted or printed. IPC status/diagnosis contains finite metadata, counts and DOM geometry, not account identifiers/findings/credentials.

New focused guard tests: `node --test tests-e2e/non-ai-journey-audit.test.mjs`:5/5 PASS. Native start was executed exactly once with --ack-no-llm --ack-one-scan. Absolute process/session bound8minutes; browser memory retained for GET diagnosis, automatic browser shutdown at expiry, no server data cleanup.

## Actual observed acceptance matrix

| Scope | Observation |
|---|---|
| Registration | PASS: keyboard reaches submit/Enter, one201 response, original language/no automation opt-in |
| Empty own scan list1280/375 | PASS: actual successful empty list, keyboard reachable create link, overflow0 |
| Create1280/375 | PASS: labelled input reached with Tab, invalid external URL target cannot submit, overflow0 |
| One normal scan | Initial runner launch wait FAIL (assertion/timeout); no second POST. Later same-session authoritative GET reconciled completed/all4 secret,sbom,vuln,config checked |
| Active progress / focus under updates | NOT_OBSERVED: scan completed before read-only continuation; do not reuse historical SSE8PASS as current proof |
| Active cancel-dialog / real cancellation | NOT_RUN/NOT_OBSERVED: no completed scan was cancelled; second scan unnecessary and not created |
| Terminal detail/reload1280/375 | PASS in same browser/cookie context: completed-only100, coverage warning visible, vulnerability report visible, same authoritative snapshot after reload, no active cancel action, overflow0 |
| Report keyboard1280/375 | PASS: real filter select reachable via Tab, visible focus outline |
| Own populated list/mobile | PASS: exactly one own record, keyboard Enter opens own detail, overflow0 |
| Errors | PASS: actual random nonexistent scan404, generic existence/access-unconfirmed UI, no previous report group leaked, own report reopened afterward |
| AI/native provider quality | NOT_RUN, all LLM POST dispatches0 |
| Screen reader / full contrast / all partial-failure scenarios | NOT_RUN; DOM/keyboard checks do not prove VoiceOver/NVDA |

Final observed counters: accounts1, launches1, cancelPosts0, llmPostsDispatched0, blocked0, pageErrors0; syntheticResponses=false, credentialsPersisted=false, screenshots=false, lifecycleOperations0. Latest status read271 GETs (includes actual UI and diagnosis reads).

## Runner failures and exact limits

The first launch assertion/wait ended before the asynchronous native receipt/detail navigation completed. Its FAIL is retained; later completed GET is a separate reconciliation PASS, not rewriting the original result. No sufficiently isolated production cause was established.

Read-only continuation reused the already-running test process/browser, with local attachment restricted to the exact own runner PID; no auth values were read/output. Initial attachment attempts had a test-runner closure ReferenceError (`step` not retained) and a resulting fail-closed runner diagnostic stop. Corrected helper used its own GET/UI-only step wrapper and recovered only that known test-process stop with zero blocked requests. This is runner instrumentation, not a website fix or a second browser/account/scan. Historical `unhandled`/diagnostic recovery flags were retained, not hidden. Continuation then observed all PASS items above. No LLM or cancellation guard was removed.

A final DOM-only diagnostic on mobile reported one alert; its cause was not isolated by the finite diagnostic projection. Do NOT call the entire page error-free or invent a production defect from that count. Prior successful own GET/reloads prove only the stated checkpoints; final continued GET usability was not re-established after that last diagnostic. Session was retained only until the original8minute deadline, not beyond it.

## Concrete bugs / coordinator handoff

No independently confirmed new production defect. Two unresolved audit items: initial launch timing/assertion failure and the final unclassified alert. These are not grounds for product changes without further isolation. Active progress, cancellation and actual screen-reader acceptance remain unproven by this run; website-wide acceptance is NOT claimed. Earlier SSE8/8 is historical separate evidence.

Write files for this lane only:
- tests-e2e/non-ai-journey-audit.mjs
- tests-e2e/non-ai-journey-audit.test.mjs
- tests-e2e/non-ai-journey-readonly-continuation.mjs
- tests-e2e/non-ai-journey-attach-own-runner.mjs
- this report

No existing runner, frontend production file, backend test or historical artifact was overwritten.
