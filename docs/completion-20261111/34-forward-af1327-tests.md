# 34 — AF1327: offline fixed-incident forward-route qualification

## Scope and preparation

Authorized writes: **only new `scripts/deploy-forward-af1327.test.mjs`**, this report34, and new evidence under `test-results/completion20261111-forward-af1327-tests/`. Agent2 owns the new production route, CLI and adapter seam. Existing source/tests, in particular all `deploy-forward-432*` files and `moduleapi-slot-transition-fixture.mjs`, are read-only here. No full suite, real Docker, network/provider call, live/current incident check or lifecycle command is authorized or executed by this test task.

Pre-edit source hashes and absence of the new test/report/route/CLI were captured in `baseline-source-hashes.json` at `2026-11-11T02:41:50.110854+00:00`. Agent2's later production additions/adapter change are separate concurrent work, not attributed to this test scope. Source hashes will also be captured immediately before/after any focused test execution.

The new test was prepared before the production adapter seam was available. `node --check scripts/deploy-forward-af1327.test.mjs` passed during preparation; this is **syntax only**, not a runtime/PASS claim. Runtime qualification waits for the complete new route+CLI+adapter interface, and must precede any parent-owned current-state/operational use.

## Test architecture — actual algorithm, no guard substitution

- Reuses a disposable copy of the existing test fixture. Only its return shape exposes the already-fake `transport`; original fixture bytes remain unchanged. Fake transport is injected into the production process wrapper, with an executor callback; Docker is never spawned.
- First performs a real synthetic preserving v6→v7 rollout through `runDeployment` and the actual adapter. Its completion/custody is the authority for the subsequent synthetic v7→v7 `api,web` attempt; no fabricated historical receipt is installed.
- The second real rollout resumes the unchanged worker and receives an injected `READINESS_EXEC_FAILED / EXIT_NONZERO / exit1 / stdout0 / stderr416` diagnostic. It holds the original operation lock before any API/web start and never mutates the gateway.
- Only the exported **incident constant block** in the fixture's temp copy of `deploy-forward-af1327.mjs` is rebound: synthetic nonce/source/adapter/backend, observed journal sequence and worker process identity. Production services/interrupted scope/failure classification remain the same. The full suffix containing all predicates/algorithms is asserted byte-identical; source files in the repository are never rewritten. This is fixture qualification, **not authorization to substitute constants for a real incident**.
- Continuation invokes the actual copied adapter's `exactForwardAf1327`, under a real temp-owned inherited OS supervisor/flock. SQLite constructors, four-store fingerprints and export programs run against disposable fixture paths. Source compilation/HTTP/engine are explicit offline fakes; no build/provider/live availability claim follows.

## Required semantic coverage

1. Exact public AF1327 nonce, source/backend, services, failure diagnostic, pending sequence and full worker process epoch; distinct from historical432 even when the worker container ID is unchanged.
2. Exact fixed CLI; default/help/parser failures inert; explicit fresh review+ack required; injected-factory diagnostics sanitized without opening real state.
3. Original pending readonly journal remains unresolved. Wrong tail, fabricated settlement, sequence gaps, gateway recreation and mutation prefixes refuse.
4. Positive actual continuation: successful worker readiness → fresh equality → before-API equality → candidate API → after-API equality and durable preservation → web last → health/publication → exact owned-lock inode archive. Live four-store bytes/JWT, non-target peers, original journal/failure/all audit bytes, earlier rollout completion and retained image custody remain intact. No replay/rebuild/gateway replacement/worker restart/migration.
5. Before adoption: wrong review token/nonce/ack, extra API-submission prefix, wrong original failure/stdout-stderr class, worker epoch, source/adapter identity, captured source bytes, JWT binding and a pending mutation all HOLD without new lifecycle or child/completion evidence.
6. Fresh live quota drift: actual fresh export, `STORE_MISMATCH`, no API/web/publication, held lock and unchanged original failure/journal.
7. Worker still fails readiness: no fresh export/helper, API/web or false ready receipt; retained lock and exact finite failure diagnostic.
8. After-API store drift: test proves it reaches and changes that live fixture state; `STORE_MISMATCH`, no web/preservation/publication, no stale database compensation.

## Execution status

