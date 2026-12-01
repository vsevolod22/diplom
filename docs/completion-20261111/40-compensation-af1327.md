# 40 — Exact AF1327 published-OLD compensation: source handoff

2026-11-11 · Agent2. Implementation follows reviewer8 §22 feasibility GO and the parent's implementation GO. **No live/check/apply, Docker/HTTP/network/provider/scan, private runtime-state read, migration, Git or Flownix action was performed by this author.** This is source/offline handoff, not source-review approval or restored-site evidence.

## Frozen new executable files

| File | Bytes | SHA-256 |
|---|---:|---|
| `scripts/deploy-compensate-af1327.mjs` | 48919 | `f9d3174397311359143b45e347264f4248457bc7468e1d435eb1e03918603e2f` |
| `scripts/deploy-compensate-af1327-cli.mjs` | 4345 | `41b0c7552dee4dd45c010c8e3f31fda4749ccbb97b09d8102d5da8196a697568` |

The earlier draft route hash `b7017f29…` is superseded: final qualification repeats API gateway/core checks as well as worker resource/core checks. Worker program is824bytes, SHA `40069971c6c4cf6ca666ae3af7d2664be97e184bd7da7ae0bfde0577101625ae`; its ordinary resource prefix is taken from the unchanged original-readiness reconstruction, then only `chainReady()` is evaluated. It never returns full `ready:true`, calls CVE preflight, or changes its shared implementation.

**Only these two new executable files and this report are owned/written here.** Existing adapter/captureEntries/core/stores/supervisor/policy/old routes/observers/tests were not edited. Agent9 owns the separately appearing new compensation fixture/test; this author neither edited nor ran them. Agent1 owns subsequent refresh/schema5 qualification.

## Exact authority and admission locations

- `qualifyAf1327CompensationEvidence()` (route:65): fixed original nonce/source/a440 adapter/backend; exact api/web scope, schema5/no migrations; original copy qualification and baseline; exact original980/failed-child19 unresolved readonly tails; failed child finite1/416 diagnostic/adoption digest/custody/baseline.
- `prepareAf1327Compensation()` (route:102): exact original prefix **plus** failed forward child; no existing compensation/terminal completion/foreign guards; owner bytes/inode and existing supervisor inode; distinct new apply session; source manifest and original8 entry hashes; failed executor/code hashes; historical evidence digest with only the failed-child subtree excluded from its original pre-child index.
- Published OLD profile/pins/provider remain equal to the failed child's published/desired ModuleAPI7 selection. Every OLD fullID/image comes from original recovery and protected pins/intent/stop receipts. No caller can select another incident/container/command through CLI flags.
- `stable()` fences source, protected publications/pending markers, original and failed-child file identities, new exclusive records, exact owner/guard paths, catalog/history and supervisor. JWT has metadata-only public authority; actual bytes are compared privately, never output or hashed into a new receipt.
- `describe()` revalidates the full8-peer namespace, command/env/control/epoch, normative image/container policy, network membership and volume consumers. Its initial secret-free `deploymentAuthority` must equal the accepted failed-child authority. Worker remains the exact resumed fullID/image/epoch. Production adapter `status()` adds the unchanged full namespace/credential-volume qualification through a readonly-only transport facade.
- Fixed public descriptor/signature/metadata and actual PUBLIC SPKI pin are authenticated on the host under frozen path/file fences. The exact parent-provided timestamps are required, then real current clock proves `DB_EXPIRED` under unmodified14day policy. Artifact/DB payloads are not hashed; `payloadIntegrityComplete:false` remains explicit. No private signing key is read.
- `retainedCheck()` preserves owned/borrowed OLD **and unused candidate** image refs/direct origins, uses production custody/history/retirement-aware references and existing image capacity admission. No retag/prune/capacity change.

## Apply algorithm — not executed

