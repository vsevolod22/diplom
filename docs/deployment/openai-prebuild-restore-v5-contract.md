# Exact OpenAI prebuild HOLD: restore-v5-first

Status: failed-fenced continuation implementation for independent offline qualification. The separately authorized original `restore-v5-first` ran once and stopped during its first export when the backup helper's 300-second keeper expired. No app starts occurred. **The new continuation has NOT been checked or executed against actual infrastructure.** Separate source review, qualification and lifecycle GO are required.

## Scope and authority

Entry point: `scripts/public-openai-prebuild-restore.mjs`.

Only incident `deploy-1c3b79655c0b1720d93f7d69acfeb65a` is accepted. This is **new current authority**, not recovery of missing historical peer IDs/checkpoint. The receipt explicitly records `historicalPeerAuthority: false` and authority kind `new-current-v5-control-and-fenced-stores-v1`.

The previously reported source hash `441a3115920a375c16804ba3b380954c9233e83b7b13b526ed25d130d970b2d7` is explanatory incident provenance, NOT a fabricated source manifest or authorization of current peer IDs. The review token binds the newly captured current source and state instead.

Required before intent:

- Exact original lock prefix: `mutation.json`, `helper-fenced-submission.json`, `helper-fenced.json`, `llm-candidate/`. No build checkpoint/pins, extra stage, previous recovery attempt or other lock.
- Exact incident audit prefix: `history-schema-preflight.json`, `fenced/{core,llm}`. History schema4, no migration.
- Published canonical v5 + configured v5 OpenRouter identity and key-volume receipt, current immutable image pins, protected public profile2/CVE binding.
- Prepared v6 descriptor and retained candidate overlay agree; their bytes are preserved but **not activated**.
- Exact current validated seven service containers, six networks, expected volumes and membership. Web/API/worker and both init containers cleanly exited; both gateways running. No unowned/foreign/helper collision.
- Docker socket matches the retained mutation; newly selected daemon ID is part of the review. Context and immutable image execution metadata must remain available and unchanged. No tag fallback for missing images.
- `openai-secrets` validated by metadata only, with **zero consumers** throughout. No mount, read or reprovision.
- Original snapshot manifests/bytes and four-store logical integrity/schema verified using disposable private host copies. No original snapshot or live DB is opened by SQLite.
- Source closure plus new entry file, public-state files, private JWT byte equality, CVE host-bind metadata, snapshot identities, controls/epochs, networks/volumes and receipts remain fenced. No key or JWT value/hash enters summary, review token or evidence; JWT identity metadata is allowed.

The current census is authorized only as NEW current authority, never described as historical evidence. Approval of the exact review token is therefore a substantive recovery-authority decision.

## CLI contract — commands are not execution authorization

From `diplom`, after independent source review, a separately authorized read-only check is:

```sh
node scripts/public-openai-prebuild-restore.mjs check-restore-v5 --audit deploy-1c3b79655c0b1720d93f7d69acfeb65a
```

It returns only a nonsecret summary/review/source token. It performs metadata queries and a Compose render with synthetic JWT, validates stored snapshot copies, and creates no Docker helper, recovery intent or application lifecycle operation. It never reads the OpenAI credential file. Temporary host snapshot copies are removed afterward.

After review of that exact result AND separate lifecycle GO:

```text
node scripts/public-openai-prebuild-restore.mjs restore-v5-first --audit deploy-1c3b79655c0b1720d93f7d69acfeb65a --review <exact-reviewed-64hex-token> --ack-new-current-authority --ack-restore-v5-only
```

`<exact-reviewed-64hex-token>` is documentation notation, not a shell command to run literally. The operator must supply the actual approved token. The command repeats preparation and refuses if the token no longer matches. There is no `--force`, generic retry, resume, unlock or arbitrary audit argument.

## Execution order

