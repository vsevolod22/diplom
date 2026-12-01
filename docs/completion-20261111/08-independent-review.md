# 08 — Independent reviewer 8: TASK43 / TASK46 / TASK54

2026-11-11 · repository `diplom` · project `520a0059-d0f2-4f86-8d93-fc15035a5715` · reviewer GPT-6.1-Sol.

**Narrow current-source review, not final integrated acceptance, deployment approval or a tracker closure.** No parent “all fixes ready” handoff was received for this snapshot. Final integration remains **PENDING**; the criteria below are not a substitute for it.

## Authority and boundaries

Read `flownix-basics`, `review-work`, `.flownix`, live `get_project_policy`, the complete bodies/comment feeds of **DIP-TASK-43, DIP-TASK-46 and DIP-TASK-54**, their task-sourced delta lists/bodies, referenced **DOC8v13 / DOC14v6 / DOC3v9 / DOC7v4**, TASK47's referenced chronology, PLAN7, and completion reports **03-ai / 04-history / 05-account-discovery / 07-acceptance-matrix**. Read the history lane's later correction too: it withdraws the recommendation to revert the existing owner-byte change. All three dependency queries returned `{}`; all three node-review queries returned empty lists. Empty review lists do not erase the historical review comments, nor prove that those reviews were absent.

Policy verified live: **full / strict / approval=false / spec_first=false / parallel / direct**. A task-specific applied delta meets the formal spec gate; it does not establish functional acceptance. `state=applied, review_status=pending` is not an approval blocker under this policy. Historical authoring HOLD text is interpreted with its later apply receipts, not as proof that an applied delta remains unapplied.

Evidence labels:
- **PASS [run]**: this review executed the stated bounded checks on current bytes.
- **PASS [source]**: a specifically identified implementation contract was inspected; not a runtime/deployed claim.
- **FAIL**: an actual contrary result, retaining its exact scope.
- **UNVERIFIED**: the criterion still lacks the required evidence here; not an assertion of a product defect.

No implementation, test-file edits, Flownix mutations (including comments/status/progress/spec), Git mutations, Docker, HTTP listeners, live8081/8080, external network, real provider/mail calls, credentials/private-env reads, live stores, operator migrations, quota reset or deployment. Test-only synthetic configuration was installed inside disposable Node processes before constructing their isolated stores. All SQLite writes/trigger/DDL fault injection and cleanup were restricted to OS-temporary fixtures. No migration function was executed, including on fixtures. **Sole persistent authored file: this report.** Existing dirty source was preserved.

## 1. DIP-TASK-43 — original acceptance and later narrow follow-ups

Original AC are the three groups in the actual unnumbered task body; diagnostics/typography below also cover its explicit later comments. This task does not require a successful optional advisory translation or a new paid/provider attempt.

| Criterion | Verdict | Current evidence and limit |
|---|---|---|
| Positive and negative CVSS/package/version regression tables | **PASS [run]** | Execution A below. `tests/remediation-identifiers.test.ts:143–258` exercises exact Russian colon labels, comma/integer/numeric-equivalent/parenthesized scores, separate explicit CVSS-version evidence and negative uncited/wrong-type/unknown-fix/composite cases through both `validateReply` and `validateChatReply`. Current implementation: `remediation-identifiers.ts:31–53,96–193`. Comparison views do not rewrite the returned text or source facts. |
| Provider/publication regression | **PASS [run], bounded offline** | A also runs `openrouter-provider.test.ts`: injected transport, one-send/error/bounds/no-retry behavior and actual publication parser negatives (`:138–145`). Summary/chat validators retain citation isolation, safe text, exact identity and English/URL/host rejection. This is not a native provider or proxy test. |
| API typecheck and scoped tests | **PASS [run]** | A: **92/92**. Both current API TypeScript projects: **PASS**, no emitted files. Not a claim that every API/UI/full-product test passed. |
| Do not change model, transport, quotas, limits or privacy for this fix | **PASS [source], task-scoped** | The inspected identifier/language code consumes cited facts and returns validation/finite diagnostic results; it does not select a model/transport, reserve quota or read a key. Later independent provider/capacity work is not misattributed to TASK43. Historical native language failures remain failures with unknown exact causes, not evidence that the particular covered lexical fix failed. |
| Typography follow-up: permitted TLS/SBOM/cited identities without vocabulary bypass | **PASS [run]** | A's `summary-language-punctuation.test.ts` includes the existing positive RED→GREEN regressions plus uncited/invented/English/composite negatives, preserving exact text. Does not grant arbitrary new terminology. |
| Finite language diagnostics/direct Russian follow-up | **PASS [run/source]** | A's `language-diagnostic.test.ts` verifies same masked-prose acceptance, finite reason/index/class, unforgeable provenance, first-cause behavior, no raw/token leakage, legacy/translation separation and direct-Russian prepared prompts. No second translation/repair path is introduced by these predicates. This does not explain an old native refusal retrospectively. |

**Narrow verdict:** no unresolved in-scope failure found in the inspected TASK43 contract. **Conditional `testing → done` candidate** after the parent binds the final relevant bytes to this review and completes the requested final integration check. No new deploy/paid/full-suite run is invented as an original TASK43 prerequisite. No unconditional status action is issued here.

## 2. DIP-TASK-46 — all five original criteria, without importing TASK42/55

| Original criterion | Verdict | Current evidence and exact outstanding boundary |
|---|---|---|
| 46.1 Reopen/restart/RAM eviction retain the saved current result | **PASS [run/source] for controlled API/store lifecycle** | B verifies exact DTO across independent connections/reopen. E actually generates through current `LlmService` with an in-memory guarded adapter, observes committed output from an independent SQLite connection before publication, closes the original service/history handles, constructs a new service/runtime and reads the same result with a new same-owner session. Recovery performs **zero additional sends/quota opens**. `llm.service.ts:141–150` has no RAM-cache fallback; eviction therefore cannot be the storage authority. **Actual deployed API restart/power loss is UNVERIFIED** and is not relabeled from this controlled lifecycle. |
| 46.2 Missing differs from unavailable/corrupt; no auto-regeneration on fault | **PASS [run/source]** | B: corruption/recomputed semantic mismatch/copied scope are unavailable, not missing; runtime no-init/no-recovery check passes. E: healthy missing produces `LLM_SUMMARY_MISSING` with sends/quota-opens0; corrupt checksum produces `LLM_HISTORY_UNAVAILABLE` without another send or quota lookup. GET implementation maps only healthy absence to404 (`llm.service.ts:141–149`; `history-store.ts:289–298`). No UI mount/auto-summary acceptance is inferred: that is the distinct TASK42/51 issue. |
| 46.3 Foreign/revoked/stale result not returned; save before HTTP success | **PASS [run/source], controlled publication** | B independently checks owner/report/policy isolation and semantic tamper. E executes the actual publication callback/controller response seam: committed row is visible before callback; stale-report and revoked-session callbacks cannot publish; reconstructed service returns200/no-store/durable-owner-scan with exact DTO. `summaryAccess/withSummary/currentSummary` (`llm.service.ts:94–139`) use trusted auth plus owner-aware ReportReader before store access; controller `llm.controller.ts:27–38` wraps actual header/body write in that guard. E's ReportReader is an explicit synthetic seam, so it is not an independent HTTP owner-routing qualification. |
| 46.4 Preserving v3→v4 migration; exact relation; history/decisions/epoch/incarnation/accounts/reports/JWT/quota retained | **UNVERIFIED as a complete criterion** | Current `history-store.ts:129–139` still separates explicit additive3→4 from4→5 and does not migrate on GET. Existing `durable-summary.test.ts:171–227` describes preservation/atomicity qualification, but migration cases were deliberately **not executed** under this assignment. Source/reopen proofs do not establish the actual historical four-store/JWT migration relation. Need the independent exact B0→B1 relation/preservation receipts and applicability to the final candidate, not just the old author comments. Do not run a new real migration to fill this paperwork gap. |
| 46.5 Controlled Sol tests, independent Astra review and preserving public8081 rollout;8080 untouched | **UNVERIFIED as a complete criterion** | Current controlled durability/publication checks and this independent review exist. Historical comments name reviews and real rollouts, but this lane did not inspect a complete source-bound rollout/preservation receipt set or observe current runtime. No fresh Astra-final-candidate handoff or parent all-fixes-ready handoff was supplied here. Tests/old “READY” comments alone do not prove this explicit operational AC. |

**Narrow verdict:** the durable recovery implementation and bounded controlled lifecycle/publication behavior pass the executed scope. **No all-original-AC closure GO yet:** 46.4/46.5 remain evidence gaps. Conditional future action is `testing → done` only after those precise preservation/review/rollout receipts are bound to the relevant current implementation and final integration passes. Do **not** block it on successful chat, advisory translation, invoice truth or the whole TASK42 journey; none is its original criterion.

### Capacity failure is real, but belongs to the later capacity contract

B has **7 PASS / 1 FAIL / 8**, not a green suite. The failure at `durable-summary.test.ts:291` is exactly **557056 !== 262144**. Current `history-capacity.ts` is unchanged from the initial dirty baseline; DOC14v6 and the historical A4 assertion still say262144. The history lane's later report explains the eight-full-holds rationale and confirms its own current-ceiling tests.

This is a **FAIL of the stated historical ceiling assertion / unresolved policy-spec reconciliation**, not evidence that summary GET loses data, and not authority to revert the pre-existing change. Do not lower the cap, weaken the test, apply the pending DOC14 body blindly or treat a characterization test accepting557056 as policy approval. Parent/owner must settle TASK55's disposition separately. No fresh TASK46 defect or formal spec gate is manufactured from unrelated capacity acceptance.

## 3. DIP-TASK-54 — all six original criteria

Backend four-file hashes still exactly match the task's documented original source freeze; that establishes byte identity, **not** the truth of old deployed/native comments. Current UI changes are not silently substituted for the backend acceptance scope.

