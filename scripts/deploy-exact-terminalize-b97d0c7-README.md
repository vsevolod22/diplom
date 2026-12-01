# Exact terminalization of restored-held b97d0c7

This is the **second phase**, after the successful exact old-container recovery. It is not a restore/resume/deploy tool. Do not invoke the restoration CLI again.

Production pins:

- Attempt: `b97d0c7d07f30071df7b2c7dbf425f51`
- Successful recovery review: `6b60eacd535791707276c5b0d73852ac0e0d9758d1d21cc1429fc3d96aab83c5`
- Recovery receipts: `.local-public-images/deploy-adapter-v1/b97d0c7d07f30071df7b2c7dbf425f51/exact-old-restore-b97d0c7-v1/`

## Operator workflow

Run from `diplom`, after reviewing the terminalization code/tests:

```sh
node scripts/deploy-exact-terminalize-b97d0c7.mjs --plan
```

Planning writes nothing. It checks that the existing supervisor lease is free, validates all original/recovery receipts and original non-source input seals against the pinned successful recovery plan, then checks current full namespace, JWT binding, immutable controls, topology, process epochs, retained image tags, published worker readiness and HTTP root/auth responses.

It returns `outcome: "terminalization-eligible-held"` and a **new terminalization `review`** hash. This hash is not the recovery review above. Replace `TERMINALIZATION_REVIEW_SHA256` below with that new literal value:

```sh
node scripts/deploy-exact-terminalize-b97d0c7.mjs --apply --nonce b97d0c7d07f30071df7b2c7dbf425f51 --review TERMINALIZATION_REVIEW_SHA256 --ack-archive-exact-old-restored
```

Apply acquires the **existing** supervisor inode using the existing embedded Python supervisor's `recover` action, with this terminalization CLI as its child. The inherited lease is verified in memory; the supervisor file is never deleted/replaced. Apply rederives the plan under the lease and requires an exact new review-hash match before writing anything.

Historical recovery source hashes remain in the immutable pinned recovery plan. Terminalization intentionally has a separate current-source review: adding this tool or exporting pure helpers must not pretend that the old recovery ran different code. Original audit/owner/published/unpublished/JWT identities are still required to match their historical seals.

## Qualification

- Requires exactly the successful recovery's known receipt set: adoption, reviewed plan, three exact old start intents/acknowledgments/ready records, worker readiness, restored, and restored-held. A `hold.json`, missing record, extra recovery file, altered old input or another recognized recovery guard refuses qualification.
- Repeats `createDeployAdapter().status()` for independent published config/pins and complete container/image/network/volume validation. Its transport permits read-only status commands only. Raw inspection data is private memory only, used for exact API JWT binding and the trusted validator; it is never logged, hashed or persisted.
- Secret `scan-jwt` is bounded to 96 bytes, nofollow, owner-only `0400`/`0600`, and compared in memory. Only metadata enters the authority.
- Published-old worker readiness uses the adapter-equivalent chain/resource/CVE probe against the exact worker ID. Root must return `200`; unauthenticated `/api/v1/auth/me` must return `401`. Probe/readiness failure HOLDS; this tool never attempts to fix it.
- Old writer process starts must be newer than their clean stop evidence. Current process epochs are pinned by the new terminalization review and must remain unchanged throughout apply. The recovery receipts did not record post-start epochs, so this tool does **not** claim uninterrupted historical uptime since recovery; it independently qualifies the exact current instances.
- No start, stop, recreate, build, helper, migration, snapshot, database rollback or config publication. The only Docker exec is the existing read-only worker readiness program. Engine calls, HTTP and overall execution are bounded.

## Durable terminalization sequence

1. Create the existing recognized secondary guard `.recover-build-and-redeploy.lock` exclusively and fsync its intent. Ordinary `acquireLock()` refuses while this guard exists.
2. Write/fsync `exact-terminalization-authority.json` and `exact-terminalization-result.json` in the original attempt audit. Original audit files and recovery subdirectory remain untouched.
3. Requalify runtime/readiness. Reserve the secondary guard's archive directory exclusively.
4. Write a bounded version-3 `old-restored` `complete.json`, using `custodyCompletionReferences()` and `completionReferences()`. Preserve both the six owned candidate references and six borrowed old-image origins. Its evidence comes from the **production `evidenceIndex()`**, not a weaker alternate index.
5. Requalify, then **rename** the exact original `.operation.lock` to the attempt's `operation.lock`; fsync audit and state directories. Owner bytes and identity must match.
6. While the recognized secondary guard still blocks ordinary work, run the **production `captureBuildHistory()`** over all completed attempts, plus the existing catalog/reconciliation readers. Requalify runtime/readiness and exact completed evidence.
7. Only then rename the secondary guard to `.local-public-images/exact-recovery-compensations/adapter-exact-old-b97d0c7d07f30071df7b2c7dbf425f51/operation.lock` and fsync. Both lock directory inodes are preserved. No audit record is added after `complete.json`.

Success reports `outcome: "old-restored-terminalized"`, `siteServing: true`, `locksArchived: true`, `lockRetained: false`, and the completion path. No policy changes or image/config transition are implied.

## Odd original engine tail: no bypass or fictional settlement

The original `engine.jsonl` stays **byte-for-byte unchanged**, including its final submitted/uncompleted `RETAINED_IMAGE_INSPECT_FAILED` record. The pinned recovery review binds that exact original file; the terminal authority records its digest and read-only pending classification separately.

The production completed-history reader already accepts recursive evidence and version-3/4 reference custody; it does **not** call `readEngineJournal()` for `old-restored` completions. The catalog's strict ordinary-deployment layout applies to a different audit tree. Therefore no special archive location or weakened parser is required. The only adapter changes are exports of its existing pure evidence/history/origin helpers. `readEngineJournal()` remains strict and still rejects the odd journal, as tested after terminalization. Prestart recovery and candidate-reuse eligibility are not broadened.

## Failure / crash handling

Never infer permission to deploy from `complete.json` alone. A crash before the first rename leaves the original operation lock and/or the secondary guard. A crash after the first rename leaves the recognized secondary guard blocking work, even though the completion can be read. The tool does not automatically resume or delete guards. Preserve everything for explicit operator review; never retry by removing a lock or receipt.

A `terminalization-hold` response deliberately does not assert which locks remain at their original paths: a failure may have occurred after a durable rename. Check the preserved directories/evidence. No rollback, compensating container operation, or post-completion audit append is attempted.

## Isolated tests

```sh
node --test scripts/deploy-exact-restore-b97d0c7.test.mjs scripts/deploy-exact-restore-b97d0c7-cli.test.mjs scripts/deploy-exact-terminalize-b97d0c7.test.mjs
```

Terminalization tests first produce a successful recovery using the real recovery coordinator with synthetic filesystem/engine/status/HTTP capabilities. They then test the real terminalizer and production evidence/reference/history readers, inode-preserving renames, direct adapter and legacy borrowed origins, refusal paths, and failures around every completion/rename boundary. They run no live Docker commands.
