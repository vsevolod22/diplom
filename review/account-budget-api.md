# Independent review: account-wide AI budget API

Date: 2026-11-14. Reviewer: independent reviewer 8.

## Verdict

**GO — bounded source and isolated-test qualification for the new account-budget GET. No blocking finding in the requested scope.**

The endpoint returns only the authenticated account ID and validated aggregate amounts, or a sanitized unavailable result. It includes all **retained** settlements and outstanding liabilities across windows, scans and provider/policy revisions. It neither resets accounting nor creates/initializes quota storage. The current $10 limit is obtained from validated server configuration, not inferred from a client input or hardcoded by the endpoint.

This is **not live/deployment acceptance**, a provider-invoice reconciliation, or a whole-billing-system audit. No Docker, published ports, provider, private environment, existing user DB, operational script, Git or tracker operation was used. Only this report was created; production and test source were not edited.

## Per-requirement assessment

| Requirement | Result | Source and actual evidence |
| --- | --- | --- |
| Cookie-owned subject; no client-selected owner | PASS | `server/api/src/auth/account-llm-usage.controller.ts:13–19` rejects query selectors and passes only `tokenFrom(req)`. `auth.controller.ts:40–47` requires exactly one well-formed `demo_session` cookie. The service resolves the stored ID through `userForToken`, not a bearer/header/body subject. Disposable HTTP tests cover foreign bearer, missing/invalid/duplicate cookies and owner/scan/limit/injection queries. |
| Recheck revocation/owner after the read | PASS | `account-llm-usage.service.ts:23–35` rechecks after the awaited quota read on both success and failure. Invalid/revoked/changed owner yields 401; auth storage failure yields sanitized 503. Unit tests exercise deferred success/failure and owner change; disposable HTTP tests exercise real revocation during both outcomes. |
| No cross-owner result caching | PASS | No response/budget cache exists in the service/runtime passive path. `Cache-Control: no-store` is set before controller validation. Repeated alternating requests for three actual fixture accounts return only their own totals; a foreign ETag does not produce 304. No Set-Cookie or CORS allowance is added. |
| All retained settlements and holds | PASS | Shared SQL at `llm/quota-ledger.ts:27–35` filters only by parameterized SHA-256 owner key. Settled costs are used; reserved/dispatched/fault costs are held. There is no window, scan, provider, policy or expiry filter. Released rows contribute zero. New tests cover older windows/policies and foreign owners; regressions cover old OpenAI plus ModuleAPI, UNKNOWN dispatch, durable faults, rollover, replay and cleanup retention. |
| Unknown liabilities are not refunded | PASS | UNKNOWN transport outcomes remain dispatched liabilities; fault rows also remain held. Both are included in the passive aggregate. The 5→10 native same-ledger regressions preserve old rows, reservations, UNKNOWN and faults; changing the cap adds allowance without resetting used/held amounts or making faulted generation admissible. |
| Correct current $10 policy | PASS, configuration-dependent | `llm/quota-runtime.ts:8–11` reads the named current policy for every request. `quota-policy.ts:67–111` validates and freezes it. Tests observe $10 and $5 views over the same retained rows, disabled/missing/invalid cap failure, and native 5→10 reopen behavior. This does not establish the deployed configuration. |
| No writable quota handle, bootstrap, cleanup or clock mutation | PASS | `QuotaLedger.readLifetimeBudget():101–126` does not invoke the writable constructor, `snapshot`, admission, cleanup or quota clock. It uses `readonly:true`, `fileMustExist:true`, a read transaction and `finally` close. Missing files/directories stay missing. Tests prohibit writable ledger/mutator/SQL exec paths and compare quota file bytes, rows, clock and data versions before/after repeated GETs. A 0400 quota fixture is readable. |
| Bounded storage/SQL failure behavior | PASS | Fixed server path `/auth/llm-usage.sqlite`; canonical parent and basename, regular owner-only single-link file, sidecar and disk-headroom checks. Read transaction checks application ID, schema version, page size, DELETE mode and bounded page count. Global count reads at most configured maxRows+1 (maxRows ≤100000); the aggregate follows only if within bounds. SQLite lock wait is capped at 100ms. Nonnegative safe-integer sums and their combined total are checked; remaining floors at zero. New tests cover lock contention, missing/dropped schema, incorrect identity/version, permissions, symlink, row/page bounds and arithmetic overflow. |
| Sanitized errors/response | PASS | Quota errors become `{subject, available:false, reason:'unavailable'}`, never fabricated zero spend or leaked path/provider diagnostics. Auth errors stay outside that fallback. Available responses contain the account ID and the four numeric budget fields, not email, report IDs, provider details or quota receipts. |
| No provider/report/scan-enrollment dependency | PASS for this request path | Plain `AuthModule` registers the controller, service and passive runtime without importing LLM/scanner/report composition. The new GET uses passive `AuthStore.userForToken():191–197`, not `sessionForToken`, `guardSession`, enrollment or consent. A real standalone AuthModule HTTP fixture succeeds without any scanner/report DB or provider; writable quota/auth request-path methods and outbound HTTPS/TLS are guarded by failing spies. Full application startup still composes its existing other modules. |
| Public nginx ingress | PASS, static only | `server/deploy/public-stand.nginx.conf:493–518` adds one exact GET route, rejects non-GET (including HEAD), query args and prohibited transfer/encoding/Expect headers; keeps bounded body/timeouts, access logging off and no-store on errors too. Existing auth/API prefix denials remain. Normal proxy request headers preserve the cookie. No cache is enabled for this location in the reviewed config. No live nginx syntax/wire test was performed. |

