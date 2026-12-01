# 32 — Independent read-only recovery review: current app web+api switch failure

Reviewer8 · 2026-11-11 · repository `diplom`.

## 1. Urgent verdict

**HOLD: no applicable ready-to-run recovery command was established for this current incident. Keep the original operation lock, supervisor inode, audit, retained images and snapshots intact.** This is not a recommendation to abandon recovery: the next bounded step is to obtain the current incident's nonsecret evidence and qualify the exact continuation/restoration against it. Parent alone owns operational execution.

Reported by parent, **not independently observed here**:

- app upgrades `web,api`; `DEPLOY_SWITCH`, phase `switchServices`;
- `migration:false`, `historyMigration:none`, history schema5;
- `fenceAttempted:true`, `switchAttempted:true`, `publishAttempted:false`;
- old serving false, operation lock retained, ready false.

**Current nonce, inner switch diagnostic, audit file set, dispatch tail and current container census were not supplied/inspected.** No actual runtime, preservation or successful recovery claim follows from this review.

| Candidate route | Independent applicability verdict | Exact boundary |
|---|---|---|
| Retry ordinary app apply / start another rollout | **HOLD** | Existing shared operation lock is not reclaimable. App failure after fencing deliberately retains recovery/HOLD; a new rollout is not adoption of the old attempt. |
| Generic `deploy.mjs recover` | **NOT APPLICABLE** | Only a prospectively sealed **history4→5 committed/prestart** attempt with version3 checkpoint/authority, exact original owner and no start/publication submissions. Current original schema5/no-history-migration is a different scope. |
| `deploy-exact-restore-b97d0c7*` | **NOT APPLICABLE** | One fixed historical nonce/daemon/service set/oldIDs and exact pre-snapshot audit/journal. Current attempt reached switch after acknowledged snapshot/qualification. Matching schema5/no-migration does not match its authority. |
| `deploy-forward-432*` | **NOT APPLICABLE** | One other fixed historical nonce/source/adapter, `api,openai-egress,web` targets, gateway already replaced + exact worker resumed, one particular pending readonly readiness timeout. Current `web,api` scope is not that contract. |
| `deploy-reconcile-web.mjs` branches | **NOT APPLICABLE to the reported failure** | Archive/terminalization **after separately completed old-service compensation**, with an exact earlier fence/snapshot-failure file set. Not a service-start/recovery executor and not admission for a later switch failure. |
| `deploy-reconcile-restored.mjs` | **NOT APPLICABLE** | Archive-only legacy `restore-existing-v6` success, A2/history4 receipts and legacy mutation marker. Not current adapter-owner adoption or startup. |
| `deploy-exact-terminalize-b97d0c7.mjs` | **NOT APPLICABLE** | Second phase of that fixed incident's successful restored-held recovery. No start/stop/recreate; does not rescue an un-restored current outage. |

**No old nonce/review token should be copied, no predicates widened, and no receipt/checkpoint backfilled to make a command accept the current incident.** A free OS supervisor lease is necessary authority for a qualified recovery executor, not sufficient permission to adopt/clear a retained operation lock.

## 2. What the current flags establish — and what they do not

Source: `scripts/deploy-core.mjs:258–285,289–316`.

1. In this core's control flow, entry to `switchServices` follows acknowledged durable recovery, fencing, snapshot and copy qualification. This narrows the incident to **after those stage acknowledgements**; their actual durable receipts still need to be checked. It does not independently prove today's database bytes or the incident's exact frozen source.
2. `switchAttempted` is set **before** awaiting switch (`:274–277`). It does not establish that API recreate, worker resume, or even the first switch dispatch occurred.
3. `migration:false` / `historyMigration:none` exclude those planned migrations in the reported attempt. They do **not** prove no service start, no data writes, exact current store equality, old-binary compatibility, or safe rollback.
4. `publishAttempted:false` means this core did not enter its publication call. It is not a fresh observation of protected config/pins or proof against external drift. A proposed recovery must bind the actual publication state rather than invent it.
5. `keptOldServing:false` is a state projection, not a process census: see `deploymentFailure` at `:153–164`. Do not infer all writers are stopped, no candidates exist, or no helper is present from that field or from `ready:false`.
6. `DEPLOY_SWITCH` is an outer sanitized code, **not a root-cause diagnosis**. Adapter translation maps switch failures to that code (`scripts/deploy-adapter.mjs:1269–1287`). The stage wrapper attempts to retain a finite `failure-switchservices.json` (`:1261–1264`); even its absence would not prove no dispatch.

The HOLD is explicit rather than an accidental missing cleanup: core `:294–307` retains all post-fence app failures and only invokes automatic `restoreOld` for **web mode**. Core contract `:59–67` says the same. Adapter `release` independently rejects any fenced app not in `published` phase (`scripts/deploy-adapter.mjs:1049–1064`, especially `:1052`). Calling release or fabricating completion is therefore not an alternate recovery route.

## 3. Actual no-migration switch order

Source: `scripts/deploy-adapter.mjs:934–989`.

`switchServices` calls `forwardApp` **also when historyMigration is none** (`:960–981`). For exact upgrades web+api, the normal order is:

1. No selected gateway transition.
2. Resume unchanged, previously clean-stopped **worker**.
3. Capture `before-api`; compare all four stores to fenced baseline.
4. Recreate/start **candidate API**, validate its actual identity/control and readiness.
5. Capture `after-api`; compare all four stores and write `preservation.json`.
6. Recreate/start **web last**.
7. Only after switch success: final health, then publication, then owned-lock archival.

`startService` persists submission before engine dispatch (`:937–941`); unchanged peers resume the exact old fullID (`:942–955`). Completion is recorded after identity/control inspection, and worker/API readiness is checked **after** the completion record (`:957–958`). Consequently, `start-worker-complete.json` alone does not prove worker readiness. Similarly, an unacknowledged recreate may already have changed the daemon. **The supplied outer flags do not select any one of these positions.**

Health requires exact peers plus bounded root/auth/readiness HTTP checks (`:991–998`). Publication writes actual pins/config only in its dedicated phase (`:1000–1015`). No database rollback is implemented.

## 4. Why the existing recovery capabilities do not transfer

### 4.1 Ordinary recover is migrated/prestart only

- CLI help/contract: `scripts/deploy.mjs:7–14,34–42`; apply requires inherited supervisor (`:95–99`). Core accepts only `v5-committed-prestart` (`scripts/deploy-core.mjs:187–201`).
- Adapter requires original owner and existing version3 `history-v5-prestart.json`, with exact checkpoint selection (`scripts/deploy-adapter.mjs:1066–1081`).
- Any start/restore/publication/preservation/complete record excludes prestart. Post-checkpoint dispatches are restricted to known readonly inspections (`:1082–1094`).
- It explicitly requires original `historyVersion===4`, `historyMigration==='history-reservations-v4-to-v5'` and sealed B0schema4→B1schema5 migration receipts (`:1099–1111`). Current original schema5/no-migration cannot satisfy that scope.

**Do not add a fake migration checkpoint or use a new migration to get into recover.** Generic contract wording in `docs/deployment/deploy-adapter-contract.md:32` predates this narrow implemented recover: it should not be read as saying no recovery exists at all. The implemented exception is precisely the above, not generic no-migration adoption.

### 4.2 Historical b97 exact old-start is not a current app rollback

Sources: `scripts/deploy-exact-restore-b97d0c7-README.md:3,23–40`; CLI `:108–112,140–203`; primitive `scripts/deploy-exact-restore-b97d0c7.mjs`.

- Exact fixed nonce, old fullIDs/images, daemon, six targets and exact audit fileset are admission, not examples to substitute.
- CLI rejects `fenced`, snapshot/helper/qualification/history/start/publication/preservation/completion evidence (`:148–156`). The old incident had stopped writers but no completed fenced/snapshot/qualification stage. **Its primitive `fenced:false` is not the same thing as the core `fenceAttempted` flag.** Current reported switch entry is later in the protocol.
- CLI also requires exact schema5/no-migration (`:165–170`), but those two facts are only part of its much narrower contract.
- The only admitted pending tail is that incident's specific readonly retained-image inspection, never uncertain mutation. Original engine bytes are not repaired with invented settlement.
- Success deliberately means **restored-held**, lock retained, not terminalized. Its own README requires separate qualified reconciliation before another deployment.
- Even its `--plan` uses real status/engine/HTTP/config validation. “Readonly plan” does **not** mean offline or permitted for this reviewer.

### 4.3 Historical forward432 is a useful precedent, not an available selector

Sources: `scripts/deploy-forward-432.mjs:7–33,35–105,158–186`; `scripts/deploy-forward-432-cli.mjs`.

Exact authority binds another nonce/source/adapter, targets including `openai-egress`, exact resumed worker/replaced gateway and a fixed inner readonly timeout. `:59–81` rejects different incident/scope; `:90–105` binds receipts/source and v6→v7 profile. Its successful route requalifies original copies, proves fresh four-store equality, then API→after-equality→web-last→health→publication→release. That is **evidence of an existing design for a separately reviewed exact forward continuation**, not permission to call it with this current incident or swap its constants.

### 4.4 Reconciliation is not restoration

`deploy-reconcile-web.mjs:69–101` requires pre-existing successful compensation; stopped-web branch has an exact fence failure/fileset. Fenced/exported-writer branches require the specific snapshot failure, helper retirement, clean old starts, API health and compensation result (`:107–145`). Their exact listings reject later switch records. Current runtime qualification demands all exact old peers running/healthy with bound epochs and HTTP root/auth (`:239–264`). Apply only writes terminalization evidence and archives owned locks (`:266–284`). It does not start the stopped app.

`deploy-reconcile-restored.mjs:102–139` instead requires the legacy `restore-existing-v6` success, A2/history4 verified snapshots and `public-openai-worker-egress-upgrade` marker; `:209–228` performs archival only. It explicitly claims **no fresh current-store comparison** (`:221`).

`deploy-exact-terminalize-b97d0c7-README.md:3,31–38,40–62` requires successful fixed recovery receipts plus current exact healthy instances before durable terminalization. A `complete.json` alone is not authorization to remove guards; partial terminalization also HOLDS.

Other inspected historical entry headers/constants remain incident-pinned, not current recovery: `public-images-v6-restore-03abeabc.mjs:23–29`, `public-images-v6-restore-41522be.mjs:23–29`, `public-openai-prebuild-restore.mjs:27–45`, `public-cve-exact-recovery.mjs:84–105`. These were inspected only to exclude obvious historical scope substitution, not to requalify their executors.

## 5. Smallest next evidence packet — parent only, sanitized

No live command is executed or authorized by this report. Parent can provide existing sanitized records/projections; **do not send raw inspect, env, stdout/stderr, credentials, JWT/key bytes, or actual store contents.** This is the missing incident-selection evidence, not a new full-product acceptance gate.

1. **Exact current nonce** and nonsecret original scope/source binding from intent/recovery: targets, interrupted services, migration/history flags, source/adapter/entry digests; original operation-owner and supervisor identities. Do not reuse historical nonce/session/review values.
2. **Inner finite diagnostic**, preferably the existing `failure-switchservices.json`: finite `code`, `cause`, `exitCode`, `signal`, `stdoutBytes`, `stderrBytes` only. If absent, say absent; do not manufacture it or forward raw error text.
3. **Bounded ordered stage facts**: actual file names and relevant nonsecret receipt fields for completed fencing/snapshot/qualification; worker/API/web submissions, completions and readiness observations; before-api/after-api/preservation; helper intents/completion/retirement; publication evidence presence/absence. Submission vs acknowledgment vs readiness must stay distinct.
4. **Bounded sanitized engine tail**, including sequence/submitted/settled/exit classification, enough to identify the last mutation and any unresolved dispatch. Preserve original journal bytes. A pending readonly observation is not an unknown start/stop, and no synthetic settlement may be appended to change that distinction.
5. **Parent-only current applicability observations** when separately authorized: exact daemon, original/candidate fullIDs + immutable images/controls/process epochs, helper presence, writer stop/running/readiness states, retained references and protected publication identity. Do not assume current namespace from old receipts or old health.

Then choose **one** independently qualified current-incident capability:

- A forward continuation only if exact settled prefix, current peers/readiness, source/candidate authority and fresh four-store preservation support that particular next step.
- An exact old-service restoration only if actual old identities still exist, no uncertain conflicting mutation exists, current schema/data and binary/config compatibility are proved for that restoration, with bound readiness and durable intents. No source here grants this simply because migration was false.
- If state is already successfully restored/published, qualify completion separately against the **matching** receipt format and owned-lock history; do not reinterpret a historical reconciliation as universal terminalization.

These are alternatives to select from evidence, **not operational instructions or automatic permission to implement/run one**. Any newly reviewed capability must preserve original evidence and reference custody, require fresh exact plan/review binding under an inherited existing supervisor lease and original operation-lock identity, refuse drift/uncertainty, and define held failure semantics. Once the missing packet is available, the scope can be narrowed to the actual failed boundary instead of demanding unrelated migration/full-suite/provider checks.

## 6. Tests inspected — no fresh execution/PASS claim

| Test source | Relevant assertion read in current source |
|---|---|
| `scripts/test_deploy.mjs:94–111,120–138,201–225` | Every no-migration app snapshots/copy-qualifies; shared lock cannot be adopted; post-fence faults HOLD; actual-adapter failed API start leaves lock retained/web stopped/pins unchanged. Synthetic fixture behavior is not this incident's receipt. |
| `scripts/test_deploy_supervisor_batch27_recovery.mjs:1–2,36–49` | Explicitly early-negative-only tests; reject historical checkpoint, starts/publication/pending dispatch and missing inherited authority before engine/writes. Not a full successful recovery qualification. |
| `scripts/deploy-exact-restore-b97d0c7.test.mjs:23–78` | Exact readonly tail; durable old-start intents; fenced/snapshot/new-start/wrong nonce refusals; one ambiguous start HOLDS without retry/compensation. |
| `scripts/deploy-exact-restore-b97d0c7-cli.test.mjs:125–211,290–365` | Fixed fileset/review/drift/foreign scope refusals, retained lock, readiness before web, existing supervisor inode, sanitized diagnostics. |
| `scripts/deploy-forward-432.test.mjs:22–33,89–126` | Fixed selector/tail; exact continuation with fresh equality/web-last; prefix/epoch/quota drift refusal. Fixture-only rebinding of historical constants is not production incident admission. |
| `scripts/test_deploy_reconcile_web.mjs:228–278,313–333` | Later-stage/foreign-owner/switch records reject; successful branches require compensation and archive guard last; copied exports do not prove fresh post-restart/live equality. |
| `scripts/test_deploy_reconcile_restored.mjs:145–189` | Archive-only preservation; drift/foreign inventory/uncertainty refuse; mid-archive fault preserves recognized HOLD. |

**No tests were run for this recovery review.** Source inspection plus SHA256 of explicit public source/test files only. No Docker, operational CLI import/execution, HTTP, provider, private env/config/store reads, migrations, Git or Flownix calls. Earlier discovery exposed private path names only; no private deployment-state file contents were opened. No production or test source was edited.

## 7. Read-only source binding

SHA256 captured with `shasum -a 256` against explicit repository source/test paths only. This binds inspected current bytes, **not the failed deployment's original source** and not a runtime receipt.

| File | SHA256 |
|---|---|
| `scripts/deploy-core.mjs` | `591b0be17689603ef0fb84c2a1f317e83473f4095e11fe0800b490c989065d4d` |
| `scripts/deploy.mjs` | `4391363bdc113ec828365ccd38bc65fa8c2793bad3f90a0e53829ff958e4cf5b` |
| `scripts/deploy-adapter.mjs` | `a440e33a0d7ae2bc060ee8cf6f55fab8fe299aa0b7440fdcfbeb796477aa81a6` |
| `scripts/deploy-exact-restore-b97d0c7.mjs` | `48e987b60c57ec818badd0b84a20bdc64046b12ccfdb82e1173a155f9ad524ec` |
| `scripts/deploy-exact-restore-b97d0c7-cli.mjs` | `9b90c784fb8228a35e5247911b2a63572aac113cd6a98ed2b30420388afb8d8f` |
| `scripts/deploy-forward-432.mjs` | `645c6c921ce218775ae2efa828a93b49fa8a7c229b5e7012aca8d84e85142ad7` |
| `scripts/deploy-reconcile-web.mjs` | `42149259b36e1958998e7c86fcc4d2713a86409e6a5bc1d4167291f8b42516a4` |
| `scripts/deploy-reconcile-restored.mjs` | `65e67827629e815e20a27a31b1dcae08a3064f11f92f9ab53cdee7583e976d8a` |
| `scripts/deploy-exact-terminalize-b97d0c7.mjs` (README contract inspected; executable hashed only) | `4670e9ea982f83b3f6638c72c4b1f436f77e73a36fdb52c89d66ea3e2f63c8fc` |
| `scripts/test_deploy.mjs` | `608638fdb5785e99832f979f7b30e3a72365edbcb6bb4490d3cf0c1a3b32f95c` |
| `scripts/test_deploy_supervisor_batch27_recovery.mjs` | `cf61211654524a9a786b03b27fa2b0f1033720007778050583d1d61a1465b546` |
| `scripts/deploy-exact-restore-b97d0c7.test.mjs` | `07641eb576c3f24c863787da577362f60583484cec2cad8bd4ee994e5b5bcca6` |
| `scripts/deploy-exact-restore-b97d0c7-cli.test.mjs` | `131edb8018bf8cc2df6cfa5b6e51fd2184b9d9d26b3486d66f4122a8a4c4af4a` |
| `scripts/deploy-forward-432.test.mjs` | `61d04fdfd831c103c9df04b00d3b1ff3a879b010007b4c73f87bbfc5c30b1c71` |
| `scripts/test_deploy_reconcile_web.mjs` | `89fd91010d43ec8030bae4450cc5b1e781f67824170dd4d5752827b3f54a44af` |
| `scripts/test_deploy_reconcile_restored.mjs` | `5ab18fce8487c24e12c56762186555145ca47b51d1189f22a8ba66bafd394143` |

## 8. Final operational boundary

**HOLD for current execution; GO only for obtaining/reviewing the above sanitized incident packet.** No existing recovery command in this review is approved for the reported current attempt. This does not establish data loss or identify the inner failure. Do not restart candidates/old writers manually, retry ordinary apply, clear/replace locks, repair engine settlement, restore stale databases, downgrade schemas, relabel historical receipts, or invoke a historical nonce to bypass applicability.

Only this new report was written. Parent remains sole deploy/recovery operator. This review changes no tracker status/spec, no parent acceptance, no source/tests, and no deployment/runtime state.

## 9. AF1327 packet received — independent review checklist before the new route

### 9.1 New information and narrowed incident position

The parent subsequently supplied this **sanitized packet**. These are parent-provided facts, not a reviewer read of private state or a fresh runtime observation:

| Field | Supplied value |
|---|---|
| Current nonce | `af1327a8c93fbd10f62c742c7ed2cd5d` |
| Original intent source | `a945e920cf40bb78efda854b55372ebbdd462be869c96abdd158523ca4d48a91` |
| Original adapter | `a440e33a0d7ae2bc060ee8cf6f55fab8fe299aa0b7440fdcfbeb796477aa81a6` — matches the independently hashed adapter in §7 |
| Targets / interruption set | exactly `api,web` / exactly `api,web,worker` |
| Schema/migration scope | history5, historyMigration none, no auth migration |
| Resumed worker fullID | `cc46dff439e7770fd8c7d3d7e9c7c1a2c0d5bd041029edefd7c820ef09d9e390` |
| Worker image | supplied abbreviated as `8cdd234…`; executor authority must use the complete immutable image digest from this incident's matching receipt, not infer it from the old432 source |
| Worker StartedAt | `2026-11-11T02:22:32.595820096Z` |
| Inner switch diagnostic | `READINESS_EXEC_FAILED`, cause `EXIT_NONZERO`, exitCode1, stderrBytes416; remaining finite diagnostic fields were not specified in this message |
| Original engine tail | seq980 is the sole pending **readonly** dispatch; all prior dispatches settled exit0 |
| Forbidden later activity | no API/web start or submission; no publication |

This supersedes §1/§8's *missing-packet* state, but **does not reverse their verdict about existing historical/general recovery commands**. The supplied prefix narrows the candidate new route to **worker already resumed, readiness failed, API/web not yet started**. It is not old432's gateway-replaced/timeout incident. A durable worker-complete receipt still does not prove worker readiness.

The proposed AF1327 capability is a **new, separately reviewed exact forward route**, not authorization to retarget432 or ordinary recover. No current recovery source/test acceptance or token approval is issued by this checklist.

### 9.2 Decision sequence — keep the two approvals separate

1. **Source GO + offline GO → parent may run the new AF1327 observational check only.** Requires actual ready source, minimal adapter hook and bounded affected offline evidence below. No live check or continuation is performed by reviewer8.
2. **Exact-token GO → parent may execute only the separately reviewed continuation.** Requires the new check's literal review token, complete current source/entry binding, exact incident scope and sanitized applicability results. Token must be rederived and matched under the inherited supervisor before any recovery write/lifecycle mutation. A check returning a token is not independent approval of itself.
3. **Published success → completion/release can be acknowledged only from the guarded executor's matching result.** Original held operation lock must remain until guarded publication/health/completion succeeds, followed by owned-lock archival. Neither source/tests GO, a check token, a worker process nor root health alone proves rollout preservation/completion.

No migration/full-product/provider/new acceptance gates are added. All items below concern only this exact recovery executor, its original prefix and necessary preservation/authority boundaries.

### 9.3 Source review checklist — AF1327-only admission and minimal hook

All rows currently **UNVERIFIED pending ready files**; each will receive PASS/FAIL with exact source lines/hashes during review.

| ID | Required source property / independent check |
|---|---|
| S1 | Dedicated AF1327 implementation and strict CLI selection. Pin the **current nonce**, original intent source/adapter, exact2targets/3interrupted, history5/no migrations and this resumed-worker receipt. Reject other nonce, duplicate/extra targets, gateway/worker upgrade flags and historical tokens. Do not inherit432's gateway prefix or v6→v7 transition assumption unless independently applicable to the actual current configuration. |
| S2 | Bind exact original owner bytes/identity, original supervisor identity/session and source/entry/evidence receipts. Distinguish immutable **historical** source hashes from the newly reviewed **current executor** hashes: adding a route/hook must not pretend the failed deployment used the new adapter. Preserve original authority; bind any intentional current adapter difference explicitly and narrowly. Candidate API/web/backend source must remain compatible with the original sealed built images and constructor qualification. |
| S3 | Admit only the exact approved audit prefix and finite inner `EXIT_NONZERO` readiness diagnostic, including the known worker start receipt. Reject any API/web start/submission, before/after-api or preservation stage, migration/publication/completion, existing recovery child/partial attempt, extra helper or unexplained mutation. Missing evidence is refusal, not permission to synthesize it. |
| S4 | Strict bounded engine parsing proves exactly one pending readonly readiness exec at seq980 and all predecessors settled0, with the permitted lifecycle prefix. Original journal remains byte-for-byte unchanged. Never label pending readiness as settled, swallow an unknown/mutating tail or expand a generic journal parser to admit uncertainty. |
| S5 | Observational `check` must not create a recovery directory, adoption/intent record, reserve/release/archive locks, start helpers/services, build/pull or publish. Any real inspection/readiness traffic is parent-only, bounded and correctly identified as live rather than offline. Import/default/help must remain inert. |
| S6 | Fresh applicability binds actual current namespace/daemon, topology/consumers, immutable images/config/pins, JWT authority without disclosure, retained-reference custody, clean-stopped API/web and **same exact running worker control+epoch**. Unchanged gateways remain unchanged; no gateway replacement or worker restart is allowed. Do not rely on PID/running status as readiness or an old receipt as a current observation. |
| S7 | Continue uses the existing supervisor `recover` action with the **new dedicated child**, not ordinary deploy/recover, and opens/reuses the existing OS-lock inode. It must establish exact original operation-lock authority under that lease. Reject busy/missing/replaced supervisor, foreign/replaced operation owner, stale review token and drift before adoption. No lock deletion/replacement or unsafe fallback. |
| S8 | Exclusive fsynced child/adoption and later intent records precede the mutations they authorize. Preserve original audit/journal/failure and snapshots. Every later boundary verifies original evidence, new source, owner, lease and current controls. Partial/ambiguous continuation HOLDS, does not auto-retry/restart/compensate or produce false completion. |
| S9 | Minimal adapter integration only: inspect the actual incremental import/facade/capability hook against the §7 baseline, not unrelated dirty GitHEAD changes. Reuse production boundary, snapshot/copy qualification, readiness, start, health, publication and custody/release primitives; retain their checks/deadlines. No widening of432, migrated-prestart recover, ordinary app/web, error sanitization or generic lock/history readers. Library/test seams must not become a CLI injection mechanism. |

### 9.4 Execution algorithm checklist — no worker restart, no migration

| ID | Required behavior / independent check |
|---|---|
| A1 | Re-check readiness of the already-resumed **same worker fullID/epoch**, using its sealed applicable runtime/resource/CVE contract. Do not replay its start. The old exit1 does not authorize relaxing the probe or ignoring current failure. Persisting fatal/exec/nonready results must HOLD before candidate API/web. Poll only the existing explicit retryable readiness condition within finite budgets. |
| A2 | Requalify original sealed fenced copies through production constructors/idempotence checks on disposable copies only. Auth/ledger/history/quota match the original no-migration expectations; no live migration, downgrade, restore, quota reset/refund or omission of held/unknown paid liabilities. Retained evidence must not gain SQLite sidecars/writes. |
| A3 | Under the same production fences, acquire a **fresh four-store baseline equality proof**, then before-api equality, before candidate API can start. Do not replace this with health, file size, row counts or historical author comments. The exact number/names of captures may follow the safe production route, but no necessary equality barrier may disappear. |
| A4 | Recreate/start candidate **API only** using its original sealed immutable image/effective recipe and existing `--no-deps --no-build --pull never` constraints. Record intent before dispatch; prove actual returned identity/control and API readiness; no dependency expansion, worker/gateway transition or migration replay. |
| A5 | After API: capture/compare all four stores against the qualified baseline and write the exact preservation evidence; only then start **web last**. A failed/uncertain API or failed equality must prevent web/publication. |
| A6 | Reuse final exact-peer health and bounded unauthenticated root/auth/readiness checks without provider/generation/scan/paid calls. Publish actual immutable pins/config and matching receipt only after preservation/health. Maintain reference custody and production completion/history-reader compatibility. |
| A7 | Original lock stays held through every validation, readiness, capture, start, equality, health and publication uncertainty. Archive only the exact owned lock after guarded published success and durable valid completion. Timeout, cancellation, persistence failure, source/owner/epoch drift or partial publication cannot claim released/ready/success or start a second attempt. All process/overall/output bounds remain finite. |

### 9.5 Bounded offline evidence checklist — new route only

Agent9's ready tests will be inspected **before execution** to confirm mkdtemp-owned fixture roots/stores, synthetic configuration before relevant imports, explicit fake engine/HTTP transports and no fallback to Docker/live/private environment. No fullroot/full UI/full suite or concurrent broad run is requested.

- **O1 positive integration:** new AF1327 route/check/CLI plus real production adapter/preservation seams over temporary fixture stores; same worker unchanged, exact two upgrades, fresh/before/after four-store checks, web last, valid custody completion and original-lock archival on success. Check has zero lifecycle/audit mutation. An algorithm-only spy test is useful but must not be mislabelled as full adapter/SQLite/runtime integration.
- **O2 exact admission negatives:** wrong nonce/source/adapter/owner/review, target/gateway mismatch, wrong full image/worker epoch/control, changed source/config/evidence, unexpected later-stage record, duplicate/partial recovery child, wrong failure diagnostic, seq980 replaced with mutation or another pending/settled tail. Refuse before adoption/start; preserve originals.
- **O3 safety barriers:** worker exec exit/nonready/fatal readiness; copied-store constructor/equality drift (including quota/held liabilities); before/after-api inequality; API unknown dispatch/readiness failure; web/publication failures; persistence/lease/deadline drift. Assert no later unauthorized step, retained HOLD and no invented journal settlement/completion.
- **O4 scope/no bypass:** no worker restart/gateway mutation/build/pull/migration/DB restore/provider call, no key/JWT/raw-error/hash leakage, no generalized432/prestart/parser/lock relaxation. Tests must exercise actual new guards, not remove admission predicates merely to obtain a green path. Any narrowly re-bound synthetic incident constants must be explicit and keep every production guard intact.
- **O5 evidence receipt:** record exact command, finite timeout, fresh result counts/failures, test/source hashes and precisely which seams are real vs fake. No green claim from an author comment alone. If only algorithm coverage is available, label it honestly and identify the uncovered adapter boundary rather than claim runtime or force an unrelated suite.

### 9.6 Separate exact-token review after parent check

Once source/offline review explicitly permits the new check, parent should return only its sanitized result: literal new review token, current source/adapter/entry selectors, nonce/targets/interruption/schema/no-migration scope, matched original evidence/pending-readonly classification, exact worker/control/epoch and stopped API/web eligibility, custody/publication-state qualification, lifecycle=false/no adoption, and any finite refusal. Do not paste private config, env, inspect output, store rows or key/JWT values.

Review must confirm the token belongs to **this AF1327 route and these reviewed frozen bytes**, not a historical source or another execution phase. No source/tests/config edits or operational drift may be silently carried between check and continue; the executor must rederive applicability under lease and reject mismatch. An eligible check does not prove the later worker readiness/fresh equality/publication will pass; those remain guarded runtime stages. A refusal produces HOLD, not automatic retries/guard relaxation.

### 9.7 Current checkpoint

**Source GO: NOT ISSUED. Offline GO: NOT ISSUED. Exact-token GO: NOT ISSUED.** Named `scripts/*1327*` files and an AF1327 adapter hook were not present at this discovery checkpoint, so there are no ready new bytes/test results to accept yet. Parent reports author2 is implementing the separate route and agent9 the new offline tests. Await their ready paths/freeze/evidence; this is an availability checkpoint, not a defect finding or a new runtime gate.

Only report32 was appended. No source/tests/tracker/runtime mutation, live check, Docker/HTTP/provider call, operational CLI execution or test execution occurred in this checklist step.

## 10. Ready AF1327 source + offline evidence review — GO for parent readonly check ONLY

### 10.1 Decision and exact frozen bytes