Preparation only at this section's creation. No runtime result is claimed here. Focused command, exact TAP aggregate/exit, source hashes and any remaining failure will be appended after the complete interface is exercised. Parent alone owns current-state applicability, deployment and real incident continuation.

## Completed focused execution — 29/29 PASS

The complete agent2 interface appeared after independent preparation. The actual focused command was:

```sh
node --test --test-concurrency=1 --test-reporter=tap scripts/deploy-forward-af1327.test.mjs
```

Executed through `python3 test-results/completion20261111-forward-af1327-tests/run-targeted.py 2`, with child bound600s / outer tool bound620s. This runner can execute only the new test file, never a live/current-state CLI or full suite. There were **two** focused runtime executions in this task, both retained:

| Run | Tests | PASS | FAIL | Cancelled/skipped/todo | Exit | Timeout | Elapsed | Source stable during run |
|---|---:|---:|---:|---|---:|---|---:|---|
|1 |28 |18 |10 |0/0/0 |1 |false |208.685s |No — agent2 changed new route |
|2, final |**29** |**29** |**0** |**0/0/0** |**0** |**false** |**207.636s** |**Yes, all13 recorded source/test files** |

Run2 started `2026-11-11T02:52:18.229505+00:00`. Raw TAP has **no failure/unhandled/asynchronous-after-test markers**. Its `suites:0` is node:test's suite count, not a missing test execution: all8 top-level tests and21 nested subtests passed. Nothing was skipped/deleted; one additional occupied-supervisor guard was added after run1.

### Every initial failure diagnosed; no production fix in this scope

Run1 is **not** frozen-source acceptance. During its execution the new production route changed from SHA256 `2966692c350749745d75311db50766199d2b0382f56e4c75cc0b938c5fef5acc` to `d4830ec6d739d51c388eaff38d9d1142502369206ec46b2bccbe9885c578eca2`; both source receipts are retained. Three actual-algorithm lifecycle scenarios already passed (continuation, fresh quota drift, after-API drift), but the whole run correctly exited1.

The exact10 failing TAP entries were:

1. `forbidden API submission prefix`
2. `failure diagnostic is exact, not the historical timeout or a different stderr bound`
3. `worker process epoch`
4. `wrong original source`
5. `wrong original adapter`
6. `current captured source bytes`
7. `JWT binding`
8. `actual journal pending tail changed to mutation`
9. Parent `actual AF1327 admission refuses wrong token/nonce/prefix/epoch/source/JWT and pending mutation before adoption`
10. `actual AF1327 still-failing worker readiness cannot export fresh stores, start API or publish`

Failures1–8 were a **test orchestration error**, not failure of the respective guard: the test held its synthetic OS supervisor lease while asking `apply:false` to observe a **free** supervisor. `inspectDeploySupervisor` correctly returned `DEPLOY_SUPERVISOR_REQUIRED` before the intended checks; the parent entry9 aggregated those8 failures. The harness now explicitly tests occupied-supervisor refusal, then releases **only the temp OS supervisor fd** before observational checks. The independent original operation lock remains owned/held; every original prefix/epoch/source/JWT/journal-specific error assertion is retained and now actually reached.

Failure10 was another **test module-graph identity error**: failure injection used the host module's real `runIsolatedDocker`, while continuation ran a temp-copied adapter with its own nominal exception/diagnostic WeakMap. The error was correctly held but the copied graph could not expose the other graph's `cause` metadata. Injection now uses the real process-wrapper export **from the same temp module graph as the actual copied adapter**, still with a fake executor callback. Exact `READINESS_EXEC_FAILED / EXIT_NONZERO / exit1 / signal:null / stdout0 / stderr416` assertions are retained; no production exception, diagnostic or predicate was changed.

### Final exact case inventory

**8 top-level tests:**

- `AF1327 selector is distinct from historical432 and pins the current non-timeout incident`
- `AF1327 journal admits only its unresolved read-only tail, not gateway recreate or pending mutation`
- `AF1327 CLI is inert by default, exact, acknowledgement-bound and diagnostic-sanitized`
- `actual AF1327 continuation: worker-ready → fresh equality → API → after equality → webLAST → publication and owned-lock archive`
- `actual AF1327 admission refuses wrong token/nonce/prefix/epoch/source/JWT and pending mutation before adoption`
- `actual AF1327 fresh quota drift retains HOLD and original failure before candidate API/web`
- `actual AF1327 still-failing worker readiness cannot export fresh stores, start API or publish`
- `actual AF1327 after-API store drift prevents web/publication and never compensates with stale databases`