### Important interpretation limits, not additional closure gates

- `available:true` means **the budget was read**, not that generation is allowed. A positive remaining amount can coexist with a durable policy fault, missing consent, stale report or another generation refusal. This endpoint does not replace those existing gates.
- “Lifetime” means all **retained** ledger history. It cannot reconstruct receipts deleted before the retention-preserving implementation, nor certify actual provider invoices. The source already states this limitation near `quota-ledger.ts:271–277`.
- The new request path is passive; **AuthModule startup is not entirely read-only**. Existing `AuthStore` initialization opens the ordinary writable auth DB and prepares its existing WAL/schema. That startup behavior is not a quota bootstrap and was not introduced by the new GET. HTTP tests take their mutation baseline after fixture initialization.
- The passive reader checks supported DB identity/version, storage bounds and query results; it is not an exhaustive schema/forensic-integrity verifier. It assumes the server-owned version-1 quota ledger with its existing STRICT/CHECK-constrained rows. No unprivileged HTTP path to replace that ledger was found in this scope. Deliberately forged same-owner DB files or filesystem replacement races were not independently qualified.
- The 100ms bound is SQLite busy waiting, not an overall HTTP execution-time SLA. Work is bounded by the configured DB/page/row ceilings; the public proxy read timeout remains 15s.
- Direct disposable Nest HTTP and static nginx checks are distinct: direct API mutating verbs return 404; public nginx rejects non-GET with 405. No published-port reachability is claimed.

## Commands actually run

CWD for both test commands: `/Users/vsevolod/Documents/oldstartup/diplom/server/api`.

All tests used native Node 23.11.0, a clean literal environment and canonical disposable `/private/tmp` fixture roots. No private env file was loaded. The only HTTP server was the new test's ephemeral `127.0.0.1:0` Nest listener; its fetch guard allows only that disposable origin.

### New endpoint tests

```sh
env -i PATH=/Users/vsevolod/.nvm/versions/node/v23.11.0/bin:/usr/bin:/bin TMPDIR=/private/tmp TSX_DISABLE_CACHE=1 TSX_TSCONFIG_PATH=tsconfig.json /Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --import tsx --test --test-concurrency=1 src/auth/account-llm-usage.service.test.ts src/auth/account-llm-usage.controller.test.ts
```