**SOURCE GO + OFFLINE EVIDENCE GO: parent may perform the new AF1327 observational `check` at the exact hashes below.** This supersedes §9.7's not-yet-ready checkpoint. It does **not** grant `continue`, adoption, service/helper mutation, publication, lock release or recovery-completed acceptance. Existing historical/general routes remain inapplicable.

| Reviewed file | Independently verified current SHA256 |
|---|---|
| `scripts/deploy-forward-af1327.mjs` | `d4830ec6d739d51c388eaff38d9d1142502369206ec46b2bccbe9885c578eca2` |
| `scripts/deploy-forward-af1327-cli.mjs` | `64f73b2ac633fd003df1d354d07af570cd93361948224c23dd3a073433b9effb` |
| `scripts/deploy-adapter.mjs` | `e2785c6a22296c88872515df9bf5d3794918232f912385ab09c0b355cde55360` |
| `scripts/deploy-forward-af1327.test.mjs` | `596d8c12ce5434d6a9b50b1f777fa6fe22be47dbd7c0ab5bada068414d330351` |

Reviewed reports33/34, the **complete new route/CLI/test file**, actual adapter facade and reused source/namespace/lease/readiness/snapshot/authority/release code. No finding blocks the **observational check** at these bytes. Actual incident applicability remains for the check to establish; no original private receipt/runtime state was read by reviewer8.

### 10.2 Source checklist disposition

`R` below means `scripts/deploy-forward-af1327.mjs`; `C` means its `-cli.mjs`; `D` means `scripts/deploy-adapter.mjs` at the reviewed hashes.

| Checklist | Verdict | Independent source basis |
|---|---|---|
| S1 exact new incident/scope | **PASS** | R:7–36,83–90,116–142; C:16–36. Current AF1327, source/original adapter/backend, exact api/web scope, history5/no-migration, full worker image/epoch and EXIT_NONZERO diagnostic are pinned. No432 gateway or old timeout assumptions. Published/desired ModuleAPI selection must both be7 and equal (R:159–160). |
| S2 historical vs new source authority | **PASS** | R:112–124,161–171,231–239. Original intent a440/source/backend are checked, original8 entry-source hashes remain required, and current adapter/code hashes enter a separate fresh review with explicit adapterDelta. Original intent is not rewritten. Backend contract independently recomputed here as `666df586fc5bda1065a8d0b987cc33d4176d005a8e87eb7c2ea1431f8fcdc0fb`. |
| S3 exact stage admission | **PASS** | R:26–36,94–142,149–158. Exact41-name prefix, no previous child, exact original failure/qualification/snapshot/helper/worker receipts; later start/publication/completion is excluded. Missing/wrong prefix refuses before engine/adoption. |
| S4 pending readonly journal | **PASS** | R:45–81. Exactly1959 rows:979 ordered submitted/settled0 pairs plus pending readiness seq980; allowlisted reads and exact10-mutation subsequence, no earlier service recreate. After resume only reviewed reads. Original pending status is explicitly retained, no original append/settlement repair. |
| S5 inert import/CLI; observational check | **PASS** | C:16–43,56–63; R returns at240–241 before copy qualification, mkdir/adoption/install/start. Earlier check path reads/seals source/config/evidence and performs bounded context/info/inspect/census/tag verification only. It does **not** run worker readiness, helpers or store constructors. Current worker readiness therefore remains unproved by an eligible check. Import/help/invalid-input behavior also independently rerun below. |
| S6 fresh current applicability | **PASS — source contract; runtime UNVERIFIED** | R:173–238 plus D:353–400. Full8-peer normative validation, original IDs/images/start epochs except documented resumed worker, clean-stopped API/web, daemon/topology/consumer checks, recipes/custody/retained refs and in-memory JWT match. Token binds newly validated current controls/process state. `historicalControls:false` is honest: it is **not** proof of historical raw-control equality. |
| S7 supervisor/owner/token | **PASS** | C:44–54 delegates only to existing supervisor `recover` with this dedicated child. R:92–114,236–242 requires same original inode identity, fresh different session for apply and exact owner/token. Existing supervisor source: recover opens existing inode without create fallback; owned inherited fd is verified. Check observes a free OS lease; it does not adopt the held operation lock. |
| S8 append-only recovery / held errors | **PASS** | R:143–158,217–262,281–284; D:1271–1279. Original proofs/stamps/owner/source are repeatedly verified; child creation is exclusive and parent fsynced; adoption/new journal are separate; service intents use production primitive. No automatic cleanup/retry/compensation. Failure can leave a partial child/HOLD, which excludes replay. |
| S9 minimal integration / no generic relaxation | **PASS — independent byte reconstruction** | D:24,1254–1281,1289 are the sole increment: new import, separately named facade, bounded export. Removing only these in memory reproduced the saved original adapter **byte-for-byte**, SHA `a440e33a0d7ae2bc060ee8cf6f55fab8fe299aa0b7440fdcfbeb796477aa81a6`. No GitHEAD comparison or unrelated dirty attribution. New start facade additionally limits names to api/web. Old432 and core/store/supervisor/custody hashes match frozen receipts. |

New constants contain the complete worker image and remaining diagnostic fields (signal:null/stdout0/stderr416), consistent with report33's parent-authority handoff. Their match to the actual private incident is enforced by the forthcoming check, not asserted as a fresh reviewer observation.

### 10.3 Algorithm checklist disposition

| Checklist | Verdict | Independent basis |
|---|---|---|
| A1 unchanged-worker readiness | **PASS** | R:264–265 calls unchanged D:919–933 readiness before any fresh helper/export; no worker start API is called and new start facade rejects it. Existing resource/CVE contract remains intact. Exec/fatal readiness errors throw; only explicit CHAIN_NOT_READY polls within existing bound. |
| A2 copy qualification / no migration | **PASS** | R:243–248 invokes production auth and three-store copy/idempotence qualification with migrate=false/migrateHistory=false and exact expected fingerprints. D store helper creates mkdtemp copies and runs constructors twice with synthetic validated policy; no original snapshot write/live migration. |
| A3 fresh + before-api barriers | **PASS** | R:266–270: new snapshots/fenced and four-store equality, durable fresh-original-equality, then before-api capture/equality. Production snapshots preserve sealed exports and history5. Both barriers precede API. |
| A4 exact API startup | **PASS** | R:271; D:1269 and935–959. Candidate API only, original immutable recipe, no-deps/no-build/pull-never, durable submission before dispatch, actual identity/readiness proof. |
| A5 after-api / web-last | **PASS** | R:272–274. After-api equality and durable preservation precede web start. Agent9's dispatch assertions and after-api quota-drift negative exercise this real boundary. |
| A6 health/publication/custody | **PASS** | R:274–280 invokes unchanged production health/publication/release after preservation; version7 remains7. Candidate/borrowed custody validated before adoption and again at completion. generationVerified=false remains explicit. |
| A7 lock/failure/deadlines | **PASS** | D:321–337,597–606,1050–1065,1271–1289. Existing bounded operation/process/lease enforcement retained; release requires published app, valid evidence/custody completion and owned lock; no rollback/unlock on catch. Positive fixture verifies lock held at both starts and exact inode archive at success; readiness/store faults retain lock. This is not actual incident completion evidence. |

### 10.4 Offline evidence — independently checked, not merely report-count acceptance

Independently read `test-results/completion20261111-forward-af1327-tests/run-2.tap`, `run-2-receipt.json`, final receipt, runner, all new test source and fixture setup/transport. Raw TAP contains all8 top-level tests +21 nested tests, **29 PASS /0 FAIL /0 cancelled /0 skipped /0 todo**, exit0, no unhandled/asynchronous-after-test failure markers; receipt bound600s, elapsed207.636s, no timeout.

A read-only Python verification independently established:

- Run2 before/after13 source/test records are identical, equal final-receipt testedSources and **all13 match current bytes**.
- **All11 listed evidence artifacts** match their recorded byte counts/SHA256, including raw run1/run2 TAP and source receipts; raw run2 aggregates agree with receipt.
- Saved baseline adapter really hashes to a440; removing precisely new import/facade/export from current adapter reconstructs that baseline byte-for-byte.
- Original432 route/CLI/test remain at their unchanged hashes; backend contract recomputation matches666d.

**Offline GO** is for the exercised new route at those hashes:

- O1: **PASS** actual production adapter/route over fake engine/HTTP and disposable real SQLite/export/constructor machinery. Genuine synthetic v6→v7 publication supplies custody for the failing v7→v7 two-target attempt and continuation; no fabricated success history. Real temp-owned supervisor/flock, successful fresh/before/after equality, api→web order, all non-target peers unchanged, original bytes preserved and exact lock inode archive are asserted.
- O2: **PASS for exercised admission cases**: wrong token/nonce/ack, occupied supervisor, forbidden API prefix, nonmatching failure, worker epoch, original source/adapter, captured source bytes, JWT and pending mutation. The algorithm after the exported constant block is asserted byte-identical in the temp copy; constants-only rebinding is necessary fixture substitution, **not authority to change the real incident**.
- O3: **PASS for exercised failure barriers**: current worker still exec-fails; fresh quota drift; after-API quota drift. Each asserts the intended finite code and actual reached boundary, no later forbidden startup/publication, original evidence preserved and lock held. This file does not separately inject every lease/persistence/publication/deadline failure; those existing production bodies are byte-unchanged and reviewed. No claim that29 tests exhaust all operational faults.
- O4: **PASS within scope**: production predicates retained; only fake external capabilities/source compilation and fixed temp constants substituted. Synthetic root/HOME/store paths are mkdtemp-owned; constructor child env is replaced and auth cfg installed before dynamic AuthStore import. Engine wrapper always receives fake executor callback; HTTP is explicit fake. No default Docker/provider/private-store fallback is selected by this test. CVE-specific/live-provider success is **not** covered or inferred.
- O5: **PASS** exact command/raw results/source stability retained. Initial run1 **18PASS/10FAIL with concurrent route change** is preserved and is **not accepted** as frozen evidence. Source/test inspection supports report34's diagnoses: occupied temp OS lease prevented intended observational negatives, and mismatched copied-module diagnostic identity obscured the injected readiness metadata. Final run retains/reaches those guards and exact diagnostic assertions; no production predicate was weakened to fix the tests.

The full29 runtime file was **not rerun** by reviewer8. Its complete raw/source-bound evidence was independently verified instead of duplicating the207-second fake-engine run.

### 10.5 Fresh independent bounded execution — inert only

After inspecting its complete source, reviewer8 ran the existing inert harness once in a clean replacement environment:

```sh
/usr/bin/env -i PATH=/usr/bin:/bin HOME=/Users/vsevolod/Documents/oldstartup/diplom/test-results/completion20261111-forward-af1327/inert-home /Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node test-results/completion20261111-forward-af1327/author-inert-validation.mjs
```

Tool bound15s. **Exit0;41 checks PASS; forbiddenAttempts0; actualAdapterCheck=false; supervisor=false; engine=false; network=false; privateState=false.** The harness denies subprocess/network/listener/DNS/fetch, private-state filesystem access and writes before dynamically importing route/CLI/adapter. It exercises inert help/parser/injected-factory errors, wrong-nonce adapter refusal before runtime and in-memory journal positives/negatives. Output was one JSON result (tool head/tail displayed the same line twice); this was **one41-check run, not82 tests**.

This fresh inert result adds no runtime readiness/preservation claim and executes no operational check. No full UI/root suite or real Docker/HTTP/provider was run.

### 10.6 Parent readonly-check permission and remaining separate gate

**GO for parent only, at §10.1 frozen source/test bytes, to invoke the observational entry from repository `diplom`:**

```sh
node scripts/deploy-forward-af1327-cli.mjs check --audit af1327a8c93fbd10f62c742c7ed2cd5d
```

This command is **LIVE observational inspection**, not an offline test; reviewer8 has **not** run it. It must not create/adopt a recovery child, mutate services/helpers/config, migrate or release the original operation lock. A finite refusal means HOLD/diagnose; do not substitute old routes, rewrite constants/receipts, relax guards or automatically continue/retry.

Return its actual sanitized JSON and confirm the frozen source selectors still match. The current source intentionally returns a bounded eligible/audit/review/phase/flags summary rather than raw authority/private inspect. A successful summary can be reviewed against this source contract and the fresh literal token without disclosing private state. **No additional private-data dump or unrelated suite is requested.**

**Exact-token/lifecycle GO: STILL NOT ISSUED.** No token has been provided/reviewed, no current worker probe or fresh actual four-store equality has been observed, and original416-byte stderr cause remains unknown. Even an eligible check does not prove those future guarded stages will pass. After separate token review, any continuation must rederive the exact same authority under the existing inherited supervisor and preserve HOLD until guarded published completion/owned-lock archival.

Only report32 was appended in this review. No source/tests/tracker/Git/private-state/runtime mutation occurred; no live check, Docker/HTTP/provider call or29-test rerun was performed.

## 11. Independent exact-token decision — GO for ONE parent continuation

### 11.1 Actual check result supplied by parent

Parent reports **exactly one** invocation of the authorized observational check, returning:

```json
{
  "ok": true,
  "eligible": true,
  "audit": "af1327a8c93fbd10f62c742c7ed2cd5d",
  "review": "ea9ff02833251f69acf4860e61489fadafd2fbc4f8168e79794939a1c8c21abe",
  "phase": "worker-resumed-no-gateway-replacement",
  "historicalControls": false,
  "restartWorker": false,
  "replaceGateway": false,
  "migrationReplay": false,
  "lifecycle": false
}
```

This is the parent's actual sanitized runtime result, **not an independent reviewer runtime observation or a fabricated test result**. Parent states source files were unchanged. Reviewer8 independently rehashed all13 run2 source/test paths again: **all match both frozen before/after receipts**, including route/CLI/adapter/test:

- Route `d4830ec6d739d51c388eaff38d9d1142502369206ec46b2bccbe9885c578eca2`.
- CLI `64f73b2ac633fd003df1d354d07af570cd93361948224c23dd3a073433b9effb`.
- Adapter `e2785c6a22296c88872515df9bf5d3794918232f912385ab09c0b355cde55360`.
- Test `596d8c12ce5434d6a9b50b1f777fa6fe22be47dbd7c0ab5bada068414d330351`.

Token is exactly64 lowercase hex characters. Format validation alone is not its approval: the substantive basis is the actual eligible check from the independently reviewed, still-identical executor and the previously accepted source-bound29/29 offline evidence plus fresh41-check inert result.

### 11.2 Sufficiency and exact decision

**EXACT-TOKEN GO for ONE parent-owned `continue` invocation**, exclusively for this nonce/token and the above frozen bytes. This supersedes §10.6's pending-token checkpoint. **No further private packet or invented full-product gate is required for this narrow permission.**

Reasons:

1. Actual result matches the new route's only eligible check phase, exact current nonce and explicit no-worker-restart/no-gateway-replacement/no-migration scope. It is not historical432, generic recover or terminalization.
2. Reviewed check computes the token only after exact original source/adapter/backend/prefix/failure/pending-readonly/supervisor/owner checks and fresh namespace/recipe/custody/publication/JWT qualification. Its authority binds current controls/source/entries, original evidence and lock/supervisor identities. Raw authority need not be disclosed to make the reviewed bounded result useful.
3. Reviewed continuation does **not trust the returned token alone**: it rederives current authority under the existing inherited supervisor, requires a fresh session and exact token match, verifies source/evidence/owner again, and refuses before adoption on mismatch. A stale/currently drifted check therefore does not authorize an unchecked mutation.
4. Readiness and actual store equality have **not** been promoted to already-proved facts. They remain executable barriers: unchanged worker readiness; original copy qualification; fresh + before-api four-store equality; API readiness; after-api equality/preservation; web-last; health/publication/valid custody completion; only then owned-lock archive. They are reasons the bounded continuation is safe to attempt, not a guarantee of successful recovery.

Parent-only command from repository `diplom`:

```sh
node scripts/deploy-forward-af1327-cli.mjs continue --audit af1327a8c93fbd10f62c742c7ed2cd5d --review ea9ff02833251f69acf4860e61489fadafd2fbc4f8168e79794939a1c8c21abe --ack-forward-only
```

**Execution budget:30minutes, parent invocation bounded to1800000ms.** The reviewed adapter also caps this route at1800000ms with existing finite per-process/readiness bounds. This is permission for **one CLI invocation**, not repeated attempts, background retries, a raised deadline or a second recovery child. Do not change source/tests/config or retarget constants between this approval and execution; existing apply-time guards remain authoritative if any drift occurs.

### 11.3 Unchanged hard boundaries / result acceptance

- No DB rollback/restore/reset, auth/history migration, schema/header downgrade, worker restart, gateway replacement, build/pull, provider/generation/scan call, old nonce, ordinary recover or guard relaxation is authorized.
- Original pending seq980 remains pending; original journal/failure/audit/snapshots and retained reference custody must remain preserved. No synthetic settlement or replacement owner/lock.
- Original operation lock is retained through the guarded recovery until successful publication and durable valid completion permit its exact owned inode archival. No manual release/deletion or assumed clearance from health/token alone.
- Any refusal, readiness/equality failure, uncertain dispatch, timeout or partial publication means **HOLD and preserve evidence; no automatic retry/compensation**. A late completion/archival-boundary error can leave evidence/lock at a terminal archive location; do not assert or repair its location from the outer error alone, and do not delete a guard to retry.
- This permission is **not recovery-success acceptance**. Parent must return the actual sanitized continuation outcome. Published completion/preservation/owned-lock archival may be acknowledged only from the matching guarded result/evidence; generation verification remains false. Persisting416-byte readiness failure may still stop the route safely.

Reviewer8 ran only a read-only public-source hash/token-format check for this decision and appended report32. **No live check/continue, Docker/HTTP/provider, operational script, test rerun, private-state read, Git/Flownix/status or source/test mutation was performed.** Parent remains the sole runtime operator.

## 12. ONE continuation failed — HOLD, diagnostic packet pending, NO RETRY

### 12.1 New operational fact, not yet an inner diagnosis

Parent reports the **single authorized exact-token continuation** finished exit1:

```json
{
  "ok": false,
  "code": "FORWARD_AF1327_REFUSED_OR_HOLD",
  "audit": "af1327a8c93fbd10f62c742c7ed2cd5d",
  "hold": true,
  "retry": false
}
```

**That one-invocation permission is consumed. Current disposition: HOLD; no retry, new check/continue, lock cleanup or source change is authorized here.** Parent is reading the existing child finite failure/tail and will return the next packet. Reviewer8 has not inspected that private state or independently observed this runtime attempt.

The generic output does **not** prove the new failure was worker readiness, that its byte counts match the original416, that no API/web operation occurred, or that a child/completion exists. Those are pending facts, not assumptions. It also does not establish data loss or rollback.

### 12.2 Exact source explanation for the generic CLI diagnostic

1. `scripts/deploy-forward-af1327.mjs:40–44` owns a route-local WeakMap. Only its own `need(...)` failures enter `forwardAf1327Diagnostic(error)`.
2. Adapter failures use a **different** private WeakMap. `scripts/deploy-adapter.mjs:49–64` brands its finite code and, for Docker transport errors, cause/exit/signal/stdoutBytes/stderrBytes. `request` at `:332–337` preserves these through `safeError`.
3. The new route's in-child catch correctly uses **both** domains: `forwardAf1327Diagnostic(error) ?? api.diagnostic(error)` when attempting `failure.json` (`deploy-forward-af1327.mjs:281–284`). The facade supplies `deployAdapterDiagnostic` (`deploy-adapter.mjs:1267`). It then rethrows the original error.
4. CLI catch, however, checks **only the route-local map** (`deploy-forward-af1327-cli.mjs:60–63`). An adapter-branded error or an unbranded import/filesystem/parse/copy/supervisor error therefore becomes the generic `FORWARD_AF1327_REFUSED_OR_HOLD`. The finite adapter diagnostic may still be available in the child receipt even though it is absent from stdout.
5. Raw Docker errors/stdout/stderr are deliberately discarded from the thrown transport exception; only owned finite diagnostic fields survive (`scripts/public-image-stand.mjs:76–115`). The generic response must not be “debugged” by printing raw exceptions/stack/env.

This identifies an **observability limitation in the outer CLI**, not the operational root cause and not authorization to patch/retry. Route-local guard errors normally retain their finite code; the generic fallback is consistent with a different diagnostic domain but does not uniquely identify which one.

**Persistence limits matter:** the child catch starts only at route `:263`. Token verification, copy qualification, child/adoption creation and install occur at `:242–262`, outside that catch. Failures there need not produce child `failure.json`. Even inside catch, writing failure is best-effort and may itself be refused on evidence/lease drift (`:282–283`). Absence of `failure.json` is not proof of no dispatch. Phase `qualified` alone also does not distinguish the first boundary from worker readiness.

### 12.3 Minimal next readonly packet — existing evidence, parent only

First return the following **nonsecret projection**, without running another operational CLI or modifying any evidence:

1. Does the exact child `forward-ready-worker-af1327` exist? Its sorted **names only**, and whether adoption exists/matches the approved nonce/review. Do not dump the full adoption/current authority/private inspect.
2. If present, child `failure.json` restricted to `version`, `phase`, finite `code`, `cause`, `exitCode`, `signal`, `stdoutBytes`, `stderrBytes`. If absent/unreadable, report that fact without raw filesystem error text.
3. A small bounded **child engine tail**, with sequence/submitted/settled/code/exit only; state whether there is an unresolved dispatch, its code, and whether any service/helper mutation was submitted. Keep the original seq980 journal separate and unchanged. Do not append a guessed settlement to either journal.
4. Existence and minimal stage facts only for `ready-worker.json`, fresh snapshot/equality, before-api snapshot, API submission/completion, after-api snapshot/preservation, web submission/completion, publication and original `complete.json`/archived-owner location. No store rows, snapshot contents, JWT or raw config.

This is sufficient to select the next diagnostic boundary. **No full inspect/env/log/store dump is required.** If records show a later mutation/partial publication, readiness-only diagnosis cannot stand in for reviewing that reached state. Preserve both lock locations/guards/evidence exactly; do not infer their actual location from the generic outer error.

### 12.4 Can a fixed worker probe diagnose without service lifecycle?

**In principle, a separately authorized one-shot exec in the same already-running exact worker can be observational with respect to service deployment and application stores:** it need not start/restart/recreate worker, invoke `runWorker`, open a ledger constructor, migrate or process a scan. But it is still a **LIVE process execution**, not offline evidence or automatically covered by the consumed continuation approval. No probe is run or newly authorized in this pending-packet step.

Source boundaries:

- Production probe assembly is `scripts/deploy-adapter.mjs:919–933`: existing Node/tsx invocation, optional operations/resource prelude, then the **published** CVE-selected or base readiness program. Exported `ADAPTER_READY_PROBE` alone is **not equivalent** when operations/CVE checks are applicable. Do not choose a weaker branch, different image or another process epoch to obtain a positive.
- Operations prelude (`:926`) checks zstd capability, public policy/check versions/limits and `publicResourceEnvelope`. The latter reads cgroup limits and `/tmp/trivy` directory/tmpfs metadata (`server/api/src/worker/worker-runtime.ts:42–50`). `runWorker` is a separate mutating execution path (`:52–98`) and must **not** be invoked for diagnosis.
- Base `chainReady` checks env **presence** and a heartbeat marker, then opens TCP connections to **`egress:8080` and `1.1.1.1:443`** (`server/api/src/scans/scan-readiness.ts:18–30`). Therefore the **full fixed readiness probe is not network-free**, even though it performs no provider/generation request. Under a zero-network authorization it cannot be run unchanged. No reviewer or parent should accidentally use host8080 as the target; these are the source's worker-namespace checks.
- Published CVE branch also verifies the existing public trust/bundle/cache contract (`scripts/refresh-public-cve.mjs:296–302`, `refresh-local-cve.mjs:171–181`). `preflightVulnDbBundle` is bounded read/hash/signature/freshness verification, not DB migration/scanning (`server/api/src/worker/vuln-db-bundle.ts:94–160`). Do not disclose paths/descriptor/error contents or alter mounts/limits/DB freshness to make it pass.

**Existing limitation:** the unchanged probe/CLI supplies no sanitized per-stage root-cause protocol. Its transport yields finite exec cause/exit/byte counts only. Base ordinary `chainReady=false` produces a typed not-ready result; its caught exception sets exit70. Static module-load/operations-prelude exceptions can instead surface as exit1, as can other top-level/CVE exceptions. Thus even repeated `exit1/stdout0/stderr416` would not uniquely prove RESOURCE_CONTRACT, missing zstd, an import failure or a CVE problem. Static imports may fail before any try/stage marker executes. Byte-count inference is not a diagnosis.

A real **sanitized stage classifier** would need a separately reviewed diagnostic capability, not merely rerunning the unchanged fixed probe or using `continue` as a diagnostic. Allowed conceptual output would be a closed stage/boolean/finite-outcome enum (runtime/bootstrap, module load, operations constants/zstd, resource envelope, heartbeat/chain, CVE/cache, success), with host-side exit/signal/byte counts and an explicit unclassified-bootstrap fallback. No `message`, stack, arbitrary `.code`, env values, paths, raw stdout/stderr or hashes of secret-bearing output. Source-exact full predicates must remain intact, dynamic-import instrumentation must not be mistaken for identical static-import behavior, and any resource-only/no-network subset cannot claim full readiness.

**Under the present “no new code/live” instruction, no such classifier is implemented/proposed as executable code and no command is approved here.** First consume the already-existing child packet. If it establishes a worker-readiness boundary, an exact parent-owned diagnostic can then be scoped/reviewed without any lifecycle retry; if it establishes another boundary, do not rerun worker readiness unnecessarily.

### 12.5 Pending disposition

**HOLD / NO RETRY.** Await only the minimal existing-evidence packet above. Source/offline algorithm results remain historical qualification of the reviewed bytes; they do not overwrite this failed operational attempt or establish current readiness/preservation. The original one-shot token is not reusable authority for a second attempt.

Only report32 was appended. Source/docs contracts/tests/Git/Flownix/runtime/state remain untouched; no new diagnostic code, test, Docker, HTTP/socket/provider call, operational CLI or private-state read was executed by reviewer8.

## 13. Actual child packet + assembled-program syntax check — syntax hypothesis NOT reproduced

### 13.1 Child facts now supplied by parent

Parent supplied the existing child's actual finite packet:

- Files **only** `adoption.json`, `engine.jsonl`, `failure.json`.
- Failure: version1, phase `qualified`, code `READINESS_EXEC_FAILED`, cause `EXIT_NONZERO`, exitCode1, signal:null, stdoutBytes0, stderrBytes416.
- Child engine seq19 is submitted/pending readonly `READINESS_EXEC_FAILED`; seq1–18 settled0.
- No child lifecycle/helper dispatch and no worker-ready/fresh snapshot/equality receipt. Therefore no new candidate API/web dispatch or publication in this continuation's supplied prefix.

This resolves §12's unknown inner boundary: **the continuation reached worker readiness and the exec failed, with the same finite exit/byte counts as the original attempt**. Adoption follows the route's original-copy qualification, but neither adoption nor this failure is proof of fresh actual four-store equality. The worker was not restarted by this route. These remain parent-provided operational facts, not a reviewer private-state/runtime observation.

The generic CLI result is explained by §12.2's diagnostic-domain mismatch: the detailed adapter diagnostic reached the child receipt while the outer CLI fell back to generic. **No retry/cleanup/source patch is authorized.** The existing child also means the route's exact-prefix/no-prior-child admission will not accept a second ordinary invocation.

### 13.2 Source-only reconstruction method

At parent's explicit request, reconstructed the program **in memory only** from current public source, without importing/executing any repository operational module:

1. Extracted the literal `READY_PROBE` template from `scripts/refresh-local-cve.mjs:171–181`.
2. Applied the two exact `PUBLIC_READY_PROBE` source replacements from `scripts/refresh-public-cve.mjs:299–302`: remove the localWorkerReady import and its condition.
3. Extracted/decoded `CVE_READY_CONDITION` and the exact replacement string from `scripts/deploy-adapter.mjs:307–310`; asserted exactly one matching condition, applied it and appended the source's closing newline/brace.
4. Extracted the exact operations worker prelude from adapter `:926`. Verified no template interpolation/escape decoding was needed in the extracted templates and that worker `gateway` is empty by the actual `name==='api'` branch (`:925`). Composed the exact `worker + gateway + (CVE ? cveReadyProbe() : ADAPTER_READY_PROBE)` alternatives from `:927`.
5. Sent each generated text on **stdin** to the fixed Node executable with **only `--check --input-type=module`**, clean replacement env `{PATH:'/usr/bin:/bin'}`, each child bound5s / tool bound30s. **No `-e`, `--import tsx`, module resolution, probe body, repository import, engine, network or filesystem-output execution.** No temp/program files were written.

Public source bindings checked during reconstruction:

| Source | SHA256 |
|---|---|
| `scripts/deploy-adapter.mjs` | `e2785c6a22296c88872515df9bf5d3794918232f912385ab09c0b355cde55360` |
| `scripts/refresh-public-cve.mjs` | `f429594f2bcfaf8e42d4182ff5baf0d78479807c58767792faf52ce9c1fc5dd8` |
| `scripts/refresh-local-cve.mjs` | `658e9307b05e3783686894eb1f90c113372063f6a830c93ad509b8c37b718d86` |

### 13.3 Actual bounded syntax results

All4 checks completed exit0, stdoutBytes0/stderrBytes0. No program body or imported target was executed.

| Worker assembly | UTF-8 bytes | SHA256 of exact assembled text | `node --check` |
|---|---:|---|---|
| No operations / base |208 |`7c347c42902a11db737ed885f8a549e828b74ed4f14d34573fb9922e71c2f441` |**PASS** |
| Operations / base |887 |`1311a3f5932e795c75451e058ccadcd2f2ceff5fc0be8b20cff2ea61d3039668` |**PASS** |
| No operations / CVE |1276 |`249a27af9010289cf564b813289e6a059b67e5b6474735c57f659af3f46a31ce` |**PASS** |
| **Operations + CVE, requested composite** |**1955** |`3be677d4545105bec4eb695df7510868690a061db439fe50775d2099deccffd5` |**PASS** |

The checker executable was `/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node`; this is host **syntax-only** evidence, not the worker's installed runtime/tsx qualification.

Binding inspection agrees with the parser:

- Worker prelude bindings `z`, `policy`, `checks`, `limits`, `publicResourceEnvelope` do not duplicate CVE imports `localDbTrustAnchorFromEnv`, `readDbTrustPublicKey`, `preflightVulnDbBundle`, `CURRENT_DB_POLICY`, `chainReady`, `lstat`.
- `const e` is introduced once. CVE `identity`, loop `n` and block `a`/`b` do not conflict with prelude imports. Object property `policy:CURRENT_DB_POLICY` is **not another lexical `policy` binding**.
- The `else{` inserted by cveReadyProbe is closed by its appended brace. Top-level ESM imports following the semicolon-terminated prelude are syntactically valid; their position alone is not a duplicate-import error.

**Independent finding: a SyntaxError/duplicate binding in the source-assembled worker program is NOT reproduced. Do not patch imports, rename bindings, remove resource/CVE checks or alter probe concatenation on the basis of this hypothesis.**

### 13.4 Root-cause limits and next smallest distinction

The supplied packet now proves a repeat at the **exec boundary**, not the exception inside Node. Syntax success of the composed string does **not** prove:

- that the exact1955-byte operations+CVE alternative was the actual container argv (published branch flags/program hash must match if that distinction is needed);
- worker Node/tsx bootstrap/package resolution success or named exports/syntax of the **imported files in the immutable worker image**;
- successful zstd/policy/resource-envelope evaluation, heartbeat/chain or CVE/trust/cache verification;
- an exact cause merely because both failures emitted416 stderr bytes.

Do not confuse parser success with executing the fixed full probe: runtime imports and all predicates remain deliberately unexecuted here. A transitive module/loader SyntaxError remains possible even though a syntax error in the composed input itself is not reproduced.

The next no-lifecycle distinction, if parent already has it, is **nonsecret published operations/CVE booleans plus exact fixed program byte count/SHA and runtime/bootstrap stage classification**. The assembled public-program hash is not a hash of secret stderr/env; do not hash or disclose those. If those fields were not captured, report unknown rather than replaying continue or inventing a stage. Current source's existing finite diagnostics cannot identify the failing runtime predicate from byte counts alone. Any new live diagnostic/classifier remains separately scoped/reviewed as described in §12.4; none is authorized/executed by this syntax step.

**Root cause beyond READINESS_EXEC_FAILED remains UNVERIFIED. HOLD / NO RETRY / NO PATCH.** Only report32 was appended. No production/test/source edit, operational module/probe execution, private data/env read, Docker/network/provider call, migration, Git or Flownix mutation occurred.

## 14. Independent diagnose-only review — GO for ONE literal parent invocation

### 14.1 Exact scope and frozen bytes

**SOURCE + OFFLINE GO for ONE parent-owned readonly diagnostic invocation only.** No recovery/continue/retry, service lifecycle, migration, lock release, source patch or provider/network readiness test is authorized. The recovery remains HOLD.

Full new script and test source were read, along with relevant worker-runtime/ledger/outbox/archive/trust source boundaries. Independently hashed before and after the focused offline run:

| File | Bytes | SHA256 |
|---|---:|---|
| `scripts/deploy-af1327-diagnose.mjs` |24256 |`48d8aaaedfa27e6ed25a81b2beeb93da4bfd2759d59c3b9b80ca1a3553eb8a1b` |
| `scripts/deploy-af1327-diagnose.test.mjs` |25678 |`7caadb1bac2f7d27b80661f906c1de720d3a8bf1ed882cc23b2b5fbfab71d418` |

All13 previously frozen source/test files, including AF1327 route/CLI/adapter and historical432, also match their accepted run2 hashes before/after this review. **No change to the recovery route/CLI/adapter was found.**

### 14.2 Complete source review — concrete safety properties

Line references below are to `scripts/deploy-af1327-diagnose.mjs` at the above SHA.

| Boundary | Verdict and source basis |
|---|---|
| Explicit fixed diagnostic only | **PASS** :15–26,296–307. Only literal `--check-readonly`; default/help inert; no audit/target/command/module/provider override. CLI errors collapse to finite own code/generic refusal, never raw exceptions. |
| Existing exact incident/failed-child admission | **PASS** :219–258. Exact original prefix plus exactly adoption/engine/failure child, owner identity, source/backend/schema5/no-migration scope, worker start receipts, original pending980 and child pending19; rejects repaired journal/later stages/foreign owner. Existing adoption hash, original/fresh session distinction and original supervisor/operation-lock identities are verified. No adoption/recovery child or completion is created. |
| Evidence/privacy preservation | **PASS** :29–76,224–261. Nonsecret selected receipts/journals and original route/CLI/adapter source are readonly-captured and repeatedly verified. Recipes/snapshot contents remain opaque metadata seals, not opened as stores; no private env/credential/JWT/log read is added. No write/rename/archive/delete method exists in the host diagnostic. Metadata seals are not a claim of fresh logical store equality. |
| Local authority and engine command scope | **PASS** :16,170–181,262–288. Literal desktop-linux endpoint, exact original daemon, fixed full worker ID. Only context/info/secret-stripped worker-inspect and one exact exec argv/program are admitted. No image build/pull, service start/stop/recreate, helper or arbitrary exec. Explicit client env does not forward ambient Docker context/env options. |
| Exact worker before/after | **PASS** :249–288. Requires a free existing supervisor inode observation, exact adoption-pinned worker image/Created/control/process epoch, safe running state, no restart, expected WorkingDir and labels. Env is removed by the Docker formatter **before** host projection; State.Error/Health.Log are not printed/read as diagnostic text. Worker and evidence are rechecked after exec even on a classified exec failure. This is not OS-lease adoption or historical-controls reconstruction. |
| Fixed program/no readiness or worker entrypoint | **PASS** :97–167,178. Exec is the existing worker's Node/tsx running only serialized fixed function. Application imports are dynamic fixed policy/runtime modules; the function calls only `publicResourceEnvelope`, not `runWorker`, `consumeOne`, `chainReady`, scanner, store constructor or CVE preflight. Resource function source reads4 cgroup controls and2 scratch metadata predicates, not application stores. Its imported modules contain worker/scan capabilities, but these are declarations, not requested entrypoints. |
| Network/subprocess/native/write tripwires | **PASS within documented trusted-code scope** :106–147. Before application imports, builtin default/prototype network/DNS/TLS/HTTP/UDP/thread/subprocess entrypoints are denied and ESM exports synchronized; fs reads/open constrained to source/package/cgroup paths and readonly flags; writes, fetch/WebSocket, dlopen/kill/chdir and arbitrary console/stdout/stderr are denied. Original stdout emitter is retained solely for the finite result. This is explicitly **not an OS sandbox**, and bootstrap precedes these guards; see limits below. |
| Raw output containment/strict finite protocol | **PASS** :183–212,267–305. Fake/real callback transport retains byte counts but passes empty stderr into error classification, discards raw failure bodies and emits finite transport cause only. Successful program output must be one small JSON line with exact keys, closed stages/failure enums and booleans/READ_FAILED; extra/raw/multiline/invalid output refuses without echoing it. Source program contains no env-value output. |
| Bounded ONE exec/no automation | **PASS** :214–218,263–295. Overall cooperative60s bound; exec≤15s, each Docker observation≤5s, bounded buffers; no loop/replay/recovery fallback. One exec is between two complete context/info/worker observations. On drift/protocol/guard/deadline failure, sanitized HOLD/no retry; no terminalization or lock manipulation. |

### 14.3 Fresh independent offline qualification — actual77/77 PASS

No separate new77-test artifact was present in the inspected public AF1327 evidence directories. Rather than accept the author count alone, reviewer8 executed **only this new, fully inspected offline test file**, once:

```sh
/usr/bin/env -i PATH=/usr/bin:/bin HOME=/Users/vsevolod/Documents/oldstartup/diplom/test-results/completion20261111-forward-af1327/inert-home /Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --test --test-concurrency=1 --test-reporter=tap scripts/deploy-af1327-diagnose.test.mjs
```

Tool bound60s. **Exit0; tests77, pass77, fail0, cancelled0, skipped0, todo0;15 top-level tests; TAP duration541.544291ms.** The code uses mkdtemp-owned receipt trees and opaque synthetic store/recipe canaries, fake Docker/callback transport and supervisor identity, VM-isolated module loader and the actual AST-extracted `publicResourceEnvelope` over synthetic kernel/tmpfs functions. The only real child in this file is Node **syntax check** of the embedded program, not its operational invocation. No real Docker, socket/provider, private data, DB constructor/store open or service process is executed by the offline tests.

Coverage actually read/exercised:

- Inert/default/strict marker parser; exact serialized program syntax; fixed imports and actual extracted resource predicate:4 cgroup reads +2 scratch metadata calls, no worker/chain/scan/store invocation.
- Module-stage failures; missing zstd; each7 limit mismatch; false envelope/read failure, all finite.
- Network/TLS/HTTP/HTTP2/DNS/UDP/threads, scanner subprocess, store/secret/release/fd reads, writes/native/fetch/log/stdout attempts blocked **before synthetic originals**. This is VM capability coverage, not a proof that arbitrary native/container code cannot bypass JS guards.
- Exact child journal; callback error/stdout/stderr containment; one fake exec, before/after context/daemon/control, original evidence/owner unchanged and no completion.
- Bootstrap/no-JSON result without replay; wrong endpoint/daemon/prefix/owner/source/failure/journal/worker ID/image/epoch/control/state/Env refuse; post-exec worker/evidence drift refuses.
- Extra/raw/multiline/bad finite output refuses; projection excludes Env and raw State.Error/Health.Log; no full readiness/entrypoint selector.

Post-test independent SHA verification: **all15 source/test paths match pre-test/frozen bytes**. No production/test file was changed, no broad/fullroot/UI/recovery29 suite was run, and no evidence output file was created by reviewer8. The focused test receipt is this report plus the actual terminal TAP result.

### 14.4 Important interpretation limits — not gates to invent success

1. `--import tsx` executes **before** the serialized function installs tripwires. The VM test models the function/loader, not the actual container's tsx bootstrap or complete imported runtime graph. A finite `loader:false / BOOTSTRAP_FAILURE` means no program JSON was obtained before exec failure; it is **not proof that tsx specifically is broken**. Timeout/no-output/other pre-protocol failure can share that classification.
2. Restrictive guards can themselves cause a legitimate transpiler/module/native import to fail. `sideEffectBlocked:true` must be treated as **diagnostic-induced blocking**, not proof of the original readiness root cause. In particular, denying dlopen can reject a native dependency reached during runtime-module import. Do not disable guards or retry automatically to make the stage pass.
3. `moduleStage:COMPLETE` with booleans describes this **resource-only** diagnostic in its guarded process. It does not run chainReady/TCP, CVE/trust/cache, provider readiness, a scan or four-store comparison. No `ok:true` from this script authorizes any deployment/recovery action or proves readiness. Module import failure without sideEffectBlocked can localize a category, not disclose the exact exception.
4. These are JS tripwires around fixed trusted source/image, not a general sandbox against malicious code or cached/native bootstrap capabilities. No arbitrary target/module/command is exposed. The parent remains sole operator; before/after checks detect but do not constitute an exclusive operational lease for the whole observation interval.
5. A timeout/transport/postcheck refusal is uncertain diagnostic outcome; do not infer that the exec never began or automatically run another one. Preserve all original/child evidence and locks. No old readiness journal entry is settled or rewritten by this diagnostic.

These limits are acceptable for **one bounded observational localization step**, not operational/root-cause success acceptance. No source patch or guard weakening is requested.

### 14.5 Explicit parent-only permission

**GO for exactly ONE invocation of the following literal command at §14.1 hashes:**

```sh
/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node scripts/deploy-af1327-diagnose.mjs --check-readonly
```

Parent invocation bounded60s; internal overall60s/exec15s bounds remain unchanged. Only parent executes; no parallel operational actor. Do not pass alternate root/home/factory/transport/command flags or change source/config between approval and execution. Return only the script's sanitized JSON. Any refusal/drift/timeout remains HOLD/no retry; no follow-on recovery or readiness probe is implicitly approved.

**Recovery HOLD / no lifecycle / no migration / no worker restart / no DB restore / no provider call remain in force.** Reviewer8 did not execute this diagnostic command, access private incident state or run any live Docker/network operation. Only report32 was appended; source/tests/Git/Flownix/runtime/state were not mutated.

## 15. ONE diagnostic returned — guard-triggered policy import, NOT original root-cause proof

### 15.1 Actual parent result

Parent reports the single authorized diagnostic completed with:

- `ok:true`, `observational:true`, `lifecycle:false`, `hold:true`, `retry:false`;
- `workerUnchanged:true`, `evidenceUnchanged:true`, both `originalSettlementUnknown:true` and `childSettlementUnknown:true`;
- diagnostic: `loader:true`, `moduleStage:POLICY_IMPORT_FAILED`, `failure:MODULE_FAILURE`, `zstdFunction:true`, `policy:null`, `checks:null`, `limits:null`, `resourceEnvelope:null`, `sideEffectBlocked:true`;
- stdoutBytes203, stderrBytes0.

These are **actual parent-provided sanitized results**, not independently observed runtime by reviewer8. The one diagnostic permission is consumed. **No repeat diagnostic, readiness run, recovery/continue, patch or guard relaxation is approved here.** Agent2 is performing source-only self-block analysis; reviewer8 does not duplicate implementation.

### 15.2 What this establishes — and does not

The serialized diagnostic body was reached, guard setup completed sufficiently to reach imports, zlib loaded and the observed worker runtime exposes `createZstdDecompress`. The next fixed policy import did not complete, and at least one diagnostic `deny()` tripwire fired. The policy/check/limits/envelope values are **unevaluated null**, not false or failed resource checks. Worker-runtime/resource evaluation was never reached by the successful program path.

**This is diagnostic-induced blocking evidence at the policy-load boundary, not proof that the original readiness program has a policy/import defect.** Existing code uses the same undifferentiated `deny()` for many capabilities (`deploy-af1327-diagnose.mjs:104,108–146`); its single flag does not identify the first operation, its caller or a stack. Static imports in the original probe and guarded dynamic imports in this diagnostic are different execution conditions. Neither this result nor the old416-byte counts authorizes a resource-limit/policy/binary change.

The parent result's unchanged-worker/evidence fields mean its reviewed before/after checks passed within this observation. They are not new store equality, uninterrupted historical uptime, readiness or recovery-publication proofs. The original seq980 and child seq19 remain unresolved readonly observations; neither has been repaired or settled by diagnosis.

### 15.3 Concrete source-only lead for agent2

Read the **complete current** `server/api/src/oci/public-image-policy.ts:1–75`: it has one `import type { ArchiveReceipt }` plus constant/object declarations and function definitions. The type import is erased by TypeScript; no runtime filesystem/network/provider/store/CVE or worker-start call occurs in this module's own top-level code. `PUBLIC_IMAGE_LIMITS` is a pure `Object.freeze` composition. This narrows the current-source self-block lead to **loading/resolution/transformation or another guard-triggering loader action before policy values are returned**, rather than policy business logic.

The diagnostic changes loader-visible capabilities **after tsx bootstrap** and before importing this `.ts` file:

- filesystem source/package path allowlist and readonly open restrictions (`diagnose:120–139`), blanket writes/watch denial (`:128–129`);
- child process/thread/network entrypoints denied (`:108–116`);
- native dlopen, console/stdout/stderr and process mutation denied (`:142–146`).

Any legitimate loader read/cache/transformation/native/thread/subprocess/log action crossing those restrictions can set the same flag. **No particular one is proved yet.** The public repository lockfile explicitly has `tsx@4.23.15` depending on `esbuild@0.28.2` (`pnpm-lock.yaml:13007–13012`); that gives a concrete loader implementation to inspect, not proof of the immutable worker's installed package/runtime state. API tsconfig has no extends chain (`server/api/tsconfig.json:1–19`), so do not claim a missing root-tsconfig allowlist entry caused this result without evidence.

**Exact next safe lead: agent2 should source/offline-localize the FIRST denied operation in the real pinned TypeScript-loader path**, rather than run this diagnostic again or broaden allowlists. A reproduction must exercise the relevant loader boundary; the existing77 VM tests deliberately replace `load()` and therefore cannot prove real tsx/esbuild has no required restricted I/O. A closed internal deny-category observation can distinguish source-read/cache-write/subprocess/thread/native/log classes without disclosing arguments/paths/error bodies. This is a proposed offline investigation boundary only: no classifier code, guard change, new live command or dependency execution was written/run by reviewer8 in this step.

Do not broadly permit `/tmp`, arbitrary filesystem reads/native loads/subprocesses/network, disable the guards, print raw stderr/env, or call chainReady/runWorker/CVE as a shortcut. If loader instrumentation is changed later, it needs its own narrowly source-bound evidence; a guard-induced outcome must not be promoted to actual readiness-root-cause evidence.

### 15.4 Guarded outage-remedy boundary — not another blind route

The operationally useful preserved fact remains: both failed attempts stopped **before fresh helpers or candidate API/web dispatch**, with no migration/publication. Preserve that known prefix and all original/child evidence; do not delete the child, invent settlement or reuse an old token to regain admission.

The next operational proposal must be a **specific remedy justified by the actual failure mechanism or separately proved published-old restoration safety**, not another generic forward retry. For any future exact continuation, it must explicitly account for the existing failed child and preserve original-copy/fresh four-store barriers, applicable worker readiness, API readiness, after-API equality, web-last, health/publication/custody and owned-lock archival. For a restoration alternative, exact old identities/current schema/data/binary/config compatibility and restoration health must be qualified separately; this diagnostic supplies none of that authority. No such route or lifecycle permission is granted now.

**Recovery HOLD; no further blind live routes.** Original readiness root cause is still UNVERIFIED. The immediate bounded work is the single source/offline loader self-block lead above, followed by a concrete guarded remedy review—not accepting outage as resolved or relabeling diagnostics as completion.

Only report32 was appended. Reviewer8 read public source/config/lockfile only; no source/test edit, dependency/probe execution, new test, live/Docker/network/provider/private-state access, migration, Git or Flownix mutation occurred.

## 16. Independent exact-original readiness observer review — GO for ONE parent observation, NOT lifecycle

### 16.1 New explicitly requested scope and exact hashes

Parent now explicitly requests one **unchanged original worker readiness program** observation, including its existing worker-namespace TCP checks to `egress:8080` and `1.1.1.1:443`, plus original readonly CVE/trust/cache verification. This is a new specific observational scope, not a repeat of the consumed self-guarded diagnostic or failed continuation. It is **not network-free**; no reviewer live execution occurs.

**SOURCE + OFFLINE GO for ONE parent-only invocation at these independently verified bytes:**

| File | Bytes | SHA256 |
|---|---:|---|
| `scripts/deploy-af1327-observe-ready.mjs` |22859 |`f8b8e33c29345010a65764fe4c41382164940227f164a3c7a87b26f7e4d6c4ff` |
| `scripts/deploy-af1327-observe-ready.test.mjs` |25654 |`70c4a0166048255785371995c3f2d5084293255f0f1cf9fe23fd9ddb18fdf3af` |

Read both files in full. Before/after the independent focused test, **all17 source/test hashes match**: these2 observer files, old diagnose/script test2, and prior13 frozen route/CLI/adapter/core/store/supervisor/custody/fixture/432 paths. No recovery/diagnose/adapter implementation was changed.

### 16.2 Exact uninstrumented program binding

Observer `:24–39` embeds the operations+CVE program and verifies length/hash at inert module initialization:

- **1955 UTF-8 bytes**.
- **SHA256 `3be677d4545105bec4eb695df7510868690a061db439fe50775d2099deccffd5`**.
- Independently extracted the literal without executing it and matched this exact binding.
- Focused test `:123–135` independently AST-extracts the worker prelude from the saved, SHA-verified original **a440** adapter and reconstructs PUBLIC_READY_PROBE/cveReadyProbe replacements from source, asserting byte-for-byte equality. It then invokes Node syntax-check only, without tsx/import/body execution.

No self-guards, dynamic-import wrapper, patched globals, relaxed predicates, renamed imports or new in-container classification code are inserted. The host observes the original program's result. This specifically avoids §15's diagnostic-induced policy import block; it does **not** assume that the original failure is now fixed.

### 16.3 Source review findings

Line references are to `scripts/deploy-af1327-observe-ready.mjs` at §16.1 SHA.

| Boundary | Independent verdict |
|---|---|
| Fixed inert entry | **PASS** :40–43,237–247. Default/help inert; only `--check-readonly`, no arbitrary incident/URL/module/command/factory argv. Main prints sanitized finite results/errors only. |
| Exact current failed prefix, owner and source | **PASS** :173–211. Requires original prefix plus the existing failed child with exactly adoption/engine/failure, original and child unresolved readonly journals, exact finite416 failure, history5/no migration, worker resume receipts, adoption hash/session/operation owner, source-bound route/CLI/adapter and existing supervisor identity. No admission of later API/web/helper/publication or repaired journals; no audit/lock write or adoption. |
| Exact local transport/ONE exec | **PASS** :90–118,212–229. Only fixed desktop-linux context, original daemon info, Env-free worker projection and exact fullID+original-program exec argv. Explicit client env, literal local endpoint, strict timeout/buffer/transport keys. No HTTP/URL transport in host wrapper, build/pull/start/stop/recreate/helper/arbitrary command or loop/retry. |
| Before/after worker/evidence | **PASS** :125–158,179–230. Opaque snapshots/recipes are metadata-sealed, selected nonsecret receipts/source byte-sealed; no SQLite/env/JWT/credential/log contents opened on host. Original adoption-pinned worker image/Created/control/epoch/safe running state and labels must match before and after. Context/daemon/worker and file/owner/supervisor checks are repeated around the single exec, including classified failures. No lock deletion/archive/clear or settlement append. |
| Finite stderr classifier | **PASS** :45–80,98–118,159–171. Only bounded exception-headline matching, first matching headline; emitted source/stack are not classified as contract throws. RESOURCE_CONTRACT/CVE_CONFIG require exact Error headline messages; export/syntax/loader categories have closed enums. Module output only public-image-policy/worker-runtime/OTHER; arbitrary error codes become OTHER, unknown stays UNKNOWN. No raw text/path/export name/stack/env/command or error object is returned. |
| Strict stdout | **PASS** :81–89,107–118,159–171. Only canonical single-line JSON for CHAIN_NOT_READY or ready=true with exact4 keys and shaped public bundle identities. Duplicate/extra/multiline/raw output, stderr-on-success or malformed identities cannot produce READY_JSON. Raw exec streams are suppressed inside callback before passing to transport errors/results. |
| Diagnostic result is held | **PASS** :229–235. Exactly one result after postchecks; emits READY_JSON, EXEC_FAILURE or PROTOCOL_FAILURE with finite fields and `hold:true/retry:false/lifecycle:false`. Never invokes recovery, release, new health/publication or another readiness exec, regardless of ready/not-ready/classification. |

**Classifier caveat:** this is a bounded interpretation of Node's exception headline, not a trace or general proof of causality. Unknown formats remain UNKNOWN. Module enum may localize a missing/exporting module but intentionally does not disclose an arbitrary specifier/export name; do not infer omitted details. `ok:true` means the observational wrapper/postchecks completed, not readiness or outage recovery.

### 16.4 Network/read boundaries of the exact program

The host wrapper adds no socket/HTTP/fetch path. Original program calls resource-envelope checks, chainReady, public DB trust/bundle preflight and cache `lstat`. As independently inspected earlier:

- `server/api/src/scans/scan-readiness.ts:18–30`: marker/env-presence checks and exactly TCP `egress:8080` + `1.1.1.1:443` (1s each). The former is the **worker's private gateway service**, not host/public `127.0.0.1:8080`; the latter is the original negative bypass check. This permission covers those exact existing tests only, not general egress/provider/registry acquisition.
- `worker-runtime.ts:42–50`: readonly cgroup and tmpfs/directory resource evidence. `runWorker`, consumeOne, scanner/entrypoint/store constructors are not invoked by this fixed program.
- `vuln-db-bundle.ts:94–160` and original READY_PROBE: readonly signed public bundle/trust/cache verification, not auth/history/quota/scan-ledger opens, migration or scan. The `ghcr.io/...` string is a signed expected identity comparison, not a fetch operation.

No provider generation/new scan/paid call, new store/database operation, altered limit/policy, worker restart or service lifecycle is authorized. Node/tsx may perform its ordinary transient loader/cache work; this is observation with respect to deployment/evidence/application stores, **not an OS-level zero-filesystem-write sandbox claim**. The immutable worker/image and unchanged original trusted program remain the execution basis.

### 16.5 Independent fresh offline evidence —100/100 PASS

Executed **only the fully inspected new observer test file**, once, in a clean replacement environment:

```sh
/usr/bin/env -i PATH=/usr/bin:/bin HOME=/Users/vsevolod/Documents/oldstartup/diplom/test-results/completion20261111-forward-af1327/inert-home /Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --test --test-concurrency=1 --test-reporter=tap scripts/deploy-af1327-observe-ready.test.mjs
```

Tool bound60s. **Exit0;100 tests PASS,0 fail/cancelled/skipped/todo;12 top-level tests; TAP duration765.885167ms.** All17 source/test hashes verified unchanged afterward. No new evidence file was written by reviewer8; actual terminal TAP plus this report record the result.

Tests use temporary synthetic receipt/store canaries and fake Docker callbacks, not the actual observer/worker/TCP/tsx/CVE program. The only real child is syntax-check of the public assembled string. Actual coverage includes:

- Exact original1955/a440 AST reconstruction and SHA; inert flags/override refusals.
- Headline classifier through both direct and real callback paths, source-echo false-positive prevention, first-headline behavior, closed code/module enums, arbitrary canary/path/URL/raw stderr/stdout/error non-disclosure.
- Canonical ready/not-ready protocols, duplicates/extra/raw/multiline/bad identities, stderr-on-success and timeout handling.
- Whole host graph with exactly context/info/inspect→ONE exec→context/info/inspect, preserving owner/evidence/no completion for ready, not-ready and failed exec alike.
- Foreign context/endpoint/daemon, worker identity/image/epoch/control/state/Env and original/child/source/adoption/journal drift refuse; post-exec authority/receipt drift holds after one exec.
- Static AST network contract confirms host has no HTTP/socket transport and chainReady's exact2 endpoints; original program has no runWorker/consumeOne/fetch/scanner calls.

This fresh100/100 result is **offline safety/algorithm evidence only**, not current readiness/root-cause/publication proof or a full-suite/container qualification.

### 16.6 Explicit ONE parent-only command and follow-up boundary

**GO for exactly ONE invocation, parent only, at §16.1 frozen hashes:**

```sh
/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node scripts/deploy-af1327-observe-ready.mjs --check-readonly
```

Parent invocation bound60s; internal total60s, single exec≤15s and each Docker observation≤5s remain intact. No parallel operational actor, source/config change, wrapper injection/override, additional probe, retry or continuation. Return only its finite sanitized JSON; never copy raw error/stack/inspect/env/logs.

A READY_JSON true result is still only this probe observation: observer validates public identity **shape**, not an independent host-side match to published CVE pins, and supplies no fresh four-store/API/web/publication/lock-release proof. A classified failure may establish a narrower original-program failure family without §15's instrumentation; no code/image/resource-policy repair is implied until the actual result is reviewed. Timeout/refusal/postcheck drift is uncertain outcome and remains HOLD, not permission to repeat.

**Recovery/lifecycle GO remains NOT ISSUED; failed continuation token and consumed diagnose permission remain non-reusable.** This new permission is only the explicitly requested original-program observation. Reviewer8 ran no live observer/probe, Docker/network/provider or private-state operation; only public-source hashing, the100-case fake offline file and this report32 append.

## 17. Prior UNKNOWN observation + classifier-only cache enum — GO for ONE additional classification observation

### 17.1 Actual previous result and purpose

Parent reports the authorized original-program observer returned classification **UNKNOWN / NONE / OTHER** with stderrBytes416. No raw exception bytes were supplied/read by reviewer8. **That result is not cache-identity proof** and is not retroactively relabelled here; the earlier observer's permission is consumed.

The original public program contains a specific previously unhandled `Error('cache')` literal at the cache symlink/device/inode invariant (`observe-ready.mjs:36`; derived from original READY_PROBE). The new request is to close that finite-classifier omission, then obtain **one separately authorized classification observation**. It is not a new recovery path, readiness acceptance, changed probe predicate or automatic retry on unchanged software.

### 17.2 Independently verified new bytes and exact increment

| File | Current SHA256 |
|---|---|
| `scripts/deploy-af1327-observe-ready.mjs` |`e0bfb8c98771cd216652061d1d4bae420b4f6dbda34d60172304080f8d52c182` |
| `scripts/deploy-af1327-observe-ready.test.mjs` |`01cb53324dbc70c7e91badf1bb95394d7d90e2b0f133b030afd324c174efffc8` |

Read current observer/classifier/guards and test increment. Independently reconstructed both accepted previous files **in memory**, without Git or editing source:

1. Remove exactly the added `CVE_CACHE_IDENTITY` category member and exactly the new `else if(message==='cache'&&kind==='Error')` classifier branch. The entire observer then hashes to prior **`f8b8e33c29345010a65764fe4c41382164940227f164a3c7a87b26f7e4d6c4ff`**.
2. Remove exactly10 new cache stderr cases and1 new whole-host-graph cache test. The entire test then hashes to prior **`70c4a0166048255785371995c3f2d5084293255f0f1cf9fe23fd9ddb18fdf3af`**.
3. Exact embedded program remains **1955 bytes / `3be677d4545105bec4eb695df7510868690a061db439fe50775d2099deccffd5`**. Thus argv, fixed fullID/context/daemon, admission, source/evidence/owner/epoch/postchecks, transport/raw-output containment, deadlines, TCP/CVE behavior and no-retry/lifecycle semantics are **byte-unchanged**, not merely claimed equivalent.
4. All17 reviewed source/test paths match expected hashes before/after the focused run: these2 new revisions plus15 unchanged prior files. Old diagnose, route/CLI/adapter and432 remain unchanged.

### 17.3 Classifier/privacy review

**PASS for this finite increment.** Current observer `:48,70–80` accepts the closed category and maps only a parsed exception headline whose kind is exactly `Error` and message exactly lowercase **`cache`**. It does not match source-code substrings, stack paths, prefix/suffix/trailing-space/case variants or TypeError. SyntaxError remains the existing SYNTAX category, not cache. First actual headline still wins.

Only constant `CVE_CACHE_IDENTITY` is added to the outward protocol. No actual exception text, code snippet, path, stack, environment, arbitrary export name or raw stdout/stderr is returned or persisted. The unchanged callback still suppresses raw streams before transport exceptions/results. The new whole-graph test proves the finite category survives protocol validation with `hold:true`, `retry:false`, `lifecycle:false` and unchanged original/child/owner evidence.