| Original criterion | Verdict | Current evidence and limit |
|---|---|---|
| 54.1 Current session/password, CSRF/Origin, safe rate-limited errors | **PASS [run/source], offline** | C checks actual durable limiters; D calls real `AuthController`/`AuthStore` with synthetic request/response objects: bad Origin, absent session, wrong current password, extra DTO key, malformed numeric length reject with safe finite codes; wrong password preserves session, successful change expires secure cookie. Controller `:124–152,191–217` and configured exact-Origin validation `:10–24` checked. Nest ingress/parser/socket behavior was not rerun. |
| 54.2 Atomic revoke-all/change/reset invalidate sessions and captured stale snapshots | **PASS [run]** | C's three invalidators execute with two real temporary AuthStore connections and reopened readers, captured trusted snapshots, hash-in-flight/old one-use login proofs and unrelated-owner positive controls. Concurrent account mutation has one winner; rollback trigger preserves all affected tables atomically. `auth.store.ts:210–228,237–270,297–310` agrees with that behavior. |
| 54.3 Crypto-random/hash-only/single-use/TTL/bounded reset; concurrent reuse rejected; email nondisclosure | **PASS [run/source]** | C verifies format/random inequality, only digest in DB, TTL equality/reissue/replay, same/two-connection single winner and durable/global/KDF bounds. Source uses `randomBytes(32)` and digest (`auth.store.ts:275–310`). D checks identical exact `{status:'accepted'}` for known/unknown addresses using real controller and synthetic delivery. Crypto and API response properties, not a universal timing/abuse proof. |
| 54.4 No password/token/reset URL in public replies/logs/audit; trusted URL origin | **PASS [run/source], bounded** | C adapter test spies console and validates safe failure handling. D verifies hostile Host/forwarded-host do not change configured HTTPS reset origin, public responses/cookie handling do not echo synthetic secrets, and reset is one-use. `password-reset.service.ts:32–44,78–90` builds only from trusted composition; controller's safe wrapper does not log raw exceptions. No real mail/access-log/audit infrastructure was exercised. |
| 54.5 Truthful unavailable/disabled recovery without configured mail; real delivery separate | **PASS [run/source]** | C and D explicitly verify unavailable status and `PASSWORD_RESET_UNAVAILABLE`, never a public token/debug endpoint or fictitious delivery claim. Plain AuthModule is disabled (`auth.module.ts:7–12`). DOC3's applied TASK54 amendment states the operator boundary. **Real email delivery remains UNVERIFIED/external, intentionally not a blocker to this original disabled contract.** |
| 54.6 Preserving migration if needed, owner/session/accounts/history; negative/concurrency tests and independent review before deployment | **UNVERIFIED as a whole; test/review/session subparts PASS** | C/D independently execute targeted negatives, concurrency, owner isolation, persisted revocations and reopen. Source additive initialization (`auth.store.ts:61–83`) preserves existing tables and backfills generation without recreating users. The exact legacy additive-migration test exists at `auth.a3.test.ts:36–58`, but was deliberately not executed; actual migration/WAL/account-history preservation was not inspected independently here. Historical comments are leads, not runtime proof. This review supplies current independent source/test findings, not retroactive proof of review-before-deployment chronology or current four-store preservation. |

**Narrow verdict:** no backend authentication/reset defect reproduced in this review; **all five security/disabled-delivery contracts pass the bounded source/controlled evidence**. TASK54 remains a strong bounded completion candidate, but **54.6 is not fully verified here**. Conditional `testing → done` after the parent supplies/validates applicable additive-preservation evidence and final integration. Do not invent a requirement to enable SMTP, obtain real mail or finish public hosting/TLS/DR to close this original backend contract; those remain separate operator/release gates.

## 4. Executions by this reviewer

All commands ran from `server/api`, with bounded timeouts. `TSX_DISABLE_CACHE=1` prevented tsx cache output; no listeners or actual provider/network requests. Filter-excluded tests are **NOT_RUN**, not passed merely because Node reports skipped0.

### A — TASK43/current parser, language and synthetic provider regression

```sh
TSX_DISABLE_CACHE=1 node --import tsx --test --test-concurrency=1 src/llm/tests/remediation-identifiers.test.ts src/llm/tests/summary-language-punctuation.test.ts src/llm/tests/language-diagnostic.test.ts src/llm/tests/openrouter-provider.test.ts
```

**92 PASS / 0 FAIL / 0 skip**,4045.629ms. Synthetic injected Response/transport only.

### B — storage/recovery/fault checks; migration cases not selected

```sh
TSX_DISABLE_CACHE=1 node --import tsx --test --test-concurrency=1 --test-name-pattern='^(summary methods|real maximum|checksum-valid|summary corruption|bounded summary capacity|A4 summary|aggregate byte|summaryRuntime)' src/llm/tests/durable-summary.test.ts
```

**7 PASS / 1 FAIL / 8**,2959.013ms. Failure is the exact owner-byte assertion described above. Real disposable SQLite physical-full/allocation rollback and trigger/lock/corruption negatives ran; no actual store was touched. v3→v4 migration/DDL-migration cases were not selected.

### C — socket-free A3 account/reset security

```sh
TSX_DISABLE_CACHE=1 node --import tsx --test --test-concurrency=1 --test-name-pattern='^A3 (change|revoke|reset fences|concurrent|durable|reset adapters)' src/auth/auth.a3.test.ts
```

**6 PASS / 0 FAIL**,3965.779ms. Deliberately excludes the actual-HTTP cases and legacy additive-migration case. Fixture initializes only fresh temporary auth stores; old/hash-in-flight proof and reset races/reopen are real AuthStore operations. Delivery is an in-memory adapter, not SMTP.

### D/E — in-memory review programs, no source/test files written

Invocation form: `TSX_DISABLE_CACHE=1 node --import tsx --input-type=module -e '<review program>'`; exact programs are retained in this session's tool invocation, not as an extra repository file.

- **D: 1 PASS**, direct AuthController/AuthStore/PasswordResetService test described in54.1–54.5. Fresh OS-temp auth DB, synthetic password/known+unknown addresses, captured response headers, injected accepted delivery; no socket.
- **Initial E: 1 FAIL at setup**, genuine `415 INVALID_CONTENT_TYPE`: my synthetic summary request omitted the required content-type/length. It failed before the exercised generation path; **not a production finding** and not counted as acceptance. D passed in that same invocation; total was1PASS/1FAIL.
- **Corrected E: 1 PASS**,104.562ms total. Added only the required synthetic headers/length in the inline program, not in production. Fresh schema5 history and quota fixtures, actual LlmRuntime/LlmService/LlmController/AuthStore, injected OpenAI envelope/guarded transport, explicit synthetic report seam. Healthy miss0send/0quota, exactly1send/1quota for generation, independent reader observes committed exact DTO before publication, stale/revoked publication refuses, service+history recreation/new session restores exact200/no-store/durable DTO, corruption refuses without another send/quota open. **No migration fixture/function was called.** This is controlled API-layer integration, not real OpenAI/runtime/native proof.

### F — current API typechecks

```sh
./node_modules/.bin/tsc --project tsconfig.json --noEmit --incremental false
./node_modules/.bin/tsc --project tsconfig.browser-contract-tests.json --noEmit --incremental false
```

Both **PASS**, no diagnostics/output. No full UI suite/build/lint/native/migration execution by this reviewer. Completion reports' separate counts remain attributed to their respective authors; they are not added to these executions.

## 5. Exact closure/spec disposition — recommendations only

| Task | Candidate status action | Existing node-specific formal coverage | Required disposition / do not do |
|---|---|---|---|
| **43** | Conditional **testing→done** on final relevant-byte/integration confirmation; narrow AC verified here | DOC8v10 `9290d63b-f05f-48b6-a498-e3b20f489d22`; v11 `667b3f2c-38db-4926-8c41-8a4aad6e4bec`; v12 `2d477094-af51-4ba0-b881-e6fae2c66a02`, all **applied**, sourced TASK43 | Existing coverage is sufficient for this original narrow contract. No blanket no-spec-impact or new delta merely to clear a gate. Pending DOC8 TASK42 amendment is not required formal coverage for43 and must not be blindly applied. Later unrelated provider/UI debt is not silently accepted. |
| **46** | **HOLD testing** pending46.4/46.5 evidence + final integration; then bounded testing→done | DOC14v3 `d1d82962-dc39-48b2-840d-fde0b198ff3a`; v4 `e9f96252-a0c7-4700-914d-7ab584e62873`, both **applied**, sourced TASK46 | Formal gate already covered. No new no-impact assertion or giant doc replacement needed for original durability acceptance. Current schema5/held-capacity and owner-cap reconciliation belong to the later TASK55 work; existing pending `dbd3c00a-feff-4019-a710-3a1cf33c5fa6` must be reconciled, not applied unchanged. Preserve historical migration/failure records. |
| **54** | **HOLD testing** for the remaining54.6 preservation/chronology evidence + final integration; then bounded testing→done | DOC3v6 `bb01a371-8d86-4157-9e8c-e58559258c86`, **applied**, sourced TASK54 | Original security/disabled-reset contract is documented; a new delta or fake mail activation is not needed merely for closure. Later account disclosure/focus UX or returnTo changes must be reconciled only if their actual final behavior changes the documented contract. Do not close TASK32/47/parents by implication. |

Existing bindings are appropriate:43→DIP-COMP-3;46 and54→DIP-COMP-1+3. No binding mutation was needed or made. No parent is approved for closure by this report; parent `done` must never cascade around unverified children.

## 6. Relevant byte checkpoint and final-integration handoff

HEAD at start/end: **`86117da80578fb96e086f88bcdfcfd5cbbde0510`**. Working-tree bytes, not HEAD alone, were tested. The following17 sampled production/test hashes matched at the two captured checkpoints around this review; this is not an atomic whole-tree freeze or proof that all other lanes stopped editing.

| Repository-relative path | SHA256 |
|---|---|
| `server/api/src/auth/auth.controller.ts` | `9b9652491f87cc26b07d1d7b928f895b9d987a247c419571d95e07d1164c5845` |
| `server/api/src/auth/auth.store.ts` | `99dda9f09e04e2fb1ba7687f10c05bf937146f438502e7a316d23887126749ba` |
| `server/api/src/auth/auth.module.ts` | `484df8df03f87dc4ff040b0654f2608acfe941dbe9586be6e43ed5f64cb01a9d` |
| `server/api/src/auth/password-reset.service.ts` | `0caec64c360e89f489679a3141811229faef71a3a1a92a02e89b0a7b98bd2b9d` |
| `server/api/src/llm/remediation-identifiers.ts` | `14f958504791bf0ec9389df23facea7ae75ebf4e129a7d6185235915dfa7ee8d` |
| `server/api/src/llm/response.ts` | `37ea7895024e1d75a6dd2c215d7e1de0775edbb821be3c77c7e3ba438fd1425c` |
| `server/api/src/llm/history-contract.ts` | `ff2e601cba2e538ac3a22b93fe3c7b0e8584e5af54c04a1951bbcb43fc2d12d8` |
| `server/api/src/llm/history-store.ts` | `65039f46df067aa13ac2d35d181c120195e64f0e37c291a5b6ae7f660d00d65e` |
| `server/api/src/llm/llm.service.ts` | `09490a597040f06ffa1a91ac0e496e383e2619c07fdd9e2d5aa6e7ad54679a78` |
| `server/api/src/llm/history-runtime.ts` | `c500b0a51616469595783e945d25bea9412041744a0a5cd73ac5e0b3615474f9` |
| `server/api/src/llm/summary-record.ts` | `22efae0fccb65217bc2cacf9532f908cea8e833ab17e125b018e93c04dfa98ff` |
| `server/api/src/llm/history-capacity.ts` | `34d4077fd36681cce9412aa7ad59a44d3adc6ba8edf195aab0fb47771a36be4f` |
| `server/api/src/llm/tests/remediation-identifiers.test.ts` | `99686d705a76538222aa28b4d674e1750d9a483a7e342873a6431be1e87df2e7` |
| `server/api/src/llm/tests/summary-language-punctuation.test.ts` | `5ab9b7b5f626be2cc1d615955df59b0740d9d93758b6db3059bc6fb42c629951` |
| `server/api/src/llm/tests/language-diagnostic.test.ts` | `91b694eec28e07cad6ff2650a2ea9e8d9ceed6a82634119cd7b063989f400183` |
| `server/api/src/llm/tests/durable-summary.test.ts` | `3780379949bd1f2afd77a7ec7d31feadacf1ed430347d6bb19d6dd9c852dab1d` |
| `server/api/src/auth/auth.a3.test.ts` | `cebe683fddb7e66bcddca48e1c6771db8d6575c8ead45d87668cc2365501ea32` |

### Final integrated review — PENDING, not performed prematurely

Parent must supply the all-fixes-ready handoff identifying final write sets/hashes, concrete passing/failing test evidence, intended capacity/spec disposition and any source-bound preservation/review receipts used for46/54. Then this reviewer must:

1. Re-read the final lane reports and relevant changed bytes, not treat earlier hashes/counts as current.
2. Check cross-lane compatibility without duplicating implementation: retained auth/owner/Origin fences; direct Russian/finite diagnostics; durable commit/read/fault passivity; unchanged liabilities; current-cap decision versus actual admission; UI recovery/consent/identity guards.
3. Rerun only affected offline checks/typechecks under the same prohibitions. Keep the old historical-ceiling failure visible until explicitly reconciled; never silently mute it.
4. Resolve each remaining original-AC evidence gap with concrete receipts or retain UNVERIFIED. Old author comments/working source/health alone cannot create a runtime PASS.
5. Append a source-bound **final integration verdict in this same file**, preserving this snapshot and its limits. Parent remains sole deploy/status/spec/Git authority.

**At this handoff:43 has bounded code-acceptance support;46 and54 have the explicit remaining evidence gaps above. No task, parent, runtime or whole-product completion is claimed.**

## 7. FINAL integrated narrow-package review — after all-production-fixes-ready handoff

2026-11-11. **This appendix supersedes the earlier PENDING final-review state, not the historical results or evidence limits above.** Parent supplied the all-fixes-ready handoff and explicitly confirmed that46/54 preservation receipts remain unavailable. Re-read the latest reports01–10, including07's final disposition,09's localized-announcement follow-up and10's newly completed final browser receipt; independently inspected the relevant production diffs/current source and ran the affected offline checks below. Re-read TASK43's complete actual body/comments and live policy; policy remains full/strict/approval=false/spec_first=false/parallel/direct. No task/spec/Git/source/test/runtime action was taken.

### Final decision — explicit original-AC disposition

| Task / criterion | Final verdict | Exact disposition |
|---|---|---|
| **43: positive and negative CVSS/package/version tables** | **PASS [run]** | Original parser regression file and typography/language regressions were rerun on the final candidate in G. Exact cited identities/numeric equivalence/parentheses/version separation and invented/uncited/composite negatives remain enforced. Original checkpoint parser/response/test hashes match. |
| **43: provider/publication regression** | **PASS [run], bounded offline** | G reruns the actual retained OpenRouter provider/publication negatives and finite grounding/language diagnostics together with the new ModuleAPI transport diagnostic matrix. No validation bypass, extra generation/translation, retry or publication relaxation was found. This is not provider availability or a successful native advisory-translation claim. |
| **43: API typecheck and scoped tests** | **PASS [run]** | G:155/155; both API TypeScript projects again pass with no emit. Prior92/92 evidence remains a separate execution, not a count added to155. |
| **43: task boundary / later narrow follow-ups** | **PASS [source/run]** | Grounding/language edits do not select a model/transport, change quota/limits/privacy or expand the allowed vocabulary. The new numeric-only ModuleAPI status patch is a separately authorized diagnostic increment, **not retroactively attributed to TASK43**. Direct Russian/finite diagnostics and typography retain their earlier bounded acceptance. |
| **46.1–46.3** | **PASS in the controlled scopes defined in §2** | Original17-file checkpoint still matches; I adds actual no-write reads/closed-handle reopen and current-ceiling process-race coverage. This is not a new real API restart/power-loss/native claim. |
| **46.4 preserving migration / exact historical relation** | **UNVERIFIED — HOLD** | No independent applicable B0→B1/four-store/JWT/accounts/reports/quota preservation receipts were supplied. No migration was run to manufacture them. |
| **46.5 independent review + preserving public rollout** | **UNVERIFIED as a whole — HOLD** | Final current-source independent review/integration is now supplied, removing the earlier missing-handoff sub-gap. Applicable preserving rollout/review-chronology receipts and actual runtime evidence remain unavailable. Old author comments are not substituted for these receipts. |
| **54.1–54.5** | **PASS in the controlled/source scopes defined in §3** | All four frozen backend auth hashes match. I's cross-sink regression adds bounded minimization evidence, not universal auth/ingress/mail acceptance. Honest disabled reset remains intentional; enabling email is not a new closure condition. |
| **54.6 preservation / independent pre-deployment chronology** | **UNVERIFIED as a whole — HOLD** | Targeted negatives/concurrency/reopen/current review pass their stated subparts. Applicable additive-preservation and historical review-before-rollout evidence are still missing. Final source review cannot prove that history retrospectively. |

**TASK43: final narrow code-acceptance/closure GO.** Parent may record **`DIP-TASK-43 testing → done`** for its original three AC and the documented narrow follow-ups, using the existing applied task-sourced DOC8v10/v11/v12 deltas listed in §5. No new delta, blanket no-spec-impact declaration, paid/provider attempt, migration or whole-project qualification is needed merely to close43. This recommendation is now final for the identified current bytes, not the earlier conditional handoff. It does **not** close TASK42,49–52, parents or the complete AI journey.

**TASK46 and TASK54: retain `testing`, HOLD exactly on46.4/46.5 and54.6.** Their existing task-specific applied deltas already cover the formal gate; the remaining gate is evidence, not missing spec paperwork. No new no-impact claim, stale full-body apply, migration, mail activation or relabeling of historical operational evidence is recommended.

### Cross-lane integration findings — no new blocker in the reviewed narrow increment

- **Numeric upstream status:** `moduleapi-transport.ts` annotates the existing finite failure with the existing WeakMap-backed numeric-status diagnostic. The non200 branch rejects before reading provider headers/body; only integer statuses200..599 other than200 can be retained. Actual transport→provider→filter regressions cover accepted/invalid statuses, finite public metadata, no raw fields/body listeners/header getters, no resend, resource release and unchanged accounting observations. Fixed destination/egress/TLS, request/body/time bounds, guards and one-send behavior remain unchanged. **Diagnostic parity PASS; upstream429 recovery remains unproven and is not claimed.**
- **Long repository → returned label → picker:** `image-search.ts` canonicalizes official names then reuses the existing255-total/128-segment predicate; it no longer drops valid121–255-character repositories. The only discovery-label decoder change is386=`255 + ' · '.length + 128`, not a general string/reference grammar expansion. Actual backend-generator→mounted-picker tests accept256/257/386 labels, preserve full/case-sensitive references and reject387/invalid/cross-repository/inconsistent inputs. Fresh eligibility is not consent or a scan POST. Admission/auth/cursor/egress/resource bounds remain intact. **Both repaired boundaries PASS.**
- **Visible skip destination / focus:** `SiteLayout.tsx:46–59` applies explicit focus-hook→h1→h2 priority, rejects hidden/inert/aria-hidden ancestors and computed display/visibility-hidden ancestors, then falls back to the content region. Pathname-only route focus remains unchanged; polling/query/background rerenders do not take focus. H executes the three newly added priority/hidden/fallback tests and the retained route/query focus regression. The final browser receipt independently corroborates visible `auth-title` focus at320/375/1280 and real zoom200; see its exact limit below. **Source/unit/final-receipt skip fix PASS.**
- **B1–B4:** list live text excludes `refreshPending`, while visible background feedback and alerts remain; countdown live text changes only at wait/retry-availability boundaries, not each visible second; stage announcements compare localized semantic labels and retain initial/reset silence/terminal-once; findings-location copy is neutral. H verifies these contracts, row DOM/focus retention and no automatic request at countdown expiry. Source review found no transport/session/admission behavior change in these fixes.
- **History/security:** I exercises fresh schema5 fixtures only, actual writer `total_changes()`/physical fingerprints/reopen and real two-process last-slot/same-scope races; only test-owned temporary files are removed. Cross-sink tests use a literal memory DB and injected child, with actual projection/publication/preparation functions and zero real resolver/provider/spawn operations. The final API compiler now also accepts the security test's type-only correction. These slices do not supply the missing46/54 preservation receipts.
- **Protected existing dirty work:** original auth/history/parser checkpoint matches17/17. Capacity remains **557056**, hash `34d4077f…36be4f`; no source revert, migration or quota/UNKNOWN-liability reset. The earlier **7PASS/1FAIL** historical262144 ceiling assertion stays a real recorded failure/policy-spec disagreement. I characterizes the current bound, **not policy approval**. TASK55 reconciliation and pending DOC14 body remain separate.
- **Known older scope conflict remains:** saved matching summary consent may still permit generation on mount under the older contract. Reports03/09 explicitly leave its applicability versus the later passive-recovery request unresolved. None of the two new API production fixes, label bound, announcements, copy or skip-focus fix alters that behavior. This narrow GO does not silently approve that conflict, infer all-task acceptance or authorize changing consent. Other pre-existing dirty source is not newly owned by this review.

### Final executions by this reviewer — affected offline checks only

**G — API parser/provider/diagnostic/discovery integration**, cwd `server/api`, timeout60000ms:

```sh
TSX_DISABLE_CACHE=1 node --import tsx --test --test-concurrency=1 src/llm/tests/remediation-identifiers.test.ts src/llm/tests/summary-language-punctuation.test.ts src/llm/tests/language-diagnostic.test.ts src/llm/tests/moduleapi-infra.test.ts src/llm/tests/grounding-diagnostic.test.ts src/llm/tests/openrouter-provider.test.ts src/scans/image-search-generic.test.ts src/scans/image-search.test.ts
```

**155 PASS / 0 FAIL / 0 skip/cancel/todo**,4417.175ms. Actual transport methods are injected/mocked in the infrastructure tests; discovery uses injected Hub responses. No listener, real upstream or paid call.

**H — exact five UI files**, cwd repository, timeout120000ms. Programmatic `startVitest('test', files, …)` with **config=false, envDir=false, cache=false, watch=false, jsdom, maxWorkers1, fileParallelism=false** and `vite-tsconfig-paths({projects:['./tsconfig.json']})`; no project `.env`/Vite proxy/server command. Exact includes:

- `tests-vite/ui/scans/discoveryLabelBoundary.test.tsx` —11;
- `tests-vite/ui/scans/websiteBList.test.tsx` —9;
- `tests-vite/ui/scans/terminalAnnouncement.test.tsx` —18;
- `tests-vite/ui/scans/createCountdownAnnouncement.test.tsx` —1;
- `tests-vite/ui/scans/websiteBFailureRoutes.test.tsx` —28, including the three new skip-link cases.

**5/5 files,67/67 PASS, unhandled errors0**,25.78s. Synthetic fetch/transport and jsdom, not native keyboard/SR or deployed browser qualification. No evidence files were emitted by this invocation.

**I — current history/security additions**, cwd `server/api`, timeout60000ms:

```sh
TSX_DISABLE_CACHE=1 node --import tsx --test --test-concurrency=1 src/oci/audit-minimization-regression.test.ts src/llm/tests/completion-history-regression.test.ts
```

**9/9 PASS**,8780.120ms:4 fresh-temporary-store/process cases and5 literal-memory cross-sink cases. No migration fixture/function, HTTP listener, live store or actual runtime/provider operation.

**J — typechecks:** reran both exact commands in §4F, **both exit0/no diagnostics**. Separate root-config TypeScript compiler API over the five production UI paths and H's five exact test roots/import closure: **10 roots /1741 source files /0 diagnostics**, `noEmit:true, incremental:false, composite:false`; no compiler output/cache. No full test suite/build, listener tests, native scan, migration or deployment was run. Counts from separate executions/other authors are not summed as one suite.

### Final browser receipt inspection — attributed execution, independently bound to current source

Lane10 completed its separately authorized final-source run while this review was finishing. This reviewer **did not launch a browser/Vite server or rerun it**; read its updated report and actual existing raw `test-results/completion20261111-browser/2026-11-10T23-09-13-680Z/result.json` offline:

