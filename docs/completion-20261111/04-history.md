# 04 — History / durable summary audit, 2026-11-11

## Scope and baseline

Initial audit only; production/tests unchanged. Read `flownix-basics`, `execute-task`, `.flownix`, complete DIP-TASK-46/55 comments, both parents, dependency responses, DOC14v6 and its proposed delta. Project `520a0059-d0f2-4f86-8d93-fc15035a5715`: full/strict, approval=false, parallel/direct. TASK46=testing/100; TASK55=backlog. Both dependency queries returned `{}`; TASK46 parent BUG2 remains blocked. No tracker/status/spec writes.

HEAD `86117da80578fb96e086f88bcdfcfd5cbbde0510`. Existing dirty capacity change preserved. Below, **PASS means bounded source review**, not fresh storage/native qualification. `L/` means `server/api/src/llm/`.

## Per-acceptance criterion

| Node / AC | Verdict | Exact evidence / limitation |
|---|---|---|
| 46.1 Restart/reopen/RAM eviction | UNVERIFIED | Durable `L/history-store.ts:289–333`; GET bypasses RAM at `L/llm.service.ts:141–150`. Current restart not executed. Prior controlled reopen/native receipts are attributed tracker evidence only. |
| 46.2 Missing versus fault; no regeneration | PASS | `history-store.ts:112–127,289–298` preserves exceptions; `llm.service.ts:141–149` alone maps healthy absence to `LLM_SUMMARY_MISSING`. GET has no generation call. |
| 46.3 Foreign/revoked/stale; commit before success | PASS | `llm.service.ts:94–139,226–245`: session/report/policy guards, final durable reread, commit then absolute deadline check/publication. Controller `L/llm.controller.ts:27–38` writes inside guard. |
| 46.4 Preserving v3→v4; exact relation | UNVERIFIED | Explicit additive migration `history-store.ts:129–139`; `scripts/public-llm-stand.mjs:1606–1645` checks four-store fingerprints, exact schema additions and typed old rows/rowids. Migration/JWT/account preservation not rerun. |
| 46.5 Controlled tests/review/public rollout | UNVERIFIED | Historical Sol/Astra/rollout comments exist; no current integrated freeze, deployment or native restart proof obtained here. |
| 55.1 Empty GET allocates nothing | PASS | Virtual head `L/history-contract.ts:55–58`; no insert at `history-store.ts:345–365`. `history.service.ts:69–113` uses passive lookup AND publication; runtime `:19–36` separates recovery. HTTP matrix exists, not executed. |
| 55.2 Fences/CAS/durability/fault distinction | PASS | `history-store.ts:374–433` atomic first write/CAS; summary guards above. No fence removal established in inspected paths. |
| 55.3 Documented finite limits/no eviction | FAIL | Dirty `history-capacity.ts:6–10` changes summary owner bytes **262144→557056**, retaining capacity-v1. DOC14v6 and pending amendment both require262144. No eviction introduced in inspected admission. |
| 55.4 Pre-dispatch capacity/concurrency/liabilities | UNVERIFIED | Held slot precedes quota at `llm.service.ts:179–209`; equal-size commit `history-store.ts:300–331`; dispatched failures retain hold/accounting. Fresh concurrent qualification absent; existing owner-bytes process oracle `tests/reservation-v5-batch26-process.test.ts:39–64` assumes old ceiling. |
| 55.5 Migration/restart/legacy/fault/review | UNVERIFIED | Explicit version-only4→5 at `history-store.ts:142–183`; independent typed oracle `public-llm-stand.mjs:1153–1181`. Existing store/process/deadline tests and prior reviews are not current executions. |

## Two focused offline executions

Working directory `server/api`; both used `TSX_DISABLE_CACHE=1 node --import tsx`, timeout30000ms. No HTTP, disk fixtures, provider or persistent test output.

1. `--test --test-concurrency=1 --test-name-pattern='^A4 exact owner byte/count accounting' src/llm/tests/history-a4.test.ts`: **1 PASS**,0fail/skip.
2. Inline `node:test`: three same-owner distinct-scan occupancies of69632bytes; assert fourth admission throws `LLM_HISTORY_CAPACITY`. **1 FAIL**, `ERR_ASSERTION: Missing expected exception`; output `{appliedOwnerBytes:262144,actualOwnerBytes:557056,proposedOccupancyBytes:278528}`. Uses actual `assertOwnerCapacity`, not SQLite/storage qualification.

## Smallest safe proposal / write files

**HOLD pending parent GO plus preserved baseline.** Recommended production write set: only `server/api/src/llm/history-capacity.ts`, restoring `summaryBytes: SUMMARY_STORAGE.bytes / 8`. Eight entries need not imply eight maximum-size holds. Do not silently overwrite the pre-existing dirty change or weaken tests. If557056 is intentional, obtain explicit capacity-policy/spec approval instead; current pending delta `dbd3c00a-feff-4019-a710-3a1cf33c5fa6` does not authorize it.

After authorization: independently rerun owner-byte boundary/process tests and targeted passivity/durability/migration checks. Parent alone owns rollout/native acceptance; off-host DR remains external. No full-suite, live/paid/provider, credentials/private-env, Docker, Git mutation, deletion or quota reset performed.

