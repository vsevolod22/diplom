# 33 — AF1327 exact forward route: contract and author handoff

2026-11-11. **Source implementation ready for independent review. Author syntax/inert-parser checks PASS; full Agent9 offline integration qualification and reviewer source GO are separate, not claimed here. LIVE check/continue NOT_RUN and NOT_AUTHORIZED by this report.**

## Purpose

Provide a separately named, fail-closed forward-only capability for exactly the parent-validated incident below. Do not widen or repurpose historical forward432, ordinary app apply, migrated/prestart recover or any restoration/terminalization route. The failed attempt's original evidence remains authoritative and unchanged; this new source does not pretend to have executed the old attempt.

Read report32 in full, including its concurrent §9 independent checklist, historical forward432 implementation/CLI/tests, actual adapter guards, snapshots/copy qualification, supervisor and custody/publication/release primitives. No private incident directory, journal, inspect/env/JWT/store or runtime state was opened by this author.

### Parent-provided incident authority — not newly observed runtime facts

| Field | Fixed value |
|---|---|
| Nonce | `af1327a8c93fbd10f62c742c7ed2cd5d` |
| Original intent source | `a945e920cf40bb78efda854b55372ebbdd462be869c96abdd158523ca4d48a91` |
| Original adapter | `a440e33a0d7ae2bc060ee8cf6f55fab8fe299aa0b7440fdcfbeb796477aa81a6` |
| Backend contract | `666df586fc5bda1065a8d0b987cc33d4176d005a8e87eb7c2ea1431f8fcdc0fb` |
| Targets / interrupted | exactly `api,web` / exactly `api,web,worker` |
| History / migrations | schema5; auth migration=false; historyMigration=none |
| Publication | not attempted; exact admitted prefix excludes every publication/start-API/start-web/before-api/after-api/preservation/completion record |
| Worker fullID | `cc46dff439e7770fd8c7d3d7e9c7c1a2c0d5bd041029edefd7c820ef09d9e390` |
| Worker immutable image | `sha256:8cdd234cf7adb03c9563a16d692bd32bcbe2501da479d38a5f3a1d63fa8e6dc9` |
| Worker StartedAt | `2026-11-11T02:22:32.595820096Z` |
| Finite original failure | `READINESS_EXEC_FAILED / EXIT_NONZERO / exitCode1 / signal:null / stdoutBytes0 / stderrBytes416` |
| Original journal | exactly seq980 pending readonly READINESS_EXEC;979 predecessors settled exit0 |

Before editing, the actual adapter working bytes independently matched supplied `a440…`; explicit baseline copies/hash manifest were saved. The backend source-contract hash was recomputed from the two public auth source files and matches supplied `666d…`. The original intent source binding is enforced by the route against its captured build input manifest at future execution; no live observation or independently read original incident receipt is claimed now.

## Delivered write set / interfaces

Production deployment-code writes only:

1. NEW `scripts/deploy-forward-af1327.mjs`.
2. NEW `scripts/deploy-forward-af1327-cli.mjs`.
3. `scripts/deploy-adapter.mjs`: **only** one import, separately named `exactForwardAf1327` facade and one bounded return-field. No generic guard, readiness, snapshot, startup, publication, release or historical432 method body changed.

This report and ignored evidence under `test-results/completion20261111-forward-af1327/` are additional documentation/qualification artifacts. **Report32 is reviewer-owned and was not edited/reverted here.** Existing production app source/tests/configs and every historical432 file were read-only. Agent9 owns NEW `scripts/deploy-forward-af1327.test.mjs` and report34; author neither changed nor ran it.

Stable exported interfaces communicated to parent/Agent9:

- Route: `EXACT_FORWARD_AF1327`, `FORWARD_AF1327_CHILD`, `FORWARD_AF1327_PREFIX`, `qualifyForwardAf1327Journal(text)`, `runExactForwardAf1327(api, options={})`, `forwardAf1327Diagnostic(error)`.
- CLI: `FORWARD_AF1327_HELP`, `parseForwardAf1327(argv)`, `forwardAf1327Main(argv,{root,factory,log})`.
- Adapter library: `createDeployAdapter(...).exactForwardAf1327(options)`; options only `{audit,apply,review,ackForwardOnly}`.
- Child directory: `forward-ready-worker-af1327`. No incident-override CLI flag, target list, arbitrary command/module, inherited432 review token or migration flag.

## Requirements

### Requirement: Fixed incident admission

The new executor SHALL admit only the fixed nonce/source/original-adapter/backend, two-target/three-interruption scope, original schema5/no-migration receipts and exact resumed-worker identity above. The 41-name prefix SHALL equal forward432's prefix with **all** openai-egress borrow/build/built/start/stop/proof entries removed. No `authority-v3.json`, migration checkpoint, partial prior child or later-stage artifact is permitted.

#### Scenario: Another incident or later stage
- GIVEN a foreign nonce/source/failure/epoch, extra API submission or existing recovery child
- WHEN parser/admission is evaluated
- THEN the route refuses/HOLDs without adopting the held operation or dispatching candidate lifecycle work.

### Requirement: Original unresolved readonly journal stays unresolved