1. Rederive the token under the existing inherited OS supervisor/owned operation lock; requalify namespace, resource/core and retained refs before exclusive new child `compensate-published-old-af1327`.
2. Write/fsync a distinct adoption and journal. Requalify original fenced copies with unchanged production auth/store copy qualifiers, schema5, two constructor passes and no migrations. Those constructors run on disposable copies, not production stores; retained OLD compatibility additionally rests on exact previously serving OLD identities/config and fresh equality to their original baseline.
3. Reuse real `createAdapterSnapshots`, reservation-schema5 helper argv/validators, coherent export transfer and fingerprints. A route-local helper coordinator mirrors the bounded production backup lifecycle: network-none, readonly source mounts, pinned OLD API image, exact helper/peer identity and epochs, acknowledged start/stop/remove, successful final census. Errors leave evidence/HOLD; no cleanup/retry.
4. Fresh `fenced` and `before-api` captures must equal the original four-store baseline through `assertFourStoreTransition(...,null,null)`.
5. Durable intent, **one** exact-ID OLD API start, identity/control/new-epoch proof, declared Docker health, ordinary API gateway/core probe. No compose/recreate/build/pull or worker/gateway start.
6. Capture `after-api`; require exact auth/ledger/history/quota equality while web remains stopped. Startup writes are failure, not an allowed migration. Persist preservation before OLD web's one exact-ID start **last**.
7. Repeat exact namespace, worker resource/core, API gateway/core, retained refs and sealed-copy checks; only fixed GET `/`200 and `/api/v1/auth/me`401. Write `degraded-availability.json`: `siteServing`, `workerOperational/coreReady`, `cveReady:false`, `DB_EXPIRED`, no full-payload claim, no operator scan/provider calls. **Not global read-only:** ordinary endpoints/policies remain unchanged.
8. Create/fsync recognized `.recover-build-and-redeploy.lock`. Write compensated evidence; seal the new journal; write production-compatible completion version3/4 from actual custody with `outcome:'old-restored'`. No NEW publication or `healthy/workerReady:true` receipt is manufactured.
9. Rename the exact original `.operation.lock` into its original audit, retaining owner inode/bytes. Require ordinary `captureBuildHistory`, `completionReferences`, catalog/retention/history checks and exact final recursive evidence acceptance. Do not feed either historical unresolved journal into the settled-journal reader or synthesize settlement.
10. Archive recognized secondary guard **last** into `exact-recovery-compensations/adapter-exact-old-<nonce>/operation.lock`. No audit append after completion. A known late guard-archive failure re-fences that same guard by rename-back where identity permits; no lifecycle retry, owner deletion or data rollback. Hardware/rename uncertainty remains an operator HOLD, not inferred unlock.

Overall cooperative deadline20min; engine≤30s (helper stop20s), worker/API probes15s, helper readiness120s, API health60s, fixed HTTP5s. Existing record/evidence/retention limits remain intact; authority and conservative evidence headroom are prechecked before mutation.

## Agent9 library contract / durable fault points

`prepareAf1327Compensation(deps) -> {summary, authority, execute()}`; check defaults to `apply:false` and creates no audit/helper/lock. Apply needs `review` and `ackDegradedOld:true`; `execute()` is once-only.

Transport/dependency seams: `run`, `Database`, `inspectSupervisor`, `requireSupervisor`, `requestStatus(path,timeout)`, `now`, `sleep`, `checkpoint`; readonly qualification readers `adapterFactory`, `catalogReader`, `retentionsReader`, `historyReader`, `otherHistoryCheck`. These are trusted library-only fixture capabilities, never CLI options.

Fault points: `adopted`, `fresh-equality`, `before-api-equality`, `api-start-submitted`, `api-started`, `after-api-equality`, `web-start-submitted`, `web-started`, `degraded-qualified`, `terminal-guard-created`, `completion-written`, `operation-archived`, `before-guard-archive`, `guard-archived`.

Agent9 must independently qualify positive genuine expired synthetic SQLite/crypto/normal-reader integration plus scope/source/owner/token/epoch/pins/custody/helper drift; all four-store mismatch/startup writes; non-CVE readiness/HTTP failures; ambiguous dispatch; and faults around completion/each archival boundary. Fake engine/HTTP must have no fallback to live. Synthetic constant rebinding is fixture-only and must retain every route predicate. Source qualification is not a runtime result.

## Author validation and frozen-original proof

Node `/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node`; each terminal invocation bounded15s; all exit0:

- `--check` both new files; inline actual CLI parser/help/error sanitization and embedded-program syntax checks: **16 logical smoke cases**, no runtime prepare call.
- `--check` both new files; inline real `qualifyAf1327CompensationEvidence` positive +11 malformed incident/journal/custody/adoption cases: **12 cases**. No engine/FS mutation/native constructor.
- Final frozen bytes: `--check` both new files + inert CLI help recheck + source/program SHA capture. **Not a full integration/PASS claim**; the final API recheck addition is covered by final syntax/help, with agent9's independent execution still pending at this handoff.
- Source-only hash census: **10/10 unchanged** for adapter, AF forward route/CLI, old observe-ready/diagnose, bundle observer/test, production bundle/policy/trust. Exact tool payloads/results are in the author session; inline smoke cases are not misreported as a Node test-runner suite.

## Next independent gates

**Implementation ready for agent9/review8; NO execution/source GO is self-issued.** Parent-only literal check, only after source/offline GO, from repo root:

```sh
/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node scripts/deploy-compensate-af1327-cli.mjs check --audit af1327a8c93fbd10f62c742c7ed2cd5d
```

This check is LIVE readonly (includes ordinary internal TCP readiness), not this author's validation. Its exact returned token needs a separate independent apply decision under unchanged frozen bytes/current state. No apply command/token is supplied here. Successful degraded compensation is not a fresh-CVE activation or completed new rollout: regular trusted refresh/schema5 qualification (Agent1), then normal app rollout, remain separate owned operations. No refresh is automatically dispatched by this route.
