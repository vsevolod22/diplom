# Batch27 acceptance preparation — NOT native acceptance

Baseline observed: HEAD `472246e5ea1c28d0f3240c3058ab27362720136b`, existing substantial dirty work preserved. No service lifecycle, live/browser/provider/network requests, private storage/state reads, deployments or commits performed.

## New files
- `batch27-native-acceptance.mjs`: inert-by-default adapter-driven orchestration core; source-only `--fingerprint` mode. Explicit coordinator authorization chooses `fresh-summary` (one summary then one chat) OR `existing-current-summary` (zero summary then one chat). 404 never switches paths or regenerates. Fixed per-attempt exclusive `wx`/0600/fsync markers must be retained permanently, including failures. Start, summary and chat each need distinct fixed marker paths, not random replacement attempts.
- `batch27-native-acceptance.test.mjs`: synthetic offline guard/failure tests.

## Honest remaining blockers
There is deliberately NO executable live browser adapter. This is preparatory core, not a qualified native runner. Do NOT connect a generic network adapter and call this native acceptance. Required adapter qualification before GO:
1. Install same-origin exact-route deny-by-default guard before navigation; bound GETs, redirects, sockets and POSTs, disable service workers/debug/capture. No automatic Playwright webServer/setup or preference writes. Scope only named scan `305a55de-6d94-4af6-a653-2bd117e1ec85`, 440 findings, current OpenAI `gpt-5.4-mini-2026-03-17` uncapped consent.
2. Use fresh public UI consent and exact request matching BEFORE route dispatch, with durable per-operation spent intent; unknown timeout/flush/response = permanently spent, never retry. Adapter operations require bounded timeouts and must abort/close in-flight work on the overall deadline. Recheck deployment identity against coordinator named target/frozen source.
3. Reuse existing strict summary/chat schemas, finite predicate capture BEFORE parser, source-grounded reply proof and accounting receipt reconciliation. The core currently checks wire and reload but does not assert semantic correctness or reconcile accounting itself.
4. Preserve initial two failed turns exactly and check history after GET-only reload with zero repeated POSTs. Compare fresh summary DTO across reload. Current public summary endpoint cannot independently prove historical old-policy summary row/accounting preservation; obtain coordinator disposition or separately authorized trusted evidence, never bypass 404 or read private stores.
5. No secret access authorized now. Existing batch25 private storage remains unread, unmodified, unprinted, unuploaded. An approved fixture/session-access arrangement is still needed for future native execution.

No coordinator GO supplied. No live acceptance executed. Runner fingerprint is source-only readiness identification, not deployment identity, security approval or acceptance proof. Recompute after source freeze; concurrent source changes invalidate it.

Offline command: `node --test tests-e2e/batch27-native-acceptance.test.mjs tests-e2e/batch26-native-chat.test.mjs` (no browser launch). Existing batch26 tests exercise finite predicates, durable-before-parser diagnostics, wire/receipt validation and non-retry safety. Further new adapter-specific success, route, timeout/cancellation and persistent restart tests remain required.