**9 journal subtests:** `pending recreate`; `pending resume`; `pending helper mutation`; `fabricated successful settlement`; `failed settlement`; `historical gateway-recreate prefix`; `sequence gap`; `missing final newline`; `empty journal`.

**12 actual-admission subtests:** `wrong review token`; `wrong nonce`; `missing acknowledgement`; `observational check refuses an occupied supervisor`; `forbidden API submission prefix`; `failure diagnostic is exact, not the historical timeout or a different stderr bound`; `worker process epoch`; `wrong original source`; `wrong original adapter`; `current captured source bytes`; `JWT binding`; `actual journal pending tail changed to mutation`.

The positive test observes the actual worker-ready result before any fresh helper create. At candidate API/web dispatch the fake engine asserts the original lock is still held, completion absent and pins not published; fresh/before-API evidence must already exist, and after-API snapshot plus preservation must be durable **before web**. Success validates two target-only old/candidate custody rows, candidate pins, unchanged gateway/non-target peers, four live store files/JWT, all original audit file hashes, the prior genuine rollout completion and exact operation-lock inode archival. Negative store tests assert actual `STORE_MISMATCH` and stage-specific persisted snapshots, rather than accepting an unrelated rejection.

### Source-bound final result and evidence

Run2 before/after SHA256 receipts match exactly. Key bindings:

| Source/test | SHA256 |
|---|---|
|New `deploy-forward-af1327.mjs` |`d4830ec6d739d51c388eaff38d9d1142502369206ec46b2bccbe9885c578eca2` |
|New `deploy-forward-af1327-cli.mjs` |`64f73b2ac633fd003df1d354d07af570cd93361948224c23dd3a073433b9effb` |
|Agent2 `deploy-adapter.mjs` |`e2785c6a22296c88872515df9bf5d3794918232f912385ab09c0b355cde55360` |
|New `deploy-forward-af1327.test.mjs` |`596d8c12ce5434d6a9b50b1f777fa6fe22be47dbd7c0ab5bada068414d330351` |
|Unmodified `deploy-forward-432.mjs` |`645c6c921ce218775ae2efa828a93b49fa8a7c229b5e7012aca8d84e85142ad7` |
|Unmodified `deploy-forward-432-cli.mjs` |`bbad8c5c0fdc1a5ab09cac558d6d33b04887c36ec0688a8b3129bb8c6c6e00e0` |
|Unmodified `deploy-forward-432.test.mjs` |`61d04fdfd831c103c9df04b00d3b1ff3a879b010007b4c73f87bbfc5c30b1c71` |
|Unmodified `moduleapi-slot-transition-fixture.mjs` |`07ab09df647ead18f910a82837bd5e3c0cf53b970e4c10bc8a8cd94c283bbba5` |

Original432 route/CLI/tests, original fixture, core, stores and process wrapper also match the **pre-edit** baseline hashes. The adapter/new route/CLI are separately agent2-owned; their additions/change are explicitly not claimed as edits by this test task. Original432 tests were not modified or rerun here; no full-suite regression claim is inferred from unchanged hashes.

Evidence namespace: `test-results/completion20261111-forward-af1327-tests/`:

- `baseline-source-hashes.json` — pre-edit public source receipts and new-test/report absence.
- `run-{1,2}.tap` — complete raw TAP, including all initial failure stacks and final exact case titles.
- `run-{1,2}-receipt.json` — exact argv, child exit/bounds/timing, TAP aggregate and failure/unhandled markers.
- `run-{1,2}-source-{before,after}.json` — per-file source/test SHA256 and byte counts.
- `final-receipt.json` — final source/test/report/evidence integrity, unchanged old-scope files and retained run1 failure inventory.

**Final:29/29 PASS, exit0, no unhandled, stable tested source bytes; remaining failures in this focused file:0.** This qualifies the offline algorithm at those hashes only. It does not diagnose actual stderr contents, prove current worker readiness/store equality, authorize a live `check`/`continue`, or establish incident recovery/publication. Parent/reviewer must independently bind current state to the fixed authority and fresh token. No real Docker/network/provider/current lifecycle, old432/source edit, full suite, Git or Flownix operation was performed by this task.