1. Revalidate all authority; exclusively create `incident/restore-v5-first/authority.json`. Any subsequent failure retains evidence/HOLD. Another invocation refuses the added attempt directory.
2. Run the existing bounded **network-none, readonly, volume-nocopy** backup helper with the original pinned API image. No credential mount; only the two existing data volumes. Capture all four logical stores in `restore-v5-first/fenced` and require equality to original `fenced`.
3. Start current validated worker **by its ID**, without recreation/environment mutation. Probe readiness without provider requests.
4. Capture `before-api`; require all four stores equal original baseline.
5. Start current validated API **by its ID**; require Docker healthy and existing readiness probe. Its existing OpenRouter environment/credential mount remains unchanged; no OpenAI bootstrap is invoked.
6. Capture `after-api`; require all four stores equal original baseline.
7. Start current validated web **by its ID**, last. Check only `127.0.0.1:8081`: root200 and auth/readiness401. No authentication token or provider call.
8. Revalidate identities and controls, seven services/six networks, unchanged public config/JWT and data, zero OpenAI secret consumers.
9. Seal all evidence. Create an exclusive terminal guard at the existing ordinary-lifecycle-recognized `.recover-build-and-redeploy.lock`, with a distinct command that cannot authorize a frozen recovery.
10. Archive the whole incident and original operation lock, verify unchanged identities/bytes, run actual unchanged `validateCurrentAuditHistory` and `assertReconciliationHistory`, then move the terminal guard **last**. No Docker operation follows release.

Only newly created backup helper containers may be stopped/removed, by exact recorded ID after full validation. Application containers are only started; no application stop/remove/recreate/build/pull/tag, migration, initializer, DB reset, secret provisioning, CVE refresh, scheduler change or 8080 action is included.

## Evidence and terminal compatibility

During an attempt:

```text
.local-public-images/llm-deployments/deploy-1c3b79655c0b1720d93f7d69acfeb65a/
  fenced/                         # original, unchanged
  history-schema-preflight.json   # original, unchanged
  restore-v5-first/
    authority.json
    fenced/{core,llm}/
    before-api/{core,llm}/
    after-api/{core,llm}/
    helper-*-submission.json
    helper-*.json
    verified-*.json
    start-*-submission.json
    started-*.json
    ready-*.json
    terminal-prepared.json
```

On successful compensation only:

```text
.local-public-images/exact-recovery-compensations/openai-prebuild-1c3b79655c0b1720d93f7d69acfeb65a/
  incident/                       # whole original audit plus new attempt evidence
  operation.lock/                 # whole original lock/candidate/journals
  terminal-operation.lock/        # preserved terminal guard
  restored-v5.json                # outcome compensated-to-v5
```

No deployment `complete.json` is fabricated. The incomplete incident leaves the active deployment catalog only after service/data verification. Published v5/config/pins remain byte-identical. Any partial archive leaves the original or terminal guard; there is no automatic archive continuation. A completed compensation is not v6 READY and not successful AI generation. Reconnecting OpenAI requires a later separately reviewed v6 rollout; this route only restores v5 safely.

## Exact failed-fenced continuation (not a general retry)

The original restore intent is now real persisted authority. This route accepts only:

- saved review `22bd9a64ba7da5110f93cfa9fbf9315aa90c1a7a4d96967f0173447c44d7b3b5`;
- saved source `cfed7643ee2897fef688c99976b0912b0fbb6756b1dffa1d40029d63488bf6b2`;
- helper `5fd24089ebf4a56a8e653ea3afd0720d9c12488a9ab29a94692fffdb56bead86`, exact receipt/name/image/program, exited73, restartCount0, original start/finish timestamps;
- original attempt containing ONLY `authority.json`, `helper-fenced-submission.json`, `helper-fenced.json`, `fenced/core/{private-manifest.json,auth.sqlite,.ledger.sqlite.exporting}`;
- exact 57671680-byte partial prefix of the original 60272640-byte ledger; matching auth copy and core receipt. This is evidence of the failed export, **not** a replacement baseline or a completed four-store proof.

The saved authority must hash to the fixed review. Every reconstructed authority field except the newly qualified executable source must match it: IDs/images/controls/epochs, daemon, selection, profile, pins, CVE identities, network/volume metadata, original baseline and its evidence, retained records, JWT identity. Only ordering of peers/networks/volumes is normalized. No current census replaces any saved authority field.

New commands, NOT authorization to execute:

```sh
node scripts/public-openai-prebuild-restore.mjs check-restore-v5-fenced --audit deploy-1c3b79655c0b1720d93f7d69acfeb65a
```