Even a future `CVE_CACHE_IDENTITY` result classifies the headline corresponding to the known cache-invariant family; it does **not** identify which of the3 checked cache paths or which symlink/device/inode comparison failed. It is not proof of DB corruption, wrong bundle content, unsafe schema or permission to remove the invariant/change mounts/restore data. Actual failure and a guarded remedy still need their own review.

### 17.4 Fresh independent121-case offline result

Ran only the updated, fully reviewed observer test file once, using the same clean replacement environment and fixed Node executable as §16:

```sh
/usr/bin/env -i PATH=/usr/bin:/bin HOME=/Users/vsevolod/Documents/oldstartup/diplom/test-results/completion20261111-forward-af1327/inert-home /Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --test --test-concurrency=1 --test-reporter=tap scripts/deploy-af1327-observe-ready.test.mjs
```

Tool bound60s. **Exit0;121 tests PASS,0 fail/cancelled/skipped/todo;13 top-level tests; TAP duration812.368209ms.** No tests were skipped/deleted. The prior100 remain;10 classifier cases also run through callback containment, plus1 full-graph cache test account for the added21.

New positive/negative cases include exact cache headline, source echo before a true headline, canary stack/body, prefix/suffix/trailing-space/case/type mismatches, SyntaxError retention, source echo without headline and first-headline precedence. All prior admission/one-exec/postcheck/timeout/protocol/canary/program-reconstruction/network-source tests remain. Temporary fake Docker/receipt fixtures only; Node syntax-check child does not execute original readiness/tsx/imports/TCP/CVE. Post-run hashing confirmed all17 paths stable. No source/test/evidence file was written by reviewer8 outside this report append.

### 17.5 Exact additional parent permission

**SOURCE + OFFLINE GO for ONE additional parent-only readonly classification invocation at §17.2 hashes:**

```sh
/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node scripts/deploy-af1327-observe-ready.mjs --check-readonly
```

Bound60s; same internal total60s/single exec15s and fixed context/daemon/worker/owner/postcheck guards. This **does execute the exact original full readiness body once again**—it is not offline reclassification of retained stderr. That body and its previously explicitly authorized private `egress:8080`/negative `1.1.1.1:443` TCP and readonly public CVE checks are unchanged. The bounded purpose is to distinguish a known literal omitted by the earlier finite classifier; no recovery progress or successful readiness is presumed.

Only parent executes, no parallel operational actor; no source/config or target changes, no raw exception bytes outside the callback, no automatic further observer/check/continue. Return only the revised observer's sanitized JSON. UNKNOWN remains UNKNOWN; refusal/timeout/drift remains HOLD. Do not infer cache from416 bytes or keep re-running to obtain a preferred category.

**Lifecycle/recovery GO: NOT ISSUED.** No service mutation/worker restart/migration/DB rollback/provider/new scan/evidence repair/lock release is authorized, even if this observation is ready or classifies cache. Failed continuation token and prior one-shot permissions remain consumed. Reviewer8 performed public-source/hash review and the121-case fake offline run only; no live/private-state/Docker/network/provider operation, source/test/Git/Flownix mutation occurred.

## 18. Final bounded observer revision — GO for ONE LAST original-program observation; resources mode NOT selected

### 18.1 Exact decision / scope supersession

**GO: choose `--check-readonly` for ONE LAST parent-owned classification observation.** This is the original fixed readiness program, not resource-snapshot mode, lifecycle or another recovery route. It addresses the remaining bounded producer-format gap (OCI/runc/Go/Node/esbuild/resource errors), not a presumption that the actual416-byte failure is OCI/resource/cache-related.

This permission **replaces any unconsumed observer permissions in §16/§17**; it is not an accumulated budget to invoke older revisions or both modes. It authorizes only the literal command in §18.6 at the final frozen hashes. **If the result is still UNKNOWN: STOP_OPERATOR_REQUIRED. No further enum growth, automatic retry, additional observer/resources call, or agent-created recovery route.** Source/code review of an actual classified result is not permission to mutate runtime.

### 18.2 Full source/test review and frozen hashes

Read the final observer and test files **in full**, including the new separate resource projection, both output protocols, mode dispatch, final-stop behavior, admission and transport. This revision is broader than §17's2-line cache-classifier change; it is not falsely described as that same tiny increment.

| File | Independently verified SHA256 |
|---|---|
| `scripts/deploy-af1327-observe-ready.mjs` |`5fc4b43af59fd2d04136fe91d5ee4b15ae292c94cc969587453395cac8875bc1` |
| `scripts/deploy-af1327-observe-ready.test.mjs` |`3b25a69c2547dc5951b0ade6116e35ddf4faf8bdc69de89c716e17670afaa53a` |

Before/after the fresh focused run, **all17 source/test paths matched expected hashes**: these2 final revisions and15 unchanged prior diagnose/route/CLI/adapter/core/store/supervisor/custody/fixture/432 paths. No production rollout/readiness predicate or old recovery/diagnose source was modified.

Source-only reconstruction (no import/body execution) independently confirms:

- Selected original ready body: **1955 bytes**, SHA **`3be677d4545105bec4eb695df7510868690a061db439fe50775d2099deccffd5`**, unchanged.
- Unselected resource body: **2232 bytes**, SHA **`dc11608a6f64ec8c45b44dff02338d33a5cecc08569154fcddb927ba6bfb670e`**. This was reconstructed from its serialized source; **no real cgroup was read**.

### 18.3 New finite-classifier review

**PASS for bounded observational classification**, observer `:85–149`:

- Closed outward categories/codes/module enums only. Added OCI_EXEC_FAILURE, RESOURCE_EXHAUSTED, WORKER_SPAWN_FAILURE, ESBUILD_TRANSFORM_FAILURE and ESBUILD_SERVICE_FAILURE; code space adds only EAGAIN/ENOMEM. Existing RESOURCE_CONTRACT/CVE_CONFIG/cache/export/syntax/loader handling remains.
- New raw-producer recognition is anchored to complete permitted lines: OCI/runc exec/create failure headers; known pthread/Go thread/newosproc/out-of-memory forms; Node EAGAIN/ENOMEM/worker-init; esbuild transform/service forms. Arbitrary messages containing those words or error codes are not substring matches.
- Whitespace-prefixed stack frames and overlong lines are ignored; first anchored exception/producer wins. Source echo/stack/path/canary tests exercise false-positive boundaries. Actual producer text, paths, counts embedded in messages, stack, error body or their hashes never leave the callback; only the fixed categories/codes survive.
- These are **producer/failure-family hints**, not proof of a particular limit or remedy. RESOURCE_EXHAUSTED does not identify container pids.max vs memory vs system threads/daemon limits. OCI_EXEC_FAILURE does not assert that a JS predicate ran. No code raises limits, restarts a process, edits mounts/cache or clears locks based on category.

UNKNOWN remains honest. The unchanged1955 body still contains the original predicates; the wrapper only classifies its existing result. No new in-container instrumentation or self-guards are inserted.

### 18.4 Admission, mode separation and ONE-exec proof

**PASS for the chosen ready mode**, observer `:176–183,264–344`:

- Original+failed-child exact-prefix/journals/failure/adoption/source/backend/no-migration/owner/supervisor bindings remain mandatory. Original seq980 and child seq19 remain unresolved; no new child, completion, settlement or audit/lock write exists.
- Exact local context/daemon and adoption-pinned full worker ID/image/control/epoch before and after still guard the one observation. Env-free projection, readonly metadata/selected receipt capture, source seals, fixed transport/env/argv and bounded buffers remain.
- Parser accepts only **one** literal flag. `--check-readonly` calls default `mode='ready'`; `--check-resources-readonly` explicitly selects resources; both flags/overrides/duplicates reject. `selectedExec` is chosen once, and there is exactly **one** `dispatch(selectedExec)` between before/after observations. No loop, fallback, second exec or automatic action follows any outcome.
- The resource branch uses only builtin fs and6 fixed cgroup-v2 metadata files, bounded readonly/no-follow opens, strict numeric/event projection or READ_FAILED. It has no tsx/app/env/network/store/CVE import. This branch was reviewed to ensure separation, **not authorized for live use here**.
- Resource counters are cumulative and include the observer process; a later snapshot cannot prove the cause of the earlier416-byte failure. Thus choose original-program classification, not a second cumulative resource probe.
- `finalDiagnostic:true` and `nextAction` explicitly select STOP_OPERATOR_REQUIRED for UNKNOWN/unreadable resource evidence; all other results are OPERATOR_REVIEW_ONLY, with hold=true/retry=false/lifecycle=false. These are human-facing disposition flags, not hidden lifecycle authority. CLI/guard/refusal/timeout also ends this permission; do not reinterpret it as permission to try the other mode.

Original program's previously explicit TCP scope remains only private worker `egress:8080` and negative `1.1.1.1:443`, plus original readonly public CVE/resource verification. No public host8080, provider/generation/new scan, registry fetch, app-store constructor/migration, service/helper start, DB restore or runtime policy change is authorized.

### 18.5 Fresh independent149-case offline result

Executed only the completely reviewed final observer test file once:

```sh
/usr/bin/env -i PATH=/usr/bin:/bin HOME=/Users/vsevolod/Documents/oldstartup/diplom/test-results/completion20261111-forward-af1327/inert-home /Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --test --test-concurrency=1 --test-reporter=tap scripts/deploy-af1327-observe-ready.test.mjs
```

Tool bound60s. **Exit0;149 tests PASS,0 fail/cancelled/skipped/todo;18 top-level tests; TAP duration900.6275ms.** All17 hashes remain stable afterward. No broad/root/UI/recovery suite was run.

Fresh evidence covers existing121 guards/classifier/protocol cases plus the closed producer/resource examples and negatives; actual original a440 AST/1955 reconstruction; strict resources schema/read-failure/unknown/duplicate/nonfinite cases; actual serialized resource body in a VM with fake builtin fs (6 owned fake reads/opens/closes, no real kernel); syntax-only child for each public program; explicit mutually-exclusive mode selection; exactly one fake exec per mode; no fallback; STOP_OPERATOR_REQUIRED on UNKNOWN; after-exec controls/evidence refusal. Fake Docker callbacks and mkdtemp receipt fixtures only. **Neither real worker program, tsx bootstrap, Docker, TCP, public CVE files nor real cgroup metadata were executed/read by reviewer8.**

This is source-bound offline safety evidence, not original-cause/current-readiness/outage-recovery proof. In particular, "likely OCI" remains a hypothesis until the actual finite observation says otherwise.

### 18.6 ONE LAST literal permission / stop rule

**Parent only, once, at §18.2 hashes, bound60s:**

```sh
/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node scripts/deploy-af1327-observe-ready.mjs --check-readonly
```

Do **not** invoke `--check-resources-readonly`, combine modes, change flags/root/target/source/config, run a second observer, or fall back on a recovery/check/continue command. Internal total60s/single exec15s/observation5s bounds remain unchanged. No parallel operational actor. Return only the script's sanitized JSON.

**UNKNOWN → STOP_OPERATOR_REQUIRED: preserve all locks/evidence, no more enum expansion, probes, retries or new agent routes.** A refusal/invalid protocol/timeout/drift also stops with uncertain diagnostic outcome rather than a retry. Known category or READY_JSON → human operator review only; neither grants lifecycle, worker restart, resource-limit change, cache repair, migration/DB restore, provider call, journal repair or lock release. Any concrete outage remedy requires its own evidence-based operator decision, not automatic continuation from this permission.

Reviewer8 issued no lifecycle GO and ran no live observation/private-state/engine/network/provider operation. Only public source/hash inspection, the149-case fake offline test and this report32 append occurred; source/tests/Git/Flownix/runtime were not mutated.

## 19. FINAL actual observation — STOP_OPERATOR_REQUIRED / operator handoff

### 19.1 Last parent observation, no further invocation authorized

Parent reports the **last permitted observation**, using frozen observer SHA `5fc4b43af59fd2d04136fe91d5ee4b15ae292c94cc969587453395cac8875bc1` and original program SHA `3be677d4545105bec4eb695df7510868690a061db439fe50775d2099deccffd5`, returned:

| Field | Actual parent-provided result |
|---|---|
| `ok`, `mode`, `observational` |true, ready, true |
| `lifecycle`, `hold`, `retry` |false, true, false |
| `workerUnchanged`, `evidenceUnchanged` |true, true |
| `finalDiagnostic`, `nextAction` |true, **STOP_OPERATOR_REQUIRED** |
| `originalSettlementUnknown`, `childSettlementUnknown` |true, true |
| Kind / classification |EXEC_FAILURE / **UNKNOWN / NONE / OTHER** |
| Exec exit / output counts |exit1 / stdoutBytes0 / stderrBytes416 |

This is the parent's actual sanitized operational result, **not independently observed runtime by reviewer8**. No additional transport fields, raw exception contents or cause are inferred beyond that packet.

**FINAL STOP accepted. All one-shot observation/diagnostic/continuation permissions are consumed or superseded. No more diagnostics, enum growth, retries, resources mode, recovery/check/continue routes, lifecycle actions or automatic source changes are authorized.** Reviewer8 has not run anything further for this final update; only this report is appended.

UNKNOWN remains UNKNOWN. The416-byte count does not prove cache identity, OCI/runc, resource exhaustion, Node/tsx/import, or any other proposed original root cause. Source/offline syntax/classifier results must not overwrite the actual failed result.

### 19.2 Current operational disposition — code qualification is NOT rollout completion

- Incident: `af1327a8c93fbd10f62c742c7ed2cd5d`, original app upgrades api/web, interrupted api/web/worker, history5/no migrations. Original switch and the single exact forward attempt failed at worker-readiness exec, before fresh helpers/candidate API/web/publication in the supplied confirmed prefixes.
- Child remains **failed adoption/failure evidence, not a successful recovery**. The last confirmed child packet contained `adoption.json`, `engine.jsonl`, `failure.json` only; no new ready/fresh-preservation/publication/completion receipt has been reported. Original seq980 and child seq19 remain preserved unresolved readonly submissions, not repaired settlements.
- Latest worker/evidence unchanged flags mean the reviewed before/after observations passed for that invocation. They **do not prove worker readiness, API/web serving, successful deployment, no outage, full fresh store preservation or a released operation lock**.
- **Fresh four-store export/equality was never reached in the exact forward continuation.** No fresh recovery preservation/published-success/owned-lock-release receipt exists in the supplied packet. Historical fenced snapshots/copy qualification and offline fixture preservation are not substitutes.
- **Operational status: HOLD / rollout incomplete and blocked / original readiness root cause unverified.** No deployed/new-healthy/fully-preserved/recovered/completed claim is made. Current source/task-code qualification can be complete within its scoped reports; **code done is not rollout done**. This report changes no tracker task/parent status.

### 19.3 Minimum operator handoff — no new agent commands

1. **Incident/evidence custody.** Parent remains sole deploy/operator. Preserve exact original operation owner/lock, existing supervisor inode, original+failed-child audit/journals, immutable old/candidate image references and retained snapshots. Do not clear/delete/replace locks/guards, remove the failed child, append fictional engine settlement, rewrite historical authority or reuse a consumed token. Report32 §§9–18 contain the exact source/identity/scope and validation receipts; no new broad packet or private store dump is requested.
2. **One missing distinguishing signal: actual sanitized error.** A human operator needs the real exception/producer headline/reason, safely redacted, not another inferred label from exit1/416. Use only an authorized existing private error channel/incident record if available. Provide the minimal nonsecret producer/exception type, distinguishing redacted reason and errno/code/module category; redact secrets/JWT/credentials/env values, private paths, URL credentials and unrelated data. Do not paste a raw stack, complete stderr, full inspect/config/argv, store rows or secret-bearing output/hash into the team report.
3. **Retention limit is explicit.** Reviewed callback transport intentionally discarded raw stderr after in-memory finite classification. The current receipts retain codes/counts, **not the missing raw416 bytes**; they cannot be reconstructed from a hash/count or invented from source. If no authorized existing channel retains the needed detail, record it unavailable. Acquiring new runtime evidence is a separate **human incident-management decision outside these exhausted agent permissions**, not permission to run another diagnostic/resources/readiness command or grow this classifier again.
4. **Recovery decision remains human-owned and separately authorized.** No DB rollback/restore/reset, auth/history migration/schema downgrade, quota/liability relabel/refund, worker restart, resource-limit/mount/cache repair, source deployment, service start or lock release is granted by this handoff. Do not weaken admission/preservation/readiness checks to escape HOLD. No further agent route is proposed; the operator must decide the guarded outage remedy from actual evidence under a separate explicit operational authorization.

**Terminal reviewer disposition: STOP_OPERATOR_REQUIRED.** Source/offline qualification retained; rollout not accepted. This final step performed no command/test/probe, live/Docker/network/provider/private-state access, source/test/Git/Flownix mutation or lifecycle action. Only report32 was appended.

## 20. New explicit operator authorization + actual bundle-preflight headline — subcause still pending

### 20.1 New evidence and authority, without rewriting the failed attempts

After §19, the user explicitly requested continued testing/deployment and the parent performed a **newly user-authorized operator investigation**, not reuse of an exhausted diagnostic grant. Parent reports the existing fixed observer's `execFile` callback was sanitized **in memory**, with the original fixed argv/program SHA `3be677d4545105bec4eb695df7510868690a061db439fe50775d2099deccffd5` (1955 bytes). Before/after worker and retained-evidence guards passed. The newly supplied minimal result is:

| Field | Actual parent-provided observation |
|---|---|
| Sanitized exception headline | **`Error: Vulnerability DB bundle preflight failed`** |
| Worker Node version | **v24.11.1** |
| Exec result | exit1, stdoutBytes0, stderrBytes416 |
| Worker / evidence | unchanged according to parent guards |
| Raw stderr / private environment or key read | parent reports raw stderr **not persisted**, no env/key read |

Reviewer8 did not execute or independently observe this runtime invocation. The new headline establishes the **bundle-preflight failure family in this reproduction**, not a freshness/signature/hash/path subcause. Matching416-byte counts alone still do not prove that every historical seq980/child-seq19 failure had the identical inner cause. The failed original and child records remain historical/unmodified.

The new user instruction supersedes §19's stop **for this separately authorized operator investigation**. It does **not** revive the consumed forward review token or old observer permissions, grant a retry of the failed child, or authorize a new lifecycle route. No literal new live command or lifecycle permission is issued by this source review.

### 20.2 Source localization and first-failure order

Inspected current public source, not actual public/private release files:

- `server/api/src/worker/vuln-db-bundle.ts:13,94–159`: all exceptions inside `preflightVulnDbBundle()` are caught and replaced by this exact generic headline. The implementation intentionally withholds paths, descriptor bytes, signature details and filesystem errors. Catching the public error or checking its416-byte rendering cannot recover the lost substage.
- `scripts/deploy-af1327-observe-ready.mjs:24–39` and `scripts/deploy-adapter.mjs:307–310,919–933`: in the fixed program, operations/zstd/resource checks precede CVE config/`chainReady()`, then public trust-key argument evaluation, then bundle preflight, then cache dev/inode checks. **For the newly reported invocation under that fixed assembly**, reaching this bundle headline is consistent with passing the preceding branch checks and not reaching the later cache comparison. It is not API/web readiness, fresh preservation, or overall deployment health.
- `server/api/src/worker/vuln-db-trust.ts:14–18,22–50`: invalid local trust fingerprint and public-anchor read/SPKI validation have **different** headlines. The key reader is evaluated before entering bundle preflight. It reads a bounded public PEM, rejects private PEM and pins Ed25519 SPKI. This packet does not justify reading any private signing key or changing trust.

| Ordered bundle gate | Source | What remains unresolved by the generic headline |
|---|---|---|
| Options / pins / real evaluation clock / key type | bundle `:98–108` | Exact expected signer/source/schema/pin syntax and argument consistency |
| Fixed release/db ancestry and bounded descriptor/signature reads | `:109–112`, helpers `:49–90` | Missing/unreadable/nonregular/symlink/oversize/changing files |
| Ed25519 signature and canonical descriptor / expected identity | `:113–137` | Signature, UTF-8/JSON/canonicalization, signer/source/schema/manifest/digest binding |
| Metadata bytes/hash and descriptor timestamp/schema equality | `:138–145` | Metadata integrity/shape or signed identity mismatch |
| Initial current-policy usability | `:146` | Timestamp validity, future skew, order/interval or actual14-day expiry |
| Expected artifact pin and complete bundle/DB hashes | `:147–153` | Pin mismatch or actual payload/cache DB bytes mismatch |
| Fresh real-clock policy at completion | `:154–155` | Crossing the usability deadline while hashing |

A failure before hashing cannot support a claim that the actual bundle/DB payload hashes were verified. Likewise, descriptor dates are not authenticated evidence until signature/canonical identity and metadata binding pass.

### 20.3 Exact freshness contract — no AGE inference or relaxation

`server/api/src/worker/cve-db-policy.mjs:3,16–26,33–51,71–74` defines the program's **`CURRENT_DB_POLICY = cve-db-updated-at-14d-v2`**, not the frozen legacy policy:

- Uses strict UTC timestamps with1–9 fractional digits and nanosecond comparisons. UpdatedAt/DownloadedAt cannot be more than5minutes in the future; DownloadedAt cannot precede UpdatedAt; NextUpdate must be after UpdatedAt and within7days of it.
- Refuses when **`now − UpdatedAt > 14days`**; the exact14-day boundary is still usable. Re-download does not rejuvenate UpdatedAt.
- Age greater than24h adds `DB_DATA_OLDER_THAN_24H`. `now >= NextUpdate` adds `DB_PUBLICATION_OVERDUE`. **Neither warning alone is public-policy refusal.** Legacy48h/24h/NextUpdate-expiry rules must not be substituted.
- Bundle checks policy both before and after payload hashing. Production must omit the isolated-test `options.now` override (`vuln-db-bundle.ts:23–24,105,146,155`).

Source regression coverage inspected, **not newly executed here**: `cve-db-policy.test.ts:6–24` covers14days±1ns/+1ms, no download rejuvenation, warnings, future/order/interval/clock constraints; `vuln-db-bundle.test.ts:168–205` covers coherent signed metadata, inclusive14days, legacy distinction and real-clock post-hash crossing. These tests do not establish current mounted release dates or incident expiry.

**Current temporal verdict: UNVERIFIED.** No actual descriptor/metadata timestamps or evaluated policy result were supplied. Even `DbUsabilityError` alone would not uniquely mean age: several malformed/skew/order/interval predicates produce that same class. Do not widen age, spoof the clock, edit/re-sign timestamps, apply legacy exceptions, skip signature/hash validation, or turn warnings into a blocker to fit a hypothesis.

### 20.4 Existing readonly status/verifier capability versus the required signal

| Existing source capability | Readonly meaning / applicability | Can it distinguish this worker bundle failure? |
|---|---|---|
| `schedule-public-cve.mjs` status (`:22–66,68–85`; shared scheduler `schedule-local-cve.mjs:152–172`) | Validates public binding/integration and exact installed launchd job, calls `launchctl print`, optionally renders **retained** `cve-refresh-status.json` as bounded state/times/outcome/manifest or refresh phase/HOLD. Status branch does not acquire the operation lock, create a scheduler record, refresh or bootstrap. Requires the existing expected plist/job; absence is not a bundle diagnosis. | **No.** It does not run worker-mounted bundle verification, evaluate current policy, or expose current preflight substage. Historical `completed`/`unchanged`/`readiness` does not mean current usability. Useful chronology only if parent already has that sanitized record; no extra status invocation needed merely to rediscover a generic phase. |
| Public main status, `public-cve-bridge-runtime.mjs:178–239` | Inspects pinned namespace; explicitly reports existing shared HOLD and generation unverified. `status` does not acquire its stop-branch lock. | **No.** Container states/structural public binding are not bundle signature/hash/freshness evidence. It may refuse other namespace conditions rather than diagnose this subcause. |
| Deploy status, `deploy-adapter.mjs:414–421` | Returns shared HOLD and namespace service running/healthy projections. | **No.** No bundle substage/current usability result. |
| Host verifier, `verify-local-cve.mjs:24–42` | Calls real trust/bundle/current policy with fixed supplied host release pins; returns authenticated usability **on success**; no scan/admission. | **No failure-code advantage:** catch collapses failure again. A host path does not by itself prove the same worker-mounted view/epoch. Do not run a second broad verifier as if it were a distinguishing status. |
| `validatePublicImageCveRelease`, `public-image-stand-profile.mjs:57–75`; `loadPublicBinding`, `refresh-public-cve.mjs:183–198` | Structure/layout/public-SPKI and canonical binding/overlay validation; no private key read. | **No.** Source explicitly delegates runtime freshness/authentication to backend verification. Passing structure does not pass signature/content hashes/age. |

Relevant existing scheduler tests inspected, **not rerun**: `test_schedule_public_cve.mjs:83–104` preserves prior status bytes/inode on shared HOLD; `:167–191` excludes arbitrary status/error/env output; `:239–264` exercises observational status with one fake `launchctl print`, no receipt/lock creation. In particular, a refresh denied before obtaining its shared lock leaves the previous scheduler record unchanged (`schedule-local-cve.mjs:129–144`); an old success is not evidence that refresh ran during this deployment lock.

### 20.5 Smallest useful next observation — review agent2's stage observer, not another readiness retry

**Recommendation: qualify one fixed readonly bundle-stage observation against the same AF1327 worker, then have parent obtain its finite first-failure result under separate explicit permission.** This is the known missing distinction, not a new full-product gate. Agent2 owns the proposed observer/fix and agent9 its regressions; reviewer8 authors neither production nor diagnostic code here.

Acceptance boundaries for that ready source/evidence:

1. Retain the established exact incident, daemon/context, worker fullID/image/process epoch and original+failed-child owner/lock/evidence before/after guards. No evidence/journal writes, synthetic settlement, child deletion, lock adoption/removal or service start/stop/recreate. One bounded exec only, no retry/fallback and no general recovery selector.
2. Inspect only fixed mounted **public** release/signature/metadata/payload and public trust paths required by the real verifier. No host-private key/env file, full inspect/env dump, SQLite store open, provider/scanner, download/refresh/signing, cache repair or chainReady/network rerun. Expected nonsecret pins may be consumed internally exactly as the original verifier does; do not serialize process environment.
3. Follow the real canonical/signature/pin/NOFOLLOW/bounds/TOCTOU/hash gates and **CURRENT14d policy at real time**, in the same order. Emit fixed first-failure stage plus finite code/booleans; no raw exception/stack/path/descriptor/PEM, stdout/stderr echo or arbitrary text. If current production catch cannot expose a substage, source-reviewed observation must preserve/characterize the predicates rather than inventing a code from its generic Error. No observer PASS may substitute for production readiness.
4. For a specific `AGE` conclusion, establish authenticated descriptor + metadata binding and valid timestamp/skew/order/interval predicates first, then the real `>14days` comparison. Prefer calling the real policy function; if diagnostics mirror predicates to split its generic failure, offline parity must cover exact boundaries/invalid calendars/nanoseconds and no clock override. Otherwise report only `DB_POLICY_UNUSABLE`, not falsely precise age. Mark later hash/cache/readiness stages **not reached**, not PASS.
5. Minimal returned packet: existing incident/program and new observer source binding, worker/evidence unchanged guards, finite first-failing stage/code, which preceding authentication/metadata/policy checks actually completed, current-policy ID and real evaluation time; only bounded authenticated public timestamps/usableUntil if necessary and explicitly selected. Preserve unknown transport/settlement as unknown. Do not ask for raw416 bytes again.

**No new literal command is approved yet:** ready code, exact hashes and agent9's bounded synthetic tests are still to be independently reviewed. This is GO for the diagnostic direction, not a blind re-exec of program3be677, old token reuse, a refresh grant or lifecycle GO.

### 20.6 Outage-remedy boundary after the distinguishing result

- Ordinary `refresh-public-cve.mjs` is **not readonly** and is not an alternate lock-adoption route. It acquires the same shared lock (`:430–454`; `public-image-stand.mjs:321–325` refuses an existing lock). Discovery/network, staging/signing, fencing/preservation/activation/readiness belong to its separate protocol (`:531–575` onward); even `--stage-only` is not a status command. It must not be used now to bypass the retained deployment owner or failed child.
- If actual expiry is established, the remedy must qualify a genuinely usable authenticated public release and its mount/pin transition **under separately reviewed current-incident ownership/preservation**, not extend age or re-sign old dates. If another gate fails, fix that proven cause and test its regression; do not refresh just because the generic headline mentions a bundle. No replacement/recovery implementation is selected before the result.
- Published-old compensation remains only a **conditional alternative**, not permission: require actual retained old identities, clean stopped state, current schema/data/binary compatibility, exact preserved publications and readiness applicability. An expired/misbound public DB shared with old binaries is not repaired merely by starting old API/web. A restored-held/degraded service is distinct from fully ready/published recovery.
- Original unresolved seq980 and child seq19/readiness failure remain preserved. The current supplied confirmed child file set is still `adoption.json`, `engine.jsonl`, `failure.json` only. No new ready/helper/fresh four-store equality/API/web/publication/completion receipt was supplied. Latest operational status remains **ready=false, locked=true; rollout incomplete / lifecycle HOLD**. Do not claim deployed, healthy or freshly preserved all stores.

This update used file/search tools only. No tests/terminal/probes, Docker/live/network/provider/private runtime/env/key/store access, production/test/Git/Flownix mutation or operational action was performed. **Only report32 was appended.**

## 21. Independent new bundle observer review — GO for ONE parent DATES observation ONLY

### 21.1 Decision and exact independently checked bytes

**GO for exactly ONE parent-only `--dates-readonly` invocation of the new observer below.** No source finding blocks this bounded authenticated-date observation. **NOT GO for `--stage-readonly`, old original readiness retry, refresh, failed-child continuation, compensation, service lifecycle, publication or lock release.** This permission belongs to the new user-authorized operator investigation in §20, not an old consumed grant.

Read the complete new observer (277 lines) and complete test (247 lines), then independently ran one **inert, source-only** command: SHA256 of the eight listed source/test files, `buildBundleProgram('dates')` + `plan.verify()`, CLI parsing of the selected dates flag, and generated-program `node --check --input-type=module`. The entrypoint/live observer was **not** invoked. No operational config/private path was opened; no runtime module, public key or bundle was read.