## Confirmed CVE bundle error: independent actual-program signed-temp regression

### Parent signal and what remains unknown

Parent supplied an actual safely captured signal from unchanged1955-byte readiness on **Node24.11.1**: `Error: Vulnerability DB bundle preflight failed`, exit1, stdout0/stderr416 bytes; worker/evidence unchanged. This establishes entry into **CVE bundle preflight**, not a loader error. **It does not identify the inner preflight stage or establish expiry.** Production `preflightVulnDbBundle` deliberately converts trust/bundle filesystem, canonical descriptor, signature, metadata, hash and temporal failures into this same safe message.

No private/.local/release state, real DB, actual env or actual metadata was opened for this test task. Actual release `UpdatedAt/DownloadedAt/NextUpdate` were not supplied, so no comparison claiming that the actual release is expired is possible here. Current run receipt UTC is `2026-11-11T06:51:39...+00:00`; its approximate14-day cutoff is **2026-10-28 at the same evaluation time**, but the actual per-call millisecond clock and authenticated release timestamps must be bound by parent/agent2.

The pre-existing verifier tests use an intentional fixed test clock `2026-10-03T12:00:00.000Z`; that is **not an observed deployed release date** and does not become a test defect when wall time advances. Their temporal cases correctly test current versus legacy policy, nanosecond boundaries and the second post-hash clock.

### Policy remains fail-closed — no source fix or TTL relaxation

Current policy is `cve-db-updated-at-14d-v2`, not legacy48h/download24h/NextUpdate expiry:

- `UpdatedAt` age **greater than14 days** refuses; exactly14 days is inclusive. Nanosecond metadata is not rounded into acceptance.
- Overdue `NextUpdate` alone gives `DB_PUBLICATION_OVERDUE`; data may remain stale-but-usable inside14 days. Existing ordering/skew/maximum publication interval constraints still apply.
- New `DownloadedAt` does not rejuvenate old `UpdatedAt`; coherent signed15-day-old metadata still fails.
- Freshness is checked before hashing and again after the actual artifact/DB byte hashes. An initially valid14-day boundary crossed during hashing refuses.

No policy, verifier, adapter, diagnostic source, original test or fixture was edited. If agent2 establishes authentic-but-expired actual data, that is consistent with a **trusted-refresh operational need**, not permission to backdate clocks, re-download/relabel old bytes, increase TTL or bypass preflight. Other substages still need their own specific evidence.

### New disjoint file executes the real program, not fake-ready output

Only new `scripts/deploy-ready-bundle-af1327.test.mjs` was added, plus this report append and new evidence namespace. Its pre-edit absence and public source/test hashes were saved before creation.

The test verifies that the original1955-byte program (SHA256 `3be677d4545105bec4eb695df7510868690a061db439fe50775d2099deccffd5`) equals current production operations+CVE assembly. Worker expression and pure CVE assembler are extracted from actual adapter AST; no handwritten verifier/TTL predicate is substituted. The **unchanged complete program** then executes in a bounded child with real `--import tsx`, real app imports, real trust-reader/SPKI checks, Ed25519 verification, canonical signed metadata, real temp file descriptors/byte hashes, and actual `preflightVulnDbBundle`/`CURRENT_DB_POLICY`.

External evidence only is controlled: test-owned virtual `/opt/release` and readonly-cache bind projection, synthetic cgroup/tmpfs facts and in-memory endpoint outcomes. Unexpected runtime DB paths, private env/local paths, real fetch/socket connects, shell/Docker subprocesses are refused. No production module or function is mocked to return `ready:true`; the real assembly decides. Fixture `trivy.db`/bundle are explicitly synthetic non-SQLite/non-Trivy bytes used only for envelope/hash qualification; no actual DB is opened. The existing LOCAL trust-selection seam selects a newly generated temp public key, with its real pinned SPKI digest; no deployed trust/key is read or replaced.

Fresh/15-day expiry cases use the **real current wall clock**. Boundary/post-hash cases use a test-only observed `Date.now` clock; the production program is unchanged and does not pass `options.now`. Tests require the real verifier's two clock reads and stage-specific file opens. Signed fixture bytes are hash-checked unchanged around every execution. Signature-invalid fresh data reproduces the same generic failure, proving why the actual message alone cannot select expiry.