```text
node scripts/public-openai-prebuild-restore.mjs continue-restore-v5-fenced --audit deploy-1c3b79655c0b1720d93f7d69acfeb65a --review 22bd9a64ba7da5110f93cfa9fbf9315aa90c1a7a4d96967f0173447c44d7b3b5 --source <independently-approved-new-source-digest> --ack-saved-authority --ack-restore-v5-only
```

The review token is NOT replaced. The separate `--source` pins the qualified correction. Read-only summary additionally reports the failed-evidence seal and saved source. Wrong source or saved token refuses before intent. Ordinary restore still refuses the existing attempt.

The new intent, snapshots and receipts go into the sibling `incident/restore-v5-fenced-continuation/`. The original failed attempt, partial and original baseline remain untouched and sealed. A fresh uniquely named readonly/network-none helper captures all four stores from scratch; the expired helper is never restarted and its lost tmpfs is never treated as resumable. The full original sequence and three equality gates remain mandatory. Any continuation attempt/unknown prefix refuses another invocation.

The expired helper is independently validated before it is partitioned out of legacy app-only admission. Unprojected censuses and volume-user checks account for its exact ID throughout; it must never appear as a running user. It is revalidated on every full verify. Only after all snapshots compare and API/web readiness succeeds is this exact exited helper removed (no stop/start), with submission and completion receipts. An uncertain removal is HOLD, not permission to repeat. Its original receipts/failed partial and the new retirement proof are archived intact with the incident.

### Bounded batching without weaker guards

Each full verify batches same-kind inspections (containers including helpers, immutable images, volumes, networks). Every response must contain exactly the requested unique identities: absent/duplicate/extra/wrong IDs refuse. All original per-object validators, execution `Path/Args`, epochs, namespace lists, foreign consumers, source/state/JWT and pre/post dispatch fences remain.

Independent readonly jobs run with a fixed bound (16 jobs, at most 19 concurrent Docker requests including the namespace union queries). All jobs settle before success **or failure** returns; a failed read cannot leave checks racing subsequent lifecycle. No writes run in this collector. Both the transfer guard and the read guard still perform fresh full verification; there is no cached metadata or skipped chunk guard.

The helper's original 300-second keeper, 120-second backup preparation limit and individual RPC/readiness limits are unchanged. The **route-wide engine deadline is now 30 minutes** (`OPENAI_RESTORE_ROUTE_TIMEOUT_MS = 1800000`), not 15. Sol's newer exact-incident ledger +500ms RPC +actual-host-I/O run stayed below every helper keeper (267/268/270 seconds) but reached the old total deadline during archive; that run is RED, not a successful recovery.

The bound is an aggregate budget, not an extension of a stuck helper: three backup/export windows can consume up to 3×(120+300)=1260 seconds; worker/API readiness add up to240 seconds and three HTTP checks15 seconds. The remaining285 seconds cover metadata admission, host byte verification, helper retirement and terminal archival. The outer operator tool timeout must be **2100000ms (35 minutes)** to allow the route's own bounded deadline/diagnostic and initial host preparation to finish rather than externally killing it first. Expiry still means HOLD, never retry/unlock. Independent exact-size/full-route qualification remains required before lifecycle GO.

### Finite failure diagnostics

A safe append writes `failure.json` only inside the newly claimed attempt, and only if its existing fences still pass. The returned error also carries an owned WeakMap diagnostic, printed by CLI as bounded JSON: finite phase/reason, existing sanitized backup counters/stage and Docker exit/signal/output-length diagnostics. No raw error, command, stderr/stdout, credentials, JWT or environment values are serialized. If a failed fence prevents writing, it stays failed; logging does not repair or bypass it. Diagnostics never authorize continuation.

### Reproducible synthetic continuation construction (offline only)

NEW test-support module: `scripts/public-openai-restore-fixture.mjs`. It is NOT imported by production, adds no CLI flag/override and has no CLI or real-engine fallback. It requires OS-temp fixture root/home plus explicit fake `run`, fake `request` and fixture `Database`. The normal production source capture does not use this module.

Use the existing independent `restoreV5Fixture`/fake daemon:

1. Build a synthetic v5 prebuild-HOLD fixture (optionally exact ledgerBytes60272640). Ensure Docker-shaped `State.Error=''` and a zero `FinishedAt` timestamp for running peers before the first check.
2. Run the real original `check-restore-v5` with injected fake options; retain its `review` and `source` as **expectedReview/expectedSource**. Do not recompute expectedReview after mutating evidence.
3. Run the original restore in the fake engine. On a core ledger chunk request at offset57671680 (or1048576 for a smaller fast fixture), simulate expiry by making only that helper exited73, PID0, Runningfalse and setting FinishedAt; reject that fake exec. Assert no app start and retain the actual authority/submission/helper receipts and partial generated by the production path.
4. The original real failed attempt predates failure diagnostics. If this newer synthetic producer writes `failure.json`, remove ONLY that newly created disposable-fixture file to model the exact historical prefix. Never remove/backfill real evidence. Preserve authority bytes and all other files.
5. Pass the original check result and the expired fake helper to the deterministic constructor/loader:

```js
import { loadOpenAiRestoreContinuationFixture }
  from './public-openai-restore-fixture.mjs';

const fixture = await loadOpenAiRestoreContinuationFixture({
  options: fakeOptions,             // root/home under OS tmpdir; fake run/request/DB
  expectedReview: originalCheck.review,
  expectedSource: originalCheck.source,
  helper: expiredFakeHelper,
});
const checked = await fixture.check();
const context = await fixture.prepare();
await assert.rejects(context.restore(checked.review, '0'.repeat(64)));
const result = await fixture.continue(checked.source);
```

`constructOpenAiRestoreFixtureBinding` first hashes the actually saved synthetic authority and requires equality to the previously retained expectedReview, checks expectedSource, binds helper receipt/image/timestamps and observed partial/ledger sizes. The loader substitutes **only `OPENAI_FAILED_FENCED`'s constant initializer in an in-memory copy**, plus AST-scoped import URL resolution. Embedded helper program strings are not rewritten. No verifier, hash check, prefix, source/peer/store guard or lifecycle operation is replaced. It returns only entry methods forced to the supplied fake options, not a module with default Docker/fetch options. Production constants on disk remain the exact real incident constants.

Negative tests mutate the same fixture after construction/check: saved authority/token, exact prefix, helper identity/epoch/control/mountpoint, baseline/partial, batch rows, source, store contents and archive boundary. They must refuse through the same production guards. For original partial preservation, capture its bytes/inode before continuation and compare under the terminal archive. Assert saved review unchanged, no old-helper start, worker→API→web, all four stores equal, no fabricated complete marker, and one exact helper retirement only after readiness.

This method tests the production algorithm with a synthetic incident binding; it does NOT qualify actual admission against real protected files or authorize an actual check.

## Exact ready-worker continuation — code only, separate review/GO required

The attempted failed-fenced continuation reached `verified-fenced.json` (all four
stores equal original), started the retained worker and stopped at `ready-worker`.
Its stderr was discarded: the original 252-byte error is **not recoverable**.
The identical read-only probe subsequently passed without a restart. Startup race
is therefore an inference, not a reconstructed original error. The concrete code
defect was the first worker exec rejection escaping the nominal readiness loop.

This new route admits ONLY:

- original saved authority/review `22bd9a64ba7da5110f93cfa9fbf9315aa90c1a7a4d96967f0173447c44d7b3b5`
  and source `cfed7643ee2897fef688c99976b0912b0fbb6756b1dffa1d40029d63488bf6b2`;
- failed continuation source `64981cf5c5c1f7e68765b6839aa050671f879f25a7a9f91a65832678b7c01096`;
- exact eight-entry `restore-v5-fenced-continuation/` prefix: `authority.json`,
  `failure.json`, `fenced/`, `helper-fenced-submission.json`, `helper-fenced.json`,
  `start-worker-submission.json`, `started-worker.json`, `verified-fenced.json`;
- exact failure `{version:1,phase:'ready-worker',reason:'RESTORE_REFUSED',backup:null,
  docker:{cause:'EXIT_NONZERO',exitCode:1,signal:null,stdoutBytes:0,stderrBytes:252}}`;
- worker `b3b64f19ff495e125ba67a42428b1d727c4803955c2136114f396f443ac79665`,
  started `2026-11-01T21:47:16.39942559Z`, still running with **every epoch field equal
  to persisted `started-worker.json`**, restartCount0; ID/image/control equal saved
  pre-start authority. No missing/uncertain receipt is reconstructed;
