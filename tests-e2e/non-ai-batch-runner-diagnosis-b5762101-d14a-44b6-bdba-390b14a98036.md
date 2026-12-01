# Offline runner follow-up / own-session closure

Historical actual session: b5762101-d14a-44b6-bdba-390b14a98036. Original matrix/evidence unchanged in non-ai-batch-b5762101-d14a-44b6-bdba-390b14a98036.md.

## Historical unhandled cause: UNKNOWN

The original Node handler retained only unhandled=true, not the rejected value, reason, promise identity or stack. These cannot be recovered retrospectively from that flag. No new journey/network/API/account/scanner/provider work was performed to reproduce it. Do not attribute it to a production defect or call it resolved historically.

Offline source review identified concrete unobserved-promise paths: IPC diagnose().then(socket write), close() dispatched with void by finish/TTL, and inspector dynamic import/close inside a timer. These are potential rejection paths only; none is proven to have caused the original event. Other browser route promises are awaited/caught locally, but that does not identify the historical source by elimination.

## Future instrumentation only

Added non-ai-runner-failure.mjs plus its targeted test. Finite output: controlled stage, whitelisted error class/code, first matching owned runner basename with line/column. No messages, raw stack, URLs, arbitrary paths or response/account payloads. Arbitrary getters are not invoked; known V8 lazy-stack getter is handled. Unknown values stay UNCLASSIFIED.

Runner detached IPC/close paths now have terminal rejection handlers; failure records diagnostics and keeps fatal=true (no guard reset, no continued native authority). IPC does not write to an already ended/destroyed socket. Inspector-close rejection has an explicit finite failure marker. The global unhandled handler still fails closed and now records finite diagnostics. No historical flag is erased.

Targeted offline command: node --test tests-e2e/non-ai-runner-failure.test.mjs tests-e2e/non-ai-batch-acceptance.test.mjs — 8/8 PASS. One initial classifier self-check failed on Node's lazy stack descriptor, corrected to recognize only the known native getter; unchanged assertion then passed. node --check acceptance/attach PASS. No full suite or actual journey rerun.

## Closed status

Explicit own-session IPC finish returned {closing:true}. After2seconds the exact non-ai-batch-acceptance --serve session process PID35026 was absent (pgrep exit1). The owned close path awaits browserServer.close with a6s bound and own browser-process fallback before scheduling runner exit. Browser/runner session is closed through that path; no Docker/stand lifecycle or server-data cleanup. No auth/secret dumps, screenshots or private output. No reauthentication.

TASK47 comment4b5e9503-27f9-45ae-8d91-9e2421705ca7 and TASK44 commenta225b7ac-0f3c-40cc-a52d-9faf927ba2a1 record the actual scoped matrix, explicit NOT VERIFIED cases, UNKNOWN historical cause, offline-only self-check attribution and own-runner closure. Both tasks stay testing; no status/progress/parent changes.

Writes only under tests-e2e: non-ai-batch-acceptance.mjs, non-ai-batch-acceptance.test.mjs, non-ai-batch-attach.mjs; new non-ai-runner-failure.mjs/.test.mjs and this addendum. Production/historical evidence unchanged. No commit.