| Frozen input | Independently observed SHA256 |
|---|---|
| `scripts/deploy-af1327-bundle-observe.mjs` | `b5e3c88bedbefa967483f63fd459e612b5c5e74c368cd8d1dba20cb4fd93181f` |
| `scripts/deploy-af1327-bundle-observe.test.mjs` | `f0f99fdb835e797bda0da520eee92a57e35b6c134fbdc1cb2963166ca435607d` |
| `scripts/deploy-forward-af1327.mjs` — unchanged route | `d4830ec6d739d51c388eaff38d9d1142502369206ec46b2bccbe9885c578eca2` |
| `scripts/deploy-forward-af1327-cli.mjs` — unchanged CLI | `64f73b2ac633fd003df1d354d07af570cd93361948224c23dd3a073433b9effb` |
| `scripts/deploy-adapter.mjs` — unchanged adapter | `e2785c6a22296c88872515df9bf5d3794918232f912385ab09c0b355cde55360` |
| `server/api/src/worker/vuln-db-bundle.ts` | `fc5501614adf7f421b1e06e7e25a61976141ffb1466917c7e1ee41fa36338f67` |
| `server/api/src/worker/cve-db-policy.mjs` | `685829a0c33509dbf115bd8cd60489ee72358f8181c44649448baa6408088207` |
| `server/api/src/worker/vuln-db-trust.ts` | `792837b8bc360a8ed20188f06f1e3c08c6e4603f6bf6142d583f5182b0116ae9` |

Independent generated **dates** program: **22524 UTF-8 bytes**, SHA256 **`98f99df18fdcebf90b6839079d7c976abeda07a0363b123a6fb2b787dc82f252`**. Syntax **PASS**, exit0, signal null, stdout0/stderr0. Host Node for this inert check: exact `/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node`; this is not a claim of successful worker Node24 imports/runtime.

AST proof actually returned original/recovered SHA `fc550161…338f67`,32 original statements,20 stage assignments, `predicatesChanged:false`, `genericFailureUnchanged:true`. Reverse-edit equality proves the instrumented full-preflight baseline recovery. **Dates is separately constructed and intentionally narrower**, not an unchanged full-preflight call; its predicates and call path were independently inspected below.

### 21.2 Selected-mode behavior and limits — all applicable source checks PASS

| Check | Independent disposition / exact source |
|---|---|
| Only dates mode selected | **PASS.** Parser permits one mutually exclusive literal flag (`:266–270`); selected program embeds `mode='dates'` and calls only `__af1327Dates` (`:113,118–126`). No fallback to full stage/readiness mode. Presence of an exported full-preflight function in the data module is not its execution. |
| Public worker source binding before reads/imports | **PASS.** Fixed three `/app/server/api/src/worker/…` files are bounded readonly/NOFOLLOW-opened and hash-compared before CVE config or trust/module import (`:94–108`). Host source SHA/fences also bind the generated copy (`:118–127`). Mismatch returns a finite failure; no patch/copy-to-container. |
| Actual public trust reader | **PASS.** Calls the hash-bound real `localDbTrustAnchorFromEnv()` / `readDbTrustPublicKey()` (`:105–106`), not a replacement/always-true verifier. Only public PEM path/SPKI validation, no signing/private key. Expected nonsecret CVE configuration is consumed internally, not dumped. |
| Signature / canonical identity / metadata | **PASS.** AST copies the original32-statement preflight prefix up to initial freshness; retains bounded descriptor/signature reads, real Ed25519 verification, UTF-8/JSON canonicalization, signer/source/schema/manifest bindings and metadata hash/timestamp/schema equality. Artifact **pin binding** is copied explicitly before the dates result (`:70–82`). It does not equate a matched expected digest string with payload hash verification. |
| Real current temporal policy, no age relaxation | **PASS.** Real `timestampNs` validates all three public timestamp strings before emission; real `evaluateDbPolicy(descriptor, CURRENT_DB_POLICY, Date.now())` produces `policyUsable` (`:78–84`). Production options contain no test clock (`:109–111`). `policyUsable:false` alone means unusable under that policy, **not uniquely AGE**; selected authenticated dates + observation UTC allow the exact predicate to be adjudicated without another probe. |
| No large bundle/DB reads | **PASS.** Dates returns before the original artifact/DB reads/hashes. Only descriptor,64-byte signature and metadata are opened by that call; helper functions for large hashing are defined but not called. Result explicitly includes `integrityComplete:false`. No `bundle.bin`/`trivy.db` payload hash, cache-inode proof, scanner coverage, admission or readiness claim is permitted. |
| No chain/network/store/lifecycle | **PASS.** Selected generated body imports only builtins, public trust, hash-bound bundle-copy and pure policy. It does not import/call chainReady, worker-runtime/runWorker, TCP/fetch/provider/scanner, a DB constructor or refresh/signing helper. Fixed worker exec creates an observation process only, not a worker service restart. |
| Original + failed-child admission/evidence retained | **PASS.** Exact original+child+lock file sets, owner, schema5/no-migration scope, original/child unresolved journals, adoption digest, source/adapter custody, supervisor inode and exact worker authority are checked (`:197–235`). Existing `directory/capture/metadataSeal` guards preserve their prior implementation. Snapshot/store files are metadata-sealed, not content-opened. No receipt/journal/lock write or synthetic settlement. |
| Fixed context/daemon/worker before **and after** | **PASS.** Only allowlisted context inspect, daemon ID projection, safe fixed worker projection and the fixed exec exist (`:140–160,239–260`). Rechecks exact epoch/control/mount/image and process-safe projection, with no full Env export; drift refuses. |
| Bounded transport / no raw output leak | **PASS.** One exec max15s; context/info/inspect max5s each; total monotonic60s. Output cap65536; only strict≤2048-byte canonical fixed-schema JSON admitted (`:129–160,200–201,239–264`). Raw stderr/exception/argv details are suppressed in memory, counts retained, no raw persistence or echo. |

The artifact-binding check is intentionally moved into the dates-only prefix before reporting policy usability; dates-mode failure order is therefore **not** a full reproduction of every original preflight stage. This does not weaken any production check or authorize bypass: successful observation is labelled `AUTHENTICATED_DATES_ONLY`, and incomplete payload integrity is explicit. If it returns a finite stage failure, report that selected observer's failed gate, not an invented full-preflight PASS.

The parent-provided manifest `b2809ce1…` / artifact `8ad713…` are **abbreviated hints, not new exact pins independently verified here**. No host release path/raw private profile is needed for this worker-mounted dates observation: it uses the exact adopted worker projection and the same configured nonsecret expected pins as the original program. It emits matched-pin booleans, not environment/profile contents.

### 21.3 Offline evidence inspected, without duplicate whole-package execution

User/author reports **24/24 offline PASS** at the exact test hash above. Reviewer8 inspected every case and synthetic/fake-engine boundary; did **not** rerun or independently claim that24-test execution/TAP receipt. No retained raw TAP path was supplied/read. The new independent execution in §21.1 was only inert SHA/program/parse/syntax.

Relevant substantive test source:

- `:23–60,104–124`: real Ed25519/crypto over mkdtemp-owned synthetic files; original/instrumented full-preflight parity; successful dates opens **exactly descriptor/signature/metadata**, not payloads; expected-artifact pin mismatch; coherent signed15-day dates are authenticated but policy-unusable while original verifier still rejects.
- `:62–102`: reversible AST/source hash, both program syntax checks; exact admission/guard/projection sections compared to prior observer; source mismatch occurs before config/trust/app imports and exports no canary.
- `:126–147`: signature/descriptor/metadata/artifact/DB/missing-file failures and generic outward error preservation; untrusted/invalid date text is never emitted as dates.
- `:149–158`: strict schema/canaries, exclusive CLI, no configurable path/clock, inert help and safe generic refusal.
- `:160–247`: exact synthetic incident/temp evidence and injected fake Docker callback; one exec bracketed by context/info/worker checks; post-exec context/daemon/worker drift; extra child evidence refuses before dispatch; raw stdout/stderr canaries suppressed; lifecycle/modified program argv rejected.

These source cases + fresh independent frozen-byte/syntax/proof checks are sufficient for **one readonly dates observation**. They are not a live module/import/readiness proof, full product acceptance, actual bundle usability or recovery success. No additional full24/root/UI suite is required for this narrow permission.

### 21.4 Exact ONE parent-only permission and result interpretation

From working directory `/Users/vsevolod/Documents/oldstartup/diplom`, parent alone may run **once**, with §21.1 observer/test/source/program hashes still frozen:

```sh
/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node scripts/deploy-af1327-bundle-observe.mjs --dates-readonly
```

No extra args, shell wrapper changing mode/program, stage flag, environment/secret dump, automatic retry/fallback or concurrent mutation. No worker restart, provider/network, refresh, store operation, failed-child continuation or lock change is authorized. The command internally binds the current exact owner/child/worker state and must refuse drift; do not relax it to obtain output. The15s exec/60s total bounds stay unchanged. Permission is consumed by the one invocation, including refusal/timeout.

- `ok:true` means the guarded **observation** returned, not readiness/recovery success. Accept a date packet only with `kind:AUTHENTICATED_DATES_ONLY`, `signatureVerified/metadataCoherent/pinsMatched:true`, `integrityComplete:false`, real current-policy/UTC fields and both unchanged guards.
- If `policyUsable:false`, adjudicate the supplied authenticated timestamps against the real14-day/skew/order/interval predicates. **No second stage/readiness probe is needed merely to confirm an already sufficient temporal refusal.** First select a cause-specific remedy and regression/ownership-preservation plan; do not bypass it by wider age or edited dates.
- If `policyUsable:true`, dates are not the blocker at this observation time. Artifact/DB integrity/cache remain unverified; a separately authorized stage-mode observation may be considered only if actually necessary. This dates grant does not select it automatically.
- On failure/UNKNOWN/drift, preserve the finite packet and held evidence; no retry/enum growth/new route is granted. Return the actual minimal result for a concrete next decision.

**Lifecycle remains HOLD.** The failed child and original pending readonly submissions remain historical, lock stays held, and no fresh four-store preservation/API/web-ready/publication receipt has been supplied. This review prioritizes obtaining the one missing actionable temporal distinction; it does not call a code-qualified but uncompleted rollout deployed/healthy.

Reviewer8 performed no live/Docker/network/provider/private runtime/env/key/store access or production/test/Git/Flownix mutation. One inert source-only SHA/program/syntax command ran; the24-test package was not duplicated. **Only report32 was appended.**

## 22. Actual authenticated expiry + early OLD-compensation feasibility

### 22.1 One dates result received — expiry established, no more dates/readiness diagnosis needed

Parent reports the authorized dates observation on the same exact worker, with before/after worker/evidence guards unchanged:

| Selected authenticated field | Actual parent-provided value |
|---|---|
| `signatureVerified`, `metadataCoherent`, `pinsMatched` | true / true / true |
| `integrityComplete` | **false** |
| `observedAtUtc` | `2026-11-11T08:41:01.118Z` |
| `updatedAt` | `2026-10-28T01:21:08.391884645Z` |
| `downloadedAt` | `2026-10-28T01:58:47.119510Z` |
| `nextUpdate` | `2026-10-29T01:21:08.391884123Z` |
| Policy / usable | `cve-db-updated-at-14d-v2` / **false** |

These strict UTC timestamps have valid ordering, no future skew at the observation, and NextUpdate−UpdatedAt is positive and less than7days. The exact14-day deadline is **`2026-11-11T01:21:08.391884645Z`**. Observation is **7h19m52.726115355s beyond it** (total age14d7h19m52.726115355s). This establishes **actual current-policy expiry of the authenticated mounted metadata**, a sufficient cause of the bundle preflight refusal. It is no longer merely a416-byte hypothesis or an overdue-publication warning.

No full payload-integrity claim follows: bundle.bin/trivy.db hashes and later cache checks were intentionally not performed. No additional stage/hash/original-readiness probe is needed to prove this already-sufficient temporal cause before selecting a remedy. Dates permission is consumed. Reviewer8 did not run this live observation.

### 22.2 Early verdict — GO for the proposed compensation direction, not execution yet

**FEASIBILITY GO:** a **new exact AF1327** published-OLD compensation, fresh four-store preservation around OLD API startup, OLD web last, unchanged current worker, explicit **CVE-expired/degraded**, then owned compensated terminalization and ordinary trusted refresh is a defensible direction. **Current CVE usability/full scanner readiness is NOT an intrinsic prerequisite for serving already saved reports.** No age exception, DB rollback, schema migration or old-nonce reuse is required for that limited service restoration.

**LIFECYCLE / TERMINALIZATION HOLD until the new fixed source, bounded offline regressions and exact current-state review token are reviewed.** The proposed implementation was not yet supplied; this is an early design verdict, not approval to invoke b97 restore/terminalize or continue the failed forward child. No additional blind diagnostic is requested.

Current-source support for the degraded distinction:

- `server/api/src/oci/public-image.main.ts:6–12` boots the API after JWT/bind/composition checks; it does not preflight a current CVE bundle as a global startup requirement.
- Saved status/report paths (`scans/scans.service.ts:246–335`, `scans/public-image-scans.service.ts:79–114`) read committed owner-bound snapshots. `worker/cve-db-evidence.ts:29–42` validates historical receipt evaluation times; it does not substitute today's date on a GET. Existing regression `ledger/ledger.progress.test.ts:138–149` explicitly preserves historical CVE metadata after expiry. These sources were inspected, not rerun here.
- Worker resource/process heartbeat and `chainReady()` are independent of current CVE-bundle age (`worker/worker-runtime.ts:52–90`, `scans/scan-readiness.ts:18–30`). An operational unchanged worker can coexist with **CVE unavailable**. That is not full `workerReady:true` under the deployment bundle probe.
- Existing history/custody readers recognize an **`old-restored`**, not only `published`, completion (`scripts/deploy-adapter.mjs:124–149`; `deploy-reference-custody.mjs:69–89`). This supplies a truthful compensated outcome without pretending NEW was deployed or fresh CVE became usable.

These are current-source contract findings, not fresh inspection of the retained OLD image bytes. The new route must bind actual retained OLD fullIDs/images/config and their schema5 compatibility, rather than assume repository code is the OLD container.

### 22.3 Important scope correction — OLD serving is not automatically a read-only API

**The operation lock serializes host controllers; it is not an API ingress/admission fence.** Existing app fencing stops web/API (`deploy-adapter.mjs:790–793`); starting OLD API/web removes that process-level barrier.

`ScansService.create():124–143` preflights CVE only when the request includes `vuln`; independent secret/SBOM/config work can still be admitted if other policy/readiness checks pass. AI generation has its own owner/consent/report/provider gates (`llm/llm.service.ts:304–337`) and is not disabled by expired CVE or the host lock. Therefore:

- **Permitted truthful restoration goal:** `published-old-serving / CVE-expired-degraded`; the recovery executor itself sends only fixed health/observation requests and **no new scan/provider request**. No new global read-only feature is demanded merely to perform that limited compensation.
- **If the claimed goal is zero new work from *all* clients / a strictly read-only saved-report site**, the route must identify an actual enforced ingress/mutation fence covering all new scan and provider-generation entrypoints (including the direct API listener), not just a banner, browser policy, expired CVE, or parent promise. An ordinary unmodified OLD start alone does not establish that stronger guarantee. This is a scope/claim distinction, **not** a reason to require fresh CVE before any saved-report restoration.
- Keep web stopped until the post-OLD-API comparison and safe health checks pass. Do not use an authenticated POST/new report/AI request as a health probe. Root200 and unauthenticated `/api/v1/auth/me`401 are service/routing evidence, not proof of a new scan or provider result.

### 22.4 Concrete conditions for the new fixed route

1. **Exact current adoption, no prefix amnesia.** Bind original AF1327 intent/recovery/source/adapter/custody, retained operation owner and supervisor identity, and the entire current original prefix **including** failed `forward-ready-worker-af1327/{adoption.json,engine.jsonl,failure.json}`. Preserve original seq980 and child seq19 as unresolved readonly tails; no rewrite/settlement/retry. New compensation gets its own exclusive child audit, one-shot check/token/apply and source binding.
2. **Restore only the actual published OLD identities.** Independently bind protected OLD pins/profile/CVE/provider config/JWT and exact retained OLD API/web fullIDs/images/controls/mounts/clean stops. Candidate API/web starts remain absent in the current admission. Unchanged worker retains exact resumed fullID/image/epoch; gateway/other peers remain unchanged. No build/recreate/restart of worker, hidden provider request, DB migration/rollback or copied old nonce. Once-only OLD API start, then OLD web last, with acknowledged identity/epoch; an uncertain dispatch HOLDS, never retries.
3. **Fresh four-store proof, no weakening of logical equality.** Qualify retained schema5 fenced copies and actual OLD compatibility as applicable; capture a fresh pre-OLD-API baseline and post-OLD-API export while web is still stopped, with normal bounded guarded helpers, coherent snapshots, helper retirement and exact auth/core-ledger/history/quota equality. Compare to the original fenced baseline, not just two mutually equal but already drifted new exports. `assertFourStoreTransition(before,after,null,null)` (`deploy-adapter.mjs:210–225`) requires schema5 unchanged/all four logical fingerprints; do not pass migration qualifications or allow unexplained startup writes. Do not claim preservation beyond the actual comparison window; retain writer/traffic/epoch guards through acceptance.
4. **Qualified degraded health, not a blanket readiness bypass.** Keep all ordinary peer/process/resource/topology/gateway/isolation checks and declared Docker health checks. Replace only the **new route's acceptance meaning** with explicit `siteServing`, `workerOperational/coreReady`, `cveReady:false`, `degradedReason:DB_EXPIRED`, authenticated expiry evidence and `payloadIntegrityComplete:false`. Do not call the full CVE probe and then manufacture `ready:true`, skip unrelated failures, alter its shared implementation, or feed historical b97 `workerReady:true` receipts to the reader. Full hashes are not required to serve saved results without using this DB for new CVE work.
5. **Custody-valid compensated completion before owned lock archival.** Use the correct existing completion version for current custody, with every owned/borrowed OLD/candidate reference and direct origin preserved; no tag deletion/prune. Completion is **`old-restored`**, never `published/new-healthy`; include the original failed child, fresh preservation and explicit degraded-health receipts in recursive evidence. Have ordinary `completionReferences`, `captureBuildHistory`, retained-history/catalog readers accept that real evidence without relaxing their generic guards. No fabricated settlement or unconditional `release()` from failed app phase.
6. **No unlocked terminalization gap.** Hold a separately recognized recovery guard + inherited supervisor throughout completion and atomic same-filesystem rename of the exact owned `.operation.lock` into its audit, preserving owner inode/bytes. Verify sync/durability/history-reader acceptance and exact custody/health before archiving the recovery guard. Existing b97 terminalization shows this sequencing (`:255–308`), but its nonce/prefix/full-CVE predicates do not transfer. Failure at any point must leave a recognized HOLD/guard, not a free namespace or falsely completed result; no manual lock clear/delete. Do not append audit data after the sealed completion index.
7. **Bounded regression evidence before apply.** Test exact failed-child admission, all four-store mismatch/OLD startup writes, foreign/helper/worker drift, uncertain start, non-CVE health failures, expiry-only degraded acceptance, wrong pins/schema/custody, and failures around completion/lock/guard archival. Include ordinary history/refresh-preflight acceptance after **synthetic** compensation. No production stores, native scanner, live Docker or provider invocation is needed for these regressions.

These conditions are the proposed route's actual preservation/authority obligations, not extra full-product tests or a fresh CVE gate. The ready implementation and finite mock evidence can be reviewed directly; no additional long diagnosis cycle is warranted.

### 22.5 Why ordinary refresh after valid compensation is plausible; exact fallback if compensation cannot qualify

**Preferred path remains the parent's proposal.** Ordinary refresh first requires a free shared operation lock and valid completed history (`public-image-stand.mjs:321–329`). With a *different* newly discovered trusted candidate, it authenticates the OLD descriptor but does **not** require current OLD freshness before candidate preparation; full `verify-current` is only the unchanged-manifest branch (`refresh-public-cve.mjs:486–575`). It requires active OLD app peers and API Docker health (`:613–650`), not a successful old full-bundle readiness probe at that point. It then performs its own drain/preservation/activation/readiness; a usable newly activated release can remove the CVE degradation. An unchanged upstream manifest is not a remedy: existing verifier will still refuse the expired release. Do not fake a new manifest or timestamps.

After actual valid compensated terminalization, **regular trusted refresh** must obtain its own ordinary lease and retain its normal candidate trust, preservation, pin/mount activation and failure-HOLD checks. It may replace API/worker as its separately authorized normal protocol; compensation's “unchanged worker” condition is not a permanent ban on that subsequent refresh. Then qualify and run the new normal web+api rollout, with normal current-CVE readiness and actual publication/preservation receipts. No all-project/deployed success may be claimed at the compensation checkpoint.

If actual OLD identity/compatibility/preservation cannot qualify, do **not** archive the lock to make refresh run. There is **no established unchanged normal-refresh CLI that adopts this occupied owner**: it acquires a new lock and demands its empty contents (`refresh-public-cve.mjs:430–454`), and its cleanup owns that lock's release (`:1051–1063`). A permissive injected acquire/release or temporarily emptying/renaming the owner is not valid reuse.

Constructive fallback is a **separately reviewed exact AF1327 coordinator under the original owned supervisor/lock**, reusing trusted candidate preparation/verification and guarded four-store/activation primitives, with new fixed child evidence and explicit failure semantics. It must not modify generic blank-lock admission or pretend the occupied owner is a new refresh lock. That may avoid OLD service compensation, but requires its own source/offline/current-token review and explicit authorization for trusted download/signing and CVE API/worker mount transition. It is not already a ready authorized executor and is not selected unless the preferred finite compensation fails applicability.

**Current conclusion:** expiry root cause is established; **GO to finish/review the exact degraded OLD-compensation implementation, not another observer.** Execution/terminalization remains pending that new source/evidence/token. Until actual success, status stays rollout incomplete/HOLD, lock retained, no fresh recovery preservation or serving claim. Reviewer8 performed source reads only for this update; no commands/tests/live/Docker/network/private-state/production/test/Git/Flownix mutation. **Only report32 was appended.**

## 23. Ready compensation source/integration review — GO for ONE parent readonly CHECK, NOT apply

### 23.1 Independent decision and frozen inputs

**SOURCE + OFFLINE-EVIDENCE GO for exactly ONE parent live readonly `check` to obtain current eligibility/review token. No source/evidence finding blocks that observational step at the hashes below.** Apply, OLD starts, helpers, compensation/terminalization/lock archival, refresh and new rollout are **not yet authorized**. They require the actual eligible check packet and a separate exact-token decision under unchanged source/current state. This is the new compensation capability, not reuse of the failed forward token/child or historical b97 executor.

Read reports40/41, complete new route442 lines, CLI62 lines, test406 lines and fixture211 lines. Independently inspected raw run9 TAP and receipt, before/after manifests, baseline and final-integrity evidence. Then ran **one inert source/evidence integrity + syntax command**, not operational prepare/check/apply and not the43-test suite.

| Exact file | Fresh independently computed SHA256 |
|---|---|
| `scripts/deploy-compensate-af1327.mjs` | **`f9d3174397311359143b45e347264f4248457bc7468e1d435eb1e03918603e2f`** |
| `scripts/deploy-compensate-af1327-cli.mjs` | **`41b0c7552dee4dd45c010c8e3f31fda4749ccbb97b09d8102d5da8196a697568`** |
| `scripts/deploy-compensate-af1327.test.mjs` | `265567c348aef34d954c97f339ca2a661737380db2c15320cc06358ce8e72ee7` |
| `scripts/deploy-compensate-af1327-fixture.mjs` | `721c4b70d7c8d82c6d1550c97f728ff6f6e87db2543bde9655c4bfc7e6546948` |

Fresh integrity result: run9 before/after manifests **equal**, current **33/33** tracked source/test files match them, baseline **19/19** existing files unchanged. The unchanged files include adapter/core/stores/authority/supervisor/custody, prior AF1327 forward/readiness/bundle tests and policy sources; scope is these manifests, not a whole-repository clean-tree claim. New source does not wire agent1's separate refresh helper into an existing shared entrypoint. No old shared gate or nonce was retargeted here.

All four new files `node --check`: **PASS**. Exported compensation worker program: **824bytes**, SHA **`40069971c6c4cf6ca666ae3af7d2664be97e184bd7da7ae0bfde0577101625ae`**, generated module syntax **PASS**. Operational prepare was not called.

### 23.2 Actual offline execution evidence — not only an author summary

Read `test-results/completion20261111-compensation-af1327-tests/run-9.tap` in full and `run-9-receipt.json`; independently recomputed TAP SHA **`a7f8ebee3924a9f6e39f6d060de081b135c1cc1e8af1ca656da06a99b818c323`**, matching receipt. Actual selected Node-file execution: **43/43 PASS**,0failed/cancelled/skipped/todo, child/wrapper exit0, elapsed **1859.057s**, no timeout or recorded unhandled markers. These are agent9's retained actual execution results, independently artifact/source-bound here; reviewer8 did not rerun that30-minute file. Earlier failures/timeout remain recorded in report41 and are not relabelled PASS.

Substantive evidence inspected:

- Positive case uses genuine successful prior rollout followed by the **real failed original and real failed forward coordinator** over the same signed public release after isolated clock expiry. Existing predicate bodies remain byte-identical; only fixed incident data constants/fixture endpoint/dates are rebound in disposable source copies.
- Real synthetic SQLite stores, production copy/export/fingerprint/transition/custody/history code and real temp supervisor/flock are exercised. Engine/HTTP are fake and constrained; actual worker/API core and full-CVE programs execute through Node/tsx under controlled mount/kernel/network evidence. No runtime PASS is fabricated to replace CVE expiry.
- Positive assertions enforce fresh snapshots → OLD API → after-API preservation → OLD web last; unchanged other peers; retained original/failed-child/publication/JWT bytes; both lock inodes archived; ordinary history/custody readers accept completion. Production public CVE bridge compatibility/acquire/preflight accepts after synthetic terminalization, while the original full-CVE probe **still refuses** the expired release.
-26 authority refusals include pending mutations/invented settlement, wrong source/pins/JWT/owner/token, worker/topology/helper drift, non-CVE resource/chain failure and fresh metadata impersonating this expired incident.
- Each of four stores is actually changed in temp SQLite and compared to **original** fenced fingerprints; OLD API startup changes are also rejected before web. Lost start acknowledgment really follows a fake-engine start and remains one dispatch with unresolved journal, no retry.
- Helper drift, non-CVE HTTP failure, precompletion crash, postcompletion/archive collision and failure after guard rename retain a recognized HOLD; late guard failure re-fences the same inode and does not append post-seal evidence.
- Separate real `PublicImageScansService` test establishes expired-vuln503/DB_UNAVAILABLE before resolver/inspection/enqueue, with nontrivial valid release env and actual authenticated preflight. This is not a POST/provider call made by the compensation executor and not a global read-only guarantee.

Fixture boundaries and Node23-vs-actual-worker-Node24 limits remain explicit. Passing artifact evidence is not live applicability, fresh current store preservation or completed recovery.

### 23.3 Per-obligation independent source verdict

| Obligation | Verdict and source anchors in new route |
|---|---|
| Exact original + failed-child scope | **PASS.** `:65–91,119–143` bind original nonce/source/a440 adapter/backend, exact api/web scope, schema5/no migrations, qualification/baseline/custody, original980 and failed-child19 unresolved readonly tails, failed child's finite failure/adoption digest, original+distinct new supervisor sessions and owner identity. Exact file set includes the failed child; no invented settlement. |
| Unchanged protected publication and current OLD authority | **PASS.** `:145–182,210–271,299–310` bind published profile/ModuleAPI7/provider/pins, original recipe and exact retained OLD fullIDs/images, clean API/web stops, current controls/epochs/commands/env/mounts/network/volume consumers, failed-child secret-free authority, complete custody/direct origins and image capacity. JWT is compared privately; public authority uses opaque identity, not its bytes/digest. No private signing key/provider call. |
| Check branch truly observational | **PASS.** `prepare()` reaches `summary` at `:324–327`; child/journal/helper/snapshot/start/archive work exists only inside `execute()`, guarded by apply+inherited supervisor+once-only state. CLI `check` calls prepare and prints summary, never execute (`CLI:47–59`). No audit/helper/lock/constructor-copy work or health HTTP request is dispatched by check. It does perform real readonly engine/state/public-authentication observations and fixed internal resource/chain exec; it is **not offline/network-free**. |
| Expiry-only degradation, no generic readiness bypass | **PASS.** Public key/SPKI, real Ed25519 signature, canonical signed descriptor/pins and metadata hash/coherence are checked under fixed public file/ancestor fences; exact actual dates + current14day expiry are required (`:272–298`). Ordinary resource prefix is unchanged; core calls actual chainReady, with API gateway/core checks after OLD API startup and during final qualification (`:58–61,311–315,383–395`). Non-CVE failures are not excused. No full-CVE function/policy is altered. |
| Fresh all-four-store comparison before/after OLD API | **PASS.** `:334–374,391–392` use production auth/store qualification on disposable copies only; schema5/no migration. Real production snapshots are fresh `fenced`, `before-api`, `after-api`, each compared against original baseline with `assertFourStoreTransition(...,null,null)`. Auth/core-ledger/history/quota/startup drift is failure, not an allowed mutation. Worker remains running unchanged under peer guards; no worker restart. |
| Safe helpers and OLD web last | **PASS.** `:343–390` bind helpers to pinned OLD API/network-none/read-only sources through production argv/validators, exact helper/peer identity/epochs, bounded start/readiness/export/stop/remove/absence proof. OLD API and web each start once by exact existing ID, without compose/recreate/build/pull. API health/core and after-API preservation complete **before** OLD web's start. Ambiguity is held, not retried. |
| Honest limited service outcome | **PASS.** `:394–406,434–436` fixed GET root200/auth401, repeated ordinary namespace/core/gateway/resource checks; result says siteServing/coreReady/workerOperational but **cveReady:false**, DB_EXPIRED, payloadIntegrityComplete:false, **globalReadOnly:false**. Only executor scan/provider calls are denied; no false all-client read-only promise or NEW publication. Preservation is the actual fenced→before/after-API comparison, not an invented post-web all-write-free snapshot. |
| Custody-valid completion preserving failed journals | **PASS.** `:163–177,405–420` produce correct custody-selected completionv3/4 with `outcome:old-restored`, owned+borrowed OLD/unused-candidate origins and complete recursive evidence, including failed child. Original/journal bytes preserved; only compensation journal is settled/sealed. Ordinary custody/history/catalog/retention readers must accept real result. Completion is not worker-CVE-ready/NEW-published evidence. |
| Guarded archival / no manual unlock | **PASS for reviewed bounded protocol.** `:400–432` creates/fsyncs recognized recovery guard before completion; seals journal/evidence; archives exact owned operation lock by rename preserving owner inode/bytes; validates ordinary history/final index; archives recognized guard **last**. Known late failure re-fences that same guard where identity permits. No owner deletion, tag prune, data rollback or post-completion audit append. Crash/rename uncertainty remains HOLD and is not permission to infer success from complete.json. |