- original immutable images, daemon/socket, publishedv5/config/pins/CVE, private JWT,
  volume ownership/consumers and other peer controls/epochs unchanged. Only the
  saved worker start and its validated current network membership may differ.

The failed continuation authority must exactly equal the parent authority with
only its already-recorded qualified source changed; its expired-helper record
must equal the actual independently validated old helper. Its fresh completed
fenced snapshot is opened ONLY through disposable host copies, checked against
its manifests, and compared logically to the ORIGINAL baseline. The boolean
`equalOriginal` receipt is not trusted alone. Both failed attempts and every
snapshot remain byte/identity sealed throughout all subsequent lifecycle gates.

New commands (NOT permission to run):

```sh
node scripts/public-openai-prebuild-restore.mjs check-restore-v5-ready-worker --audit deploy-1c3b79655c0b1720d93f7d69acfeb65a
```

```text
node scripts/public-openai-prebuild-restore.mjs continue-restore-v5-ready-worker --audit deploy-1c3b79655c0b1720d93f7d69acfeb65a --review 22bd9a64ba7da5110f93cfa9fbf9315aa90c1a7a4d96967f0173447c44d7b3b5 --source <independently-approved-new-source-digest> --ack-saved-authority --ack-restore-v5-only
```

Summary adds `readyWorkerEvidence`, `failedContinuationSource`,
`workerEpochBound:true`, `repeatFenced:false`, `restartWorker:false`. The original
review is NOT replaced. A new sibling `restore-v5-ready-worker-continuation/`
records its source/evidence bindings append-only. Replay/unknown prefix refuses.

Sequence: verify saved authority/epoch → new intent → worker readiness **without
start-worker or fenced repeat** → fresh before-api four-store snapshot = ORIGINAL
→ retained API start/readiness → fresh after-api snapshot = ORIGINAL → retained
web LAST/HTTP → existing exact helper retirement and compensation archive.
No baseline replacement, reset, migration, build, v6 activation or secret mount.
All historical/frozen modules and existing evidence remain unchanged. The new
route cannot restart the worker even if its internal `start` helper is miscalled.
The existing 30-minute route and 300-second individual helper keeper remain;
future outer operator tool timeout remains2100000ms, only after lifecycle GO.

### Readiness: explicit transient result, no broad catch/retry

`openAiRestoreReadyProgram(name)` changes ONLY the exact combined config/chain
branch in `PUBLIC_READY_PROBE` (guarded single occurrence). Disabled scan config
throws a fatal error. `chainReady() === false` exits successfully with the exact
bounded receipt `{version:1,status:'CHAIN_NOT_READY'}`. Signature, expected source,
schema, policy and cache-inode checks remain verbatim. API additionally retains
Docker health and the **unchanged** LLM gateway probe; gateway probe errors are
fatal, not silently reclassified as chain transients.

Both worker and API poll only that explicit successful-exec transient receipt,
with a shared absolute120-second readiness deadline including metadata checks,
exec time and sleeps. API also retains its existing wait for Docker health. Each
exec gets only the remaining time. Receipt and successful-readiness acceptance
are followed by full fresh metadata/fences; API health is re-inspected and must
still be healthy in the same epoch before the receipt is accepted. Invalid JSON,
unknown/extra receipt fields, bad identities, Docker rejection, config/trust/cache
errors and unknown failures are fatal HOLD, never retries. Finite reasons
`READINESS_TIMEOUT`/`READINESS_RECEIPT` join existing sanitized diagnostics; no
stderr matching, raw stderr output or secret fingerprint is added.

### Synthetic ready-worker fixture for Sol

No production override or real-state fixture is added. The offline-only
`scripts/public-openai-restore-fixture.mjs` exports:

- `constructOpenAiReadyWorkerFixtureBinding({...originalBindingArgs,
  expectedContinuationSource, worker})`;
- `loadOpenAiReadyWorkerContinuationFixture({options,...originalBindingArgs,
  expectedContinuationSource,worker})` → `check`, `prepare`, `continue`.

1. Construct the existing failed-fenced fixture exactly as documented above.
   Keep its initial reviewed hash/source and its continuation check's source.