The bounded parser SHALL require1959 newline-terminated JSON rows:979 exact submitted/settled0 pairs and pending readonly readiness seq980. It SHALL verify typed sequential rows, an allowlisted readonly prefix and the ordered mutation subsequence:2 candidate builds,3 writer stops,1 helper create/start/stop/remove cycle,1 worker resume. There SHALL be **zero service recreates before the failure**; after resume only the reviewed readonly inspection codes may precede pending readiness. No original journal append, synthetic settlement or generic journal-parser relaxation is allowed.

#### Scenario: Pending mutation or invented settlement
- GIVEN a mutated/extra/missing journal row, failed settlement, unknown mutation or gateway recreate
- WHEN `qualifyForwardAf1327Journal` parses it
- THEN it rejects; a valid result explicitly retains `readOnly:true` and `settlementUnknown:true`, never claims original seq980 settled.

### Requirement: Fresh authority and separately reviewed current executor

Apply SHALL require a fresh exact review token rederived from current source/code/adapter, original entry/evidence/journal seals, operation-lock identity, original supervisor inode, runtime namespace/controls/process epochs, published/desired selections and custody. An existing OS supervisor lease with a **different fresh session** SHALL be required before apply inspection/adoption. Current adapter difference from original `a440…` SHALL be explicit in the new authority/review, never backfilled into original intent.

#### Scenario: Stale token or unowned supervisor
- GIVEN a stale token, missing/busy/replaced supervisor, changed owner/evidence/source/epoch
- WHEN continuation is requested
- THEN adoption/new lifecycle is refused/HOLD; no owner replacement, lock deletion, ordinary recovery fallback or automated retry occurs.

### Requirement: Import/help/parser are inert; check is not offline

Imports, default/help and invalid CLI syntax SHALL not access runtime state or construct an operational adapter. The `check` path SHALL perform only observational parent-authorized live inspection, no helper/service/build/publication/adoption writes. CLI factory injection SHALL remain a library-only test seam; argv cannot provide code.

#### Scenario: Default/help or invalid arguments
- GIVEN no args/help or an invalid/duplicate/foreign CLI option
- WHEN the CLI is invoked or its parser called
- THEN only help/sanitized usage output is produced; state/engine/supervisor operations do not run.

### Requirement: Current ModuleAPI7 remains7; non-target peers do not change

The executor SHALL require published and desired selections both version7 and deep-equal, validate all eight current peers/images/commands/topology/volume consumers through the existing adapter, bind every original peer epoch except the exact documented worker resume, and require clean-stopped original API/web. JWT and private Config/Env equality SHALL remain in-memory, without secret bytes/digests in public diagnostics. No gateway replacement or worker restart is permitted.

#### Scenario: Gateway/config/worker drift
- GIVEN a changed gateway/fullID/epoch/control, changed ModuleAPI policy or JWT mismatch
- WHEN current applicability/boundary is checked
- THEN it refuses/HOLDs; the new seam's start facade independently accepts only `api` or `web`.

### Requirement: Copies, fresh four-store equality and API/web order

After token verification, the executor SHALL requalify original sealed fenced auth/ledger/history/quota copies with the existing constructors/idempotence checks, no live migration. It SHALL create an exclusive fsynced child/adoption and separate new engine journal, observe readiness of the same already-resumed worker using the **unchanged** existing probe/resource/CVE contract, then capture fresh four-store equality and before-api equality before candidate API start. Candidate API SHALL use the existing immutable recipe/no-deps/no-build/pull-never start primitive. After API readiness, another four-store comparison and preservation record SHALL precede **web LAST**.

#### Scenario: Worker probe or store equality fails
- GIVEN fatal/nonready/exec failure, constructor incompatibility or fresh/before/after-api store drift
- WHEN the corresponding barrier runs
- THEN it HOLDS before the next candidate stage, preserves originals/UNKNOWN liabilities and does not restart worker, migrate, restore stale DBs, retry a mutation or publish false success.

The actual order is: token/lease → original copy qualification → child/adoption/new journal → unchanged worker readiness → fresh fenced equality → before-api equality → API/start/readiness → after-api equality/preservation → web-last. Copy qualification before readiness is private-copy work only, not a worker restart or candidate API operation.

### Requirement: Production health/publication/custody release remain intact

After web start the executor SHALL reuse exact-peer health and bounded unauthenticated root/auth/readiness checks, then guarded pins/config/receipt publication and existing custody/completion validation. Only successful published completion SHALL archive the exact owned operation-lock inode. Current absence of a provider-generation proof SHALL not be labelled generation verification (`generationVerified:false`).

#### Scenario: Partial publication or uncertain lifecycle
- GIVEN health/publication/persistence/deadline/lease uncertainty
- WHEN continuation cannot prove successful published completion
- THEN original failure/journal/snapshots, child evidence and operation lock remain held; no automatic compensation, lock deletion, DB rollback or synthetic completion occurs.

## Same guards, narrowly added facade

