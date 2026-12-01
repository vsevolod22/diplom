# Exact old-container recovery — b97d0c7d07f30071df7b2c7dbf425f51

Run from the `diplom` repository root. This is a single-incident tool, not general deployment recovery. **Do not use `deploy recover --apply` for this incident:** that path expects a committed migration checkpoint and may publish candidates.

## Operator workflow

1. Finish reviewing the new tool and tests before generating the plan. Do not change scripts/config/evidence between planning and apply.
2. Run the read-only plan:

   ```sh
   node scripts/deploy-exact-restore-b97d0c7-cli.mjs --plan
   ```

   It opens no recovery directory and does not start containers. It requires a currently free, existing OS supervisor lock and validates the fixed audit, clean stop observations, old full container IDs/images/process epochs, complete published namespace via `createDeployAdapter().status()`, and the exact pending read-only engine tail. Its JSON returns `outcome: "eligible-held"` and a `review` SHA256.
3. Review that plan. Run apply with its **literal** 64-character `review` value in place of `REVIEW_SHA256` below:

   ```sh
   node scripts/deploy-exact-restore-b97d0c7-cli.mjs --apply --nonce b97d0c7d07f30071df7b2c7dbf425f51 --review REVIEW_SHA256
   ```

   Without an inherited lease, the CLI launches the existing embedded Python supervisor with **action `recover`** and **this CLI as child**, not `deploy.mjs`. It opens only the existing supervisor inode, acquires nonblocking `flock`, and passes the locked descriptor to the child. Apply rederives the entire plan under that lease and refuses any review-hash drift before staging or starting.

## Scope and boundaries

- New audit directory only: `.local-public-images/deploy-adapter-v1/b97d0c7d07f30071df7b2c7dbf425f51/exact-old-restore-b97d0c7-v1/`.
- The only engine mutation is `container start FULL_OLD_ID`, once each, in **API → worker → web** order. These three IDs/images are independently pinned in the CLI and cross-checked against original recovery, intent and stop evidence.
- Original audit/owner files and published config/pins are byte-digest/identity sealed. Unpublished home configuration and secret files remain **metadata-only sealed**; the coordinator never opens their bytes. The fixed `scan-jwt` is the sole secret-byte exception: it is opened nofollow, must be an owner-only `0400`/`0600` regular file of exactly 96 lowercase hex bytes, and is compared in memory with the single `SCAN_JWT_SECRET` entry of the exact pinned API container at every status boundary. Only its metadata enters the plan; its bytes and their hash are never printed or persisted.
- Existing adapter status performs its standard internal config and container/image validation. Every runtime boundary independently repeats full namespace/image/network/volume validation; the adapter transport rejects non-read-only commands. Its raw inspection stdout (which contains environment secrets) is private in-memory input for JWT binding and the trusted adapter validator only: it is never logged, hashed or persisted. Transport exceptions discard raw message/stdout/stderr. Additional Docker inspection uses the existing secret-stripping formatter before data leaves Docker CLI, then compares immutable controls and process epochs.
- No restarted/replaced process is accepted, and previously healthy processes must remain healthy at later boundaries. Worker PID/running status is **not readiness**: before starting web, a bounded exact-ID `container exec` runs the existing adapter-equivalent `chainReady` probe selected from the sealed **published old** profile. Operations resource-envelope checks and CVE bundle verification are included when that published profile requires them; a CVE success receipt must match its manifest and artifact digests. `CHAIN_NOT_READY` polls within a 120-second budget; expiry, probe errors and invalid receipts HOLD without starting web. No candidate or unpublished settings select the probe.
- Exclusive start-intent records are fsynced before dispatch. A start timeout, unexpected acknowledgment, evidence/lease/control drift, or readiness failure causes **HOLD**, never automatic retry/stop/compensation.
- Root must return `200`; `/api/v1/auth/me` must return `401` without credentials. HTTP calls are local-only, nonredirecting, status-only and bounded. Apply has a 15-minute cooperative deadline, bounded engine calls and readiness polling.
- No snapshots, database recovery inspection/copy/rollback, migration replay, candidate start, compose invocation, create/recreate/reset, config publication, completion record, lock archive or lock deletion. The explicitly approved published worker readiness probe may perform its existing read-only chain/bundle checks; no database recovery operation is added.

## Outcomes

Success is **`outcome: "restored-held"`**, `siteServing: true`, `lockRetained: true`, `terminalized: false`. It is intentionally **not** `recovered` or a qualified deployment completion. The original operation lock and pending engine submission remain intact. A separate qualified reconciliation owned by the coordinator is needed before any lifecycle terminalization or further deployment.

On any failure preserve both locks and all audit evidence. A recovery directory, even incomplete, prevents another invocation. Do not delete it or retry blindly: an unacknowledged start may already have reached the daemon. A `hold.json` is written only while evidence and lease verification still permit it; absence of that record does not establish absence of a submitted start.

The reviewed plan binds all script modules, so editing even a test module invalidates an earlier plan. Regenerate/review a plan only before the first recovery attempt; there is no automatic resume path.

## Isolated validation

```sh
node --test scripts/deploy-exact-restore-b97d0c7.test.mjs scripts/deploy-exact-restore-b97d0c7-cli.test.mjs
```

Tests use temporary synthetic audit/config trees and fake engine/status/HTTP transports. They cover JWT mismatch/absence/duplicates/format/permissions/symlink refusals, raw stdout/stderr and JWT-byte/hash non-disclosure, worker running-but-not-ready HOLD before web, and published operations/CVE receipt binding. OS supervisor tests use only an empty synthetic lock and a synthetic Node child; they do not invoke Docker or touch live deployment state.