2. Run that synthetic fenced continuation through the actual pipeline. After
   `started-worker.json` is persisted, fail only its readiness exec via the real
   sanitized Docker adapter with an injected fake executor, e.g.
   `runIsolatedDocker(args,opts,(_file,_args,_opts,cb)=>cb(Object.assign(Error('synthetic'),
   {code:1}),'','x'.repeat(252)))`. This executes NO Docker. It produces the exact
   finite diagnostic through production code. Do not backfill authority/receipts
   or edit this new failure. Restore the fake dispatcher afterward.
3. Pass the previously checked continuation source as `expectedContinuationSource`
   and the still-running fake worker. The constructor checks the original saved
   hash and binds the actual generated start receipt's entire epoch. The loader
   substitutes ONLY `OPENAI_FAILED_FENCED` and `OPENAI_FAILED_READY_WORKER`
   constant initializers in memory, plus AST import resolution. No guards/hash
   comparisons, source capture or production CLI are weakened.
4. Adapt the fake engine's **probe recognizer**, not production code: recognize
   exact `openAiRestoreReadyProgram(name)`. Its old `endsWith(PUBLIC_READY_PROBE)`
   recognizer deliberately does not match the new explicit transient branch.
5. Inject zero or more exact `CHAIN_NOT_READY` receipts for worker AND API, then
   normal matching ready receipts. Assert only API→web starts, exactly two new
   snapshot helpers (before-api/after-api), no worker start or fenced repeat,
   four-store equality, original failed evidence bytes/inodes unchanged, old
   helper retirement only after readiness, archive and replay refusal.

Mandatory negative cases: changed saved authority/source/evidence/prefix,
missing/uncertain start receipt, changed worker PID/StartedAt/restart/control,
foreign resources, fresh-store drift, timeout (including metadata/exec time),
fatal exec/config/trust/cache/unknown receipts, API health regression after probe,
uncertain API/web starts, partial archive and replay. Readiness probe unit tests
must exercise actual branch behavior, not just fake successful execs. Independent
full matrix/review and actual metadata-only admission are still separate gates.

Author offline qualification for this increment (not independent full-matrix GO):

- Concrete production-path fixture first produced the saved failed-fenced state,
  then the persisted ready-worker failure via the real finite Docker adapter with
  a fake executor. New continuation PASS: original reviewed hash retained, wrong
  source/changed epoch rejected, worker and API each returned two explicit
  transients before success, only API→web starts, exactly two fresh snapshot
  helpers, all four stores preserved, failed evidence retained, terminal archive
  and replay refusal. No production guard/hash substitutions.
- Five final-source concrete scenarios PASS: unknown receipt → fatal HOLD;
  unknown exec rejection → fatal HOLD; late successful response beyond deadline
  → READINESS_TIMEOUT; API health regression after probe → HOLD before web;
  full positive continuation including malformed saved receipt refusals.
- 22 isolated probe/classifier/orchestration checks PASS: worker/API explicit
  chain transients, fatal config/trust/cache/gateway paths, matching success,
  malformed/unknown/oversized receipts and no worker/fenced restart orchestration.
- Five native subprocess checks using the actual public `chainReady()` PASS:
  missing/malformed/stale/future markers produce exact CHAIN_NOT_READY; disabled
  scan config is fatal. Synthetic ENV only, network connect replaced with a
  throwing guard, no network calls and no store opens.
- Syntax and scoped whitespace checks PASS. No tests or frozen modules edited.
  Fake probe recognition was adapted in memory only. Actual check/lifecycle,
  secret/provider access and 8080 operations were NOT performed.

## Independent test interfaces

Exports:

- `OPENAI_PREBUILD_RESTORE`: fixed incident/authority/attempt constants.
- `executeOpenAiRestoreV5(ops, baseline)`: pure ordered orchestration; required operations `verify`, `intent`, `snapshot`, `start`, `ready`, `archive`.
- `captureOpenAiRestoreSource(root)`: source digest/fences, includes the new entry separately without expanding frozen loader authority.
- `readOpenAiRestoreBaseline(path, Database)`: validates snapshot copies and returns logical baseline, byte/identity fences and nonsecret evidence.
- `captureOpenAiRestoreEvidence(path)`: seals incident evidence for whole-directory archival and verifies at the new location.
- `prepareOpenAiRestoreV5({root,home,run,ambient,Database,now,sleep,request})`: concrete preparation; returns `{summary, restore(review)}` only, no JWT/config object.
- `openAiPrebuildRestore(argv, options)`: actual CLI parser/coordinator.
- `OPENAI_FAILED_FENCED`: fixed saved authority/helper/partial constants.
- `readOpenAiFailedFencedEvidence(audit)`: exact saved evidence admission and immutable seal, never SQLite-opens the original files.
- `decodeOpenAiRestoreBatch(kind, refs, text)`: exact response cardinality/identity decoder.
- `collectOpenAiRestoreMetadata(jobs)`: bounded readonly collector, waits for all reads on failure.
- `openAiRestoreDiagnostic(error, phase)` / `openAiRestoreFailure(error)`: finite diagnostics only.
- `prepareOpenAiRestoreV5` additionally accepts `continueFailedFenced: true`; returned `restore(review, approvedSource)` requires the saved review plus the qualified source for that mode. The CLI derives the mode from its explicit command, never from injected options.
- Evidence seals now expose `verifyIdentityAt` for between-chunk inode/mode/link/size/time/membership fences; full byte verification remains at capture, lifecycle boundaries and final archival.

Fake-engine fixtures must represent **v5 with supplied OpenRouter key-volume metadata**, not the older v1/keyless fixture. Exited init fixtures need real-shaped `StartedAt`/`FinishedAt`; selected Docker metadata/filters and `info --format {{json .ID}}` must be modeled. App API health should advance on simulated retained start. These are fixture adaptations, not permission to loosen production validators.

Required independent cases: metadata-only check and mismatched-token zero lifecycle; absent/extra prefix; unknown audit; wrong v5/descriptor/overlay; source/daemon/JWT/CVE/volume/control/epoch drift; foreign consumers/network endpoints; missing image; all four store drifts at every capture; uncertain helper/start submissions; bad readiness; append-only attempt replay refusal; immutable original snapshot bytes and public config; worker→API→web order; partial archive retaining guards; completed archive accepted by unchanged history/catalog readers. No actual Docker is required for these tests.

Author validation for the batching/continuation increment: syntax/source capture; 40 inline batch-cardinality/duplicate/foreign-ID, collector-settlement, finite-diagnostic and CLI rejection checks; unchanged concrete production restore happy-path test PASS. Sol's prepared ~60 MiB/500ms RPC latency test PASS: ledger63016960 bytes,192 chunks,189050880 core-ledger bytes over three snapshots; both chunk guards verified; each helper stopped at243500ms with unchanged300000ms keeper (56500ms margin), simulated overall elapsed841000ms.

Final-source synthetic continuation PASS with real helper programs, SQLite/export-transfer and original validators: saved authority retained, wrong qualified source refuses before intent/engine calls, wrong expired-helper exit and mountpoint refuse, four stores preserved, original partial unchanged, worker→API→web, no old-helper restart, exact retirement and terminal archive. Synthetic incident constants were substituted only in an in-memory module; production constants/files were not relaxed. Fixture timestamps include Docker-shaped empty Error/FinishedAt. Initial inline fixture attempts exposed a test-loader string rewrite and missing fake FinishedAt; these were corrected in the inline harness only. No test files were edited.

30-minute aggregate-deadline correction validation: the updated Sol exact-size full-route test PASS with ledger60272640 bytes,183 chunks,180817920 core-ledger bytes across three snapshots,500ms RPC latency plus actual host I/O. Total modeled elapsed934988.674ms exceeds the old900000ms limit but is below1800000ms. Helper ages266666.467/268379.105/269746.256ms remain below their unchanged300000ms keepers; minimum measured margin30253.744ms. This is the targeted full-route test, NOT a claim that the complete independent failure matrix is green.

The new reproducible fixture-support module also passed its concrete synthetic continuation: production-root rejection, saved-review hash mismatch rejection, wrong source before intent/engine calls, original partial preservation, four-store verification, worker→API→web, no expired-helper restart, exact retirement and terminal archive. Only synthetic incident constants are rebound in memory; production hash guards and CLI remain unchanged.

Independent continuation failure-matrix and source rereview remain mandatory before any actual check or lifecycle GO. No actual check, helper or app lifecycle was run for this increment.