The AF1327 facade passes references to the existing `rootCheck`, bounded Docker request, complete image/container/namespace/retained-reference validation, source/config/catalog/history seals, private JWT comparison, owned lease/boundary, copy constructors, `createAdapterSnapshots`, `ready`, API/web `startService`, `health`, `publishReceipt` and custody/release functions. No validator implementation was copied/relaxed or selected from CLI text.

Two deliberate differences from the historical432 facade: **all8 original entry-source files** are sealed, including `deploy-image-retirements.mjs` as required by current original adapter; start facade accepts API/web only. Historical432 still seals its own historical entries and retains its original constants/body. Private in-memory lease/token version3 is the existing WeakMap-owned adapter executor handle, **not** a persisted history-migration authority-v3 checkpoint; no such checkpoint is created or accepted.

The guard restoration proof strips only the new import/facade/export and reconstructs original adapter `a440…` **byte-for-byte**. Historical432 module and CLI are byte-identical to pre-edit baselines. No capability of ordinary app/web/prestart recovery was expanded.

## Author qualification actually executed — syntax/inert only

Node `/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node`, clean replacement env/owned empty HOME; each child12s, enclosing terminal60s. Actual children:

```sh
node --check scripts/deploy-forward-af1327.mjs
node --check scripts/deploy-forward-af1327-cli.mjs
node --check scripts/deploy-adapter.mjs
node test-results/completion20261111-forward-af1327/author-inert-validation.mjs
```

**All4 children exit0**. Syntax3/3; **41 inert assertions PASS**,0 forbidden attempts, actual adapter check=false, supervisor=false, engine=false, network=false, privateState=false. They cover fixed scope/default/help/valid parser syntax, duplicate/foreign/extra flags, sanitized injected-factory errors, invalid-nonce adapter refusal before runtime access, exact synthetic in-memory journal and mutation/settlement/sequence/byte-bound negatives. No full route/fake-engine lifecycle, SQLite constructor qualification, live check, Docker, listener, provider, migration or deployment command was run by this author.

The initial `author-qualification.json` overall remains **FAIL**: it over-included reviewer-owned report32 in its frozen-doc comparison while reviewer8 concurrently appended §9. This is **not a syntax/parser/source failure**, and the original receipt is not overwritten. The pre-edit report32 copy/hash is retained; its observed concurrent change is attributed, not reverted. Only the allowed adapter changed among1130 captured public source/test/config paths; other1129 remained identical. Production app-source freeze is preserved.

Agent9's report34 was read at its **preparation-only** checkpoint. Its intended real-adapter/fake-engine/temp-SQLite/real-temp-supervisor tests are separate. No counts or PASS from those pending tests are invented here. Reviewer8 still owns independent source/offline GO against these hashes and, later, the separate exact-token review.

## Root cause: worker-startup inference remains unproved

The supplied packet establishes that the worker **start/resume completed**, followed by a readiness exec that exited1 with0 stdout and416 stderr bytes. This narrows the failed boundary; it does **not** identify the reason. Original stderr/error text is unavailable here. A startup/transient race, import/runtime/resource/CVE-contract problem or another probe exception cannot be distinguished from byte counts alone. This is not historical432's TIMEOUT and must not be treated as such.

**No root-cause fix is claimed.** The new route does not raise limits, change manifests, relax the probe, sleep-and-retry a fatal exec, restart worker or reinterpret running state as readiness. Existing bounded polling is retained only for the existing explicit retryable `CHAIN_NOT_READY` response; thrown/exec/fatal results HOLD. A later parent-owned observation may still refuse if the underlying cause persists. The 41 inert assertions/Agent9's injected failure fixture cannot diagnose that real416-byte stderr.

## Source freeze / next approval boundaries

| File | SHA256 | Bytes |
|---|---|---:|
| `scripts/deploy-forward-af1327.mjs` | `d4830ec6d739d51c388eaff38d9d1142502369206ec46b2bccbe9885c578eca2` |23158 |
| `scripts/deploy-forward-af1327-cli.mjs` | `64f73b2ac633fd003df1d354d07af570cd93361948224c23dd3a073433b9effb` |4020 |
| `scripts/deploy-adapter.mjs` | `e2785c6a22296c88872515df9bf5d3794918232f912385ab09c0b355cde55360` |127975 |

Historical432 module stays `645c6c921ce218775ae2efa828a93b49fa8a7c229b5e7012aca8d84e85142ad7`; CLI stays `bbad8c5c0fdc1a5ab09cac558d6d33b04887c36ec0688a8b3129bb8c6c6e00e0`. No Git mutation, tracker/status/spec change, key/env/store read or operational authority was granted by this implementation.

Evidence: exclusive pre-edit source copies and1130-file hash manifest; syntax/inert logs; initial qualification receipt with preserved concurrent-doc FAIL; exact adapter increment patch; final source-freeze/disposition receipt, all under `test-results/completion20261111-forward-af1327/`.

**Ready for independent SOURCE review, not LIVE execution.** Parent/reviewer first require Agent9's actual affected offline qualification and source GO. Only a separately authorized parent may then perform the new observational check; its fresh exact token/current applicability still needs independent review before any continuation. Neither this code, its parser accepting64hex, the original packet nor a check-produced token self-authorizes recovery. No live command or review token is issued in this report.