- Raw result SHA256 independently matches **`520db5d0110aa886823d2e21dc62354f86ba3e6dc015c54e01c4c8ef88d928d5`**; raw summary42 scenario groups /42 ready /0 failed, `passed:true`, pageErrors0, denied application requests0, escaped API requests0. These are scenario groups, not an assertion count.
- Before/after manifests are exactly equal, `changedDuringRun:[]`, manifest hash **`267464b7f082c069f7d3ffc045cc80b667af2bc74107963e31c05e879ef39e64`**. Independently rehashed every listed current file: **122/122 match**, no drift. This covers the receipt's listed source/package/config files, not the entire repository/public assets/deployment.
- Current runner hash independently matches **`81c787bc2970319d354cca26ee74e6dd45d0e069d6fc4c354cc593d22ac9a45b`**. Current/tested SiteLayout is `fae4746c…bb13dc75`. Raw login entries at320/375/1280 and zoom2 all record `activeId=auth-title, activeVisible=true`; the old intro candidate remains hidden at320/375/zoom2. This directly corroborates the source/unit fix rather than trusting an old author assertion.
- **Do not overclaim the receipt:** filter changes used Playwright `selectOption`, not a verified native-popup keyboard sequence. Lane10 found two uniform blank zoom-modal PNGs and cropped zoom full-page exports; their visual acceptance remains **UNVERIFIED**, despite green DOM/focus/real-tab-zoom checks. This reviewer did not independently decode or re-capture those PNGs. No complete visual/SR/contrast/performance/native/private-account acceptance follows. The initial42-group/8-failure/exit1 run remains historical failure, not retroactively green.

The new receipt removes the earlier final-source skip-link/browser-DOM handoff gap for this narrow fix. Its explicit raster/native/manual limits remain; it does not close TASK10/22/23 or certify the whole web application.

### Final relevant-byte binding and parent handoff

HEAD still **`86117da80578fb96e086f88bcdfcfd5cbbde0510`**. Original §6 checkpoint independently rechecked **17/17 MATCH** before and after final checks. Additional final candidate17-path set below was captured after G/H and rehashed after I/J, identical aggregate **`52d781df0f39abb3b6a541401085d51eab37b051689baaca0fbe45d5b5d081c7`** (sorted repository-relative path + NUL + raw bytes). These are sampled current working-tree bindings, not an atomic whole-repository freeze or claim that unlisted dirty work was reviewed.

| Final integration path | SHA256 |
|---|---|
| `server/api/src/llm/moduleapi-transport.ts` | `18c6834e9b8099585b558550a58b8f8a8bbfd30a370fba8f2ce16c79b6cdcb85` |
| `server/api/src/llm/tests/moduleapi-infra.test.ts` | `d0ada4d84fb5a9f5440418debf2c525dd77ce1e102c57c16625e68bdb49c6c23` |
| `server/api/src/llm/tests/grounding-diagnostic.test.ts` | `10296d867ea895afd77f78392ea8d53e1957bedefccf7e4248936e218e48914f` |
| `server/api/src/llm/tests/openrouter-provider.test.ts` | `82e7014f5ec6fdf6ac5ebce9adf835637876af0bda60b1d056116e34f214a8a4` |
| `server/api/src/scans/image-search.ts` | `3c744a50b80cc2dffe5749b8e2c259d1445054685c6044c67532f1ad9fab31cc` |
| `server/api/src/scans/image-search-generic.test.ts` | `6cc0581710d687a3aba831332eabb63a70304e51b04eb2a066d4c5415ed2cc74` |
| `server/api/src/scans/image-search.test.ts` | `5b023c0d71014ced78181594c3b023405b9c96a3341a43934fd7d0d5f2b1d449` |
| `src/pages/scans/ScanCreatePage.tsx` | `c757b582b1bb110d3477cc58215cc0903c76d08bb903ee9204256a98eeb32a53` |
| `src/pages/scans/ScanListPage.tsx` | `a2cacfda0ce337525e278e67e9b50ce771cfa1ff3832e8636b59836d89ba9ad9` |
| `src/features/scans/ScanStatusAnnouncement.tsx` | `03c73aa83a540d6b11a9bf549b28bbfb813ba86a6ffad2b75da952ce70583928` |
| `src/features/scans/ScanSummaryPanel.tsx` | `4ee58d55e94ea16d982bbf8d34076a4eb375fb1066b06b5e37fd9972aecaf808` |
| `src/widgets/layout/SiteLayout.tsx` | `fae4746c99c4529050dab95f6c83cb7c6c2152b6a4e2fd6a82a44cc9bb13dc75` |
| `tests-vite/ui/scans/discoveryLabelBoundary.test.tsx` | `3a5e71065cc3cc9559648bcf40dc82113c49e30a886817cb1a59d57bfd52526e` |
| `tests-vite/ui/scans/websiteBList.test.tsx` | `c7608e5263c7c9a6b228f0d5d8b191fbb85d96e6e5398e2c44c9bb91eef2edab` |
| `tests-vite/ui/scans/terminalAnnouncement.test.tsx` | `178bcb1966957a220b7009f67afd51502a8212028ff0b64b7d22b619e899aeaa` |
| `tests-vite/ui/scans/createCountdownAnnouncement.test.tsx` | `2d1acdcefc35f5696a771132dbe2be19571c9dd17153fbf987d3a089a83a0668` |
| `tests-vite/ui/scans/websiteBFailureRoutes.test.tsx` | `51bfd48c343fc8ef8a609eaa9cd096f30c4e252daf53c4ea378979bbd273d879` |

I's additional test hashes: `completion-history-regression.test.ts` **`4d741726f50d46fe0fb2c43bce844c11464e0dfcb051710374ef2de593da200e`**; `oci/audit-minimization-regression.test.ts` **`92cbc026380e30fd35b1fec94144a5e2ec98a3310d5c0919fdb80435ce8c476b`**. Original TASK43 parser/response/three language-test hashes remain explicitly mapped to the unchanged §6 table; retained provider hash is listed above.

**FINAL: GO for the reviewed narrow source/offline integration package and TASK43 narrow closure; HOLD TASK46/54 on the exact outstanding preservation/operational criteria.** No new blocking source defect was found in the two API production increments, bounded UI fixes or their checked interaction. This is **not** whole-project/runtime/deployment acceptance, a complete visual zoom signoff or authority to ship unrelated dirty API/schema work. Parent alone owns candidate selection, preserving web+two-API-file rollout **without migrations**, runtime proof and tracker/spec/Git/deployment actions. If relevant candidate hashes change, requalify the affected part; do not reuse this GO for different bytes. No parent closure or cascading child acceptance is authorized. **Only this report was edited by reviewer8.**

## 8. DIP-TASK-44 — final independent original-AC closure verdict

2026-11-11, explicit parent-requested extension of this independent review. Read **the complete current TASK44 body and all comments**, its task-sourced delta bodies/states,06-ui,09's localized-announcement follow-up,07's44 mapping and the relevant current production/test source. Tracker currently returns **testing/100**, binding **DIP-COMP-1**, dependencies `{}`. These metadata are context, not proof of completion. This appendix supplies the previously missing independent44 verdict; it is not a tracker action or acceptance of its parent BUG2.

Exact original AC sentence: **“regression tests с потерей metadata, server0/5/100, list без detail GET, detail durable outcomes. Не менять auth/session fail-closed.”** Original surrounding requirements separate server percentage from heuristics, require common panel/detail outcomes and completed-only100, and originally described retaining/resetting the old local observation. Apply the actual approved successor contract rather than silently reviving that removed estimator:

- TASK44's **applied DOC2v12** `11f27bbb-ec14-4399-887e-a430b3de2391` explicitly supersedes v11's timer/pause/resume/carry-forward rules with **stateless current-evidence progress**. Thus preserving an old heuristic observation is **SUPERSEDED**, not an unimplemented current requirement, a new waiver or a reason to restore the misleading4→100 model. Successful responses with missing metadata must not inherit old facts.
- The complete applied **DOC2v15/v16** bodies retain that progress contract. They also retain the explicit successor list rule: initial/manual paged list plus **at most5 already-loaded active status GETs per2000ms cycle**, no uncontrolled history/detail fan-out. Therefore the old no-N+1 wording must not be reinterpreted as forbidding the subsequently specified bounded active refresh. No native/provider/deployment success is an original TASK44 AC.

### Per-criterion final findings