The original app adapter's stronger full-CVE `ready()` and failed-app release rules remain unchanged. This new compensation does not call them with fabricated PASS; it has explicit **old-restored/degraded** acceptance. It does not activate a release, perform ordinary refresh or dispatch the next rollout. Parent's subsequent refresh/schema5-helper and normal rollout decisions remain separate.

### 23.4 ONE literal parent readonly-check permission

From `/Users/vsevolod/Documents/oldstartup/diplom`, with the above frozen bytes and no concurrent live actor/source edits, parent alone may run **once**:

```sh
/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node scripts/deploy-compensate-af1327-cli.mjs check --audit af1327a8c93fbd10f62c742c7ed2cd5d
```

No `apply`, `--review`, `--ack-degraded-old`, additional selectors/overrides, old token, retry/fallback, refresh or manual lock operation. Check uses the coordinator's20min cooperative deadline and bounded engine calls; fixed core exec≤15s. It reads/compares protected runtime configuration/JWT **internally** for identity but prints only finite summary/token, never raw inspect/Env/config/secret/store contents. It includes normal internal chainReady TCP; not a public8080/new-scan/provider probe. This reviewer does not run it.

Return only the actual minimal summary: `ok`, `eligible`, exact audit, **new full64hex review token**, phase, lifecycle/hold, cveReady/degradedReason/payloadIntegrityComplete/globalReadOnly and worker/gateway flags; parent rechecks frozen source hashes. Expected truthful candidate is `published-old-compensation-eligible`, `lifecycle:false`, `hold:true`, `cveReady:false`, DB_EXPIRED, payloadIntegrityComplete:false, globalReadOnly:false, restartWorker:false, replaceGateway:false. A refusal means preserve finite code/HOLD and existing evidence, **not** relax admission or rerun automatically.

**Separate apply decision pending actual packet/token.** A check token is not a fresh store export, OLD start, restored-site result, completed compensation, unlock, refreshed CVE or successful NEW rollout. Current reported operational state remains held/incomplete until actual authorized outcome evidence changes it.

Reviewer8 performed no live/Docker/HTTP/network/provider/private runtime/env/key/store access, operational check/apply or production/test/Git/Flownix mutation. One inert SHA/artifact/syntax command ran; the43-test file was not duplicated. **Only report32 was appended.**

## 24. Actual eligible compensation check — exact-token GO for ONE parent APPLY

### 24.1 Actual parent packet and independent frozen-source recheck

Parent reports the **one authorized readonly compensation check** returned:

| Field | Actual parent-provided result |
|---|---|
| `ok`, `eligible` | true / true |
| `audit` | `af1327a8c93fbd10f62c742c7ed2cd5d` |
| **`review`** | **`37da664e822e28b933abbdd248e4e319554c129f261b69b2cc0c7d4601c56f71`** |
| `phase` | `published-old-compensation-eligible` |
| `lifecycle`, `hold` | false / true |
| `cveReady`, `degradedReason` | false / DB_EXPIRED |
| `payloadIntegrityComplete`, `globalReadOnly` | false / false |
| `restartWorker`, `replaceGateway` | false / false |

This matches the independently reviewed exact current-state admission/limited compensation contract in §23; it does not claim a completed compensation or new store export. Actual runtime observation is parent's, not reviewer8's.

Immediately before this decision, reviewer8 independently recomputed all **33** run9 tracked source/test hashes: **zero changes**. Route remains `f9d3174397311359143b45e347264f4248457bc7468e1d435eb1e03918603e2f`; CLI remains `41b0c7552dee4dd45c010c8e3f31fda4749ccbb97b09d8102d5da8196a697568`. The exact token is64 lowercase hex characters. Format alone is not the approval: basis is the actual eligible check, complete source review and inspected source-bound43/43 execution evidence in §23. No test or operational command was rerun for this decision; only inert source hashes/token format were checked.

### 24.2 Explicit ONE parent-only APPLY permission

**GO for exactly ONE apply of the reviewed new AF1327 published-OLD/degraded compensation, with this exact token and explicit degraded acknowledgment.** No second readonly check or further diagnosis is required before that one attempt if parent immediately confirms the frozen hashes and no other live actor/source edits. The route rederives the entire authority/token and rechecks source/owner/supervisor/namespace before mutation; any drift must refuse, not be overridden.

From `/Users/vsevolod/Documents/oldstartup/diplom`, parent alone may execute once:

```sh
/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node scripts/deploy-compensate-af1327-cli.mjs apply --audit af1327a8c93fbd10f62c742c7ed2cd5d --review 37da664e822e28b933abbdd248e4e319554c129f261b69b2cc0c7d4601c56f71 --ack-degraded-old
```

Use the route's unchanged **20min cooperative deadline** and a **25min outer runner bound (`1500000ms`)**. Do not add an unreviewed shell timeout/retry wrapper, alternate Node/entry/arguments, authority override, manually assigned supervisor FD/session, or generic recovery command. The reviewed CLI obtains/inherits the existing supervisor inode through its own exact `recover` supervision path; do not manipulate that inode or operation owner.

Authorized effects are only this route's guarded fresh snapshot helpers/copy qualification, exact OLD API once → after-API four-store equality → exact OLD web once/last, limited degraded-health qualification, custody-valid **old-restored** completion and owned lock/guard archival. Worker/gateways remain unchanged; no source build/recreate/pull, provider/new-scan request, current-policy change, migration/schema downgrade/DB rollback, tag cleanup, synthetic journal settlement or manual lock clear/delete. This acknowledgment accepts CVE-degraded OLD availability, **not** full scanner readiness, full payload integrity, globally read-only endpoints, NEW publication or completed new rollout.

Permission is **consumed by the one attempt**, including refusal/error/timeout. No retry, old-token reuse, child removal, receipt repair, manual cleanup or subsequent refresh is granted on failure. An outer timeout does not prove the supervised child/dispatch has settled; preserve its real evidence and all guards and return the bounded actual result/phase/file set/journal tail without raw private output.

### 24.3 Result acceptance and subsequent operations remain separate

Expected successful finite return is `ok:true`, `outcome:old-restored-terminalized`, `subtype:CVE_EXPIRED_DEGRADED`, exact audit/review, `siteServing:true`, `locksArchived:true`, `hold:false`, `cveReady:false`, DB_EXPIRED, `payloadIntegrityComplete:false`, `globalReadOnly:false`, `restartWorker:false`, `replaceGateway:false`, `migration:false`, `databaseRollback:false`, `publication:false`, `lifecycle:true`, `retry:false`. Accept actual preservation/custody/archive evidence, not merely an intermediate `complete.json` or healthy endpoint.

- Until actual guarded success, keep reporting rollout incomplete/HOLD; no restored/healthy/preserved/unlocked claim is made by this permission.
- A successful return means the narrowly qualified OLD compensation completed with its recorded pre/after-API four-store comparison and archived guards. It **does not** refresh CVE or publish NEW.
- Only **after successful compensated completion and confirmed owned release** may parent proceed to its separately qualified normal trusted refresh/schema5 integration work. No refresh, source wiring or other live actor may run concurrently with this compensation. The subsequent normal web+api rollout still needs normal fresh-CVE readiness and its own actual preservation/publication outcome. This apply grant does not silently include either operation.

Reviewer8 performed no live/Docker/network/HTTP/provider/private runtime/env/key/store access or apply, and no production/test/Git/Flownix mutation. One inert source-hash/token-format check ran. **Only report32 was appended.**

### 24.4 Actual ONE apply failed — permission consumed; NO RETRY / no restoration claim

Parent reports the one authorized compensation apply failed with a generic diagnostic. **The §24.2 permission/token is consumed. NO retry, refresh, cleanup, helper stop/remove, lifecycle, owner deletion/archival or new route invocation is authorized by this update.**

Actual minimal parent packet, not reviewer8 runtime observation:

- New compensation child contains **only** `adoption.json`, `copy-qualification.json`, `engine.jsonl`, `failure.json`, `helper-fenced-created.json`, `helper-fenced-start-submission.json`, `helper-fenced-submission.json`, `snapshots/`.
- New journal **seq1116 pending `COMPENSATION_EXPORT`**, all preceding entries settled0. Failure's inner cause is unavailable/generic in the supplied packet. Do not manufacture a settlement or infer the export response from the pending entry.
- Original operation lock/owner remains in place; recognized terminalization guard absent. **No OLD API/web start** was reported. No compensated completion/owned release/publication success was reported.
- The route reached copy qualification and first fenced-helper/export work, but **did not finish fresh fenced snapshot acceptance**: no `snapshot-fenced.json` / `fresh-original-equality.json` / before/after-API preservation receipt is supplied. A `snapshots/` directory or partial files are not a fresh four-store proof. `copy-qualification.json` concerns disposable historical copies, not a completed fresh production export.
- Parent reports ordinary deploy status now returns `DEPLOY_STATUS`/refusal. A leftover helper conflicting with the ordinary exact namespace census is a **plausible explanation**, not independently established current helper state or evidence of data corruption. Exited helpers can also remain in `--all` census. Do not remove one to make status green.

Current operational disposition: **compensation failed before OLD API/web startup; original HOLD retained, rollout incomplete**. No restored-site/new-healthy/fresh-four-store-preserved/unlocked claim follows from the prior43-test qualification or successful check.

### 24.5 Helper-lifetime/guard-latency lead — source mechanism exists, actual cause still INFERENCE

Source review after the failure establishes:

1. `scripts/public-llm-stand.mjs:730–734` installs a keeper **`setTimeout(()=>process.exit(73),300000)`** after snapshot preparation and writing ready.json. Backup preparation has a separate120s exit71 timer; caught preparation failures exit70. The300s keeper starts **after preparation/ready**, not exactly at container StartedAt.
2. The actual selected reservation-schema5 backup program preserves that keeper (`:1111–1114`), and `reservationPublicLlmHelperArguments(...,'backup')` selects it (`:1119–1128`). The existing argv/program validator binds this real program; no timeout change was made during compensation.
3. Export does not have one constant-cost guard. `deploy-adapter-stores.mjs:70–82` performs manifests, per-file chunk transfer and final manifests. `public-current-backup-transfer.mjs:117–123` verifies before each chunk; `readCurrentBackupExport():71–88` verifies again before dispatch. Each compensation helper check invokes full `describe()` (`deploy-compensate-af1327.mjs:348–355`), which entails multiple serialized engine/topology/volume calls. Every request also runs the strong source/history/owner/evidence `stable()` fences before/after (`:184–207`). Real RPC/guard latency can therefore consume helper lifetime **between successful readiness and a later export exec**.
4. Pending `COMPENSATION_EXPORT` means that export transport was submitted and lacked a recorded settlement. It does **not** establish container exit73, RPC timeout, output limit, manifest/protocol error, payload corruption, exact group/role/offset or completed bytes. Actual minimal helper metadata is needed before treating expiry as the cause.

The43/43 evidence remains valid for its tested functional boundaries. It **does not qualify real Docker RPC latency versus autonomous300s helper expiry**: the fake engine does not reproduce this delayed keeper/guard interaction. No current-source test failure or successful delayed reproduction is claimed by reviewer8.

### 24.6 Minimum readonly helper metadata packet — exact record binding, no raw inspect

Parent can supply a **single bounded sanitized metadata projection for the exact recorded helper ID**, using its authorized operator evidence channel. This is a requested evidence schema, **not a new lifecycle/cleanup or unbounded diagnostic grant**. Reviewer8 runs no command. Do not select an arbitrary helper by name/census, execute inside it, restart it, copy its tmpfs/DB, read logs/env/keys or dump full inspect.

First project existing child records exactly as authored:

| Existing record | Allowed fields / constraints |
|---|---|
| `helper-fenced-submission.json` | `name`, immutable `image`, `purpose`; require purpose=`backup`, image=`sha256:`+64lowerhex, name equal to the route's deterministic fenced-helper name. These are public lifecycle identifiers, not argv/env. |
| `helper-fenced-created.json` | `id`: full64lowerhex, the **only** permitted helper inspection target. |
| `helper-fenced-start-submission.json` | `id`: must equal created.id. Presence is not by itself current running/readiness proof. |
| `failure.json` | Existing `version`, finite `code`, `hold`, `retry` only; do not derive an inner cause or reserialize foreign errors. |
| `engine.jsonl` tail | Bounded ordered seq/state/finite code/exit entries around helper readiness and pending1116, preserving actual bytes; no argv/request data, hashes of private contents or synthetic settlement. |

For that exact helper only, return these explicit metadata fields; exclude every other inspect field:

- Observation UTC and outcome **FOUND / ABSENCE_PROVED / UNAVAILABLE**. Failed inspect alone is UNAVAILABLE, not proved absence.
- Actual `Id`, immutable `Image`, `Created`; booleans `idMatchesCreatedRecord`, `nameMatchesSubmission`, `imageMatchesSubmission`, `projectLabelMatches`, `backupPurposeLabelMatches`, **`programMatchesExpectedReservationBackup`**. Compare expected Cmd/Args against the unchanged source-defined program internally; never emit raw Cmd/Args/program or Config.Env. If not compared, return null/unverified, not true.
- `State.Status` from finite Docker states, `State.Running`, integer nonnegative `State.Pid`, bounded `State.ExitCode`, `State.StartedAt`, `State.FinishedAt`, nonnegative `RestartCount`; booleans `OOMKilled`, `Dead`, `Paused`, `Restarting`, and **`hasStateError`** (never raw State.Error). Optional Health.Status only=`starting|healthy|unhealthy|null`, no Health.Log.
- Existing operation-owner retained / terminal-guard absent / original+failed-child+compensation evidence unchanged booleans, only if actually checked. Do not send private configuration/store contents, full runtime paths, logs, stderr, JWT or hashes of secret values.

Exit73 with the exact bound program, no stop/restart submission, unchanged identity and lifetime consistent with **preparation + ≥300s keeper** would materially support the source expiry mechanism. A present exited container still has identity/custody and must be preserved. Exit71/70, OOM/137, nonzero other state, still-running helper or unavailable metadata requires the corresponding honest distinction, **not** a forced keeper diagnosis. Do not require or expose raw stderr to answer this first finite distinction.

### 24.7 Lost diagnostic and requirements for any later fix — not a new execution approval

The generic output has an identifiable source-level explanation separate from the helper cause. Compensation `request():204–205` replaces Docker errors with its owned finite code, losing the Docker cause/count payload. `readCurrentBackupExport` / `transferCurrentBackupSnapshot` then wrap failures in **their own** WeakMap-owned sanitized errors (`public-current-backup-transfer.mjs:43–57,71–88,161–169`). Compensation's outer catch/CLI only calls its route-local `compensationDiagnostic()` (`route:48–50,437–439`), so an export-wrapper error can become generic `COMPENSATION_REFUSED_OR_HOLD`. Existing shared `currentBackupDiagnostic()` contains a strict finite projection, but this route does not persist/print it. That in-memory information cannot be reconstructed after process exit from the generic failure.json.

A future minimal diagnostic fix should preserve the existing finite export phase/group/role/stage/cause/offset/count/durability projection across wrappers and, where available, sanitized transport cause, **without raw errors/stack/argv/response/chunk/paths or secrets**. Do not relabel old generic evidence with newly inferred fields.

Before any production fix is accepted, reproduce the actual latency/lifetime mechanism offline: cumulative source/guard + multi-RPC delays, real manifest/chunk ordering, autonomous finite helper keeper and failure at a later export, with pending submission and no OLD API/web start. Cover near-boundary and >300s cases and meaningful multi-chunk inputs; use bounded virtual daemon/monotonic time rather than a slow live300s experiment. Then prove the proposed fix succeeds under that same delay model **and** still refuses source/owner/custody/topology/epoch/helper/snapshot drift, store mismatch, output/protocol error, global deadline and ambiguous dispatch. Do not remove fences or blindly make a keeper infinite. Any new finite helper-program budget/identity or guard scheduling must remain explicitly bound and reviewed; helper lifetime is not CVE TTL.

The consumed executor now has a failed compensation child and an unresolved export plus retained helper. Its current admission deliberately refuses such a second attempt. A code fix alone is therefore **not** permission to rerun the old command/token: any later guarded continuation must account for this exact additional prefix/helper custody and actual settlement uncertainty, with its own source/evidence/token decision. No helper cleanup, ordinary status retry, refresh/source wiring or lifecycle permission is issued here. Reviewer8 performed file/source reads only for this update; no commands/tests/live/Docker/private-state access or source/test/Git/Flownix mutation. **Only report32 was appended.**

### 24.8 Actual exact-helper metadata — keeper expiry now CONFIRMED for the failed compensation

Parent supplied the requested readonly exact-helper packet, including **full production reservation-helper validator PASS**:

| Field | Actual parent-provided value |
|---|---|
| Full helper ID | `3d8eaf746954f885b55279e31ecbbf031d51d32375cfa7dd115d584fa37168bc` |
| Name | `dip-public-images-llm-d9d9bb2afd668399e584cbf451de8a15-fenced` |
| Immutable image digest | `590de7be889024a44f30de6d59381ac68db5d007045ff02e69de7d44db8b60bd` |
| StartedAt | `2026-11-11T11:07:30.645468715Z` |
| FinishedAt | `2026-11-11T11:12:36.271792468Z` |
| Exit / PID / restart | **73 / 0 / 0** |
| OOM / state error | absent according to parent |
| Reservation-helper production validator | **PASS**, actual exact exited helper |
| Pending-export journal mtime | `2026-11-11T11:12:36.635204Z` |
| Failure record mtime | `2026-11-11T11:12:36.740664Z` |
| Retained immutable core artifacts, reported sizes | ledger32505856bytes, auth118784bytes, manifest1525bytes |

The observed lifetime is **305.626323753s**. Helper finish precedes pending-export journal mtime by0.363411532s and failure mtime by0.468871532s. Combined with the exact production-validated program, exit73/no restart/OOM/error and its post-preparation300s keeper (`public-llm-stand.mjs:730–734,1114`), this establishes **keeper expiry before the export failure**, not merely a latency hypothesis. This supersedes §24.5's pending inference for this actual failure. The keeper starts after backup preparation/ready; the305.6s lifetime is consistent with that ordering, not an incorrect “300s from container start” rule.

These are parent-observed runtime facts, not a reviewer8 live inspection. File mtimes do not provide the missing export request/response, exact chunk offset or a durable snapshot-completion receipt. The ledger-size count is31MiB, but file sizes/immutability alone do not establish its expected complete length/hash, fsync/publication or all-four-store acceptance. Preserve every partial/manifest as failed-attempt evidence; do not relabel them fresh/accepted. Original/forward/compensation pending journals remain unchanged. No OLD API/web start, release or completed compensation has been reported.

A full reservation-helper validator can validly accept an **exited** helper independently of successful exit0: its shared state/identity/security checks (`public-image-stand.mjs:1329–1361`) do not itself turn exit73 into a clean export. Thus the PASS is control/identity evidence, not successful backup/permission to retire it.

### 24.9 Early feasibility — GO for a NEW exact failed-compensation continuation design, NOT lifecycle

**DESIGN / SOURCE-FEASIBILITY GO** for agent2's proposed new fixed AF1327 continuation: preserve the original `f9d317…` route/CLI and failed attempt; admit its exact new prefix and actual exited73 helper; regenerate fresh proof in a new child; optimize only independent readonly guard RPC scheduling with bounded8 concurrency and a single truthful journal bundle; retain the300s helper keeper and all per-1MiB-chunk pre/post guards; add durable started/ready and finite diagnostics. This addresses the now-established cause without widening CVE TTL, changing migration scope or deleting historical uncertainty.

**No new source implementation or latency regression result is yet reviewed here. No check/apply/helper retirement/restart/refresh command or token is authorized.** Current owner/lock and all old evidence remain held. The new design is not a blanket new nonce or a retry disguised by dropping the failed child.

Specific acceptance conditions:

1. **Exact extended admission and actual current authority.** Bind original AF1327 + failed forward child + the failed `compensate-published-old-af1327` adoption/copy/helper records, immutable partial tree and **seq1116 pending `COMPENSATION_EXPORT`**, with all its predecessors settled0. Bind exact original owner/supervisor/source/custody, unchanged eight app peers, API/web still stopped, worker unchanged and this one exact exited73 helper's real ID/image/control/StartedAt/FinishedAt/PID0. Its epoch is **new observed current authority**, not a fabricated historical ready/running epoch. Reject any replacement, restarted/OOM/other-exit helper, extra helper, changed publication/partial or uncertain mutation. Do not modify any old journal/failure/qualification/partial or synthesize an export settlement.
2. **One narrowly owned retained helper, no foreign-helper exception.** Initial census/volume-consumer authority must allow precisely the known eight peers plus this one proven dead helper; during a new backup, precisely the additionally owned new helper as well. Do not drop all helper rows/labels from namespace checks to make ordinary status pass. Retain normative image/container/credential-volume/mount/network/source validators and no-provider/no-new-scan operational scope. Known extra-helper handling belongs only in this exact continuation, not generic status/admission.
3. **Fresh proof, no partial resume-as-success.** Use a new exclusive child and fresh destinations/full coherent exports. Retain old artifacts and seal their provenance; do not append to/rename/reuse old partials as new successful snapshots. Fresh schema5 auth/ledger/history/quota must compare to the original fenced baseline, then before/after OLD API equality, OLD web last and the same explicit CVE-degraded acceptance. No DB rollback/migration, capacity/liability relabel, TTL change or worker/gateway restart.
4. **Batch only independent readonly calls.** Up to8 in-flight static allowlisted observations; preserve dependency barriers (context/daemon/validated peer IDs before dependent queries), exact cardinality/identity/control/epoch/topology/volume assertions, bounded output/time/resource budget and deterministic result-to-job mapping. Do not parallelize mutations, export chunk consumption or owner/archival transitions. A failed task/guard must not permit data use or a lifecycle action; wait for **all already submitted work to settle** before returning/throwing or beginning another journal operation. No fail-fast `Promise.all` leaving unobserved work behind, no automatic per-job retries and no stale cached “guards passed” across chunks.
5. **Single readonly journal bundle, not concurrent old `request()` calls.** `createEngineJournal()` explicitly permits one pending submission (`deploy-authority.mjs:86–112`); the existing compensation `request():198–207` independently submits/settles each call. Naively running that method concurrently is invalid. A new source-bound readonly-bundle coordinator may submit **one** fixed aggregate readonly code, perform only its bounded internally allowlisted reads, await all outcomes and full post-validation, then settle0 **only if every required call and guard succeeded**. On any failure leave one truthful pending bundle + finite failure details, never settle0 to hide a failed member. No generic `skipJournal`/caller-supplied commands, multi-pending global journal relaxation, mutation inside the bundle, or forged settlement of historical1116. New tail classification must remain specific to the real readonly bundle's source-defined semantics.
6. **Per-chunk custody/security remains complete.** Each ≤1MiB chunk still has full pre/post source/owner/supervisor/helper identity+epoch/peer/topology/source-file-stamp guards and manifest/offset/encoding/length/hash/fsync checks. Batching may reduce serialized transport cost; it is not approval to remove predicates or prove them once per whole transfer. Guard observations must bracket actual dispatch/response use, and no lifecycle dispatch may cross an unresolved/failed bundle.
7. **Durable started/ready and finite failure channels.** After actual acknowledged helper start and validated running epoch, persist/fsync its started receipt. Persist actual readiness receipt + observation time/program/identity binding **before first transfer**, distinct from completed export. Keep300s finite keeper unchanged. Record bounded per-bundle/transfer elapsed time, selected phase/group/role/stage/offset/count and sanitized transport cause, preserving cross-module finite diagnostics from §24.7. No raw Env/argv/stderr/chunks/private paths, retrospective timestamp inventions or old-failure rewrite.
8. **Exact exited-helper retirement only after new proof.** Preserve original helper records/actual control/exit metadata and all host partials. Before any once-only retirement, require new complete fresh four-store proof accepted against original baseline and exact pre-retirement identity/epoch/exit73/control/owner/namespace recheck. Retirement must be separately recorded, exact fullID, non-force remove of the proven stopped owned helper, acknowledged and followed by a successful exact census/absence proof. No `stop`, restart, force, prune/name-selector, remove of another helper, or cleanup to conceal failure. Failed/ambiguous retirement holds; lifecycle permission is still separately pending.
9. **Custody/terminalization unchanged in meaning.** Include failed compensation and new continuation evidence/retirement proof in production-valid recursive custody completion. Preserve all original/forward/failed-compensation journals and immutable image origins/partials. Retain recognized guard-last archival, actual namespace/core/non-CVE health and no NEW publication. Generic blank-lock guards and old executors remain unchanged; complete.json alone never authorizes unlock.

### 24.10 Required bounded latency regressions before implementation GO

Agent9's next tests should reproduce the **old** serial algorithm expiring the real modeled300s helper during later export, then exercise the **new actual coordinator** on the same multi-chunk/call-latency schedule. Delays must accrue per real readonly RPC/guard and helper-ready lifetime, not just advance an unrelated clock or hand-return success. Use bounded virtual daemon/monotonic time, actual immutable synthetic SQLite/manifest/chunk protocol and owned temp stores; no real5min live wait/provider/Docker is needed.

Require evidence of ≤8 in flight, no lifecycle/second journal submission while any batch member is pending, all-settled failure behavior, deterministic job binding, preserved full guards around **every**1MiB chunk, old failure/new success under the same measured schedule, and continued refusal of source/owner/custody/helper/epoch/topology/store/manifest drift, output/timeouts and ambiguous start/remove. Include near/exceeding keeper/deadline cases, readonly member failure with delayed siblings, false-ready/start receipts, wrong helper exit/replacement, old partial mutation and archive fail-closed regressions. Success must fit the unchanged finite operation/helper budgets;8parallelism is not automatically an8× wall-clock improvement where synchronous source/history checks dominate.

This is permission to proceed with the **new exact source design and offline qualification**, not approval of unprovided bytes or any operational command. No more observation is requested merely to reconfirm the established keeper failure. Reviewer8 used source/file reads only for this update; no command/test/live/Docker/network/private runtime/store access or production/test/Git/Flownix mutation. **Only report32 was appended.**

## 25. New export-continuation complete SOURCE review — no source blocker found; live HOLD pending agent9

### 25.1 Read scope, exact bytes and current decision

Read the **complete** `deploy-compensate-af1327-export-continuation.mjs` (654 lines) and CLI (62 lines), including the actual batch scheduler, extended prefix/journal parser, all namespace checks, helper lifecycle/transfer/retirement, finite diagnostics and complete terminalization path. Also rechecked shared journal semantics, unchanged helper validators and ModuleAPI execution source closure. **No concrete source blocker was found in this complete read.** This is not a final source+offline/live GO: agent9's67MiB/real-keeper/RPC-delay qualification is still pending final evidence in reviewer8's context.

Fresh inert SHA/syntax check independently observed:

| Frozen new file | SHA256 |
|---|---|
| `scripts/deploy-compensate-af1327-export-continuation.mjs` | **`ec3ff42ca2bf5d991afb4439fcdd511d43898dd9e9fcf895279f7169f38a8081`** |
| `scripts/deploy-compensate-af1327-export-continuation-cli.mjs` | **`f1f2724bb045d9daed75f4c2bc2a28d26afec550a2a464fae62cb11a8f0b4bcb`** |

Both `node --check` **PASS**. All **33** prior run9 tracked source/test files remain unchanged, including consumed f9d317 route/41b0 CLI and shared adapter/stores/journal/helper/policy sources. No operational prepare/check/continue was called and no suite was rerun. Author-reported9 units/unchanged anchors are not silently promoted into independently inspected latency/integration evidence.

**Current disposition: source review has no identified blocker; ALL live check/continue/retirement/cleanup remain HOLD until agent9's final source-bound green evidence is inspected. No command/token permission is issued in §25.** Parent remains sole operator with no concurrent actors/source edits.

### 25.2 Specific source obligations independently checked