**PASS: 8 tests, 0 failures, 0 skipped; duration 1016.022ms.**

Six service/passive-reader cases and two controller/registration/nginx cases. The real standalone AuthModule HTTP case passed in 218.133458ms; the lock-contention reader case passed in 124.302542ms.

### Relevant accounting/storage regressions

```sh
env -i PATH=/Users/vsevolod/.nvm/versions/node/v23.11.0/bin:/usr/bin:/bin TMPDIR=/private/tmp TSX_DISABLE_CACHE=1 TSX_TSCONFIG_PATH=tsconfig.json /Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --import tsx --test --test-concurrency=1 src/llm/tests/quota-ledger.test.ts src/llm/tests/quota-storage.test.ts src/llm/tests/lifetime-budget.test.ts src/llm/tests/moduleapi-core-lifetime.test.ts src/llm/tests/moduleapi-lifetime-upgrade.test.ts
```

**PASS: 24 tests, 0 failures, 0 skipped; duration 3078.230959ms.**

Counts: quota-ledger 5; quota-storage 5; lifetime-budget 7; ModuleAPI cross-provider lifetime 5; native 5→10 upgrade 2. The two process-race cases fork only native Node against their generated temporary SQLite fixtures; they perform no provider/network calls.

**Independent total: 32/32 PASS.** No full suite, build/typecheck, live nginx check or current-store qualification was run or claimed.

## Reviewed/tested byte checkpoint

`shasum -a 256` was run immediately before and after the selected tests. All eleven entries below were unchanged. Paths are relative to the repository root.

| Path | SHA-256 |
| --- | --- |
| `server/api/src/auth/account-llm-usage.controller.ts` | `5047c7ace1e621a3b80f9168a22f2d1922930dd87217e9acdb8da77e8ec8589a` |
| `server/api/src/auth/account-llm-usage.service.ts` | `9ab8cb876d69bd925d231ecd20257b8ac6906729313bdfdc522c1d4475894b30` |
| `server/api/src/auth/auth.module.ts` | `2d97e26c0058143783c7378f14492763ddcd7187c8232925d6aef3c5632f40a5` |
| `server/api/src/auth/auth.controller.ts` | `9b9652491f87cc26b07d1d7b928f895b9d987a247c419571d95e07d1164c5845` |
| `server/api/src/auth/auth.store.ts` | `99dda9f09e04e2fb1ba7687f10c05bf937146f438502e7a316d23887126749ba` |
| `server/api/src/llm/quota-runtime.ts` | `7912675d11dc99b990e20783e79b382fd299198e0d18ac299b2c59625c8a347f` |
| `server/api/src/llm/quota-ledger.ts` | `f1067ad33f2d1fd3ff9ce147155b0b067d98b1e209500b5fc5918bd2c1e7e221` |
| `server/api/src/llm/quota-policy.ts` | `a9c0a50b7e90d38c2bcda65500b26fd97f37139f01a0ee7e2177be97cb5c4c28` |
| `server/deploy/public-stand.nginx.conf` | `99938b3208dfd75b02d8375fc1911b4a37dedcd1389b21ae795d3b28d95a6508` |
| `server/api/src/auth/account-llm-usage.service.test.ts` | `901ae3fdf675e9255e16196802f1b1014b1fe5b52d63dd4473d4b23ec767aa06` |
| `server/api/src/auth/account-llm-usage.controller.test.ts` | `9e3c200be9c5f48b2fb65fc4a2ae9372a789404c991bb8f420c7fdc34e3cddfb` |

## Final disposition

**GO for these reviewed backend/nginx source bytes and isolated behavior. No required source correction from this review.** Existing deployment, preservation, current-policy activation and real public nginx acceptance remain the parent's separate operational responsibility; this review neither performs nor certifies them.