### Actual focused results and exact commands

**Local executable: Node23.11.0**, not parent worker Node24.11.1. These results establish actual assembly/verifier execution on the local runtime only; **Node24/image/live qualification is not claimed**.

| Focused run | Cases | Result | Exit | Elapsed | Bound / timeout | Unhandled |
|---|---:|---|---:|---:|---|---:|
|Existing `vuln-db-bundle.test.ts` |10 |**10 PASS /0FAIL/0skip/0cancelled/0todo** |0 |0.925s |180s /false |0 |
|New actual-program `deploy-ready-bundle-af1327.test.mjs` |11 |**11 PASS /0FAIL/0skip/0cancelled/0todo** |0 |9.453s |180s /false |0 |

Each file was run **once**, in separate bounded Node processes, in parallel. All14 explicit public source/test hashes were stable before/after both runs. No2088/full suite or deployment test suite was rerun.

Existing verifier command, cwd `diplom/server/api`:

```sh
node --import tsx --test --test-concurrency=1 --test-reporter=tap src/worker/vuln-db-bundle.test.ts
```

New actual-assembly command, cwd `diplom`:

```sh
node --test --test-concurrency=1 --test-reporter=tap scripts/deploy-ready-bundle-af1327.test.mjs
```

Child execution uses `node --import <temp-preload.mjs> --import tsx --input-type=module -e <unchanged1955-byte-program>`, cwd `server/api`, a minimal synthetic env and15s child bound. A successful test for expired/tampered data **requires the actual readiness child to exit1 with no ready stdout**; PASS never means expired data was accepted.

Exact11 new case titles:

1. `failed1955-byte program matches current production operations+CVE assembly, without a copied verifier`
2. `actual assembly executes real imports/tsx and accepts a coherent signed fresh bundle at the real current clock`
3. `actual assembly accepts stale-but-usable data with overdue NextUpdate inside14days`
4. `same signed bytes pass at exactly14days but fail one millisecond later; no metadata/signature rewrite`
5. `signed coherent14days+1ns metadata is rejected, not rounded down into acceptable data`
6. `a recently downloaded but15day-old signed release fails at the real current clock; download does not rejuvenate data`
7. `actual assembly rechecks freshness after hashing and refuses a14day boundary crossed during verification`
8. `fresh metadata with an invalid signature yields the same generic bundle failure; actual message alone does not prove expiry`
9. `fresh signed descriptor cannot bless mismatching artifact bytes`
10. `fresh verified bundle still refuses a different cache inode rather than accepting matching content`
11. `chain-not-ready remains explicitly retryable and does not claim an expired bundle is ready or inspect it`

### Source receipts, remaining ask and operational boundary

New test SHA256: `80702793f2e995d348b2a17a1554bc0803a205070c457063ee9e3e0f4edc6ed4`. Unchanged verifier SHA256: `fc5501614adf7f421b1e06e7e25a61976141ffb1466917c7e1ee41fa36338f67`; unchanged current-policy SHA256: `685829a0c33509dbf115bd8cd60489ee72358f8181c44649448baa6408088207`.

Evidence: `test-results/completion20261111-ready-bundle-af1327/` contains `baseline-source-hashes.json`, full `existing-1.tap`/`assembly-1.tap`, exact-command/exit/aggregate `*-receipt.json`, per-run source-before/source-after hashes, pre-append `34-report.before.md` and `final-receipt.json` with final source/evidence/append-only verification.

**Next parent/agent2 input:** sanitized authenticated release `UpdatedAt`, `DownloadedAt`, `NextUpdate`, policy and evaluation UTC, plus the already-established expected release identity/hash binding. No keys/JWT/env/DB/private dump is needed. If those prove expiry, retain the expected fatal refusal; separately review a trusted refresh rather than changing acceptance. If timestamps are valid, the generic message still requires another specific signed-envelope/hash/filesystem substage analysis. Neither these21 focused passing tests nor the earlier29 fake-engine tests establish actual current readiness, refreshed release availability, fresh four-store preservation, recovery/publication or deployment permission. Production and existing tests remain unchanged; no actual Docker/network/provider/private-state/DB read, lifecycle, full suite, Git or Flownix action was performed here.