| Obligation | Source finding |
|---|---|
| Exact failed-attempt admission, no old retry | `:35–54,122–151,234–313` adds a **new fixed child**, pins consumed old route/CLI hashes, exact failed-compensation file set and1116 pending readonly export with1115 settled0. It permits exactly one historical helper create/start pair before that tail, requires actual copy qualification/adoption/custody/source/root/home/owner/session binding, and validates original+forward evidence unchanged. Old journals are not settled or reopened. |
| Exact new-current exited73 authority | `:39–44,391–398,438–444` pins the exact helper ID/name/image/Created/StartedAt/FinishedAt and requires full production reservation-helper validation in actual `exited` state, exit73/PID0/restart0/noError. It records a separately observed current helper authority, with program source hash rather than raw large Args/Env; it does not rewrite its historical epoch or relabel it ready. |
| No broad helper/census exemption | `:351–428` requires eight exact peers plus precisely the known retained helper and, while owned, one new helper. Both label/name census and all volume consumers must match. Normative app image/container, network, mount and credential-volume validators remain; no all-helper filter makes generic status green. Until retirement `checkStatus()` uses this exact extended validator; afterward it returns to ordinary production status (`:446–451`). |
| ≤8 concurrency and dependency-safe waves | `:153–206,351–372` allow only fixed readonly job forms, at most8 unique keys per wave, at most2 sequential dependent waves. First-wave jobs use already pinned local endpoint and original fixed IDs; no context/peer output retargets them. Context/daemon/eight peer IDs/images/helper census must validate before dependent image/network/volume reads. Results are associated by input index/key, never completion order. No exec/lifecycle/create/delete/export is admitted as a batch job. |
| All-settled and one truthful journal bundle | `runAf1327ReadBatch():173–206` uses `Promise.allSettled`, waits for every started transport and its post-guard, checks active0, then validates complete results. Individual jobs never submit journal entries. One `EXPORT_CONTINUATION_READONLY_BATCH` encloses both waves; settlement0 follows successful required calls/validation/guards. Rejected work leaves a single pending bundle and finite job failure. The journal WeakSet and route `readBatchActive` prevent a second batch/ordinary request/lifecycle overlap (`:179,205,334–347,436`). Global `createEngineJournal()` is unchanged. |
| Full guards per1MiB chunk, no stale whole-transfer pass | Existing `createAdapterSnapshots`/transfer/read prechecks remain. New export dispatch additionally runs full `check()`/`describe()` after **every** chunk/manifest call **before returning its bytes for JSON/protocol/length/hash processing** (`:550–556`). Every readonly job has pre/post `stable()`; complete describe checks source/owner/supervisor/helper control+epoch/peers/topology/volume membership. No chunk parallelization, once-per-transfer guard caching or skipped historical source-file fences was found. |
| Unchanged300s keeper; conservative280s bound | `:47,225–226,534–565` sets helper deadline **280000ms from host pre-start monotonic time**, not a fabricated ready/start timestamp. Every source guard and transport cap consumes it along with the global20min deadline. Existing production backup program remains unchanged at300s after ready. Budget covers actual start/readiness/export/stop/remove/final census; failure does not grant completion. After expiry only a fenced **local failure.json** can bypass helper budget; `request()` rejects that mode, so it cannot become a lifecycle/deadline override. Global deadline remains active. |
| Durable actual started/ready receipts | `:529–549` binds new helper fullID/normal production control, acknowledges start once and proves running/new epoch; writes/fsyncs `started.json`, then validates actual ready=true/llmPresent=true between full guards and writes ready receipt, source-program hashes, UTC/elapsed budget **before transfer**. No ready boolean replaces snapshot completion. |
| Partials and current source closures preserved | `:276–317,320–331,484` captures new route/CLI and all prior executors; pins old hashes; matches every old adoption seal; retains original evidence index+partial layout/actual reported core sizes and stamp fences. No partial continuation/relabel/overwrite. Source proof includes the ModuleAPI discovered execution closure (`public-llm-stand.mjs:1250–1286`), including `public-llm-source-build.mjs` and shared transfer/policy/trust imports—not merely the explicit new EXECUTOR_FILES list. New validators are therefore within existing fenced source authority. |
| Fresh four-store proof before exact retirement | `:568–581` uses new directories and real production capture/transition with schema5/no migrations. Complete fresh all-four-store equality against original fenced baseline precedes retirement. Only the exact exited73 helper is non-force removed once after a new full describe, with durable submission, exact-ID ack and successful exact post-census; no stop/restart/name/prune or retirement before new proof. Host partials/journals remain. Then fresh before-API → OLD API → after-API equality → OLD web last (`:582–600`). |
| Honest degraded outcome, custody and archival | Public trust/metadata/real-clock14day expiry/pins unchanged (`:452–484`), API/worker resource/core and fixed health GETs retained. Terminal result remains old-restored/CVE_EXPIRED_DEGRADED, payload integrity incomplete, globalReadOnly:false, no NEW publication. Production custody/history readers consume recursive evidence including both prior failed children plus new proof/retirement; all helpers gone/no batch in flight before terminalization. Recognized guard last/owner inode archive/fail-closed late refence preserved (`:607–650`). |
| Finite diagnostic bridge | `:64–75,334–344,645–650` preserves existing allowlisted shared backup and isolated-transport projections plus fixed job keys/metrics/first failure rather than raw stderr/Error/Args/chunks. Past-helper-budget failure recording is local only. Shared older failures/records are not rewritten. |

These are source findings, not proof of actual runtime speed or current applicability. In particular,8-way transport does **not** parallelize synchronous source/history hashing; adequate wall-clock margin below280s still depends on the latency evidence. No reviewer patch was made to change that boundary or to make tests green.

### 25.3 Pending evidence and next decision boundary

The remaining finite review is agent9's **new actual-coordinator**67MiB/keeper/RPC-delay execution and failure/drift/journal/archive assertions at these frozen hashes. Inspect its raw receipt/TAP/manifests, not just a GREEN headline: old serial path's reproduced keeper73, new success under comparable delayed calls, measured helper elapsed/max-in-flight, per-chunk pre/post guards, single-pending journal and delayed-sibling all-settled failures. The280s and global20min bounds, immutable prior source/partials and exact after-proof retirement must remain true. No new full-root/UI/old43-test replay or live timing experiment is requested.

If that evidence is green and source remains identical, the next independent decision can authorize **one readonly current-state check**; a later exact-token continuation remains separate. **Until then no check/continue command, helper removal, refresh, source wiring or new operational nonce is approved.** Existing lock and all failed attempt evidence stay retained; no restored/fresh-preserved/deployed claim.

Reviewer8 performed complete source/file reads and one inert SHA/syntax verification only. No tests/operational prepare/live/Docker/network/provider/private runtime/env/key/store access, production/test/Git/Flownix mutation or lifecycle action. **Only report32 was appended.**

## 26. Actual96MiB scale / guard-composition feasibility — live HOLD, bounded design GO

### 26.1 Actual size invalidates the smaller performance qualification

Parent now supplies actual manifest sizes: core ledger **100401152bytes (95.75MiB)**, core auth118784, LLM history618496 and quota172032. Total payload **101310464bytes (96.6171875MiB)**. With unchanged1MiB chunks this is **96 ledger chunks +1auth +1history +1quota =99 data chunks per complete four-store capture**, plus initial/final manifests per group and all helper/setup/guard/stop/remove/census work.

Parent reports the smaller approximately70.5MB case was green at **278s**, only2s below the280s helper budget. **That does not qualify the actual payload or provide adequate operational margin.** §25's no-identified-source-blocker finding is not performance approval. Parent explicitly HOLDS all live checks; reviewer8 agrees. No check/continue/retirement/refresh permission exists, and an unfit actual-size budget must not be applied.

### 26.2 Explicit feasibility decision — acceptable readonly transaction composition, not “metadata equals hash”

**FEASIBILITY GO to prototype a route-local composition of:** initial complete hash-anchored proof; strict metadata/FD/path invariants before/after every parallel readonly job; **full cryptographic source/history/file verification before/after EVERY readonly batch and EVERY chunk**, with all existing content/protocol/preservation/lifecycle barriers retained. This may remove redundant per-RPC full content sweeps without skipping predicates at the points where evidence is accepted or actions become authorized.

It is **not** a claim that inode/ctime alone is a cryptographic content proof, nor literal equivalence of every intermediate old hash observation. The acceptable equivalence is the security/acceptance behavior of a bounded **readonly transaction**: no outputs become accepted authority, no chunk is consumed/published and no lifecycle/custody transition is authorized unless its required full pre/post barriers and all per-job invariants pass. A metadata-only proof exported as a standalone replacement, a TTL cache, or reuse of an old “hash was good recently” result is **not approved**.

Source basis rechecked: current batch invokes `guard()` around each readonly job and around bundle/journal barriers (`export-continuation.mjs:173–205`); `stable():320–330` invokes source/proof/history sweeps, and journal intrinsic guards may invoke surrounding guards again. `sourceFileFence()` (`public-llm-stand.mjs:634–653`) reads/hashes full public bytes with before/opened/post-FD/path checks; `exactRestoreFile()` (`deploy-exact-restore-b97d0c7-cli.mjs:49–68`) similarly compares full sealed identity/hash. Retained history proof already combines initially validated content/custody with byte-proof and directory/evidence stamp checks (`deploy-adapter.mjs:124–159`). The expensive operations are real; their actual cost/multiplier must be measured, not assumed or optimized away globally.

### 26.3 Conditions for the fast strict proof and acceptance barriers

1. **Initial anchor stays full and immutable.** Capture the same complete source execution closure, current executor hashes, public configuration/descriptor, owner/custody/history, original+failed prefixes and partials using the existing full validators. A fast anchor must be established in the same verified generation (bracket its construction with full proof/consistent stat+FD/path checks), not learned from a changed file after the hash. Never rebaseline expected metadata/hash merely because a comparison fails. Preserve the original digest in tokens/seals; do not substitute `opaque:true` for a public source/content proof.
2. **Fast per-job invariant is strict, immediate and source-bound.** For every relevant immutable file, check regular/no-symlink, exact canonical path/ancestors, dev+inode, uid, mode, nlink1, size and **mtime+ctime at the highest available precision** against the anchored generation. Where opened, use readonly NOFOLLOW/NONBLOCK, match opened FD to the anchored path and recheck FD/path afterward; no unbounded descriptor cache or leak/resource-budget increase. Directory/prefix membership and protected publication/partial identities must remain covered, with full names/content checks at the specified barriers. Do not use only path/mtime/size or a time-based “recent verification” exemption.
3. **Critical authority gates remain immediate.** Keep supervisor lease/inode/session, exact owner/lock/recognized guard state, source/partial metadata drift, foreign actor/pending markers, global/helper deadlines and batch-in-flight exclusion before/after every job. Small owner/JWT/private-byte bindings and journal's own inode/expected-byte validation must not be lost in a blanket fast substitution; no secret bytes/digests enter diagnostics. This optimization is for repeated large immutable-source/history sweeps, not authorization/session checks.
4. **Full batch barriers remain explicit.** Full verification precedes a readonly bundle and follows all settled jobs/dependent waves before accepting the batch result, committing newly observed authority or settling success. Keep deterministic result binding, all typed namespace/image/container/network/volume/helper assertions, ≤8 in flight and all-settled behavior. Validation may inspect bounded provisional results internally, but cannot publish/act on them across a failed/missing full post-barrier. Any member/metadata/post-hash failure prevents settlement0/next action and retains HOLD; no normal request or second journal submission overlaps pending work.
5. **Full per-chunk barriers remain, with no thinning.** Every ≤1MiB chunk still has the existing full pre/post source/history/owner/helper/peer/file-stamp guards and real manifest/offset/length/encoding/hash checks; response bytes are not accepted/written as a validated chunk before the post-barrier. Retain final file hash, fd/path postchecks, fsync/no-replace publication and full snapshot/typed four-store equality against original baseline. No larger chunk, reduced check cadence, sampled files, cached pass across chunks, data throttling or payload drop.
6. **Lifecycle/receipt/token barriers are not the fast region.** Exact new-helper start/ready receipt, stop/remove, retired73-helper removal, OLD API/web starts, pre/after-API equality, source-bound review token, custody completion and both archival boundaries retain complete full pre/post guards. No “fast mode” flag/caller-selected proof, generic shared guard rewrite, source-hash-closure omission or weakening of old f9d317/other executors. New expected evidence from a route's own acknowledged writes is sealed through its existing guarded record protocol, not a global anchor refresh.
7. **Same finite budgets and failure semantics.** Keeper300s, helper budget280s from pre-start monotonic, operation20min, chunk1MiB, concurrency≤8, memory/output/resource caps and CVE14day policy stay unchanged. Post-budget handling remains local finite failure recording only. No TTL, worker/provider/scan operation, helper restart, partial/journal rewrite or lifecycle retry is introduced.

A similarly acceptable alternative is to reduce **equivalent redundant readonly RPCs** within a source-defined batch (e.g. reuse one complete exact-ID image/container census to satisfy identical assertions), provided dependency/identity/cardinality/foreign-consumer checks are all retained at the same acceptance barriers. No sampling/filtering away unknown helpers or stale cross-batch cache. Evidence must demonstrate actual equivalence and cost, not just fewer lines/calls.

### 26.4 Actual-size RED→GREEN and CPU-cost evidence required

Agent9 should use at least the actual dimensions in §26.1 and the real guard/source/history closure + native synthetic SQLite/export/manifest/chunk/hash/fsync work. Show:

- **RED** for the presently insufficient guard schedule at actual size under the established RPC-delay/keeper model; a truthful280s helper-deadline refusal is valid RED—do not keep it running or falsify its journal just to manufacture exit73. The original keeper73 incident is already established separately.
- **GREEN with ≥30s helper-budget margin** means **each helper finishes its entire start→ready→all four-store exports→stop/remove→final census/receipts in ≤250s**, measured against the unchanged280s budget, not merely finishing transfer by250s or comparing against keeper300s. All three capture phases and the20min operation bound remain covered.
- Include **actual CPU/filesystem guard cost**, not only virtual RPC sleeps with mocked no-cost guards. Report source/history/file counts/bytes, full-vs-fast verification invocation counts, actual hashing/stat/FD work and per-helper elapsed/max-in-flight. Parallel latency model must account for wall-clock overlap and real synchronous work without hiding or double-counting it. A smaller fixture's old278s or extrapolated throughput is not actual-size evidence.
- Fault tests: same-size source mutation; mtime restoration with ctime drift; mode/uid/nlink change; symlink/rename/ancestor swap; stale FD versus replaced path; change during a read and failed **post-FD/path** check; changed directory/prefix/retained partial/history/custody; mutation after a job response before full batch/chunk post-barrier. Each must fail before result consumption/next lifecycle/retirement/commit, even if all RPCs themselves returned success.
- Keep delayed-sibling/all-settled/single-pending journal, helper epoch/replacement/exit, budget boundary, wrong manifest/chunk, lost start/remove ack and archive fail-closed regressions. Assert fast-per-job and full-pre/post-batch/chunk counts, not just a terminal success flag.

This is bounded design/prototype approval, **not approval of unprovided optimized bytes or a live command**. A new source hash and source-bound qualifying raw evidence must be reviewed before any check; parent correctly refuses unfit budgets.

### 26.5 Concrete retained-file admission checkpoint raised early

One exact source/data-binding question needs resolution from the parent's **already available** sanitized file list/manifest, without another live timing probe: current `ec3…` source fixes `EXPIRED_EXPORT_CORE_NAMES.ledger = 'ledger.sqlite'` and retained bytes32505856. Shared transfer (`public-current-backup-transfer.mjs:109,117–149`) writes incomplete content as **`.ledger.sqlite.exporting`** and only publishes `ledger.sqlite` after the complete manifest length/hash succeeds.

If the reported32505856bytes are the incomplete ledger corresponding to the100401152-byte manifest, its actual basename matters: a pin to the completed basename would refuse the real prefix (or misdescribe the partial). **Actual basename was not included in the new parent packet; this is a concrete pending binding check, not a claim that a mismatching file was observed by reviewer8.** Bind the actual retained name/size/identity/hash and keep its incomplete status. Do not rename, finish, overwrite, pad or relabel the file to satisfy admission; don't loosen the prefix to accept arbitrary artifacts. If names refer to different generations, preserve that distinction rather than conflating them.

Current state remains all live HOLD, owner/helper/partials/journals preserved, compensation/rollout incomplete. No prototype/source/test change was made by reviewer8; this update used source/file reads only, no commands/tests/live/Docker/private runtime/store/Git/Flownix action. **Only report32 was appended.**

## 27. Final bounded optimization direction — FULL physical identity is sufficient; no transfer for its own sake

### 27.1 Explicit feasibility GO, limited to the existing recovery objective

**FEASIBILITY GO** for the parent's final proposal: compare **full SHA256 + exact size of all four actual freshly produced native-backup files** to the corresponding **sealed ORIGINAL host backup files**, privately in machine memory. If every file is byte-identical, the original independently qualified schema5 backup bytes are also an exact durable representation of that fresh phase. With unchanged file-role mapping/decoder/fingerprint contract, this implies the same schema/rows/rowids/history/quota/auth contents and original logical fingerprints; it is strictly more restrictive than logical equality, not a weakening.

Therefore **a slow payload transfer/new host duplicate is not intrinsically required** to establish the already requested fresh four-store equality. No scanner/provider/native finding run, new feature, migration or contract rewrite is needed. The ordinary independently validated native backup producer, pinned OLD image and readonly source mounts remain the source of the fresh coherent files. The fixed builtin-fs/crypto proof hashes their actual bytes, not merely a declared old ready/manifest hash.

**Mismatch/error/unavailable proof means HOLD, no fallback.** Physical inequality can arise even when logical data are equivalent; that may produce a conservative refusal, but must never be “fixed” with header masking, timestamp normalization, padding, logical fallback, transfer fallback or a partial match. No such change is authorized.

This is approval to finish the **new, not-yet-live continuation/CLI only** on that bounded design. Consumed f9d317 route/CLI, old journals/partials, shared entrypoints and generic guards remain unchanged. **No new source/evidence GO or live check/continue token is issued before the actual new bytes and agent9 results are reviewed.**

### 27.2 Exact proof composition required

1. **Fixed four-file correspondence.** Expected sizes are core auth118784, core ledger100401152, LLM history618496, quota172032bytes. Compare host `ORIGINAL/snapshots/fenced/{core/auth.sqlite,core/ledger.sqlite,llm/auth.sqlite,llm/ledger.sqlite}` with that phase's **fresh helper** `/backup/{core/auth.sqlite,core/ledger.sqlite,llm/auth.sqlite,llm/ledger.sqlite}`. These are fixed protocol paths, not new CLI selectors. Bind all four distinct roles exactly; reject missing/extra/duplicate/swapped fields, wrong lengths, noncanonical/oversize receipt or invalid digest syntax. A hash of the correct length is not itself a match.
2. **Real fresh coherent producer, not a live main-DB hash.** Keep the production reservation-schema5 native backup program/validators and same pinned OLD API image (`public-llm-stand.mjs:727–734,1110–1128`). It must actually complete its independent consistent backups and durable ready indication for each phase. Hash `/backup` snapshots, **not underlying live SQLite mainfiles**: an unchanged mainfile with new WAL rows would otherwise be a false equality. Preserve existing producer source/WAL/coherence/integrity safeguards. Do not pass the expected host digests into a helper that could merely echo them or replace the producer with a matching-data fixture.
3. **Full bounded builtin hashing with FD/path race checks.** The fixed readonly helper probe uses only builtin fs/crypto, bounded streaming buffers, readonly NOFOLLOW/NONBLOCK, exact regular-file/size/ownership/mode/nlink constraints, no symlink ancestors, before/opened/post-FD/path dev/inode/size/mtime/ctime comparisons and expected absent backup sidecars. Hash **every byte** of each file and verify actual read count/EOF matches size; no sampled pages/headers or manifest-only digest. Host ORIGINAL hashing uses equivalent full-file and sealed-generation checks. A stale FD cannot qualify a replaced pathname; truncated/grown/changed files refuse. No DB open, network, environment dump or source/actual-store write is needed for this probe.
4. **Same authority before and after the proof.** Exact current daemon/context, owner/supervisor/source/history/publication/JWT, eight peers and precisely owned old/new helper census/control/epochs/mount/volume/readonly-source checks remain. Fresh helper ID/start/ready/program/phase are bound to the invocation and post-observation; failed/old helper output or another phase cannot substitute. Full namespace/source/custody guards bracket hashing and **precede acceptance**. Keeper300s, conservative280s helper budget, operation20min, ≤8 readonly concurrency and resource/output limits stay unchanged.
5. **Private digest comparison, honest public provenance.** Compute/compare physical hashes internally only; never add database physical hashes or raw machine receipt/paths/bytes to public authority, stdout, finite diagnostic or a secret-bearing exception. Public proof records may identify phase/role/helper generation/program source, actual checked sizes and **all-four-byte-identical:true**, with the existing original baseline provenance. Return inferred logical baseline fields **only from the private successful four-file comparison path**; do not manufacture equality by assigning fresh=baseline and running a tautological assertion without that proof. Record the basis as physical-byte-identity, not a completed chunk transfer or separately recomputed logical decode.
6. **Durability and recovery artifact remain real.** The sealed, already qualified ORIGINAL host files are retained/verified unchanged through acceptance and terminalization; after full physical equality they serve as the byte-identical durable copy for that fresh phase. New host snapshot files need not be fabricated or transferred merely to satisfy an old capture API's directory shape. Native helper cleanup must not erase the only proven durable baseline. Existing failed host partials stay immutable historical evidence, not inputs to this proof.
7. **No fictitious per-chunk coverage.** With zero export chunks, there is no per-chunk guard to skip and no claim that chunks were verified. Replace the chunk-transfer unit with one complete, bounded readonly full-file-proof unit and its own full pre/post barriers and single truthful journal submission/settlement. All-settled batch and no unresolved-overlap rules still apply. Source/hash guard simplification from §26 is not required merely for this route if eliminating transfer already supplies adequate margin; prefer the smallest sufficient exact change.
8. **Unchanged action ordering and HOLD semantics.** Complete fresh all-four equality against ORIGINAL **before** exact exited73-helper retirement, then a fresh before-API proof, OLD API once, fresh after-API proof/equality, OLD web last, explicit CVE-degraded acceptance, correct custody/history and guard-last owned archival. Every phase gets its own actual fresh proof. No source DB mutation/migration/rollback, TTL/resource/helper-keeper/chunk increase, provider/new scan, header masking, old-token reuse or lifecycle retry.

Existing `createAdapterSnapshots()` physically transfers then fingerprints local files (`deploy-adapter-stores.mjs:46–95`); its historical implementation need not be weakened. A narrowly reviewed new route-local capture/proof may infer the same logical result **because complete physical identity was actually established**, keeping the old independent baseline and shared validators intact. No broader generic snapshot-mode feature is requested.

### 27.3 Finite actual-size evidence and next step — finish, do not expand scope

Agent9's requested new bounded package is appropriate: **actual≥96MiB/native four-store backup**, actual full host/helper hashing and source/namespace/FD guard CPU cost, same RPC-delay/keeper model, plus single-bit mutation of each relevant side/role, host baseline drift, FD/path/symlink race, wrong phase/helper/program/size/digest/protocol, budget expiry/lost response and forbidden fallback. Assert a mismatch leaves HOLD **before the next authorized action** (notably no OLD web after after-API mismatch), with original/partials/owner untouched. Preserve exact-helper retirement/custody/archive failure tests and no scan/provider operations.

Require measured whole-helper completion with the already agreed safety margin against280s (≥30s, i.e.≤250s) and the20min operation bound, using the actual-size proof—not the earlier approximately70MB/278s result, tiny fixture hash or mocked successful manifest. This does not require a slow transfer experiment once the transfer is removed; directly test the actual full-byte proof and real native producer. Under unchanged source, no further feature/refactor/full-root suite is needed.

When the **new route/CLI hashes and final green raw evidence** are ready, reviewer8 can immediately perform the finite source/evidence review for **one readonly check**, followed separately by that check's exact-token continuation decision. No extra diagnostic round or payload transfer is requested for its own sake. For now all live operations remain held. Reviewer8 performed source/file reads only and appended this report; no command/test/live/Docker/private runtime/store/production/test/Git/Flownix mutation or lifecycle action. **Only report32 was appended.**

## 28. Native zero-byte WAL — narrow reader correction feasible; no producer/state mutation

### 28.1 Actual offline RED and explicit feasibility decision

Parent reports agent9's actual-coordinator physical-proof case failed **before main-file hashing** because the real native producer leaves **zero-byte `core/auth.sqlite-wal`**. Earlier four-main-file comparisons were byte-identical, but that does not turn this new interrupted coordinator run into PASS. Retain its RED result and exact failing stage; no live operation has been authorized/performed by reviewer8.

**FEASIBILITY GO** for correcting the new fixed physical reader to accept a **known, strictly sealed zero-length WAL**, plus narrowly qualified ephemeral SHM if present. A zero-byte WAL has no WAL header/frames/commit payload; its mere pathname does not invalidate the coherent main snapshot. A stable SHM wal-index cannot supply missing database pages from a zero-length WAL. Consequently, complete equality of all four qualified **main** files still establishes equal persisted SQLite contents, provided no hot rollback/nonzero WAL payload or concurrent snapshot change is accepted.

This **supersedes only §27.2(3)'s blanket “expected absent backup sidecars” assumption**. The actual native producer does not promise that unnecessary absence. It does not relax native backup/coherence validation, full main-byte hashing, equality with original baseline, phase/namespace/custody/budgets, or any lifecycle gate. Do not modify the producer or filesystem to satisfy the reader.

### 28.2 Concrete acceptance conditions — not a blanket sidecar ignore

- **WAL absent or exactly empty, both explicitly observed.** For each fixed main snapshot, inspect only its exact `-wal` path. A present WAL must be owner-correct regular, nlink1, expected protected mode, canonical/no-symlink path; readonly NOFOLLOW/NONBLOCK-open it, bind FD/path dev+inode/uid/mode/nlink/size/mtime/ctime, prove actual size/EOF0 and stable identity before/after the **entire four-file proof**. Nonzero WAL—even only a header, one byte or otherwise “apparently unused”—is HOLD. No WAL parsing exception is needed or approved.
- **Stable presence is part of the proof.** Capture absent/present sets and parent-directory identity/layout/ctime at the start, then recheck them at the end, along with every opened FD and pathname. Reject appearance/disappearance/replacement, symlink/hardlink, growth then truncation, metadata/content drift or path/ancestor substitution. Use the same strong race/owner checks as the main-file reader. Do not treat an inspection/open error as absence. The fixed native producer must already be ready/quiescent; no new SQLite open is introduced by the observer.
- **SHM is conditional and narrowly bounded.** A present exact `-shm` is accepted only while its corresponding **actual present WAL is verified zero-length in the same proof generation**. Require owner-correct regular/no-symlink/nlink1, readonly NOFOLLOW, fixed producer-observed bounded size/layout (not an arbitrary unbounded sidecar), stable FD/path/metadata and privately sealed bytes before/after. Any SHM change, oversized/unknown shape, replacement or SHM without the qualifying zero-WAL state is HOLD. Its bytes are ephemeral index evidence, not a database payload substitute and not a public digest/receipt dump. Do not require its bytes to equal another generation's SHM; require stability of this generation and full matching main files.
- **Rollback journal is never ignored.** Any nonzero `-journal` is HOLD. Do not introduce a generic “all sidecars are harmless” branch. Any accepted zero-journal state must, if actually required by the fixed producer case, satisfy the same explicit known-empty regular-file/FD/path/presence/stability rule; do not silently widen the reader beyond its source-bound tested pattern.
- **All four main files are still fully compared.** Hash every main-file byte with exact sizes, complete reads and FD/path postchecks on both ORIGINAL host baseline and fresh helper generation. Both sides independently satisfy the non-payload-sidecar rule. Only after all four private SHA256+size comparisons and sidecar/full namespace/source postguards succeed may the existing logical baseline fields be inferred. No header masking, checkpoint, WAL replay, deletion/truncate, normalization, filesystem copy, post-constructor, logical/chunk fallback, raw digest publication or “main hash good so ignore sidecars” shortcut.
- **Honest result vocabulary.** Evidence means **all four main files byte-identical + non-payload sidecar state validated/stable**, not byte-identical entire directories or absent WAL. Retain the true native producer and actual ready/helper/phase identity. Keep300s keeper,280s budget, no chunk path, exact failed-prefix/partial preservation and retirement only after new accepted proof. Sidecar correction grants no cleanup, API/web start, refresh or token reuse.

### 28.3 Bounded next evidence — finish the existing package

Agent2 may make this minimal correction **only in the new not-yet-live reader/continuation**, then freeze its new source hash. Agent9 should rerun the actual-size/native-coordinator positive with the real zero-WAL state (and actual SHM if present), proving that all four main-byte hashes are now actually reached and compared, not merely bypassing the old refusal. The prior early RED remains historical.

Required focused negatives are small: one-byte/nonzero WAL or journal; missing/extra/swapped main or wrong size/hash; WAL/SHM symlink, wrong owner/nlink/mode/size; appearance/disappearance or replacement midproof; append→truncate/metadata drift; SHM content change/unknown shape/without zero WAL; main and host FD/path postcheck drift. All refuse before accepting a proof or the next lifecycle action, without modifying state or invoking a constructor/checkpoint. Keep existing private-output canaries, actual96MiB CPU/latency/margin and custody/retirement/archive assertions. No slow transfer/full-root/new live diagnostic is requested.

**No source/evidence/live GO yet:** reviewer8 has not received the corrected frozen bytes or final actual green packet. After those are reviewed, one readonly check/new token remains the next gate, not another speculative feature. This update uses report/file reads only; no command/test/live/Docker/source/test/Git/Flownix or state mutation by reviewer8. **Only report32 was appended.**

## 29. Final ZERO-WAL physical continuation — source/offline GO; ONE parent readonly check only

### 29.1 Exact reviewed freeze and independent verification

Reviewer8 completed the entire current750-line continuation and62-line CLI review, the relevant real-native/serialized-proof/batch/sidecar/coordinator test and fixture bodies, reports40/41 and raw final receipts. This decision supersedes §§27–28's pending-source/offline gate **only for these bytes**:

| File / artifact | SHA256 |
|---|---|
| `scripts/deploy-compensate-af1327-export-continuation.mjs` (80547bytes) | `25dec2351f8053c1420a9bae5faf4f4949491623f99185da0a4b023785e8bac1` |
| `scripts/deploy-compensate-af1327-export-continuation-cli.mjs` (4669bytes) | `3e7943c1f71dc6c0d8a533f062b131100c4674a14449ea4d2ef0905c1be3545c` |
| Serialized fixed physical proof | `02a92e94213c3f1301eceb73460aaae0ae5598c96d832250089ad4d94add2edc` |
| Agent9 final integrity receipt, `test-results/completion20261111-compensation-af1327-zero-wal-tests/zero-wal-final-integrity.json` | `d676ac83a9225b3e86586e02d42c402cb941c55259104e4f0b9b7e959168f70a` |
| Keeper test | `f3b81e1d2026b0782eaf6d91687d2d5c5a44c6b1f88ff0926a1c7a952f4ee1f6` |
| Keeper fixture, unchanged | `f08141130f3242ff65b2e48d3a9043b89fa9ab7bcaefb042aec4f1dd0c83f365` |

One reviewer-owned **inert** Python verification command, bounded60s, exited0. It independently recomputed the integrity SHA, all38 current public source/test hashes,34 protected-file matches to `protected-before.json`, all8 before/after38-file snapshots for runs2–5, and all34 artifact byte-length/SHA bindings. It parsed the actual TAP totals and receipts, checked exit0/no timeout/fail/skip/cancel/todo/unhandled markers, compared embedded TAP diagnostic JSON with the raw metrics, checked native full-byte equality and phase ordering, and reconstructed the exact serialized program from source. Node23.11.0 `--check` passed for both files and the reconstructed program **without executing them**. Report41 matches its sealed hash and retains its old report as an exact byte prefix.

No test was rerun, no operational CLI/prepare/import was executed, and no private/runtime/store/Docker/network access occurred. The old43-case test/fixture and consumed f9d317 executor remain unchanged; they were **not** rerun or retroactively called successful live operations.

### 29.2 Source findings — no blocker to the bounded readonly check