| Original AC / invariant | Independent verdict | Current source and concrete evidence / exact boundary |
|---|---|---|
| **44.1 Metadata-loss regression, source separation and applicable reset behavior** | **PASS [source + existing controlled evidence]** | `scanProgressPresentation.ts:10–28,37–64` computes only from the supplied snapshot; `ScanProgressPanel.tsx:18–35` has no observation state/timer; compatibility `scanProgressEstimate.ts:22–42` ignores previous state, keeps time-credit fields0 and derives only current facts. Missing requested/outcome metadata becomes unknown, not checked0 or remembered outcomes; new plan/regression naturally recomputes without hidden carry-forward. Inspected regression cases: `scanProgressPresentation.test.ts:46–74,105–147`; `progressHonestyRedesign.test.ts:37–91`; `ScanProgressPanel.test.ts:211–225,261–293,441–485,700–710`.06's actual58-file-group execution supplies current controlled progress/presentation coverage; its scope/count is attributed, not rerun here. Original pause/resume mechanics are superseded as stated above, **not claimed still present**. |
| **44.2 Explicit server0/5/100; only completed100; partial/failed/cancelled are not success** | **PASS [source + existing controlled evidence]** | `scanProgressPresentation.ts:45–64` preserves finite explicit0..99 only in supported running/cancelling without durable projection, returns unknown/awaiting-completion for premature100, and grants100 only to authoritative completed. `ScanProgressPanel.tsx:23–58` uses `percent ?? undefined`, so explicit0 is not dropped; terminal states have distinct text/no activity bar. The native DTO's unknown percent is not promoted from counters/time. Inspected exact server5→0→missing, premature100→completed, non-success and all-outcomes-active regressions at `ScanProgressPanel.test.ts:329–353,441–472`, presentation test `:13–74`, redesign test `:67–91`.06's58 covers these pure/current semantic boundaries; my H independently passed all18 current terminal-announcement tests, including every terminal outcome, initial silence and confirmation-only transitions. No new native state-space requirement. |
| **44.3 List without competing numeric estimates or N+1 detail reads** | **PASS [source + this review's existing run H], under the documented successor list contract** | `ScanListPage.tsx` renders supplied row identity/state and `scanExecutionLabel`; it does not mount per-row detail/report readers, borrow a cached detail percentage or calculate local progress. `useScanListPages.ts:46–89` loads one list page and does not auto-follow continuation; `:91–134` explicitly bounds later refresh to5 loaded active status GETs, stops for demo/terminal-only/access failure and checks identity/abort/current snapshot. This **does not claim zero GETs forever for active rows**: that would contradict applied DOC2v15/v16's retained override. H's actual9/9 `websiteBList` cases independently verify exact initial page requests, manual continuation, max5/round-robin/no-history-crawl,401/403 hiding, session invalidation, refresh authorization failure and stable focus/live text. Historical panel no-N+1 tests are inspected coverage references, **not a fresh pass claim for their older list composition/selectors**. |
| **44.4 Common panel/detail durable outcomes; resolved is not checked; absent report metadata is not invented** | **PASS [source + existing controlled evidence]** | Both panel and detail call **the same `scanCheckSnapshot`**. Detail `ScanDetailPage.tsx:222–224,313–335` derives pending only from null outcomes and coverage from the same nonnull entries; selector accepts perCheck metadata only when check identity and outcome agree, prioritizes durable projection, deduplicates requested checks and separates resolved/checked. A durable checked/failed checkpoint with no perCheck is resolved with pending-publication wording, without invented version/reason/findings/zero count. Inspected positive/contradiction/legacy controls at `scanProgressPresentation.test.ts:78–147` and actual mounted-detail cases at `ScanProgressPanel.test.ts:488–524`;06's58 covers current selector/redesign behavior.09's current47 report-R2 passes corroborate preserved pagination/duplicate/C4 identity behavior, not a replacement for this selector/source inspection or fresh native report proof. |
| **44.5 Auth/session fail-closed must not change; late callbacks cannot revive old scope/terminal state** | **PASS [source + this review's existing run H]** | `LiveScanSession.tsx:17–70` hides private UI on failed/unverified `/me`, binds transport to generation/subject and keys the provider by scope. `scanSession.ts:18–29` cancels/removes live-scans cache on transition; `httpScanTransport.ts:42–70` checks identity before/after fetch and JSON and retains same-origin/no-store/redirect:error and401/403 errors. These three files have **no working-tree diff against current HEAD**. Detail `:102–106,129–221` keys scan/owner/session, persists access/retention guard in exact query metadata, checks supplied identity, prevents late active reopening terminal and gates visibility. The applied v15 stale exception is exact-allowlist whole-snapshot read-only retention, **not auth fallback**: auth/access/unknown-coded/identity errors invalidate retention, stale mutations/filter/paging/AI remain unavailable. H's18 terminal +9 list cases actually passed current owner/session/route/access/stale/late-publication boundaries. Inspected `scanDetailStaleSnapshot.test.ts:57–149` and older panel access/late-session cases as additional coverage references, not newly executed passes. |

**Additional relevant v15/v16 disposition:** current source matches v15's finite transient classifier, same-query retention/access latches, explicit stale warning, disabled stale mutation guards and no field mixing (`ScanDetailPage.tsx:47–75,129–221,336–380,469–495,582–600,654–680`). H directly exercised stale announcement suppression/recovery and access removal. v16 changes the public CVE/TEMP/DLA partition, not progress authority or auth guards; its own source/mock acceptance stays separately attributed. Neither amendment creates a fresh native/full-site acceptance condition for the original44 progress task. Historical native initial-run failures and partial observations in the comment feed remain their original scoped records; none is converted into current runtime PASS here.

### Why no duplicate test execution was needed

This follow-up ran **no new tests, builds, browser/server/native/provider operations or typechecks**. It independently checked current source/wiring, read the actual regression cases and reused precisely bounded existing evidence:

1. **My H:67/67 PASS** already executed on the unchanged candidate; the relevant subset is terminal18 + list9, not every67 case. It includes real mounted detail/list and scope/confirmation/focus checks with synthetic I/O.06's28 is those same18+9 plus countdown1: **overlap, not28 additional independent passes**.
2. **06:58/58 PASS** is the other lane's actual progressHonestyRedesign/scanProgressPresentation/terminal run, not this review's execution and not a proof that the whole older panel suite passes now. Read current pure predicates and tests independently; these methods directly answer the original metadata/server/durable-outcome criteria.
3. **09:2 PASS/36 unselected**: read actual `scanpages-final-results.json`, SHA256 **`a0695085df3a55d23ab7d680a2eaa8047eca7b8f96f41c9de2483abfaaa34e10`**. The two selected names exactly match the100-snapshot burst/focus/scroll/terminal case and cross-scan initial-silence case. Source still has all100 burst checks and only the intended localized stage expectations. The other36 are **NOT_RUN**, not passed.
4. Historical comment **`14c3cc8f-4bce-4246-b31a-5f201ae84494`** records119 source/mock tests and2 mock-browser cases after the old above-fold repair. It helps explain contract evolution and guarded scenarios; **it is not standalone proof of current runtime or a fresh119/119 result**. Current source/controlled evidence above supplies this verdict. Likewise,47 R2 passes and40 auth tests remain attributed to09/05, not counted as this review's new tests.
5. My previous **J** typechecked current UI roots/import closure with0 diagnostics, including the imported progress/detail/auth implementation. A full-suite rerun, fresh native scan, successful AI call, complete visual zoom evidence or manual-SR task is neither needed to resolve these finite original44 AC nor newly imposed here.

### Source-bound checkpoint and exact closure/spec recommendation

Read-only hash verification still finds **122/122** browser-manifest source files matching §7's final candidate, and **34/34 prior report path rows** matching their recorded hashes; HEAD remains `86117da80578fb96e086f88bcdfcfd5cbbde0510`. Newly explicit TASK44 source bindings:

| Repository-relative path | SHA256 |
|---|---|
| `src/features/scans/ScanProgressPanel.tsx` | `9349f3fb1b30dc28ffa6382026e7f5f17486790cf16fd4b70ba1a13130c51cc1` |
| `src/features/scans/scanProgressPresentation.ts` | `d148e88836c0e9960aa818076e3726aa4b39063218adf50125bd9612a4782698` |
| `src/features/scans/scanProgressEstimate.ts` | `356cd56295853ee60ce2ea0e2112f52ca6d10c89b96c61572085724ae860dbf8` |
| `src/pages/scans/ScanDetailPage.tsx` | `a962aab969ef6af9313dde23c8baea3e05cbd85cd355200ad25463b3f43bdf67` |
| `src/pages/scans/useScanListPages.ts` | `e1f9073a2660ca0a8499c8f609b28395dff1e99f4a3f63240ade64522009ebc4` |
| `src/features/scans/LiveScanSession.tsx` | `d4d2235dc579308c00646ed9716e1777f99781152702626316881fc647f85f6f` |
| `src/shared/api/auth/scanSession.ts` | `b5d677323de238daf95ff09135635d2a3fba65d7264028e16bf987c7b81ea005` |
| `src/shared/api/scans/httpScanTransport.ts` | `e11552d86796fdbeea73fc4880bcec371dc7d1691acfb24ef6ad7fab168c7066` |

Read regression-file hashes: redesign `c6173ae9…d1c72c3`; presentation `6dbb80a7…55d3ca3`; older panel `2959bd4d…4e6f15`; ScanPages **`7d14e41dc404dd2e9282f6a9bce4e8c0d3bdd4538e27b641ee9b73db24af2468`**; stale-snapshot `671f474e…72e19e`. Hashing/reading a test is not recorded as executing it. Current list/status-announcement hashes remain those in §7;06's final manifest agrees on those production/test paths. Its older Create hash predates the separately reviewed label386 fix and is not incorrectly asserted equal to the later source.

Formal task-specific coverage verified directly from `list_doc_deltas(source=TASK44)`, all **state=applied**:
- DOC2v11: **`61134e40-5f0c-447d-82e9-fc384b15d116`**, historical observation contract;
- DOC2v12: **`11f27bbb-ec14-4399-887e-a430b3de2391`**, explicit stateless/current-evidence successor;
- DOC2v15: **`de12426c-6a9b-48e6-a70b-f439296d5dfc`**, narrow verified stale-snapshot retention;
- DOC2v16: **`40510e56-213f-4876-b8e4-079341429382`**, public CVE/TEMP/DLA partition, retaining progress/stale/auth rules.

Their `review_status=pending` is separate from applied state and is not a blocker under the already verified approval=false policy. Discarded superseded/transcription proposals are not used as coverage. No new spec delta, giant document replacement or no-impact declaration is required merely for44 closure.

**FINAL INDEPENDENT TASK44 VERDICT: GO — parent may record `DIP-TASK-44 testing → done` for the original bounded progress/outcome AC as explicitly superseded by its applied contract. All five mapped criteria above PASS in their stated current-source/controlled methods; no unresolved in-scope blocker remains.** This is a clear task-level closure recommendation, not a request for another native/full-product gate. It does not claim runtime/deployment/whole-site acceptance, approve unrelated dirty source or close BUG2/any parent. **TASK43 GO remains; TASK46/54 HOLD remain unchanged.** Only this report was appended; no source/tests/tracker/spec/Git/runtime were mutated, and parent remains sole closer/deployer.

## 9. After deploy-done: newly authorized fixture migrations and exact TASK54/TASK46 disposition

2026-11-11. Parent has now explicitly reported completed app deployment: targets **web/api**, completedAt **2026-11-10T23:33:45.259Z**, `new-healthy`, lock released, interrupted services api/web/worker, `migration=false`, `historyMigration=none`, `historyVersion=5`. These are **attributed operator metadata**, not this reviewer's runtime observations or independently inspected store-preservation receipts. An interrupted/resumed worker is not a claim that a new worker image was deployed.

This appendix supersedes the earlier **NOT_RUN fixture-migration gap** and re-evaluates the original task boundary; it does not rewrite the earlier executions, capacity failure or missing operational receipts. The user explicitly authorized at most3 bounded commands on **temporary synthetic fixture stores only**. Exactly2 terminal invocations were used for these checks; no third migration-test invocation, full suite or live migration was needed. Later read-only hashing/report inspection is not another migration execution.

### Actual temporary-store executions and retained setup failure

Before running, read `auth.a3.test.ts:21–58`, `durable-summary.test.ts:20–35,171–227`, the fixture imports and constructor guards. No imported module eagerly opens a production store. A3 sets its mkdtemp `AUTH_DB_PATH` before constructing AuthStore; history receives an explicit temporary path. Both use literal synthetic identities, passwords, tokens, report and policy.

Each child was launched from an `env -i` parent with a literal allowlisted synthetic configuration **before application imports**: temporary HOME/TMPDIR/auth/ledger guards, local-account allow-all=false, and LLM/history/quota disabled. Node **23.11.0**, serial `--test`, exact anchored test-name filter, TAP output,25000ms child bound. No environment-file load, private configuration, listener, Docker, network/provider/mail, operational tool, real store, quota mutation, Git or Flownix write. Only owned fixture trees were removed afterward; ignored evidence remains at `test-results/reviewer8-temp-migrations-20261111/`.

| Controlled qualifier | Actual result | What was verified, not merely described |
|---|---|---|
| **TASK54.6 additive auth preservation** | **1/1 PASS**, exit0,852.742ms Node total | `A3 additive actual legacy SQLite migration twice preserves credentials, sessions and unrelated owner history`: real temporary legacy users/sessions/owner_history; exact credential/session/history rows before/after two initializations, old login/session still usable, trusted_sessions/browser_access stable on repeat, generation1 backfill and empty reset table. This tests the current additive code, not a production DB. |
| **TASK46.4 explicit history3→4 preservation** | **3/3 PASS**, exit0,571.927ms Node total | Explicit additive/atomic/idempotent3→4 leaves prior history_meta/history_head/history_completion_space and incarnation unchanged, including serialized turns/decisions/pending/epoch/revision; new summary table empty. Schema3 CAS/failure/decision operations still work without automatic summary DDL. Deliberate DDL collision rolls back version and old rows and preserves the blocker. No4→5 migrator was invoked. |

The first invocation passed A3 but failed all3 history cases **before DB initialization/migration**, at `history-store.ts:34`'s canonical-parent check: the cleared-env harness used macOS `/tmp` alias. The second changed only harness temp creation to `mkdtempSync(join(realpathSync(tmpdir()), ...))`, not source/tests/the guard. All3 passed. The initial failures remain retained, not erased or counted as successful migrations; they did not establish a product-migration defect.

All8 sampled source/test/fixture hashes before/after match; guard-auth/guard-ledger paths were never opened. Source, tests, capacity557056 and private/runtime data remained unchanged. Evidence independently rehashed after deploy-done:

| Evidence filename under that directory | SHA256 |
|---|---|
| `ce4a0aad-8cff-47e7-bed1-fdea876fa67b-receipt.json` | `edbebd782c459fd1e046d89fe097b083bdb46102c28935454791a4767058fda7` |
| `ce4a0aad-8cff-47e7-bed1-fdea876fa67b-auth-a3-additive-migration.tap` | `2b62a2db6f3ec23fa594b7bd26b58bfdd4a947794d9ced3b1f20fdf6445c2899` |
| `ce4a0aad-8cff-47e7-bed1-fdea876fa67b-history-v3-v4-preservation.tap` — initial setup failure | `77d69414deca63415725bcfed0762641d299cfd76a79253543fd5fdbebaeabd5` |
| `8e16e39b-8551-49c8-8ddc-e3bb310f378f-receipt.json` | `829e61d7db17ababfc0edd05f9b578199ac0c61efe19f0a11a6a6899b2052566` |
| `8e16e39b-8551-49c8-8ddc-e3bb310f378f-history-v3-v4-preservation.tap` — corrected harness PASS | `cac9b747bd9f81b0b627a657dddd56281f7a94ab13305ded5de5dc3222e4a619` |

### TASK54 — all six original AC, not a new public-release/migration task

Re-read the **complete exact TASK54 body/comment feed** and applied DOC3v6 delta `bb01a371-8d86-4157-9e8c-e58559258c86`. TASK54 is explicitly the backend A3 increment, not a duplicate UI/session/public-hosting task. Its sixth original criterion is: **“Сохранительная миграция при необходимости, owner/session fences и существующие аккаунты/история сохраняются; targeted negative/concurrency tests и независимое ревью до deployment.”** It does not say to perform a new production migration when the schema is already current. The applied delta explicitly distinguishes copy qualification and a separate preserving rollout gate; it is not itself live-migration or delivery proof.

| Original AC | Final independent verdict | Applicable evidence / limit |
|---|---|---|
| **54.1 Current session/current password/CSRF-Origin; safe finite errors** | **PASS [controlled + source]** | §3/§4 C/D actually exercise durable limiting and real controller/store guards; exact Origin/DTO/password/header checks remain in unchanged backend source. Historical Sol HTTP ingress tests are separately attributed, not relabeled as a new listener run. |
| **54.2 Atomic revoke/change/reset, including captured old snapshots** | **PASS [controlled]** | C's two-connection/reopen negatives, old/hash-in-flight login proofs, concurrent single-winner/rollback and unrelated-owner controls; D verifies successful response/session-cookie behavior. No new live account mutation. |
| **54.3 Random/hash-only/single-use/TTL/limited reset; concurrency and email nondisclosure** | **PASS [controlled + source]** | C/D random/digest/TTL/reissue/replay/one-winner/limit checks and identical known/unknown202 response; current generation-bound atomic store methods unchanged. Not a universal timing guarantee. |
| **54.4 No public/log secret or untrusted reset origin** | **PASS [controlled + source]** | C console/adapter cases and D exact safe replies plus hostile Host/forwarded-host controls; trusted URL composition inspected. No claim to have measured real mail/access-log infrastructure. |
| **54.5 Truthful disabled/unavailable recovery; delivery separately qualified** | **PASS [controlled + source]** | Plain AuthModule remains disabled; explicit unavailable status/error and no public token path verified. Enabling mail, public TLS/hosting, sender/support/DR are **separate external release work**, not new prerequisites for this original disabled contract. |
| **54.6 Additive preservation, existing owner/session/account/history, negative/concurrency tests and independent predeployment review** | **PASS [current fixture/source + applicable historical chronology]** | New1/1 actual legacy migration fills the formerly unexecuted code-preservation qualifier. C/D already independently execute session/owner/concurrency/rollback/reopen checks. Historical `[review]` `9a9862d1-07d4-47f1-9e5c-6d6b4e73c415` is dated **2026-11-02 11:50:37Z**, after the11:32 source freeze and before the23:12 rollout report; it explicitly records Sol's independent tests-only40/40 and exact four-file equality. Current independent source/controller/store findings also precede the parent's latest deploy-done handoff. This is applicable reviewed-code chronology, **not retroactively certified runtime preservation**. |

**Applicability is byte-exact, not assumed from an old READY comment.** Read-only rehash after deploy-done matches all4 backend SHA values in the original `687a54cb…` freeze and the Sol review. Ordered filename+NUL+bytes aggregate remains **`0c05c7e820a9842985de8b0437d1707ce50aeeb0bf9b722ef3174db9c6924e1d`**. The new migration test source hash is `cebe683fddb7e66bcddca48e1c6771db8d6575c8ead45d87668cc2365501ea32`. Auth initialization still adds state/reset tables inside the existing immediate transaction (`auth.store.ts:61–83`); it does not migrate scan/history/quota. The latest package's two production API changes concern ModuleAPI diagnostics and repository normalization, not this auth freeze.

**FINAL INDEPENDENT TASK54 ORIGINAL-AC VERDICT: GO.** Parent may record `DIP-TASK-54 testing → done` for the six bounded original backend criteria using the already-applied task-specific DOC3v6. This supersedes §§3/5/7/8's previous54 HOLD because its controlled additive-preservation qualifier and applicable review chronology are now verified; it does **not** certify a new live migration, actual deployed account/history survival, mail delivery or the whole DOC3/public-release contract. Do not impose one of those separate operational gates as a new original TASK54 implementation AC. Conversely, do not cite this GO as an observed runtime-preservation receipt. No new delta/no-impact declaration is needed merely for this closure, and PLAN7/TASK32 remain separate.

### TASK46 — code qualifier now PASS; exact operational evidence gap remains

| Original AC | Updated independent verdict | Exact disposition |
|---|---|---|
| **46.1 Current saved result after reopen/restart/RAM eviction** | **PASS [controlled lifecycle/source]** | §2 B/E actual DTO reopen and complete service/runtime reconstruction remain applicable. Current independent reproduction is not an observed deployment restart/power-loss certificate. |
| **46.2 Miss differs from fault; no automatic regeneration** | **PASS [controlled/source]** | Healthy absence versus corruption/unavailability and zero additional sends/quota opens remain verified by B/E. |
| **46.3 Foreign/revoked/stale denial; commit before success** | **PASS [controlled/source]** | Current publication callback and independent-connection visibility plus revoked/stale guards remain verified. No foreign live account was accessed. |
| **46.4 Preserving3→4, exact old-history/four-store/JWT relation** | **PASS for controlled additive code; UNVERIFIED for complete historical operational relation** | New3/3 fills the current-code migration qualifier. `public-llm-stand.mjs:1606–1645` separately requires exact3→4 schema additions, empty new table, unchanged typed old rows/rowids, core auth/ledger and quota. History-store SHA remains `65039f46df067aa13ac2d35d181c120195e64f0e37c291a5b6ae7f660d00d65e`. No source-bound sanitized historical B0→B1 relation receipt was supplied to this reviewer. |
| **46.5 Controlled Sol tests, independent Astra review, preserving public8081 rollout;8080 untouched** | **PASS test/review chronology subparts; UNVERIFIED complete operational AC** | Historical independent Astra comment `0c35557d-6fd2-4b02-83f3-f44564114428` at2026-10-31 14:49:47Z precedes the15:49 preservation-continuation report `0338410a-1033-4828-9958-c3a225979dcd`; the later genuine-legacy49/49/Astra handoff also exists. They establish scoped review history, not independently inspected old store/JWT/deploy receipts. Current final source/controlled integration has GO, but parent health metadata alone does not supply the missing preserving-rollout/8080 proof. |

The latest app rollout need not and must not rerun3→4 against schema5. No new TASK55/4→5/capacity/native/provider prerequisite is invented. Capacity557056 and the old262144 FAIL/policy disagreement are preserved exactly, not an original46 blocker or a newly green assertion.

Read the **actual current deploy preservation path**, without running/importing it or opening its private stores/state:
- `deploy-adapter-stores.mjs:16–44`: real constructors run twice on disposable **copies**; exact ledger/history/quota fingerprints checked, auth independently qualified. `:46–95`: ordered fenced/before-api/after-api sealed snapshots and logical fingerprints, expected schema checked.
- `deploy-adapter.mjs:209–225`: mandatory four-store transitions; with no migration, auth/ledger/history/quota all equal and history version unchanged. `:600–603`: source/adapter/entry/protected-file/JWT byte fences. `:843–860`: fenced baseline and saved copy qualification; `:983–989`: worker resume, before-api equality, API start, after-api equality and `preservation.json` before web start. `:997–1015`: comparisons rechecked before health/publication; `:1049–1065`: completion/lock release requires published phase after an app fence.
- Current read-only script hashes: `scripts/deploy-adapter.mjs` **`a440e33a0d7ae2bc060ee8cf6f55fab8fe299aa0b7440fdcfbeb796477aa81a6`**; `scripts/deploy-adapter-stores.mjs` **`d5d93ab6578a31fe1c1bb84570a60674f393629c5f556c96d99958b5cbab5d90`**. These prove what the current protocol requires, **not that an uninspected receipt executed those exact bytes**.

**TASK46 FINAL VERDICT AT THIS HANDOFF: HOLD only on the remaining operational receipt applicability, not on the now-passing fixture migration.** Smallest safe remaining evidence, not more tests/migrations: parent supplies a sanitized/source-bound receipt subset identifying the current app nonce, matching manifest, `qualification.json`, fenced/before-api/after-api logical comparison results, `preservation.json`, `published.json`/completed outcome, JWT/config preservation and protected8080 scope; plus the applicable historical3→4 exact-relation receipt (or its independently verifiable sanitized projection) for the explicit original46.4 operational claim. No raw env/key/DB content is requested. Raw historical READY comments, current health alone, or current5→5 equality must not be relabeled as a historical3→4 relation. DOC14v3/v4 task coverage already exists; this is not a spec-paperwork gap.

## 10. DIP-TASK-2 — independent original-four-AC adjudication

Explicit parent-requested extension. The complete original TASK2 body/comments were read, including the actual four fixture/provenance/redaction/honesty AC; current implementation and agent1's retained proof were then independently inspected. Read **`test-results/completion20261111-scanner/task2-original-ac-offline/ORIGINAL-AC-REVIEW.md`**, generated RESULTS/summary (including their earlier NO_GO), raw worker/persistence/UI logs, all six child receipts, the actual composed inline program/witness, environment runner and network-denial guard. No duplicate test run or native/Linux operation was necessary.

### Evidence integrity and contrary results, without relabeling

Read-only hashing verifies **602/602 source/test/config/audit paths** from **each** of the six receipts still match current bytes; before/after maps are identical, sourceChanges empty and all recorded stdout/stderr hashes match. That is six observations of the same602-file checkpoint, **not3612 distinct source files**. All **42** prior08 production hash rows also match. Four retained Oct7/18/20 native artifact hashes match the packet's manifest; their historical source/version/target limits remain unchanged.

Attributed executions, independently inspected here:
- Worker/process/outcome files: **72/72 PASS**,0skip/fail,7805.214ms; includes actual bounded Node subprocess cap/timeout/kill behavior, with scanner-positive data supplied as fixtures, not a newly executed Trivy binary.
- Persistence/redaction/advisory: **28/28 PASS**,0skip/fail,4470.054ms.
- Corrected composed current-functions proof: **PASS**. Actual normalizers → combined LedgerStore → SQLite close/reopen → owner-scoped current ReportReader → actual OpenRouterProvider payload assembly → injected in-process transport. One intercepted payload; zero external provider requests. Intentional local503 terminates after payload inspection and is **not successful AI generation**.
- UI command: **83 PASS /27 FAIL /110**, exit1. The complete current `scanTransport` **33/33** and `reportViewContract` **39/39** groups pass; `ScanPages` has11pass/27fail. They are not all called obsolete/fixed or ignored as an all-green page suite.
- Initial composed attempt failed a temporary-harness assertion expecting null instead of intentionally absent failed count; corrected assertion checks absent key/not zero. Initial UI launch failed a localhost DNS metadata lookup blocked before I/O; only ignored harness config changed to numeric loopback, HMR/API disabled. Guard was not relaxed. Both failures/logs/receipts remain retained.

Read the actual27 failure headers/messages, not only agent1's recommendation. They include old list progressbar/group selectors, replaced demo/header/disclosure/checkbox/status copy and duplicate generic SECRET_DETECTED matches. In particular, the two tests named for partial-zero/filter honesty stop at an obsolete demo label or ambiguous existing finding text, **not an observed false safe/zero assertion**. This does not make their unreached assertions PASS; it means they do not establish a scanner original-AC failure. Full rendered-page regression remains separately unresolved. Current direct decoder/reader tests and inspected explicit safety-warning/count source answer these original finite scanner criteria without needing that whole page suite to exit0.

### All four original criteria

| Original AC | Independent final verdict | Concrete applicable proof and limit |
|---|---|---|
| **2.1 Success/stale-or-unavailable DB/EOL/duplicates → honest partial/failed/unsupported and reason** | **PASS [current fixture/process/source]** |72 current worker cases include independent partial results, DB_UNAVAILABLE failures, unusable legacy stale rejection, v2 overdue-but-usable warnings, OS_EOL unsupported, malformed/uninspected output not checked-zero and deterministic duplicate identity. Separate scanner/check/DB receipts remain tested. Independently read `archive-process.ts:8–49` (fixed argv/minimal env/shell:false/caps/deadline), `worker-runtime.ts:42–65` (resource envelope and pinned0.69.3 startup gate), and parser validation. No new current Linux/cgroup/native-input certification is asserted or required by this fixture AC. |
| **2.2 Two sources for the same CVE retain both provenance** | **PASS [actual current parse→durable reopen→projection]** | Composed CVE-2023-42366 NVD5.5/RedHat7.1 observations at identical package/version/location merge to exactly one finding; both assessments/vectors/source facts and stable provenance survive exact SQLite reopen; reverse input is equal. Distinct locations/versions and owner isolation have separate passing controls. `vuln-findings.ts:109–160` keys identity/location and merges source assessments rather than collapsing them to one authority. Historical native two-source artifact is corroboration only. |
| **2.3 Secret values absent; redaction before logs/UI/LLM** | **PASS [exercised current boundaries]** | Positive synthetic Match/Code/Env/target/title/description/URL/rule canaries are absent from emitted normalized findings, all temp SQL tables and DB/WAL/SHM bytes, current browser decoder facts and fully assembled provider payload. `secret-findings.ts:11–79` retains only bounded hashed rule/numeric location/opaque evidence refs; ReportReader reprojects the finite fields. Existing28 persistence and my §7 I five cross-sink tests corroborate boundary minimization. Composed captured application-log count is **0**, so that alone is not a positive logger-coverage claim; exercised final output logs are canary-free. Current decoder rejects credential-bearing/raw/unknown nested fields. No universal all-crash/all-provider/all-export guarantee or real-provider call is claimed. |
| **2.4 Checked is not interpreted as safe** | **PASS [current reader/decoder/source]** | Actual ReportReader distinguishes checked-positive, checked-zero, missing/unrequested and failed count absence; `checkedIsNotSafe:true` reaches the intercepted payload. Current33+39 decoder groups pass unknown/nonchecked/unsupported, cancelled-absent versus checked-zero and global-filter-empty versus whole-zero controls. Independently read `ScanReportOverview.tsx:62–94,125–160`: only published checked counts become numbers; active/missing counts stay unknown; explicit “Неизвестно — не значит ноль; отсутствие находок не гарантирует безопасность” and unchecked-area warning. Mounted-page suite remains83/27, not a new browser certificate. |

The original packet's generated `summary.json`/RESULTS mechanically returned NO_GO when the broader UI command exited1. Agent1's later adjudication explicitly supersedes only that overbroad acceptance recommendation. This independent review agrees **for the original four AC** after checking the failing-message scope and applicable current proof; it does not alter the old NO_GO bytes, raw results or any test. No fresh Linux/native/full-product prerequisite is introduced, and no positive npm/Secrets evidence is falsely called absent.

Bindings under `test-results/completion20261111-scanner/task2-original-ac-offline/`:
- `ORIGINAL-AC-REVIEW.md`: **`d752d6927556707d5cee24e7aacfe039b26136e44db7e10ede83fe2a196025e4`**;
- actual `03-composed-program.mjs`: **`f1a62b7bb641596a8f78474cc6080eaf250b8e04a24d13c537782f270455bacd`**;
- `03-composed-witness.json`: **`65c235da00216aee852dcd9c2556f8a3b05e06d3b4f878248912733852d274d4`**;
- `05-ui.receipt.json`: **`7ead32857847bd428fc1e71cdeb47e384d07448959a577e4b790f5564cec7ccf`**;
- captured payload, excluding final LF: **`dfb5f7c2a612e4d31e1e34ec8cbf50a3104b73fcf78bbc60402b12605dd5fabb`**.

**FINAL INDEPENDENT TASK2 VERDICT: GO for all four original AC.** Parent may record normal reviewed lifecycle `in_progress → testing → done` for this bounded task, using already-applied task-specific DOC1v9 `a3cdba11-60a4-4ca2-9279-67c9b298572a`, DOC6v4 `44d602c1-2fb2-4c7a-b25d-da064ccb45ec` and DOC12v3 `019d69ee-96f6-4b23-89d8-249d72dbe5f1`/earlier task receipts. No stale giant delta, blanket no-impact or new native run is needed merely for closure. This is not TASK4/36, full UI, current native-worker release, Linux/Node24, provider or parent acceptance. TASK4's complete original body has been read; its separate agent-owned canary-render harness follow-up has **no new final verdict in this appendix** and is not patched/duplicated here.

## 11. Updated narrow handoff — no tracker or runtime action

- **TASK43: GO retained** from §7; **TASK44: GO retained** from §8; relevant earlier42 hash rows still match, including current progress/auth/layout integration bindings. No new blocker was found in the final status-propagation/repository-label/skip-focus increment already tested there.
- **TASK2: GO** for the original four scanner AC, with all raw83/27 UI and setup failures preserved as above.
- **TASK54: GO** for the original six backend A3 AC, controlled additive preservation and exact unchanged reviewed source; **not an observed live rollout-preservation certificate**.
- **TASK46: HOLD only for the specified source-bound historical/current operational receipt applicability**. Its current3→4 code-preservation qualifier is now PASS. No additional code change, real migration, new paid call, full suite, mail setup or TASK55 gate is proposed.
- Current deployment completion remains parent-attributed pending sanitized receipt inspection. Static protocol requirements and healthy status are not converted into first-hand operational measurements. Parent alone deploys/closes; no parents or unrelated dirty source are approved.

This follow-up authored **only this08 appendix** plus the explicitly authorized earlier ignored migration evidence. No source/test/config/Git/Flownix/spec/status/runtime/store/operational mutations. Remaining feasible next work is inspection of the small safe receipt subset, not rerunning or manufacturing a migration.

## 12. DIP-TASK-48 — final independent disposition of all five original AC

Parent-requested extension after deploy-done, no source/refactor authorization. Read **the complete TASK48 body and comment feed**, latest03's five-AC/API67/UI57 handoff, exact applied **DOC17v2** and its source-node identity, and relevant current policy/preparation/usage/ledger/runtime/consent code and regression cases. TASK48 remains **in_progress**, component **DIP-COMP-3**; the dependency read lists49/51 as blocked by48 and no incoming blocker. Status is context, not evidence of completion. No tracker, source/test/config, Git, runtime, credential or operational action was taken.

### Contract and applicability — do not add invoice/native/ModuleAPI prerequisites

The original task is the **minimal provider-bound direct-OpenAI policy/accounting contract**, integrated with the existing shared reserve/dispatch/settlement ledger, not a new billing subsystem. Its original five AC are mapped below without importing all TASK49–52 or the whole DOC17 qualification matrix.

The complete comment history and **applied** DOC17v2 explicitly supersede earlier budget-pending language with the owner's exact `gpt-5.4-mini-2026-03-17` and **explicit uncapped/null** decision. Thus an absent required policy is still fail-closed, but an intentionally null monetary limit is not a missing budget or free spending. Finite technical/admission/observation/storage bounds and actual numeric estimates/held liabilities remain mandatory. No new numeric budget is selected by this review.

Direct OpenAI's declared accounting approval is **`text-tokens-only-no-additional-fees`**, cost basis **`server-estimated-configured-rates-not-invoice`**. This is an explicit server policy, not proof of a human grant or actual invoice terms. Requests are fixed text-only Chat Completions, no tools/audio/prediction channels, `reasoning_effort:none`, one nonstreaming completion, `service_tier:default`; cached input is conservatively charged at full configured rate and reasoning counts are within completion. Unexpected billable-detail categories do not settle as ordinary text. This supports the **declared bounded billing contract**, not an externally guaranteed invoice cap.

ModuleAPI is separately branded, with **`estimate-only-effective-tariff-not-verified`** and its own estimate source, alias/privacy/tariff disclosure and later shared lifetime cap. Its external effective tariff, extra fees and invoice equivalence remain **UNVERIFIED**. They are **not a direct-OpenAI original TASK48 P0 failure**, not an excuse to call ModuleAPI direct OpenAI, and not a newly imposed external verification gate for this original offline task. No successful paid call, live key/rotation, provider429 repair, native rollout or invoice reconciliation is needed merely for this acceptance.

### Five original criteria — independent final findings

| Original TASK48 AC | Final verdict | Current implementation and applicable proof |
|---|---|---|
| **48.1 Exact provider/model/operation/pricing-policy in immutable request/consent/cache/receipt; client cannot choose arbitrary endpoint/rates/owner** | **PASS [source + attributed API67 + independent consent checks]** | `openai-policy.ts:32–71` rejects incomplete/extra/client-shaped settings, fixes the selected exact model/endpoint and hashes settings, both prompts and full response schemas into a frozen branded policy. `openai-prepared-request.ts:122–150` snapshots sanitized inputs, freezes exact operation/body/hash/reserve and rejects copied/cross-policy prepared objects. `openai-accounting.ts:75–103` binds authorized owner/scan/report/request and exact provider/model/operation/rates/provider-accounting-quota revisions; structural clones have no capability. Runtime/summary policy versions segregate durable cache, consent and receipts; current service checks trusted session/owner/report before reserve/key/send. Inspected API policy/prepared/paid-accounting and runtime cache/foreign-brand negatives; all12 API67 test-file hashes match the retained checkpoint. Independent UI57 and direct-OpenAI grant cases verify exact disclosure/provenance and immutable nested snapshots. Factory branding is not misrepresented as authorization by itself. |
| **48.2 Direct OpenAI default-off; missing new server secret/model/explicit paid configuration/rates/fees/data policy/finite bounds → safe zero-dispatch; do not choose model/budget for owner** | **PASS [source + attributed API67]**, applying the recorded uncapped amendment | `openai-environment.ts:24–58`, `openai-policy.ts:38–52` and accounting approval require complete explicit values and compatible modes; null is legal only for explicit uncapped. Missing/zero/malformed rates or technical limits and inconsistent modes fail closed. `LlmRuntime.resolve` selects OpenRouter only as its declared default, returns unavailable for invalid/selected-incomplete paid policy rather than fallback. `provider-runtime.ts:291–329` keeps credential/provider construction lazy after authority and shared admission; `:125–130` rejects absent accounting revision or incompatible quota/billing approval. Independent environment tests in API67 exercise every missing setting and synthetic credential negatives, without reading real credentials. Original default-off implementation does not mean the historically authorized deployment must still be unactivated today. Owner selection and policy approval are explicit historical decisions, not defaults inferred from a key. |
| **48.3 Full bounded input/output and all permitted billable categories covered by conservative reserve; cached/reasoning/fees accounted or mode excluded; estimate is not invoice cap** | **PASS [source + attributed API67] for the declared contract** | Same immutable assembled payload is measured and sent: complete serialized prompt/schema/context body plus1024-byte framing allowance, full bounded output reserve (`openai-prepared-request.ts:133–142`; provider sends `request.body` unchanged). `openai-usage.ts:23–40` computes one BigInt total with upward rounding. Accounting approval explicitly excludes additional-fee categories; request fields cannot enable tools/audio/prediction, and usage-detail validator rejects unsupported categories while retaining known cost/liability. Cached input gets no discount; reasoning remains completion. Current tests assert full body sizing, exact one-total rounding, category/details rejection, bounded ceilings and estimate provenance. No claim is made that this local conservative text reserve proves every external billing behavior, discount or invoice amount. |
| **48.4 Separate provider token counts, computed estimate and unknown; absent cost is not0/free OpenRouter receipt; exact arithmetic/replay/original windows/carry/overage preserved** | **PASS [source + attributed API67 + independent wire checks]** | `openai-usage.ts:49–76` emits branded configured-rate observations, never a cost0 fallback for missing/inconsistent usage or zero prompt; valid combined total can exceed the per-dimension ceiling without losing known overage. `quota-ledger.ts:339–365` checks the original stored/context binding, idempotent exact receipt hash and original reservation ceiling; known overage becomes durable fault with `max(reserve,known)` liability, not settlement/refund. Paid-accounting/uncapped regressions explicitly cover reopen, forged zero/foreign owner/structural clone, unknown expiry, midnight carry, original-window settlement, conflicting replay and the600000+600000 overage. Independent UI57 rejects invoice/foreign-provider receipt semantics. Original unknown rows are not zeroed by this review or closure recommendation. |
| **48.5 Provider switch does not reset budgets/unknown; retain free-only OpenRouter; provider/model/policy change requires fresh applicable consent** | **PASS [source + attributed API67 + independent UI57/OpenAI7 + prior independent G]** | Paid/free methods share user+scan accounting but legacy writers cannot dispatch/release/settle paid rows (`quota-ledger.ts:476–477` and paid-accounting tests). Uncapped tests143–171 retain unknown through restart/switch/capped free operations and settle only using the original context; ModuleAPI lifetime/runtime tests preserve historical OpenAI settled/held/UNKNOWN rows without relabeling/reset. `reportPreferences.ts:9–43,77–112` deep-copies/freezes exact separate grants; `reportAutomation.ts:30–70` compares exact policy/disclosure and never converts paid/free/other-provider permission. Fresh direct-OpenAI7 actually mount the UI: old free opt-in yields zero paid POST until explicit disclosed action; changed policy/rate/mode and forged nested mutation yield zero POST, including focus/online events. ModuleAPI57 adds no grant migration, owner/session/revocation and provider/receipt isolation. My §7 G already independently passed current OpenRouter provider regression; its source hash remains identical. No claim that successful runtime OpenRouter was freshly probed. |

**All five original AC PASS in their stated methods.** The later saved-matching-grant summary-on-mount/passive-recovery conflict remains a separate TASK42/51 product decision; this verdict does not resolve it or claim mount itself creates consent. The original TASK48 requirement is that changed/foreign/stale conditions cannot reuse permission; the explicit current tests above verify that boundary. It would be scope expansion to hold the complete accounting task on unrelated optional advisory translation, a fresh successful native call or invoice proof.

### Evidence classes, fresh bounded execution and byte binding

**Attributed, not executed anew here:**03 API67 reports **67PASS/0FAIL/0skip/cancel/todo**,7334.130ms, exactly twelve files: `openai-{policy-prepared,environment-independent,usage,paid-accounting,uncapped-accounting}`; `moduleapi-core-{policy,environment,usage,accounting,lifetime}`; `moduleapi-backend-{runtime,service}` under `server/api/src/llm/tests/`. Its selected service tests use injected transport and disposable stores, not live8081 despite a synthetic Origin string. Independently read key cases and current implementation; separately rehashed **12/12 test files against the retained current-source checkpoint, no mismatch**.03's29-file API and9-file consent manifest aggregates remain **author-attributed**; their exact manifest arrays were not independently inspected here and are not mislabeled a deployment/source-global proof. No API67/full-suite rerun was needed.

**K — executed independently by reviewer8, one bounded terminal invocation:** two serial programmatic Vitest contexts, Node23.11.0/Vitest3.2.4, each `config:false`, `envDir:false`, `cache:false`, `watch:false`, jsdom, one worker/no file parallelism, explicit `vite-tsconfig-paths` root config and numeric loopback/HMR/API disabled. Parent process starts under `env -i`; child HOME/TMPDIR are owned temporary directories, and an inspected preload denies network/DNS/listen/fetch before application imports. No project env/private configuration, actual runtime/store, provider/paid request or persistent evidence file was used/created. Temporary cache/scratch removed in the harness finally path.

| Independent selection | Actual result | Boundary |
|---|---|---|
| `tests-vite/ui/scans/moduleapiContract.test.ts`, whole exact file | **57/57 PASS**,0unhandled,887ms total | Current strict provider/disclosure/usage/receipt/grant contract functions and synthetic localStorage/session. Confirms03's57 rather than adding57 different cases. No live tariff/compliance claim. |
| `tests-vite/ui/scans/openAiBrowser.test.tsx`, filter `nested paid grant mutation\|old free opt-in never sends paid\|a saved paid grant is invalidated` | **7/7 PASS**, **31 unselected**,0unhandled,1.05s total | Two mutation-origin cases, two capped/uncapped old-free→explicit-new-grant cases, three policy/price/mode rotation zero-POST cases. Actual mounted summary UI, injected I/O; not all38 browser cases or native behavior. |

All **601 compared source/test/config paths** were unchanged before/after K. No test edits/skips were added;31 unselected are reported, not called passed. No new typecheck, build, full suite, source refactor or migration. The independent current binding includes:

| Repository-relative path | SHA256 |
|---|---|
| `server/api/src/llm/openai-policy.ts` | `ca8a5608b8eb034f0c3daf4f2bc9005eae173b53f5dc84d5e62d182f4af9058c` |
| `server/api/src/llm/openai-environment.ts` | `999a3c483722ca91b7187945965e73ab787d0122b061cba87ce42f0eb0bb0eef` |
| `server/api/src/llm/openai-prepared-request.ts` | `a079ec30e38cb5c3878c1b20d37ec00391aadd39c4ae135686f4f41706d0e235` |
| `server/api/src/llm/openai-accounting.ts` | `1bc34149789fdecb87ceac755869c1130dfb1362ce209f262585cf9fcbd4f396` |
| `server/api/src/llm/openai-usage.ts` | `e0e1feeca8a540103592ea204ab69e1cf47a5b50839b94748dc40baeb0caff0a` |
| `server/api/src/llm/provider-runtime.ts` | `f8f957587d86bd7bc28539aad9768b855b0468b81150fb7e5fce04a8a31672b2` |
| `server/api/src/llm/quota-ledger.ts` | `42258dfdbee0b6e16e557830b237ed006a558759c724d55e187a4c20bdd40b9b` |
| `server/api/src/llm/quota-policy.ts` | `a9c0a50b7e90d38c2bcda65500b26fd97f37139f01a0ee7e2177be97cb5c4c28` |
| `src/shared/api/preferences/reportPreferences.ts` | `1552c0c7beb6978a0e5d9b2e1cd0734a6651f5556dd5d31eaf5833dfe6971a30` |
| `src/shared/api/scans/reportAutomation.ts` | `0fb65f90fbddb83da5b25aa9790459efd07aa221745f82dcccf62e3f2dddc431` |
| `tests-vite/ui/scans/moduleapiContract.test.ts` | `67a1c9b4c326e30e94322990b904ad23cea4702144146538946f76d1e9e0b809` |
| `tests-vite/ui/scans/openAiBrowser.test.tsx` | `8d91cf1a1fd9408cb858c7e76300e77dc20ba3806810289e43fe996b168fb476` |

Protected `llmSummaryClient.ts` still matches **`5658e72e610352adc563f3c5c34c1add4df62289e4d1a6cc6ba2707e31770c4c`**; history capacity still **`34d4077fd36681cce9412aa7ad59a44d3adc6ba8edf195aab0fb47771a36be4f`**. No unrelated capacity/passivity policy is selected or repaired here.

### Exact closure/spec disposition — clear GO, no automatic downstream closure

Direct `get_doc_delta` confirms the canonical full receipt ID is **`9c7fa16b-d107-4f5f-a868-2c2df04cc5a8`**, source **DIP-TASK-48** (`b2783547-3002-4044-804b-da3224d50a44`), **DOC17 base1→v2**, **state=applied**, applied2026-11-02 01:23:17.922538Z. Use this exact UUID rather than any earlier shortened/transcribed identifier. The historical body says do-not-apply-before-GO, but the full feed records the subsequent coordinator GO/application; `review_status=pending` is separate from applied state and does not block under approval=false. The seven broad doc requirement identities do not silently turn every downstream native/adapter/UI deliverable into a new original48 close gate.

**FINAL INDEPENDENT TASK48 VERDICT: GO — all five original policy/accounting criteria PASS in the bounded declared contract. Parent may record `DIP-TASK-48 in_progress → testing → done`, using the already-applied task-specific DOC17v2 receipt.** No further test, real invoice/provider call, new native/Linux/deploy/migration, giant spec replacement or no-impact declaration is required merely for this task closure. This is a positive original-AC acceptance, not only an implementation-ready/testing recommendation.

Parent remains sole tracker/spec/deployer. Actual48 closure unblocks49/51 but does **not** accept or close them; TASK52 retains its own prerequisites and independent matrix. Later ModuleAPI/privacy/tariff/lifetime specification reconciliation, current summary passivity decision, real invoice truth and whole-AI/native/release acceptance remain distinct. **TASK43/44 prior GO and TASK2/54 GO are unchanged; TASK46's source-bound operational receipt HOLD remains unchanged.** Only08 was appended; source/refactor work remains frozen until separate parent GO.