Protected capacity SHA256 before/after: `34d4077fd36681cce9412aa7ad59a44d3adc6ba8edf195aab0fb47771a36be4f`. History-store remained `65039f46df067aa13ac2d35d181c120195e64f0e37c291a5b6ae7f660d00d65e`. **Actual write set: this report only.**

## Follow-up — actual temporary-store verification (supersedes initial recommendation)

**Correction:** the recommendation to restore262144 is withdrawn. This lane has no capacity-policy decision authority. Preserve the pre-existing557056 implementation exactly. The earlier inline FAIL proves disagreement with a historical ceiling, **not a demonstrated defect in current intent**. AC55.3 is **BLOCKED on reconciliation**, not a mandate to revert code. Earlier observations remain above as audit history.

### Why the larger value exists; exact unresolved choice

Re-read the complete latest TASK55 comments; the latest returned comment remains `80ac7bb1…` (2026-11-03 18:44), describing an unapplied amendment with unchanged caps. No returned comment explicitly ratifies557056. Git history shows only `472246e` for the tracked helper; its existing uncommitted diff states: “Each owner slot must accommodate the full durable generation reservation,” calculating8×69632=557056.

Additional concrete evidence, missed initially: existing `L/tests/moduleapi-summary-capacity.test.ts:56–101` deliberately covers two ordinary rows7218+22429 plus three expired69632-byte holds:238543 existing bytes. A sixth hold requires308175 bytes while preserving all other expired scopes and UNKNOWN quota. It separately asserts eight full slots557056, ninth refusal. This explains the implementation rationale; the file is untracked and supplies no independently established author/date/policy approval.

**Reconciliation choice made here:** preserve557056 and qualify its actual behavior; do not change policy, production, existing tests or tracker. **Owner decision still needed:** either ratify the eight-full-slot policy and reconcile DOC14v6/pending `dbd3c00a…`, capacity-version semantics and historical262144 test expectations; or authorize a separate reviewed policy change with its own baseline. Neither outcome is selected by this lane. Do not blindly apply the pending amendment or relabel the old tests green.

### Actual bounded commands and results

Working directory `server/api`; prefix `TSX_DISABLE_CACHE=1 node --import tsx --test --test-concurrency=1`; each invocation timeout60000ms. Fresh OS-temporary stores only; no migrators executed. HTTP test used ephemeral loopback, not8080/8081; no live service/provider.

1. Existing files: `src/llm/tests/{history-passivity.http,durable-summary,moduleapi-summary-capacity}.test.ts`, with exact name filter:

   `^TASK55 actual HTTP.*schema5$|^summary methods roundtrip|^real maximum upsert|^bounded summary capacity|^owner five-row|^eight maximum|^same-scope replacement|^known foreign owner|^global 64-entry|^actual history owner pending`

   **10/10 PASS**,0fail/skip,2.75s. Actual schema5 controller/service/runtime GET matrix performs36 successful history/context/usage responses, including12 empty-scope GETs, with final-write guards; each compares rows/schema/history+quota file fingerprints. Zero mutation-store/provider lookups; expired own/foreign pending retained. Also passed exact DTO reopen/fences, real physical-full probe rollback/chat-padding preservation, failed replacement/no eviction, five-row admission/UNKNOWN liability preservation, owner8/9, global30/31 full slots, global64 entries and unchanged history shares.

2. NEW `src/llm/tests/completion-history-regression.test.ts`: **4/4 PASS**,0fail/skip,5.92s. Actual HistoryStore missing reads/alias/dedup/publication guards run64 times with unchanged rows/main/sidecar hashes/inode/mtime and **zero actual writer `total_changes()`**. All history handles close; reopen retains exact summary and virtual epoch, constructor/read changes0. Three real two-process races test last owner slot (seven existing), last global-byte slot (29 existing), and same scope: exactly one winner and one409; every previous rowid/content/hash and foreign summary survives reopen. Reserve workers never create their unused quota path. No migration fixture is invoked.

New file only fills current-ceiling concurrency/closed-handle coverage; existing HTTP test supplies HTTP proof. Scoped ESLint **PASS**; targeted TypeScript new-root+imports **0 diagnostics**. Test SHA256 `4d741726f50d46fe0fb2c43bce844c11464e0dfcb051710374ef2de593da200e`.

### Updated acceptance boundary / actual write set

55.1 **PASS controlled actual HTTP/store**; 55.2 **PASS inspected/reopen/CAS slices**, not every authority scenario; 55.3 **BLOCKED policy/spec reconciliation**, current finite bounds/no-eviction tests PASS; 55.4 **PASS controlled admission/concurrency/retained-UNKNOWN slices**, not native paid qualification; 55.5 **PARTIAL** reopen/fault coverage PASS, migration qualification deliberately NOT_RUN. These do not close TASK55. Reviewer8 independently owns TASK46 acceptance; no native/power-loss/full-storage/rollout claim is added here.

Actual writes: this appended report and only NEW `server/api/src/llm/tests/completion-history-regression.test.ts`. All six sampled production hashes match the initial audit; capacity remains `34d4077f…36be4f` and557056. No production/existing-test edits, Git mutation, Docker/live/paid/credential/private-env access, migration or tracker write. Only test-owned temp-store cleanup occurred. Parent alone deploys.