| Acceptance boundary | Independent finding |
|---|---|
| Exact failed authority | `:171–229,301–339` binds original980, failed forward19 and failed compensation1116 journals/adoptions/custody and the original owner/supervisor inode. Pending readonly tails stay explicitly settlement-unknown; no fabricated settle/epoch. New child must not already exist. Consumed f9d317/41b0 executor hashes remain required. |
| Retained evidence and full guard composition | `:345–422` seals original/failed prefixes, partial layout/names/sizes/identity/hash, protected publications/pending markers, JWT privately, execution-source closure and catalog/history. Full `stable()` remains around each job and barrier; no metadata-only fastguard, TTL or skipped transfer guards was introduced. |
| Bounded parallel reads | `:231–284,424–515` allows only fixed readonly jobs, ≤8 per wave, dependent second wave, `Promise.allSettled`, one journal envelope and complete postguards before committing observed authority. Per-job failure drains siblings and retains HOLD; no overlapping ordinary journal submission. Full nine/ten-member namespace validation includes the real old helper rather than filtering it away. |
| Complete physical identity | `:96–168,575–580,650–665` streams all bytes of four actual native backup mainfiles with64KiB buffers, exact EOF and NOFOLLOW/FD/path/owner/mode/nlink/nanosecond-generation checks. The private ORIGINAL baseline is fully reread and verified before/after acceptance. Strict role/key/version/size/digest response validation precedes private fullSHA+size equality. Only this successful path returns an inferred logical-baseline clone. There is no header/counter masking, constructor normalization, logical/chunk fallback or fake transferred snapshot. |
| Sidecars | All sidecars are censused before any main hash and rechecked after the complete proof. Optional WAL must be owner-correct regular0600/nlink1, actual size/EOF0 and stable FD/path generation; optional SHM is exactly32768bytes and allowed only with that present empty WAL. Any journal, nonzero WAL, symlink, replacement, appearance/disappearance or drift refuses. FDs stay held and close on success/error. |
| Freshness and lifecycle ordering | `:606–696` retains actual unchanged native producer, start/ready receipts, same pinned OLD image/read-only source mounts,300s keeper,280s helper budget from host pre-start and20min operation bound. Three distinct phase-local full proofs remain. Fresh equality precedes exact non-force exited73 retirement; before-API equality precedes OLD API once; after-API equality precedes OLD web **last**. No worker/gateway restart, migration, DB rollback, scan/provider/refresh or automatic retry. |
| Honest degraded completion | `:531–556,697–750` authenticates the same public descriptor/pins and real current14day expiry without making expired CVE ready. Only later apply qualifies ordinary resource/core/API/site checks and custodyv3/4 `old-restored`; full CVE payload integrity stays unclaimed. Exact owner inode is archived, recognized guard is archived **last** after accepted completion/history/evidence, and uncertainty retains/re-fences HOLD. No NEW publication. |
| Check-only separation | CLI `:21–35,48–59` refuses review/ack flags on `check`; `prepare` reaches only the read-only qualification/summary return. Child/journal/helper creation, temporary-copy constructors, removal/start, HTTP site qualification and archival live inside once-only `execute()` requiring separately reviewed apply token plus inherited supervisor. |

**Precision on §28.2 SHM wording:** the final reader seals SHM **FD/path/generation metadata including nanosecond ctime/mtime**, not an independent full-SHM-content SHA. Its bytes are not database payload authority and never substitute for absent frames in a verified empty WAL. This is acceptable for this quiescent native snapshot proof: main bytes are all cryptographically compared, SHM generation is held through the proof, and an actual SHM byte-write with restored mtime is tested to refuse via ctime. Do not describe this as an SHM hash, byte-identical snapshot directories, or a new relaxed WAL policy.

**Actual retained-partial naming remains an applicability check, not a manufactured match.** Production `:45–46,379–386` still requires exact retained `core/ledger.sqlite`32505856bytes; the synthetic failed-transfer fixture rebinds its own actual `.ledger.sqlite.exporting` name only. Reviewer8 has not independently received the real basename (§26.5). The authorized readonly check must enforce the real frozen prefix and refuse if it differs. This grants no rename, relabel, prefix relaxation, source change or subsequent continue after a refusal.

### 29.3 Raw actual-size offline evidence — PASS, not runtime preservation

Runs2–5 are source-bound **58 PASS /0 FAIL**: exact native four-file comparison1, current units/sidecars55, **one** full positive coordinator1 and actual fresh-main mismatch coordinator1. Run1's separate producer-shape1 is historical supporting shape evidence, **not** a current-reader proof; total59 must not be advertised as59 current-freeze tests.

- Native temp sizes exactly match the parent packet: auth118784, ledger100401152, history618496, quota172032; **101310464bytes** total. Actual fullSHA, lengths, headerSHA/counters/schema-cookie all match ORIGINAL; no ignored bytes.
- Each of3 positive proof executions really runs the serialized builtin fs/crypto program over101310464bytes in a real local Node child with only `/backup` mount virtualized. All4 mains +4 actual native core sidecars are opened; no FD leak;611-byte response stays under2048. Zero chunks and no fallback.
- Full coordinator helper host-budget elapsed: **12.849s /12.557s /12.836s**, minimum margin **267.151s below unchanged280s**; keeper300s remains armed once and SIGTERM exits0 before removal. This qualifies the actual96MiB dimensions, unlike the prior70MB/278s result.
- The clock charges200ms per RPC wave **plus actual observed host CPU/I/O/child wait**:1171RPCs/297waves59.400s +76.511s charged host =135.911s continuation check/apply modeled window, below20min. Whole test290.527s includes real setup/incident creation, not a helper duration. Parent CPU61.992s is measured; verifier attribution remains a V8 sampling estimate. Fixture container/expiry-clock timestamps are not claimed as actual runtime UTC.
- Fault evidence covers every-store counter-bit mismatch, host drift, protocol shape, NOFOLLOW/hardlinks, sidecar ownership-mode/size/presence policy, same-inode bytes with mtime restoration, mid/late main/WAL/SHM/FD/path drift, all-settled guard failures and deadlines. Actual coordinator mutated native files are genuinely hashed, then private host equality refuses **before** accepted fresh equality/retirement/API/web/completion/release. Positive asserts retired-helper ordering, all preserved stores/partials/journals, OLD web last, custody/history and guard-last inode archival.

These are **local Node23.11.0 / fake engine / real synthetic temp SQLite / actual serialized reader / modeled keeper+RPC+real host-cost receipts**, not live workerNode24.11.1, current private-prefix applicability, fresh production preservation or restored/deployed/healthy proof. No slow coordinator rerun is necessary merely to repeat already source-bound evidence.

### 29.4 Explicit permission — ONE literal parent readonly check; lifecycle still HOLD

**SOURCE GO + OFFLINE-EVIDENCE GO for ONE parent invocation only**, from `/Users/vsevolod/Documents/oldstartup/diplom`, with the full route/CLI/source closure frozen as above and no concurrent operational actor:

```sh
/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node scripts/deploy-compensate-af1327-export-continuation-cli.mjs check --audit af1327a8c93fbd10f62c742c7ed2cd5d
```

This is **LIVE observational qualification performed by parent only**, not an inert command. It internally reads the protected profile/evidence/owner and sealed ORIGINAL backup files for full hashing, observes current daemon/namespace/helper/peers and runs the fixed internal worker resource/core/TCP probe. It does **not** create a helper/child/lock/native backup, open production stores with SQLite constructors, retire anything, start API/web, refresh CVE, request a scan/provider, publish, archive or clear locks. Preserve every original/failed journal, partial, owner and exact exited73 helper untouched.

Expected successful packet: `ok:true`, `eligible:true`, exact audit, **new64hex review token**, phase `expired-export-1116-continuation-eligible`, `lifecycle:false`, `hold:true`, `cveReady:false`, `degradedReason:'DB_EXPIRED'`, `payloadIntegrityComplete:false`, `globalReadOnly:false`, `restartWorker:false`, `replaceGateway:false`. Do not print private authority/settings/DB hashes or raw secret-bearing stderr. Any refusal, unexpected packet, source/prefix/owner drift or timeout means **HOLD, no retry/fallback/source widening/cleanup**; return its finite diagnostic.

**NO `continue`, `--review`, `--ack-expired-export`, helper retirement, API/web start, archival, refresh wiring or normal rollout is authorized by §29.** Parent must return the actual eligible packet/token and confirm unchanged frozen hashes; reviewer8 then makes the separate exact-token, one-continue decision. The consumed37da… token and all previous grants remain unusable. Until actual guarded success, status remains locked/not-ready and fresh all-store preservation/restoration is not established.

Reviewer8 only read public source/docs/offline evidence, ran the inert hash/receipt/syntax verification described above and appended report32. No source/test/Git/Flownix/private/runtime/live/Docker/network/provider/state operation or test rerun was performed. **Only this report was modified.**

## 30. Actual ONE readonly check refused at SUPERVISOR_LOCK — STOP; exact receipt predicate analysis

### 30.1 Actual result and consumed permission

Parent reports the **one** §29 readonly check ran with the reviewed source still frozen and failed with `EXPORT_CONTINUATION_SUPERVISOR_LOCK`. **No retry, continue, source/state change or lifecycle action is authorized.** No eligible token was obtained. Parent reports locked resources unchanged; reviewer8 did not inspect them.

The refusal is at continuation `:334–339`, **before the first `describe()` at:516**, before ordinary engine transport dispatch, physical-baseline capture, new child/journal/helper creation, constructors/native backup, retired-helper removal, API/web start or archival. The only supervisor operation preceding it is the existing momentary readonly/free-inode inspection in `inspectDeploySupervisor`; it is not a new recovery lease or lock release. Source ordering establishes that this gate cannot itself have performed those later lifecycle actions. It does not establish fresh store preservation/site health. Existing original/forward/failed-compensation evidence and the exact exited73 helper remain retained.

The one-check permission in §29 is **consumed**, not reusable after a source edit or a diagnosis. Offline58PASS remains real evidence for its modeled historical fixtures, not proof that this specific live receipt/current-identity relation matches.

### 30.2 Source-only localization — no intrinsic envelope typo demonstrated

Read-only comparison covered continuation`:334–339`, immutable consumed f9d317`:129–136,316–332`, forward`:108–115,232–257`, adapter`:899–902`, `deploy-authority.mjs:48–58`, `deploy-exact-restore-b97d0c7-cli.mjs:29,49–68`, and supervisor`:97–125`.

For **`apply:false`** the compound gate requires:

1. Original supervisor receipt version1/hex session, original supervisor identity equals current inspected inode identity.
2. Forward adoption supervisor identity equals the same current identity; forward session differs from original.
3. Forward `lock` equals current operation-directory dev/ino plus owner `{stamp,sha256}`.
4. **Added failed-compensation constraints:** failed adoption supervisor equals current identity, and failed adoption `operation` equals current directory dev/ino plus owner **`{identity,sha256}`**.
5. All comparisons involving a prospective `lease.session` are bypassed by `!apply`; a reused/missing *new apply session* cannot explain this readonly-check error.

Items1–3 are textually the same as the earlier f9d317 gate already passed by the actual consumed compensation attempt. Items4 are the only additional comparisons at this named gate. That narrows the candidate relation, but **does not prove that an inherited comparison is still true now** or prove which operand failed.

**Important shape finding:** these two owner envelopes intentionally differ. Forward produces `lock: api.operationIdentity(lockPath)`; adapter calls `deploymentFileIdentity`, which returns `{stamp:[dev,ino,uid,mode,nlink,size,mtimeMs,ctimeMs],sha256}`. Consumed f9d317 produces `operation:{dev,ino,owner:owner.seal}` using `exactRestoreFile`, whose seal is `{identity:[dev,ino,uid,mode,nlink,size,mtimeMs,ctimeMs],sha256}`. The continuation currently compares each against its corresponding shape. Both owner stamp arrays have the **same uid-before-mode order**; adapter's separate `captureFile` mode-before-uid local stamp is **not** the operation-owner serialization. `boundedDeploymentRecord` is size-bounded `JSON.stringify`, not an envelope rewrite.

Consequently **source alone does not establish an `identity`/`stamp` typo**, supervisor wrapper mismatch or permission to change a guard. Such a change must not be guessed from the generic code. The new exact guard assumes the failed receipt's recorded owner generation and supervisor inode still equal the current retained generation; actual per-predicate metadata is needed to distinguish a genuine drift from a representation bug if Agent2 finds no further source contradiction.

### 30.3 Smallest useful operator proof, only if source analysis needs it

No new engine/readiness/CVE/resource probe or generic diagnostic route is useful here. Parent may derive a **single finite boolean-only comparison packet** from the already known fixed original `supervisor.json`, forward `adoption.json`, failed-compensation `adoption.json`, fixed current operation owner and existing supervisor metadata. Use the actual unchanged production readers/serializers privately; do not normalize or repair values. Required facts, without outputting any actual sessions/inodes/paths/hashes/private receipt bodies:

- `originalSupervisorVersionAndSessionValid`
- `originalSupervisorIdentityMatchesCurrent`
- `forwardSupervisorIdentityMatchesCurrent`
- `forwardSessionDiffersOriginal`
- `forwardOperationDevInoMatchesCurrent`
- `forwardOwnerStampMatchesCurrent` and `forwardOwnerShaMatchesCurrent`
- `failedSupervisorIdentityMatchesCurrent`
- `failedOperationDevInoMatchesCurrent`
- `failedOwnerExactIdentityShape` and `failedOwnerIdentityMatchesCurrent`
- `failedOwnerShaMatchesCurrent`
- `failedOwnerMatchesItsRecordedOwnerSeal` (comparison with failed adoption `seals.owner`, not a new authority)

If the last owner's identity comparison is false, an optional **eight-element boolean equality mask only**, ordered `dev,ino,uid,mode,nlink,size,mtimeMs,ctimeMs`, identifies the differing field without disclosing its value. Matching SHA with changed inode/time metadata is **not** authority to ignore that drift. If no physical identity changes and only receipt-envelope interpretation is demonstrably wrong, that is a bounded source correction candidate; if the producer shape already matches, first establish the actual differing predicate rather than rewriting a valid comparison. No env/key read, DB open, new live `check`, daemon call, exception/raw stderr dump or persistent diagnostic artifact is requested/approved by this list.

### 30.4 Constructive next gate — precise correction/tests, not retry or guard removal

Agent2 is analyzing the exact condition. **If and only if a source/receipt-shape bug is confirmed**, correct only the new unconsumed continuation boundary with the producer's exact canonical representation. Retain all dev/ino/uid/mode/nlink/size/time/content comparisons, supervisor inode and distinct-session rules. Do not change f9d317, historical receipts/partials, owner/lock, executor hashes/pins or namespace/budget/CVE policy; never fabricate a passed historical epoch.

Agent9 should add/run a small targeted synthetic regression using the **actual producer serializers and JSON roundtrip**, not a hand-authored matching adoption: positive forward `{stamp}` plus failed `{identity}` envelopes; negative wrong/extra/missing envelope keys, supervisor/operation inode, owner-content and each owner-generation field drift, and unchanged check/apply session separation. Assert refusal precedes any engine/lifecycle dispatch/child creation. A prior fixture that naturally produced matching metadata cannot by itself explain this historical mismatch. No slow actual96MiB/native coordinator/full-root rerun is required merely for an isolated receipt-comparison correction; preserve the existing physical-proof evidence and disclose any new source-hash change explicitly.

After confirmed fix + targeted evidence, reviewer8 must review the new exact bytes before any new parent check/token decision. Until then **all live checks/continue/retirement/start/cleanup/archive/refresh remain HOLD**. Reviewer8 made source/docs reads only for §30 and appended this report; no command/test/runtime/private-state/Docker/network/source/test/Git/Flownix mutation. **Only report32 was modified.**

## 31. Actual dev-only admission mismatch — representation hypothesis, not new-current authority

### 31.1 Parent's specific actual packet replaces the generic failure uncertainty

Parent supplies a finite actual comparison packet: all3 historical/current supervisor identity comparisons are false; original/failed operation dev comparisons false while inode matches; both owner hashes match; owner identity fields **ino,uid,mode,nlink,size,mtimeMs,ctimeMs all match and only dev differs**. Receipt shapes are valid and failed owner equals its own recorded owner seal. This is parent-supplied metadata proof, not a reviewer private-state read.

**The last admission miss is consequently a `dev` comparison, not a demonstrated receipt-shape error.** §30's refusal to guess an `identity`/`stamp` typo remains correct; its pending per-operand question is now narrowed to device representation/identity. Nothing in this packet authorizes treating a changed raw device number as a remount-safe new baseline. No new eligible token, lifecycle action or retry exists. Locked resources/evidence remain unchanged as reported by parent.

Agent2 is checking a possible **Darwin signed32 versus unsigned32 `st_dev` representation difference between runtimes**. The supplied packet has not yet established the exact range/sign/arithmetic relation or a particular old/new Node release as its cause. A specific runtime-release claim, filesystem remount claim or accepted normalized identity would be premature.

### 31.2 Exact finite proof needed — bit equivalence alone is insufficient

Parent may finish the already authorized fixed-metadata comparison with boolean results only; no daemon/readiness call or new diagnostic route is needed. For **every corresponding historical/current dev value** used by supervisor, operation directory and owner-stamp comparisons, establish:

1. **Actual host boundary is Darwin.** Historical receipt device values have the producer's actual JSON number type, are finite safe integers and not negative-zero; current number-stat values satisfy the same. Do not coerce strings, floats, unsafe integers, null/booleans or unknown shape into a device number.
2. Both raw numeric representations lie in the explicit signed/unsigned32 union **[-2147483648,4294967295]**. Outside that domain is HOLD, even if truncating to32bits would match. Current bigint-stat corroboration, if used, must be actual finite metadata of the same fixed path/generation and be separately domain-checked, not an arbitrary number-to-string coercion.
3. For each unequal pair, **exactly one value is negative in signed32 range and the other is in [2147483648,4294967295]**, with unsigned value exactly **signed value +4294967296**. Equivalently their `BigInt.asUintN(32,…)` representations match **after** those type/range checks. A shared low32bits result without this exact relation does not qualify.
4. All anchored historical device coordinates agree with each other under that fixed representation map, as do corresponding current coordinates; all previously supplied non-dev owner fields/inodes/content hashes and exact shapes still match. The three supervisor identity mismatches must likewise be dev-only, with their respective inodes unchanged. Keep current path/opened-FD/after-path stability and existing supervisor lease/inode validation; a changed generation cannot be rescued by canonicalization.

Suitable output is a bounded boolean matrix such as `hostDarwin`, `historicalNumberTypesValid`, `currentNumberTypesValid`, `allDevValuesInAllowed32Domain`, `allUnequalPairsExactSignedUnsigned32`, `allNormalizedPairsEqual`, `currentNumberAndBigintDevAgree`, `allNonDevFieldsStillEqual`, `allOwnerHashesStillEqual`, and `allSupervisorInodesStillEqual`. Values/hashes/inodes/sessions/private receipt bodies need not leave memory. **No actual normalized-value result has yet been received by reviewer8.**

### 31.3 Conditional feasibility GO — canonical comparison of BOTH sides, not identity rebasing

**FEASIBILITY GO only if §31.2 is proved:** a minimal new-route-local Darwin representation adapter may compare both authenticated historical and freshly observed device values in the same fixed32bit canonical domain. Within the verified domain the signed/unsigned conversion describes one device bit pattern; it need not and must not grant a generic changed-device exemption. The user asks to finish without an integrity bypass, not to remove identity from the guard.

Concrete implementation boundaries:

- Apply the canonical comparison **only at explicitly typed host historical/current dev positions**: supervisor `{dev,ino}`, operation-directory `dev`, owner `stamp[0]`/`identity[0]`, and corresponding file-seal identity dev fields. Require exact object keys/array length/field types; retain strict equality for every other field and digest. Same-runtime FD/path/generation comparisons should remain strict, not become a new permissive device policy.
- **Both sides use the same deterministic map**, derived from the defined platform/domain, never from the currently observed value. No receipt rewrite, new expected-device learning, blanket `ignore dev`, arbitrary `>>>0`/`&0xffffffff` on unbounded numbers, tolerance, remount adoption, path/UID/inode exception or Linux64bit truncation. Non-Darwin remains exact or refuses any attempted signedness reinterpretation.
- Authenticate raw receipts and their original review/evidence digests **before** any comparison projection. Leave historical bytes, seals, sources, references and pending journals untouched. Do not recursively normalize all JSON numbers or recompute an old authority/token from normalized data. The correction changes interpretation at a source-defined equality boundary, not the historic signed-off document or store state.
- **Do not fix only the first gate.** At continuation`:562`, `for (const [key,value] of Object.entries(failedAdoption.seals)) … equal(seals[key],value)` compares the same historical/current host file-seal dev coordinates. They can exhibit the same dev-only difference after the supervisor/operation gate passes. Cover that typed seal comparison consistently, while preserving exact identity shape, all7 other stamp fields, correct presence/absence of SHA, full source/content hashes and all own proof `.verify()` fences. This is the same bounded representation bug class, not permission to widen later guards generally.
- Current source/owner/history/namespace/expiry/budget/native-copy/physical-proof/retirement/guard-last lifecycle requirements stay unchanged. Existing consumed f9d317, adapter, supervisor/shared readers and all past executors remain immutable. Any future check receives a new source-bound review token; no prior grant or current-state observation is itself apply authority.

If the arithmetic/sign/domain or non-dev comparisons fail, **HOLD for genuine identity discrepancy/unknown representation**, not normalization to force progress. Even a proven mathematical pair establishes only representation compatibility of the supplied coordinates, not a standalone claim that every store is preserved or the deployment is healthy.

### 31.4 Small targeted regression before new source review; no live permission

Agent9 should cover the actual producer shapes/JSON roundtrip and a simulated opposite representation at the **metadata producer boundary**, not bypass validators or replace receipts after digest checks. Required positive: Darwin signed/unsigned pair in **both directions** for supervisor, operation owner and later historical seal comparisons, with all non-dev fields/digests unchanged and raw receipt bytes/digests preserved. Required negatives: different low32bits; same low32bits but out-of-domain values; unsafe/fractional/string/null/boolean/negative-zero inputs; wrong or unknown platform; changed inode/uid/mode/nlink/size/mtime/ctime or SHA; extra/missing/wrong owner envelope; and bad raw authority/review digest. Preserve apply-session separation and refusal-before-engine/lifecycle assertions.

This isolated representation-boundary correction needs a **small finite targeted package and fresh exact source hashes**, not another expensive physical/native/full-root suite or a broad recovery route. The existing58PASS physically sized evidence remains source-specific historical regression evidence; changed admission bytes require explicit new review, not an automatic green carryover. Reviewer8 will review the actual patch and test receipts when ready.

**All live check/continue/retry/cleanup/retirement/start/archive/refresh remain HOLD.** No new command or lifecycle permission is issued in §31. Reviewer8 performed public source reads only and appended this report; no command/test/private metadata/runtime/Docker/network/source/test/Git/Flownix mutation. **Only report32 was modified.**

## 32. New explicit CURRENT-FILESYSTEM authority — constructive feasibility GO, not continuity fiction

### 32.1 Changed user authorization and exact decision

Parent reports the user explicitly said **«выложи» after the FS-identity HOLD had been explained**, and authorizes parent-only deployment investigation/action under a **new current-filesystem operator authority**, not reuse of §29's consumed grant or an unproved signed32 representation correction. Agent2 is implementing that authority only in the two new, not-yet-live continuation files. Parent remains the sole live operator; reviewer8 performs no live action.

**EARLY FEASIBILITY GO** for this bounded design and its targeted offline tests. This is a legitimate change of authority basis explicitly accepted by the informed operator; it does **not** need to prove the historical FS continuity that it explicitly declines to claim. It must not be disguised as a representation-only fix, literal equality of old/current devices, a generic recover/lock-reclaim permission or a historical preservation receipt.

**No new source/evidence/check/continue GO is issued yet.** Actual new source hashes and targeted raw receipts are still required. All earlier consumed executors/tokens/commands remain unusable.

### 32.2 Required authority semantics and strict composition

1. **Separate explicit acknowledgment.** CLI must require `--ack-current-filesystem-authority` for this new authority path, with unambiguous check/continue semantics. A readonly check that proposes this basis should expose it honestly and require the acknowledgment; apply additionally retains its existing expired-export acknowledgment and exact reviewed token. The flag alone is never execute authority. No new caller-selected nonce/root/device/UUID/container/command or generic bypass selector.
2. **One exact pair, not blind rebasing.** Derive historical dev from authenticated retained incident receipts, current dev from actual fixed-path metadata, and bind the **single consistent `oldDev → currentDev` pair** into a new source-bound token. Require all mapped historical slots to use that historical dev and all corresponding current slots to use the same captured current dev. Refuse conflicting pairs, malformed/unsafe number representations, unexpected second-device changes or post-token drift. Device values of unchanged unrelated filesystems remain strict raw equality; they do not get remapped. This is not modulo normalization or learning a separate expected device for each failing file.
3. **Current FS is independently named and fenced.** Bind canonical current root/state/supervisor paths, their actual current FS/device/inode/ownership/protection metadata and, on Darwin, a current project-root VolumeUUID obtained through the parent's fixed bounded readonly `diskutil` metadata observation. Project-root-only selected fields are sufficient; no whole-machine inventory, raw diskutil dump, credential/env read or unrelated private paths. Do not invent an old UUID or present the new UUID as proof that the old volume was identical. Revalidate the captured current authority before apply, and maintain strict current FD/path/device/inode/owner/source/evidence stability through the operation. Avoid adding an expensive UUID subprocess to every RPC; existing immediate current-generation guards remain the live invariant.
4. **Keep every non-dev check.** Historical/current inode, uid, mode, nlink, size, mtimeMs, ctimeMs, owner SHA and strict envelope/key shape stay equal as applicable. Type/array-position-specific projection may substitute the explicitly authorized device relation **only at known dev positions**. Preserve exact supervisor/operation shapes, forward `{stamp}` and failed-compensation `{identity}` owner envelopes, all source/content/publication hashes and the historical sealed-file comparisons at `:562`. No recursive JSON normalization, field dropping, broad `ignore dev`, type coercion, time tolerance or inferred same-owner exception. Other file/namespace policy remains unchanged.
5. **Raw history stays authentic and untouched.** Verify old adoptions/review digests/evidence against their **original raw bytes/objects before** any typed current-FS comparison. Keep failed f9d317/forward/original sources, journals, partials, owner bytes and references immutable. New records must retain the actual historical dev and explicitly identify the authority transition; do not rewrite them to current dev, recompute an old signed-off token or settle historical pending rows.
6. **Current OS lease, honest temporal limit.** Apply must acquire/verify the actual currently owned supervisor inode/open-file description once through the existing supervisor protocol, with a distinct new session, before once-only execution. Existing operation owner is retained, not deleted/recreated/reclaimed. Parent's sole-operator/no-other-live-actors condition is part of this authority; a current lease is **not** a claim that the historical different-device inode/open description is the same object. Any busy lease, unknown owner, extra actor/helper/consumer, current inode drift or uncertain prior lifecycle means HOLD.
7. **Fresh current data and engine proofs stay full.** Keep exact Docker context/daemon, all8 peers and the exact retained exited73 helper, pinned images/commands/env/control/epochs, topology/volume consumers, source/publication/JWT/history/custody fences and full four-store native physical identity against unchanged sealed ORIGINAL bytes. No payload/header normalization, logical/chunk fallback, source DB mutation, migration/rollback, keeper/resource/budget change or provider/new scan. Fresh proof still precedes exact non-force old-helper retirement; before-API proof precedes OLD API once; after-API proof precedes OLD web last. New FS authority does not waive any of these acceptance boundaries.
8. **Honest receipts and terminalization.** New adoption/degraded/compensated evidence and final finite summary must explicitly retain **`historicalFilesystemContinuity: UNVERIFIED`** and identify **operator-approved current-filesystem authority**, even on successful OLD restoration. Fresh current-phase equality may be claimed only after its actual proof; no assertion that nothing was lost across the unknown historical FS transition. Preserve CVE-expired/degraded `cveReady:false`, no full CVE payload-integrity claim, `globalReadOnly:false`, no NEW publication. Retain production-compatible custody completion/history and owner-inode archive/recognized guard-last release, not blanket unlock/reclaim. Put authority qualifications in valid evidence records rather than breaking existing completion-reader contracts.

Under those conditions **it is acceptable to authorize operation on this specifically reviewed current filesystem despite UNVERIFIED historical FS continuity**. Requiring the waived continuity as an additional gate would contradict the informed new authorization; omitting all other identity/provenance/data guards would instead exceed it. Neither extreme is necessary to restore service safely within this scope.

### 32.3 Finite targeted evidence and next review

Agent9's small new package should exercise the actual admission/comparison code and CLI, not merely assert a flag or hand-author a matching terminal receipt:

- Positive explicit acknowledgment + consistent single historical/current device pair, with actual raw historical digest checks and unchanged all non-dev fields; root/current FS/UUID binding and both owner-envelope types, including later file-seal comparisons.
- Negative absent/misplaced/duplicate acknowledgment; stale/wrong review token; inconsistent old or current pair; extra unexpected device mapping; changed current VolumeUUID/root/state/supervisor inode; device drift after check/before execute; malformed/unsafe types/shapes; any non-dev field or content/source/publication/owner hash change; invalid raw historical adoption/review digest. These must refuse before engine/lifecycle/child creation where the failing boundary is admission.
- Prove that a historical dev difference is accepted **only through this new explicit authority**, not through an implicit representation assumption; old raw receipts/partials remain byte-for-byte unchanged and historical continuity remains UNVERIFIED in successful new-authority records.
- Retain current actual OS-lease ownership/distinct-session and once-only execution, strict namespace/physical-proof ordering, no fallback and finite sanitized failure behavior. No destructive cleanup/owner rewrite is a test shortcut. The existing actual96MiB physical evidence can support the unchanged proof engine; disclose the new source hashes and admission delta rather than claiming the old58 cases ran against new bytes.

Agent2 scope remains **only** `deploy-compensate-af1327-export-continuation.mjs` and its CLI; Agent9 owns targeted test changes. No shared adapter/supervisor/source policy/history/old-executor rewrite or feature expansion is approved here. Parent's project-root-only readonly UUID metadata observation is the declared metadata scope, not a grant to inspect stores or run recovery.

When frozen code and raw targeted evidence are ready, reviewer8 will perform the complete bounded source/evidence review and decide whether **one new current-authority readonly check** is safe. A later actual eligible token still requires a separate one-continue decision; no old grant is silently renewed. Until then all lifecycle/check/retry/cleanup/refresh remain HOLD. Reviewer8 made no command/test/live/Docker/private-state/source/test/Git/Flownix change for §32; **only this report was appended.**
