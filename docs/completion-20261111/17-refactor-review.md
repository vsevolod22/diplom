# 17 — Independent reviewer 8: refactors56/57/58 and current-byte AI acceptance

2026-11-11 · repository `diplom` · project `520a0059-d0f2-4f86-8d93-fc15035a5715` · reviewer GPT-6.1-Sol.

> **Последний independent final verdict — §12:** frozen28 question-link и29 quiet-counts fixes **GO по concrete source/controlled DOM**; собственные targeted **103/103**, scoped TS0/lint clean. **DIP-TASK-57 теперь фактически done /100%** после exact original-AC review и собственной mechanical no-spec-impact declaration. **FEAT8 не изменялась этим этапом**, до/после оставалась `in_progress`, установленной родителем. Нет whole-project/full-root/audible-SR/live/deploy PASS; прежние HOLD/read-only snapshots ниже исторические.

> **Последняя разрешённая tracker acceptance — §11:** **DIP-TASK-56/58/49/51 фактически done /100%**, с отдельными per-AC review, own-task no-spec-impact и done comments; audit IDs записаны ниже. **57 остаётся testing, FEAT8 backlog**, без mutations/cascade. Прежние6 TS diagnostics из §10 устранены двумя type-only generic corrections (report09: targeted13PASS/scoped0diagnostics); latest owner HOLD57 теперь относится к дополнительно найденному stale chat test debt, не к этим исправленным6 ошибкам. Этот этап явно разрешает только четыре leaf closures и не меняет DOC contracts/source/tests/runtime; прежние read-only утверждения относятся к предыдущим этапам.

> **Актуальный follow-up: §10.** Прежние13 runtime test failures устранены и независимо перепроверены:21/21 PASS. Однако новые тестовые bytes дают6 scoped TypeScript diagnostics: **56 GO /57 HOLD только по TS /58 GO**. **49/51: original-AC technical GO; существующий DOC17v2 покрывает direct OpenAI контракт, отдельная правдивая no-spec-impact disposition допустима для текущей verification-only доводки.** §§1–9 сохранены как исходный checkpoint, не как latest all-green; его157PASS/13FAIL не переписываются задним числом.

## 1. Verdict and authority

**GO for behavioral preservation of the bounded refactor package DIP-TASK-56/57/58 on the source hashes below. No new actionable P1/P2 finding was identified.** This is **not** an all-green-suite claim or unconditional all-original-AC closure of57: its existing six-file chat group still reports **30 PASS / 13 FAIL**, exactly matching the pre-refactor baseline. That literal acceptance-criterion shortfall must be explicitly disposed of, not silently counted as passed.

**DIP-TASK-49: all five original technical AC PASS in the bounded source/offline evidence.** Its sole dependency48 was independently read as `done`. Parent may accept the technical GO and advance49, but must supply a legitimate **task-specific strict-spec disposition** before `done`; the task-sourced delta query was empty.48's applied delta is not49's closing receipt.

This review also clears the specific **current-chat/fresh-consent byte-binding gap** recorded at the end of report03. It does not independently close all of51,52, a plan, or the whole project.

Read exact task bodies/comments and applicable references for56/57/58/49, plans11/12, report13, reports14/15/16, latest03 and prior independent08. Read the actual extracted production code, preserved dirty baselines, characterization code, incremental patches, staged results and DOM/trace evidence. Used the previously read Flownix basics/review-work rules and the review/React skills; user restrictions override their tracker/Git write workflows. Policy verified for this review: **full / strict / approval=false / spec_first=false / parallel / direct**, consistent with `.flownix`.

**Authority:** independent review only. No source/test/config edits, Git operations, Flownix mutations, runtime/store/private-env/credential access, Docker, listeners, external network, provider/mail/paid calls, operational migrations, or deployment. Parent alone owns acceptance/spec/status/deployment. The only persistent file authored by this refactor-review assignment is **this new report**;08 and author evidence remain untouched.

Evidence labels:
- **PASS [run]** — this reviewer executed the stated bounded check on the bound bytes.
- **PASS [source/equivalence]** — the identified source or before/after relation was inspected; not deployed-runtime proof.
- **PASS [retained]** — attributed earlier execution, with independently checked source/test applicability; not another execution here.
- **FAIL** — contrary result, including an unsatisfied literal test criterion even when not a new product regression.
- **UNVERIFIED** — outside or unsupported by the evidence here, not automatically a product defect or an invented acceptance gate.

## 2. Baseline provenance and attribution

Comparison is against the **preserved current dirty pre-refactor bytes**, not Git HEAD and not the whole earlier UX diff:

| Lane | Preserved baseline | SHA256 |
|---|---|---|
|56 create | `test-results/refactor56/baseline/src/pages/scans/ScanCreatePage.tsx`,769 lines /60024 bytes | `c757b582b1bb110d3477cc58215cc0903c76d08bb903ee9204256a98eeb32a53` |
|57 chat | `test-results/refactor57/ScanChatPanel.before.tsx`,1067 lines /56882 bytes | `367ff3836d93d7c5b18f86a27390de5c70322efa9732033d3d505b80914fb578` |
|58 discovery | saved production `.before` in `test-results/refactor58/` | `3c744a50b80cc2dffe5749b8e2c259d1445054685c6044c67532f1ad9fab31cc` |

Create's221-file baseline inventory has exactly three changed existing files in the inspected comparison: create page, chat panel, and **other-agent-owned `tests-vite/ui/scans/ScanPages.test.tsx` maintenance**. The last is not attributed to these refactors. Newly extracted files and characterization tests are accounted for separately. All16 inventoried CSS files are unchanged. Protected widget/editor/landing/shared-API/preferences/dependency bytes remain unchanged relative to that inventory.

No production LOC or performance reduction is claimed: create's complete production split is769→940 lines; chat's is1067→1143. Smaller entry points alone are not acceptance evidence.

## 3. TASK56 — original AC, independent disposition

| Original criterion group | Disposition | Evidence |
|---|---|---|
|56.1 Preserve DOM/text/classes/ARIA, request count/order, fresh eligibility/consent/pending original-key recovery and owner/abort fences | **PASS [run/source/equivalence]** | Current create group60/60; all15 complete DOM/property/focus **and ordered trace** recordings byte-identical before/final.54 hook calls, including9 effect/layout calls, retain exact bodies/dependencies/order. Original controller functions and schemas preserved; no new authority or effect boundary. |
|56.2 Characterization plus existing discovery/recovery/countdown tests before/after; scoped TS/lint | **PASS [run/retained]** | Author's before/stage1/final60/60 receipts inspected; independent current60/60 without snapshot updates. New parity4, repository/tags19, pending remount6, session/recovery19, countdown1, label boundary11. Current affected TS/lint also pass (§6). |
|56.3 No CSS/landing/shared-API/dependency/autosend changes; independent review | **PASS [source/equivalence]** | Inventoried protected bytes/CSS unchanged; no request-generating effect added. Typed wrapperless view and original keyed lifetime inspected. This report supplies independent review, not a deployment claim. |
|56.4 Preserve dirty baseline and label386 fix | **PASS [run/source/equivalence]** | Saved dirty baseline used rather than HEAD. Four schema initializers remain exact, including386 boundary;11 label tests pass. Unrelated ScanPages maintenance explicitly excluded from attribution. |

### Why the extraction preserves behavior

- `src/pages/scans/ScanCreatePage.tsx` is9 lines, keeps the original CSS import order and calls `useScanCreate` under the original `LiveScanSession` keyed provider. A custom-hook call is not a new component/key/reset boundary.
- `scanCreateSchema.ts` contains the four original schemas and pure repository/selection projections. Four extracted selection expressions compare equal as canonical AST. It does not import the page or create an execution/state authority.
- `useScanCreate.ts` preserves RHF/state/ref/effect order, client activation/cleanup,150ms eligibility scheduling,350ms search debounce,15s deadline, quiet countdown, session/generation/abort fences, focus handoff, pending original-key/manual reapproval and immutable preflight/create sequencing. RHF registrations move to returned bindings with the same callbacks/order, including the conditional local-selection branch.
- `ScanCreateView.tsx` renders the existing wrapperless `ScanShell`/JSX with explicit typed props. Stable refs are passed through, and `RuntimeScanPanel` retains `key=sessionIdentity`. It owns no controller hooks. Hook→view-props imports are type-only, so they introduce no runtime import cycle.
- The inspected JSX assertion was executed read-only in memory, with its file-writing statement removed. JSX is exact except the enumerated handler/registration relocations. Other top-level controller statements are unchanged apart from the five extracted pure projection declarations.
- Characterized traces retain pagination/focus, deferred-create dialogs, fresh preflight/consent reset, uncertain receipt, StrictMode/remount/manual recovery/original key, ignored-abort stale discovery, owner remount and zero-request demo rejection. These are real asserted traces, not a line-count inference.

**56 recommendation: behavioral/all stated refactor-AC GO within this evidence.** Parent owns the formal task-specific no-behavior-change/spec disposition and closure. No new native-browser requirement is invented here.

## 4. TASK57 — preserved behavior, but existing-test criterion is not green

| Original criterion group | Disposition | Evidence |
|---|---|---|
|57.1 Closed preload/background GET-only; explicit send/decision, UTF8; no normal refresh/stop; focus/selection and source/session/report/preferences guards | **PASS [run/source/equivalence], bounded** | New parity8/8; maintained preload/failure/usage/editor30/30; current paid-consent59/59. Operational controller body and original widget/composer unchanged. Editor evidence covers adapter lifecycle/controlled focus, not real ProseMirror geometry. |
|57.2 DOM/ARIA/classes/text/lazy/key/mount preserved; ordered/deferred-owner characterization | **PASS [run/source/equivalence]** |20 normalized full DOM checkpoints byte-identical. Full returned JSX, SourceList, original keyed wrapper and operational statements exact. Deferred ignored-abort owner response, preference reset, retained draft/mount and ordered requests are asserted. |
|57.3 Existing preload/failure/source/usage/editor tests and TS/lint pass; independent review | **FAIL as the literal all-existing-tests-pass criterion; preservation subpart PASS** | Existing six-file group is30PASS/13FAIL both before and after; all43 test-name/status pairs independently match baseline. Current TS/lint and new parity8 pass. This report supplies independent review but cannot turn the13 failures or their unreached assertions into passes. |
|57.4 No API/CSS/summary/provider/budget/dependency changes; dirty baseline retained | **PASS [source/equivalence]** | Preserved1067-line dirty baseline and selected existing-test manifest inspected. Widget, composer, summary client, backend, CSS and dependency bytes unchanged. No global state/pool, retry, provider/budget path or donor business logic introduced. |

### Lifetime, refs, laziness, presentation and control audit

- `src/features/scans/ScanChatPanel.tsx` retains the original exported `useSyncExternalStore`/`useReportPreferences` wrapper and **exact key** `JSON.stringify([session, props.status, preferences])`. `ChatScope` invokes `useScanChat` inside that same keyed Fiber lifetime. The refactor creates no extra owner scope or persistence boundary.
- `useScanChat.ts` retains the entire operational statement sequence before the display projections **byte-for-byte**: memoized client/current preferences, local state/refs, followLatest effect, readiness/context/source guards, GET refresh, Promise.race/abort/publication generation guards, subscriptions/cleanup, explicit mutations, GET-only failure recovery and final source/receipt rereads. Hook-call order is exact. No implicit POST or new normal refresh/stop operation was added.
- `chatPresentation.ts` moves existing pure error strings/maps/display projections only.10 top-level initializers compare equal as canonical AST. Display-derived `generationAllowed` does not replace authoritative click-time/admission checks.
- `ChatView.tsx` retains the complete returned JSX and SourceList function byte-for-byte. The module-level lazy composer still resolves the **same** module (`./ChatMarkdownComposer` from the old location, `../ChatMarkdownComposer` from the new one). Suspense placement, ref placement, DOM/class/text/source IDs and order are unchanged. No view hooks/global authority or hook↔view runtime cycle was introduced; type-only dependencies erase at runtime.
- The existing widget remains always mounted in its hidden portal. Closed preload, close/reopen identity, BlockNote-related selector/focus/Escape paths and the composer were not changed. This is preservation plus adapter proof, not a claim of fresh actual-editor geometry testing.
- UTF8 limits, draft-only retry focus, source click `current && !pending` guards, free/paid/unknown-readiness disclosure, exact receipt/counters, lifetime warnings and raw-error exclusion remain present. The refactor does not restore rejected normal refresh/stop UI to satisfy obsolete selectors.

### Exact existing debt, not a new refactor regression

Independent current raw output is still red for these files:
- `ScanChatWidget`: **0PASS/9FAIL**. First case expects no closed preload; the other eight stop in shared `open()` at the removed `Обновить историю` button.
- `reportSourceNavigationChat`: **0PASS/4FAIL**. Expectations include no technical accordion, superseded historical-source copy and two removed refresh selectors.

The existing source/test hashes and **all43 outcomes** match the preserved baseline; no tests were deleted, skipped, changed or updated to achieve that comparison. Assertions after a failing selector were **not reached and are not credited**. New parity and maintained tests exercise accepted current behavior; they do not retroactively make these13 pass.

**57 recommendation: GO for behavioral preservation of this extraction, with explicit existing-test debt. NO unconditional all-original-AC `done` recommendation while57.3 literally requires those tests to pass.** Parent must explicitly resolve the baseline-debt/AC disposition; do not silently waive it or restore rejected product controls. This is not a newly found refactor bug, and does not by itself require reverting the extraction.

## 5. TASK58 — original AC, independent disposition

| Original criterion group | Disposition | Evidence |
|---|---|---|
|58.1 Before/after valid/hostile continuation behavior, URL/order/duplicates/null/empty/tag-case/errors/fetch counters | **PASS [run/source/equivalence]** | All103 current tests pass;78 complete before/after observation objects deep-equal. Exact short-circuit grammar/error/order inspected. |
|58.2 Debit/deadline before validation; finally-release/cache/cursor retirement/mapping order retained | **PASS [run/source/equivalence]** | Getter traces, hostile-page/replay/admission/cache tests and exact whole-file reconstruction outside the helper extraction. Invocation remains at the old position. |
|58.3 All grammar/budget/session/owner/concurrency bounds retained | **PASS [run/source/equivalence]** | Existing two-file discovery regression and unchanged surrounding implementation/bounds; no policy change or arbitrary upstream-next fetch introduced. |
|58.4 Scoped TS/lint/tests, independent review and preserved baseline | **PASS [run/retained/source]** | Author before/after103/103 inspected; independent current103/103, API scoped TS/lint pass. Saved baseline/test prefix retained; this report supplies independent review. |

`assertSearchPageMetadata` is private, synchronous, unexported, void and performs no I/O/state mutation. Expected URL construction remains lazy for nonnull continuation. Predicate order remains metadata → URL authority/path/credentials/hash → query-pair count/singleton/value, before mapping/dedup/publication. No stronger safe-integer policy was inserted: original `Number.isInteger`, null/empty/tag-case, default443 and encoded-key semantics remain.

The call stays after byte/time debit/deadline. Cursor/cache/rate/finally code is unchanged. Preserved bounds: repository255/segment128/tag128,12/page,5pages/60candidates,128000/page/640000total bytes,5s/25s,8global/2subject,30rpm and1024 session/rate bounds. Continuations are validated but not followed as arbitrary URLs.

Independent reconstruction removed the helper **and its introduced blank separator** and restored the saved inline block: the **entire original production file matched byte-for-byte**. Existing generic test bodies remain the original prefix after the two type imports; untouched companion hash matches. The78 observations compare equal independently.

**Digest clarification:** report16's `49eee31ce75ea57cd9a8a23bed5a1449bd307efb1436b846ed90ff13a3165777` denotes compact observation serialization, not the raw pretty-printed file. Actual `after.observations.json` file SHA256 is `d2660163ac2b697526b52c343eda5b211b3060ec263c96a5920f22a808925839`. Serialization differences are not a product behavior mismatch.

**58 recommendation: behavioral/all stated refactor-AC GO within this evidence.** Parent owns formal task-specific spec disposition/closure. No new migration or operational condition is attached to this private extraction.

## 6. Independent affected checks — executed once, no full suite

Ran one bounded UI harness and one bounded discovery test invocation on the final extracted bytes, then scoped type/lint validation. **No test rerun was used to hide the red baseline.** Node23.11.0; clean literal `env -i`, private OS-temporary HOME/TMPDIR/cache; network/DNS/listen/fetch-denial preload installed before imports. UI runner disabled config/env loading/cache/watch, supplied explicit aliases/jsdom, one worker and no file parallelism. UI bound110s, discovery25s. No actual API/browser service or store.

The create characterization normally emits15 optional ignored diagnostic files when its evidence directory exists. A temporary preload suppressed **only those diagnostic `writeFileSync` destinations** and refused other repository writes; their bytes are not assertion oracles. Inline snapshots/trace assertions were unchanged and no snapshot update ran. Chat optional-output environment was unset. Author check scripts that write logs were not executed directly. Existing diagnostic/baseline artifacts were preserved.

| Current selected UI file/group | PASS | FAIL |
|---|---:|---:|
| `refactor/createParity.test.tsx` |4|0|
| task53RepositoryTags |19|0|
| pendingCreateRemount |6|0|
| sessionLaunchRecovery |19|0|
| createCountdownAnnouncement |1|0|
| discoveryLabelBoundary |11|0|
| **Create subtotal** |**60**|**0**|
| `refactor/chatParity.test.tsx` |8|0|
| chatPreload |2|0|
| chatFailureHistoryRecovery |14|0|
| chatUsageDisclosure |2|0|
| ChatMarkdownComposer |12|0|
| ScanChatWidget |0|9|
| reportSourceNavigationChat |0|4|
| **Existing six-file chat subtotal** |**30**|**13**|
| openAiBrowser |38|0|
| moduleapiBrowser |21|0|
| **Fresh paid-consent subtotal** |**59**|**0**|
| **Raw UI total** |**157**|**13**|

**UI:170 tests, exit1, unhandled errors0.** Subtotals are not added twice. Baseline comparison recognizes unchanged failures but does not change the runner's result.

Discovery command, from `server/api`, in the isolated environment:

```sh
node --import tsx --test --test-concurrency=1 --test-reporter=tap src/scans/image-search.test.ts src/scans/image-search-generic.test.ts
```

**103/103 PASS**,0fail/skip/cancel,1250.516ms. This includes24 existing +78 behavioral subtests +1 enclosing characterization test, not103 distinct newly authored cases.

Scoped compiler-API `noEmit`, `incremental=false`, `composite=false` checks:
- UI12 roots/import closure:8 production files,2 parity tests,2 consent tests;1429 files, **0 diagnostics**.
- API3 roots/import closure: production discovery and its two tests;889 files, **0 diagnostics**.
- Exact12 owned production/new-test ESLint files: **0 errors /0 warnings**, no fix/cache.

Before/after hashing of **1021 source/test/config and existing refactor evidence files found0 changes** during this review's checks. Temporary harness removed; new results were retained in tool stdout, not written over author evidence. This report is the subsequent intentional addition.

Read-only inspection-helper corrections are not product failures: one AST helper used the wrong SourceFile argument; a later lookup initially selected nested rather than top-level `context`; initial discovery reconstruction retained one added blank line. Corrected individual checks passed without source/test edits or rerunning affected tests. Earlier successful checks are not represented as if those entire initial helper invocations exited green.

## 7. Current source/test binding

### Reviewed production bytes

| Repository-relative path | SHA256 |
|---|---|
| `src/pages/scans/ScanCreatePage.tsx` | `a22ab7e5ed8cd94ff9a523047999d968020643dedc6ff96f3249f731f9638951` |
| `src/features/scans/create/scanCreateSchema.ts` | `078b8539f5f57f5f8ffae72a942f3e5466b4c01b9e27c23c590d66e90882838b` |
| `src/features/scans/create/useScanCreate.ts` | `c4c2acb90fdd3cf953f714641b86e1d3ca1d460e82e597ad59ef92c0324ed82b` |
| `src/features/scans/create/ScanCreateView.tsx` | `2f9c7945641a33b8d46a4bff11d7813e3b2c254cb9824673e1b807524711203a` |
| `src/features/scans/ScanChatPanel.tsx` | `080dd9a8763367f13f5e709844bc43f8665c877b08af38d974d30c6b506a8e51` |
| `src/features/scans/chat/useScanChat.ts` | `78c207f26653a57c10c787bddb64669726627b9f5f5a7129748de0e05b93aa48` |
| `src/features/scans/chat/ChatView.tsx` | `3a811cb1a18674e63d5c7a0aec0dd270e76364f50ced413ed5145ab149afd635` |
| `src/features/scans/chat/chatPresentation.ts` | `cbca0bde404476b2a063de9c0e3b24d4353b1e89d7e90712023cfb16d08f565d` |
| `server/api/src/scans/image-search.ts` | `6b7bd6780b514e0bb4bdda2e6c8ad1494e1ac1b4f70421a268394f9c4c3c224d` |

### Test and protected-byte anchors

| Path/anchor | SHA256 |
|---|---|
| `tests-vite/ui/scans/refactor/createParity.test.tsx` | `04f26ee7c32770225cc29ff133aa56093c97e2f14a7142f9f117388ab088d3a5` |
| `tests-vite/ui/scans/refactor/chatParity.test.tsx` | `20767a392f26f59ccb73d5e6438135bd6fd4ed3a7a12509824492d981fcd1d1b` |
| `tests-vite/ui/scans/openAiBrowser.test.tsx` | `8d91cf1a1fd9408cb858c7e76300e77dc20ba3806810289e43fe996b168fb476` |
| `tests-vite/ui/scans/moduleapiBrowser.test.tsx` | `86946b33507452b7e8b2a0b24633bf4c28f344972c24c21168c7d04ccc58657d` |
| `server/api/src/scans/image-search-generic.test.ts` | `cf3c9983c89c0a7ca889aca470a6efc275d5302832a63ef8e3557e3a132b1d27` |
| `server/api/src/scans/image-search.test.ts` | `5b023c0d71014ced78181594c3b023405b9c96a3341a43934fd7d0d5f2b1d449` |
| Protected `ScanChatWidget.tsx` | `11be086403492b22dee08388448042ab42e89beec863ae19d8b4e2c30c2913a1` |
| Protected `ChatMarkdownComposer.tsx` | `cf8dbe947c04307ea117a9b1456dbc220216d371a27c83fb674f9547b420856a` |
| Protected summary client | `5658e72e610352adc563f3c5c34c1add4df62289e4d1a6cc6ba2707e31770c4c` |
| Protected `history-capacity.ts` | `34d4077fd36681cce9412aa7ad59a44d3adc6ba8edf195aab0fb47771a36be4f` |
| Protected `llm.service.ts` | `09490a597040f06ffa1a91ac0e496e383e2619c07fdd9e2d5aa6e7ad54679a78` |
| Protected `history.service.ts` | `3e0047b834e706a6ae2d96ab5d4b1e959a79a0da017609b8e48d2689e6ca9267` |

Independently rehashed all24 earlier08 `server/api/src/llm/...` table rows: **0 mismatches**. All seven direct49 A/B test-file hashes also match the retained checkpoint. This binds reused backend evidence; it is not a new provider execution or deployed-artifact attestation.

## 8. TASK49 — original five AC, not an expanded provider/product gate

Read the complete original49 body/comments and the applicable DOC17v2. Canonical48 applied receipt inspected: `9c7fa16b-d107-4f5f-a868-2c2df04cc5a8`. Its declared transport/billing contract is not a real-invoice guarantee; ModuleAPI's separately unknown external tariff is not a direct-OpenAI P0 failure or an extra49 gate.

Evidence attribution is intentionally separate:
- **A [retained author]:68/68**,7251.083ms — `openai-provider`, `openai-infrastructure`, `openai-grounding-boundary`, `openai-unsent-dispatch`.
- **B [retained author]:46/46**,1180.096ms — `openai-narrative-contract`, `legacy-empty-paid-success-h7v3`, `history-delivery`.
- **C [fresh independent on final chat bytes]:59/59** — OpenAI38 + ModuleAPI21, also included in §6's raw UI total.
- **D [retained author]:207/207** — summary124 + chat client47 + preferences36.
- Earlier API policy/accounting **67PASS is separate evidence**, not A's count and not another67 fresh passes here.
- Prior independent08§4E and §7G remain applicable through checked unchanged backend/test hashes. E used actual LlmRuntime/LlmService/LlmController/AuthStore, explicit synthetic report and isolated history/quota with injected guarded transport/envelope. Its initial synthetic415 setup failure and corrected successful execution remain recorded; this review does not erase or rerun them. G included eight actual OpenRouter regression tests within155; not a new native run.

| Original49 criterion | Independent verdict | Concrete applicability |
|---|---|---|
|49.1 After agreed policy/usage, supported official transport/envelope from docs; no OpenRouter compatibility assumption/live model choice | **PASS [source/retained]** | DOC17v2 and `docs/openai-integration-20261101.md` identify text-only Chat Completions/exact snapshot and official-documentation basis. Provider/policy/prepared-envelope code is distinct and unchanged. No new model was selected or external documentation fetched. |
|49.2 Exact endpoint/model, immutable bounded body, abort/deadline/byte/output limits, safe typed errors, one dispatch/no retry/fallback/repair/second translation/implicit categories | **PASS [source/retained A]** | Exact prepared transport and synchronous guard; refusal/tool/nonfinal/tier/bounds/unsent negatives in A. One-shot dispatch and no repair/fallback branch remain unchanged. |
|49.3 Direct Russian summary/chat; reject incomplete/refusal/nonfinal/schema/language/grounding/citation faults; preserve context and admission/postflight owner/report/policy/consent | **PASS [source/retained A/B; fresh C for current UI fences]** | Current validators/service/history retain narrative/source validation and authority checks. Known rejected usage settles; unknown usage stays held after reopen. New chat controller retains operational fences exactly and fresh59 rechecks applicable grant/snapshot/provider paths. |
|49.4 Receipt before publication, durable summary/chat before success; JSON/NDJSON; GET/reload/failure never second generation | **PASS [source/retained B/independent08§4E]** | Direct chat reserve→send→commit→publish and independent SQLite visibility/reopen, summary write/reopen/tamper, delivery variants and passive recovery. Prior independent actual service/controller seam observes committed summary before publication and refuses stale/revoked publication; missing/corrupt recovery sends0. No live HTTP/production restart claim. |
|49.5 Preserve OpenRouter/no automatic switch; regression coverage | **PASS [source/retained independent08§7G]** | Explicit runtime provider resolution remains unchanged, without catch/fallback switching. Prior independent OpenRouter8 regression remains source/test-applicable. No live OpenRouter call required or claimed. |

**49 technical disposition: GO for all five original AC.** Dependency48 is `done`; no collection/native/provider429/real invoice/full-product requirement is added. This review independently accepts the bounded backend evidence and requalifies the affected final chat bytes rather than relying only on an old author comment.

**Formal strict disposition:**49's task-sourced delta query returned `{}`. Parent may advance `in_progress → testing` and accept this technical review, but before `done` must record a legitimate task-specific disposition: an appropriate applied delta, or a truthful verification-only/no-new-documented-behavior declaration if existing accepted DOC17/DOC9 already cover the work being closed. Do not reuse48's receipt as49 coverage or invent no-impact to erase an undocumented behavioral implementation. No such declaration/delta/status action was made here.

## 9. Current-chat consent gap, retained holds and limits

Report03's final correction marked current-chat51 AC1/2/3/5 UNVERIFIED because C/D ran before a concurrent chat refactor. **That specific byte-binding gap is now cleared** by this review's final-hash mapping, exact operational/JSX/lifetime equivalence, parity8 and fresh OpenAI38/ModuleAPI21 tests on the final controller/view/hook bytes. D207 remains attributed retained evidence, not falsely called rerun.

Applicable summary-mount semantics are the recorded owner decision `838d15ab-d8a4-4a32-afdd-077ff97eaee4` and DOC9v13: first fresh applicable-grant/no-marker attempt is allowed; failed/missing recovery does not create consent or authorize replay. DOC17v2 still requires distinct exact paid consent. No unconditional zero-POST-on-every-already-authorized-mount rule, new collection gate, summary removal, or second translation was imposed. This clears the **named current-chat qualification gap**, not all51 formal acceptance/spec/status by implication.

**TASK46 HOLD remains unchanged:** this refactor evidence does not supply its missing source-bound operational preservation/rollout receipt. Health alone is not preservation proof; no production migration or runtime store was inspected. Earlier2/43/44/48/54 dispositions are not reopened here. Current history capacity557056 and the historical262144 policy/test mismatch remain preserved and separately owned; no TASK55 gate was imported into46 or these refactors.

Not executed: full-project tests/build, actual browser/BlockNote geometry, pixel/responsive or bundle qualification, live HTTP/provider/native calls, production deployment or operational preservation audit. Parent's later build/browser/deployment checks remain parent-owned. These limits are not manufactured new original-AC gates; they prevent overclaiming what this source/offline review proves.

### Parent handoff

1. **56 GO;58 GO** for their bounded preservation/refactor criteria, with independent review supplied.
2. **57 preservation GO**, no new regression found; **literal57.3 still FAIL** until the13 unchanged existing-test failures receive an explicit legitimate disposition. No unconditional all-AC closure claim.
3. **49 original-five technical GO**, current affected chat bytes independently requalified; own-task strict disposition still required for actual closure.
4. **51's concurrent-chat/fresh-consent binding gap cleared**, not automatic whole51/52/parent closure.
5. **No new refactor P1/P2;46 operational-receipt HOLD retained.** Only this report written; no implementation, tracker/spec/Git/runtime mutation or deployment performed.

## 10. Follow-up после test maintenance агента9 — актуальный независимый вердикт

### 10.1. Что перечитано и что действительно изменилось

Повторно прочитаны полные original bodies/comments **DIP-TASK-49/51/56/57/58**, current **DOC17v2 /DOC9v13**, policy, task-sourced delta lists49/51 и зависимости.56/57/58 сейчас `testing`;49/51 `backlog`, их единственный blocker48=`done`. Никакие статусы/спеки/комментарии не изменены этим ревью. Policy по-прежнему strict, approval=false, spec_first=false, parallel/direct.

Прочитан новый раздел report09 «Four-file chat UX regression debt», все713 строк сохранённого `increment.patch`, actual widget/source тесты и существенные setup/reconnect/error/disclosure изменения остальных двух файлов. Проверены raw `final-results.json`, `final-receipt.json`, четыре сохранённых исходных файла и SHA256, а не только заявление автора59PASS.

| Actual текущий тест | SHA256, совпадает с receipt агента9 | Raw результат агента9 |
|---|---|---:|
| `tests-vite/ui/scans/ScanChatWidget.test.tsx` | `6f803a0d59ccbb851972a40c28e76d4423f6f92aef5e9c1d48643cc28a2a3ee3` |9/9 |
| `tests-vite/ui/scans/reportSourceNavigationChat.test.tsx` | `6f731d8a7206853060b88c2ce08cdc37919a2cd04138297881620b369013270e` |4/4 |
| `tests-vite/ui/scans/chatRecoveryDrafts.test.tsx` | `fa70c38f8dd22da09705a3cf7b0acae76fac569f56172e380d8ab0807c611f1a` |18/18 |
| `tests-vite/ui/scans/publicChatUi.test.tsx` | `fd2148b1c2cf41fb69d52f0acf6c423006ebf274a31402178de52e3b230972bc` |28/28 |

Все59 cases сохранены; baseline raw7PASS/52FAIL → final raw59PASS/0FAIL/0pending действительно присутствует. **Это retained evidence агента9, не59 новых независимых запусков здесь.** Baseline hashes всех четырёх файлов совпали с его manifest. Прежние13 ошибок widget/source входят в эти52, это не два независимых долга для суммирования.

Все15 explicit-path source/test hashes таблиц §7 совпали с текущими bytes, включая все9 production файлов refactor56/57/58 и обе paid-browser suites. Повторная проверка всех24 backend rows из08 также дала0 расхождений. Unchanged14 дополнительных acceptance anchors проверены отдельно: disclosure/preferences/summary/detail/client sources, D207 tests и четыре maintained chat suites30/30. Поэтому предыдущая независимая source/equivalence qualification, create60, discovery103 и paid-browser59 применимы без повторного полного UI/backend прогона.

Уточнение атрибуции нового checkpoint: в221-file baseline теперь20 changed existing paths — две уже разобранные production entry-point extraction и18 тестовых файлов, включая четыре агента9. Позднее чужое test maintenance не переписывает факт первоначальных трёх расхождений §2 и не приписывается refactor56/57/58. Другого production drift в этом inventory не найдено; новые extracted production files дополнительно покрыты §7 hashes.

### 10.2. Исправление старых ожиданий не ослабило проверяемый контракт

- Вместо obsolete zero reads до первого открытия widget теперь положительно проверяет **закрытую mounted GET-only preload**,1 history GET,2 source page reads, отсутствие дополнительного чтения при открытии и фокус реального opening path. Нулевая mutation сохраняется. No normal refresh/stop controls прямо проверяются как отсутствующие.
- Outer/per-item native source disclosures действительно открываются перед проверкой видимого canonical link. Current navigation, historical no-navigation, exact citation identity, navigation refusal и focus handoff остаются проверяемыми; тесты не получают доступ к скрытому элементу, выдавая его за видимый.
- Удалённый refresh button не возвращён. Инъецированный client заменяется в **том же mounted scope**, что запускает настоящий GET connection effect; это честно dependency-level reconnect, не новая пользовательская команда. Во время blocked read проверяются **тот же DOM textarea, value и focus**, busy/disabled Send, невозможность воспользоваться сохранённым старым link и отсутствие POST. Remount с новым пустым draft не подставлен вместо retention.
- Error-only `Повторить загрузку` остаётся реальным явным GET recovery; minimize/reopen не abort/resend исходный POST. UTF8 2048/2049 и exact Markdown body/call counts сохранены. Source authorization после policy/epoch/content/owner drift не сохраняется по одному старому ID.
- Перенос usage/technical facts в modal раскрывает фактический current UI перед assertions; paid essentials остаются видимыми через unchanged `OpenAiDisclosure`. Free-profile no-training/storage uncertainty и отсутствие invoice гарантии не удалены. Public TEMP ID и его non-CVE classification проверяются отдельно, а не заменяются другим ожидаемым значением.

Не найден новый behavioral P1/P2 или подмена draft-retention свежим mount. Но одного runtime59PASS недостаточно для **отдельного явно указанного в57.3 scoped TypeScript** — фактический результат ниже.

### 10.3. Собственный узкий прогон и новый точный blocker57

В clean literal environment и OS-owned temporary HOME/TMPDIR выполнены **только**:

- `ScanChatWidget.test.tsx`: **9/9 PASS**;
- `reportSourceNavigationChat.test.tsx`: **4/4 PASS**;
- unchanged `refactor/chatParity.test.tsx`: **8/8 PASS**.

**Итого21/21 PASS,3 files, exit0, unhandled0,3.72s.** Config/env loading/cache/watch и snapshot update выключены, explicit aliases, jsdom/one worker; network/DNS/listeners/fetch запрещены preload до imports. Cache только в удалённом после запуска OS-temp. Optional parity diagnostic output не включался. До/после **1089 source/test/config/existing evidence files:0 изменений**. Никакие live endpoints/actual stores не затрагивались.

Две первоначальные попытки создания harness завершились **до запуска тестов**: Vite запросил DNS lookup `localhost`, запрещённый guard. Первая вернула exit1 без подробного output; вторая с explicit catch установила причину. Числовой harness-only `server.host=127.0.0.1` убрал DNS lookup; запрет listen/network не ослаблялся. Это не два красных application test runs и не право назвать попытки успешными. Production/tests не менялись.

Дополнительно выполнен compiler-API noEmit/nonincremental/noncomposite check **пяти roots**: четыре изменённых теста агента9 + unchanged parity;1360 files в import closure. Результат: **6 diagnostics / exit1**, все `TS2345`, тип `Element` передан в `within`, которому нужен `HTMLElement`:

| Точное место | Новое выражение |
|---|---|
| `tests-vite/ui/scans/ScanChatWidget.test.tsx:64` | `within(item)` в `citationLink()` |
| `tests-vite/ui/scans/reportSourceNavigationChat.test.tsx:100` | `within(item)` current link |
| тот же файл`:111` | `within(item)` historical copy |
| тот же файл`:121` | `within(item)` retained old link |
| тот же файл`:143` | `within(item)` restored link |
| тот же файл`:152` | `within(item)` failed reconnect old link |

Общая причина — два новых `querySelector('li > details')!` дают статический `Element`, не `HTMLDetailsElement`. Это **новые тестовые typing defects текущего increment**, не старые13 runtime failures и не production regression. Точечная авторская коррекция типа результата этих двух DOM queries может устранить все6; например, typed `querySelector<HTMLDetailsElement>` не меняет runtime DOM или assertions. **Ревьюер тесты не исправлял.** После type-only коррекции нужен bounded повтор этого typecheck и новые test hashes, не full UI/provider/deploy gate. Сейчас PASS ещё не заявлен.

Scoped ESLint всех четырёх изменённых файлов: **0errors/0warnings**. Пять checked test hashes не менялись во время type/lint check. Общая команда вернула exit1 из-за TS, не зелёный combined check.

### 10.4. Итог56/57/58 и точные no-spec-impact формулировки

| Node / original AC | Актуальный независимый результат |
|---|---|
|56.1–56.4 | **PASS → GO**. Production/schema/key/effect/CSS/label386 parity и60 тестов предыдущего checkpoint остаются source-applicable. Повторного create прогона не было. |
|57.1 | **PASS**, прежний source/lifetime/guard review + новый widget9. |
|57.2 | **PASS**, unchanged golden parity8 вновь выполнена; same-scope/deferred-owner/source behavior сохранено. |
|57.3 runtime tests / lint / independent review | **PASS**: старые widget/source13 теперь независимо зелёные; maintained30 неизменны и ранее независимо PASS, parity8 актуальна; четыре новых тестовых файла lint clean.59/59 агента9 проверены и атрибутированы. |
|57.3 scoped TypeScript | **FAIL → HOLD только по шести TS2345 выше**. Не заменять этот факт общим утверждением59PASS. |
|57.4 | **PASS**, production/protected bytes и saved dirty baseline сохранены. |
|58.1–58.4 | **PASS → GO**, тот же private synchronous extraction hash, сохранённая exact reconstruction/78 observations/103PASS/type/lint qualification. Повторного discovery прогона не было. |

Готовые правдивые **предложения координатору**, а не выполненные declarations:

- **56:** «Выполнено механическое разделение ScanCreatePage на прежний keyed controller, pure schemas/projections и wrapperless typed view; DOM, effects/reset boundaries, request/consent/original-key/owner guards, CSS и label386 contract сохранены по независимой parity-проверке. Нового или изменённого документированного поведения эта задача не вводит, поэтому обновление спецификации не требуется.»
- **57:** «Presentation и операции ScanChatPanel разделены внутри прежнего keyed ChatScope; mount/lazy/ref lifetime, GET-only preload, explicit Send/decision, DOM и authority guards сохранены. Актуализация тестовых setup/ожиданий проверяет уже принятый UX, не вводит новый production contract; изменение документированного поведения отсутствует.» **Spec-impact формулировка обоснована, но она не снимает текущий57.3 TS HOLD и не разрешает закрытие до его исправления.**
- **58:** «Из inline metadata validation выделен private synchronous assertSearchPageMetadata без изменения predicate/error/URL semantics, порядка debit/deadline/mapping/finally или budget/session/owner bounds; исходный файл вне extraction восстанавливается byte-for-byte, before/after observations совпадают. Внешний документированный discovery contract не изменён, delta не требуется.»

### 10.5. Exact original49/51: контракт уже существует, не новая фича текущего completion

Повторное чтение **current saved DOC17v2** и его applied receipt `9c7fa16b-d107-4f5f-a868-2c2df04cc5a8` подтверждает: это не прежний FUTURE draft. Его body уже описывает реализованный transport/admission/validation/receipt/durable-publication/disclosure/consent контракт. `source_slug=DIP-TASK-48`, `state=applied`, v2; `review_status=pending` не запрещает использование при current approval=false. Исторические authoring «не APPLY до GO» внутри сохранённого body не отменяют фактический applied state.

| Original49 AC | Актуальный вердикт и уже записанный DOC17v2 contract |
|---|---|
|49.1 Official supported transport/envelope after agreed policy, no OpenRouter wire assumption/live choice | **PASS**. «Полная explicit default-off активация OpenAI» /«Отдельный operator enablement» и «API-only secret и ограниченный direct egress» уже задают exact text-only Chat Completions. Source/retained A/B и ранее прочитанная integration documentation, не новая модель/сеть. |
|49.2 Exact endpoint/model/immutable bounds/typed errors/one dispatch/no repair/fallback/translation | **PASS**. «Разделённые credentials и transport», «Консервативный полный reserve», «Ошибка выбранного provider», «Сохранная обработка ответа». Retained A68, текущие backend hashes совпали. |
|49.3 Direct Russian validation/grounding/citations и admission/postflight authority | **PASS**. «Прямой русский ответ под прежними safety fences», structural narrative/source/prompt+schema scenarios уже описывают реализацию. Retained A/B, prior independent service evidence и source applicability не изменились. |
|49.4 Receipt→durable commit→JSON/NDJSON publication; no second generation from recovery/failure | **PASS**. «Сохранная обработка ответа» и «Usage без invoice cost»; B46 и независимая08§4E реальная controlled service/controller/store seam, не новая native claim. |
|49.5 OpenRouter retained/no autoswitch/regression | **PASS**. «Два provider без неявного переключения»; неизменный resolver и ранее независимо выполненные OpenRouter regressions применимы. |

**49: original-five technical GO сохраняется.** Наличие дополнительного ModuleAPI кода, unknown external tariff или отдельной capacity policy не превращает direct OpenAI original task в новый invoice/native/full-product scope.

| Original51 AC | Актуальный независимый вердикт, source/evidence и существующий DOC |
|---|---|
|51.1 Фактические provider/model/paid/approved constraints/data/retention; safe disabled/unconfigured, без false free/no-storage | **PASS**. Unchanged actual `OpenAiDisclosure` показывает эти факты до Send/enable, rates/details не выданы за invoice. DOC17 «Новое disclosure и provider-bound согласие» /«Настройка языка и недоступный provider» и DOC9v13 «Платный uncapped профиль перед opt-in или Send» уже покрывают контракт. Ранее независимые C59 на final refactor bytes применимы; hashes совпали. |
|51.2 OpenRouter grant не authorizes OpenAI; drift требует fresh consent; separate autoSummary opt-in/manual chat Send | **PASS**. DOC17 «Смена provider либо политики» /«Deep immutable paid grant», exact immutable preferences и unchanged controller guards. C59/D207 + parity8; language/free/иной-provider grant не принят за paid consent. |
|51.3 Owner/session/report/policy/preference fences до POST/publication; mount/GET/typing/select не authority, no retry/fallback/repair | **PASS**, с explicit ранее принятой mount applicability, не безусловным запретом уже разрешённой summary. DOC17 «Смена provider либо политики», DOC9v13 «Guarded automatic completed-scan summary и passive recovery», «Reload, ошибка и явный повтор», «Legacy recovery failure не инициирует generation». Первый fresh applicable-grant/no-marker attempt допускается отдельным owner decision; mount/GET сами grant не создают, failed/marked attempt не повторяется. C59/D207, prior owner/deferred source proofs и fresh parity/widget/source21. |
|51.4 Language preference только advisory; summary/chat directly Russian, без дополнительного перевода | **PASS**. Actual unchanged `ReportPreferencesPanel:58–73`; DOC17 «Scope перевода не расширяется» и DOC9 «Настройка языка явно относится только к оригинальным advisory». Retained validators/client/preferences tests и current source; не требуется перевод ИИ или новый provider call. |
|51.5 Original findings/coverage при ошибке; safe usage/estimate≠invoice; no raw secrets/diagnostics; OpenRouter regressions | **PASS**. DOC17 «Usage без invoice cost» /«Настройка языка и недоступный provider» /«Отсутствие утечек», DOC9 «Исходный отчёт сканера сохраняется при сбое ИИ» и current overview-first composition. Detail/SummaryPanel/clients unchanged; independent C59 + retained D207 и OpenRouter evidence, current accepted source/error/disclosure regressions. Полный browser/layout/native результат не заявляется. |

**51: теперь не только named byte-binding gap, но все пять original technical AC имеют независимый GO в указанном source/offline scope.** Шесть новых typing errors из двух widget/source тестов остаются конкретным gate57.3, а не добавленным задним числом native/full-root gate49/51.

Исторически49/51 действительно **добавляли поведение**: adapter и provider-bound paid UI/consent. Их нельзя объявлять «никогда ничего не реализовывали». Но эти изменения уже представлены существующим applied DOC17v2 и применимым DOC9v13; **текущая доводка/приёмка — verification-only относительно уже существующего documented contract**, а не новый transport/model/consent/billing change. Здесь нет выявленного original49/51 contract delta, ради которого следует создать дубликат документа/бумажную дельту.

### 10.6. Strict disposition49/51 — точная рекомендация, не выполненная операция

Task-sourced delta lists49/51 **по-прежнему пусты**. Applied48 receipt доказывает **содержание действующей спеки**, но **не автоматически выполняет own-task closing gate49/51**. Current strict policy явно разрешает вместо новой дельты отдельную truthful no-spec-impact declaration на каждой задаче. Для original direct OpenAI scope рекомендую именно её, а не искусственную повторную запись неизменённого DOC17.

Предлагаемые причины для координатора:

- **49:** «Ранее реализованный direct OpenAI adapter summary/chat независимо проверен по исходным пяти AC; его exact transport, bounded immutable one-dispatch request, Russian validation/authority, receipt и durable-publication/no-fallback поведение уже описано в применённом DIP-DOC-17v2. В текущем completion выполнена проверка существующей реализации и актуальности evidence, без нового изменения внешнего контракта; дополнительная spec delta не требуется.»
- **51:** «Ранее реализованные direct OpenAI disclosure, deeply immutable provider-bound paid consent, separate autoSummary opt-in/manual Send и freshness/no-replay/advisory-only language guards независимо проверены на текущих bytes. Их контракт уже содержится в применённом DIP-DOC-17v2 и текущем DIP-DOC-9v13; completion не добавляет новые условия передачи, согласия или поведения, поэтому изменения спецификации нет.»

Это обоснованный **GO на no-spec-impact disposition и technical acceptance49/51**, не просьба ещё раз изобрести gates. Декларации относятся именно к original direct OpenAI AC и verification текущего completion: они **не** заявляют, что весь исторический code change был tests-only, что DOC17 описывает все последующие ModuleAPI/$5/capacity изменения, что они принимают TASK55, или что completed documentation автоматически принимает runtime/52/родителей. Если координатор включит в49/51 новое изменение условий сверх этого scope, оно потребует своей честной spec disposition, а не этих формулировок.

### Актуальный handoff

- **56 GO /57 HOLD /58 GO.** Единственный обнаруженный текущий57 blocker —6 новых TS2345 в двух test helpers; прежние13 runtime failures **сняты доказательством**, не waived.
- **49 GO /51 GO по всем original technical AC; own-task no-spec-impact декларации обоснованы уже записанным контрактом.** Координатор выполняет их и lifecycle сам; здесь никаких tracker/spec writes.
- **46 прежний operational-receipt HOLD не изменён.** No live/Docker/provider/full-UI/actual-store/deploy actions; только bounded21 tests, scoped types/lint и read-only source/evidence/DOC review. Единственное постоянное изменение ревьюера — этот report17.

## 11. Owner-authorized tracker acceptance56/58/49/51 — exact mutations и readback

**2026-11-11T02:03:26.618892Z–02:04:26.610328Z.** Новое явное поручение владельца разрешило именно tracker acceptance/closure56,58,49,51; прежний read-only запрет снят только для этих четырёх leaf nodes.57 и FEAT8 прямо исключены. Source/tests/spec-contract rewrite, ancient delta apply, parent cascade, полный suite и live действия не разрешались и не выполнялись.

### 11.1. Повторная проверка перед mutations

- Полные current task bodies/comments49/51/56/58 перечитаны; original AC не заменены более широкими последующими scope.56/58 исходно `testing`,49/51 `backlog`; leaf children не закрывались каскадом.
- Live policy: **full /strict /require_proposal_approval=false /spec_first=false /parallel /direct**. Поэтому independent reviewer может выполнить done после evidence acceptance и отдельной own-task no-spec-impact declaration; approval за человека не выполнялось.
- Component inventory и существующие bindings проверены:56/51 → **DIP-COMP-1 web-app, src**,58/49 → **DIP-COMP-3 server, server**. Корректные bindings, tags, contents, references и dependency edges не переписывались.
- Повторно прочитаны references и полные saved current DOC2v16, DOC8v13, DOC9v13, DOC14v6, DOC15v9, DOC16v7, DOC17v2. Принята их явная superseding applicability, а не старые authoring HOLD/free-only/RAM-only фразы как current запрет. DOC17v2 уже содержит original direct OpenAI контракт; ранее проверенный applied receipt `9c7fa16b-d107-4f5f-a868-2c2df04cc5a8` остаётся документным основанием, **не inherited own-task closing receipt**49/51.
- Fresh49/51 task-sourced delta queries по-прежнему `{}`; blocker48=`done` подтверждён отдельными dependency reads. Пустой delta list не заменён бумажной повторной дельтой.
- Повторное read-only hash comparison: **9 reviewed production files +2 discovery test anchors совпали**, все24 backend anchors из08 совпали. Старые proof не заменены непроверенным live health. Новые тесты/backend/provider/build/full-suite при tracker closure не запускались.
- Две generic corrections автора действительно присутствуют в actual files: только `querySelector<HTMLDetailsElement>('li > details')!` в соответствующих helpers. Current widget SHA256 `22bdb5176b0a81a7f96d8cb3f2fb9c4b8363b6f316c1a16c267f5d68547f7650`, source-navigation SHA256 `cdf6d9b50fc634e837867746175b32291aabdd42b490021dcf746cf511310266`. Report09§«Follow-up reviewer17 §10» сообщает actual targeted13/13 и повтор именно пяти-root compiler check1360files/0diagnostics; эти результаты **атрибутированы автору и подтверждены owner handoff**, не выданы за ещё один собственный прогон.
- Таким образом прежние6TS ошибки больше не являются current HOLD. Но owner отдельно сообщил дополнительный stale chat test debt после full root run;57 **не закрывалась и не получила blanket GO** из снятия одного старого typing blocker. Полный root run не повторён и не назван зелёным.

### 11.2. Созданные per-AC review и done comments

Current feeds не содержали нашего exact-original-AC acceptance для этих задач, поэтому создано по одному review с отдельным PASS для каждого исходного критерия, scope/evidence attribution и ограничениями. Последующие done comments ссылаются на соответствующий review, отдельную declaration и leaf-only acceptance.

| Task / неизменный node UUID | Component | Review comment UUID | Done comment UUID | Readback |
|---|---|---|---|---|
|56 · `bd02dce2-27ca-433d-bab0-d2628f9cafa1` |DIP-COMP-1|`24139bd8-d880-4ec4-bdfc-9e03c7e5b167`|`ff420420-618b-40b3-b963-d663c154faea`|**done /100**|
|58 · `baad2d59-21ac-4f92-9264-e52b3e9ed0b8` |DIP-COMP-3|`eb792f33-2295-4309-a785-ab9b4a795476`|`fb3f8eb9-ca30-400c-b0fc-ecd98b0f8b34`|**done /100**|
|49 · `77c81e40-04f0-46cb-9e9f-5115569c472e` |DIP-COMP-3|`92a3e543-124b-40ee-bcce-7d1795384ac4`|`b093dea7-e876-47f9-81b7-e640efbabdb1`|**done /100**|
|51 · `e99b169c-0ccd-4587-b583-b89b91f8964f` |DIP-COMP-1|`8fc38a84-8e0d-4369-b638-30ba554096eb`|`1933e406-1c29-48e7-b2f3-ad5faa96051a`|**done /100**|

Review assertions exactly follow prior independent acceptance:56 original4PASS with create60/DOM15/hook54/label11;58 original4PASS with103/observations78/reconstruction;49 original5PASS with retained A68/B46 plus earlier independent service/OpenRouter proofs;51 original5PASS with own final-byte C59, retained D207 and current source/owner/consent applicability. None of those retained results were counted as a fresh execution at closure.

### 11.3. Четыре отдельные strict dispositions — не spec deltas

`declare_no_spec_impact` выполнен **на каждой из четырёх задач**, с точными specific reasons §10.4 для56/58 и §10.6 для49/51. Сервер вернул reason/declared_by/declared_at, затем audit подтвердил `spec_impact_declared`. Отдельного revision/declaration UUID этот tool не выдаёт; **ID ниже — audit event IDs**, не выдуманные delta IDs.

| Task | Declared_at UTC | Audit event UUID |
|---|---|---|
|56|`2026-11-11T02:03:37.449618Z`|`e43744bd-9e4e-4245-9bb6-704005e6b9b3`|
|58|`2026-11-11T02:03:37.559564Z`|`e74d7b11-7933-44d1-91ab-a89e3f78495f`|
|49|`2026-11-11T02:03:37.684390Z`|`1e8d515c-222f-41de-bf9b-f2bf9c23af78`|
|51|`2026-11-11T02:03:37.798213Z`|`14ae5c7e-19b2-4171-8876-67bffdf40758`|

Declared_by — agent `458a0e42-9b36-4cee-91eb-dee7899831e3`.56/58 — механические поведение-сохраняющие extraction;49/51 — acceptance/verification существующей реализации относительно **уже записанного** direct OpenAI контракта. Это не заявление, что историческое добавление adapter/paid UI никогда не меняло поведение; не blanket declaration для всей dirty working tree/ModuleAPI/$5/capacity/операторской сохранности. Никакой существующий DOC body или старая delta не применялись/редактировались.

### 11.4. Progress и точные lifecycle audit receipts

Сначала сохранены review и declarations. Для уже `testing`56/58 установлен progress100, затем done.49/51 проведены backlog→in_progress→testing как tracker catch-up приёмки существующей реализации, затем progress100 и done; это не утверждение новой реализации между этими быстрыми переходами.

| Task | Progress100 audit UUID | Ordered status-transition audit UUIDs |
|---|---|---|
|56|`af858865-3e16-4c88-b01b-e85875542086`|testing→done: `a4d48ec1-cc6a-4068-8a21-23ad961620e8`|
|58|`ce634c2e-e4cb-42c0-a51d-8de4587a52d8`|testing→done: `75c18514-bad1-48f3-bf5c-94fc27488073`|
|49|`479836a3-881d-4f54-a5da-6abfd86adfba`|backlog→in_progress: `e89e3a0c-5c4b-4861-b6fe-caa75662ab58`; in_progress→testing: `33473916-93f8-499e-9b4c-ac1921fb0bac`; testing→done: `478b6666-ebf7-455d-bfbe-7c779c207f5e`|
|51|`28cce062-6fa3-4a4c-8f64-249e5fd4c3c7`|backlog→in_progress: `6a372395-9e3a-456a-8256-7e5c977bda05`; in_progress→testing: `2ed0502c-2662-454f-abb7-2aac9b2b9408`; testing→done: `aa2a96e9-717c-46ef-9151-09b8d8c7dede`|

Done-transition audit times:56 `02:03:55.440003Z`,58 `02:03:55.585593Z`,49 `02:04:10.013298Z`,51 `02:04:10.155351Z` (все2026-11-11). Они взяты из audit, не из stale `updated_at` поля первоначального status-tool ответа; последующий list readback подтвердил persisted done/100.

Для полной связи comment UUID с отдельной audit записью:

| Task | Review comment-added audit UUID | Done comment-added audit UUID |
|---|---|---|
|56|`36e5a084-4eef-43f4-82eb-5ac9278e8d45`|`cae21543-e5ee-49b1-8c41-d13e13f62ca7`|
|58|`7129c01d-0ee0-4a7a-ab36-5c29c3acaba7`|`04b85c33-c056-439e-9aad-3e805d94f83d`|
|49|`acd10cfe-4e0d-46f5-8644-fba3187c988c`|`53e26b77-5e6c-40ed-96be-60081681ce99`|
|51|`0dd0d6a9-33f1-40f3-8089-4082e767c095`|`bc44f8b9-8436-490f-8083-56350b706873`|

Итого этим этапом выполнены **24 пишущих MCP вызова**:4review comments +4declarations +4progress +8leaf status transitions +4done comments. Все24 соответствующих audit events найдены при scoped reads четырёх node IDs. Никакие иные tracker mutations этим этапом не выполнялись.

### 11.5. Readback исключённых узлов и конечная граница

- Fresh task-list readback подтвердил56/58/49/51 **done, progress100** с прежними component IDs.
- Fresh `list_nodes(parent_slug=DIP-FEAT-8)` подтвердил56done, **57testing**,58done.57 UUID `19d5b1d9-0e05-4c6e-b03c-c35ec7a22d62`; её `updated_at` остался `2026-11-11T00:51:13.179515Z`.
- Fresh full FEAT8 read: **backlog**, UUID `fbafea81-8875-4328-80d6-17d382a8fe5f`, прежний `updated_at=2026-11-10T23:49:51.342956Z`.
- Scoped audit с `start_date=2026-11-11T02:03:00Z` для57 и FEAT8 вернул **total0** для каждого. Не было ни статуса, ни declaration/comment/progress на них; parent cascade не выполнялся. TASK46/TASK52/планы/прочие родители не менялись этим этапом.

**Итог:** разрешённые четыре leaf tasks действительно приняты и закрыты с проверяемыми receipts, а не только рекомендованы на бумаге.57 остаётся открытой до завершения отдельно сообщённого stale-test maintenance. Новый full-suite/build/browser/provider/runtime/deploy/preservation PASS не объявляется; source/tests/Git/live/Docker не тронуты. Из локальных файлов обновлён только этот report17; DOC contracts/spec revisions не переписывались.

## 12. Frozen28/29 independent review и final acceptance57

**2026-11-11, новый explicit owner scope.** Разрешены read-only source/tests review двух frozen bugfixes, bounded targeted проверки, append17 и, при независимом GO, точная leaf closure57. FEAT8/другие задачи/родители не изменять. Ни production/tests, ни DOC contracts, ни Git/runtime не редактировались этим этапом.

### 12.1. Прочитанные frozen изменения и source binding

Полностью прочитаны reports28/29, actual question-link integration test, Widget, progress renderer/announcer, B5 composite tests, сохранённый question-link patch/freeze и механический receipt. Для maintenance57 прочитаны report09 `panel-ux-guards`, **весь increment.patch**, raw57 result, integrity/type receipts; проверен actual nav test. Повторно прочитаны original TASK57, live policy, reference и dependencies/deltas. Policy strict/approval=false/parallel/direct;57=`testing`, component DIP-COMP-1, DOC15 reference корректна, blockers и own deltas отсутствуют.

| Actual source/test | Проверенный текущий SHA256 |
|---|---|
| `src/pages/scans/ScanDetailPage.tsx` | `7293d8ea79adb71c37e1d9354e7bc04bddf27f65c1bfb0dcbcaff011c5738032` |
| `src/features/scans/ScanChatWidget.tsx` | `424540df9553c41193ab033bb230ebd3fa987c81a1ef792a713a514bebca0a8a` |
| `tests-vite/ui/scans/refactor/questionLinkOpensChat.test.tsx` | `ab1e6c0ba2440472236f402a1f6f4dd623f878cf80f17f7c368a7781abcddcc7` |
| `src/features/scans/ScanProgressPanel.tsx` | `2635e264dd1c1c301313b5b5ea2c813d181a30a9ab1fe1cb1f95f481d9d57d35` |
| `tests-vite/ui/scans/ScanProgressPanel.test.tsx` | `d2d3eb17a449b5c81605cc03f9f3022ca947c5b523a5295d03fdcedbc705cf27` |
| `tests-vite/ui/scans/terminalAnnouncement.test.tsx` | `178bcb1966957a220b7009f67afd51502a8212028ff0b64b7d22b619e899aeaa` |
| `tests-vite/ui/scans/ScanChatPanel.test.tsx` | `2e1a800db992acbf60e8733d45d52e3619ba5d996cc99cc81155f1300e6df901` |
| `tests-vite/ui/scans/scanShellNavigation.test.tsx` | `88d453aed68a24c2a97cc18ef6eeee858e0a8b7061b4ae0df0ed5ddad1e23073` |

Question-link three-file freeze совпал; его source aggregate `4dc9b793e4d8a87a6f8748f3a3db84cfebb8e507422e06b3bf24861b9572585c` относится только к двум production и одному new test, не whole-tree freeze. Четыре production files mechanical57 и unchanged golden `chatParity` имеют прежние §7 hashes — все5 проверенных anchors совпали. Поэтому новый Widget/Detail/B5 increment не подменён whole-HEAD diff или приписан refactor57.

### 12.2. Frozen28 / F1 questionLink — independent GO

**Дефект действительно исправлен:** прежняя ссылка указывала fragment внутрь hidden portal и не могла открыть чат; теперь явное pointer/Enter activation вызывает typed `ScanChatWidgetControl.open()`.

Проверено по actual source и узкой интеграции:

- `chatWidget` ref принадлежит существующему keyed `ScanDetailContent`. Native anchor сохраняет href/text/DOM position, `preventDefault` заменяет только неработавшую fragment-only активацию; UI-open допускается лишь при **существующем `sourceNavigationCurrent()`**. Этот guard заново требует matching owner/generation, show/nonstale/retainable snapshot, отсутствие access failure, query success/no error/noninvalidated/idle, dataUpdatedAt>0 и exact current data identity.
- Optional `controlRef: Ref<ScanChatWidgetControl>` снимается с props до spread в ChatPanel. `useImperativeHandle` экспортирует только `open`, делегирующий прежнему `changeOpen(true)`: не client/mutate/refresh/consent handle, не новая authority. Обновление handle при render не создаёт запрос или remount; React ref cleanup остаётся внутри существующего lifetime.
- Initial closed state, always-mounted portal/ChatScope, existing lazy editor, minimize/Escape/source-navigation focus path не перенесены. Нет hash listener, automatic opening, queued open после future authorization, новой generation/decision или скрытого retry.
- Самостоятельный AST compare с dirty pre-fix baseline подтвердил **Detail2 existing effects и8 reset keys exact; Widget2 existing effects exact**. Hook/view/presentation refactor57 не менялся; новый UI handle не подменяет session/report/preferences key.
- New7 tests монтируют actual Detail/Widget/ChatPanel/controller/view/HTTP client. Isolated unrelated summary/category sections и textarea editor-adapter — явно seam, не native BlockNote. Cases реально проверяют pointer/Enter, portalled dialog, **тот же editor/dialog/draft**, focus/Escape, отсутствие добавленных reads при ready reopen, deferred preload и отсутствие focus stealing после ручного ухода.
- Closed preload положительно равен4 chat GET +2 source reads +1 status GET. Pending explicit Send сохраняет исходный un-aborted signal и ровно1 POST после reopen; summary/translation/decision POST отсутствуют. Status revalidation и deliberately retained stale same-owner-generation/other-owner page control не открывают widget и не добавляют requests.

**Вердикт F1: GO для exact source/controlled integration fix.** Это восстановление уже предложенного действия, а не редизайн или mechanical extraction. Ни реальный provider/owner HTTP routing, ни browser scroll/actual rich-editor geometry этим seam не квалифицированы. TASK22 в целом этим review не закрывалась.

### 12.3. Frozen29 / B5 counter live attributes — independent GO

Actual delta — только удаление `role="status" aria-live="polite"` у `<p>{counts}</p>`. Удалены **оба** источника live semantics, а не только explicit aria-live при оставшемся implicit status. Видимые counts не скрыты и не заморожены.

Независимая обратная подстановка восстанавливает **целый pre-fix production SHA256** `9349f3fb1b30dc28ffa6382026e7f5f17486790cf16fd4b70ba1a13130c51cc1`. Сохранены tag/order/classes/layout/CSS, dynamic count computation, progress description ID/aria-describedby/aria-valuetext, unknown/explicit percent и отдельный `ScanStatusAnnouncement`.

Два новых composite cases проверяют legacy3-check и durable4-check snapshots. Их observer смотрит **все explicit relevant live regions container**, включая implicit status/alert selectors, не только заранее выбранный announcer. Count-only checkpoint обновляет ordinary visible text и progress description, но live updates0; percent0/5/99/100 также0. Stage sbom даёт ровно1 локализованное сообщение, terminal partial ещё1; repeated terminal metadata не создаёт третьего. Те же DOM identities, focus/scroll и отсутствие fetch проверены. Все68 прежних progress cases сохранены; read-only announcer18 дополнительно проходят.

**Вердикт B5: GO source + controlled DOM.** Нет доказанного audible VoiceOver/NVDA результата, универсального отсутствия AT value-change speech или whole TASK10 acceptance. Существующие отдельные SR/contrast/Sheet/native/performance/review gates10/22/23 не сняты этим исправлением и не импортированы в narrow57.

### 12.4. Что выполнено самостоятельно, что переиспользовано

**Ровно один новый bounded runtime run**, explicit include только четырёх разрешённых файлов, без name filters или snapshot updates:

| Suite | Собственный результат |
|---|---:|
| questionLinkOpensChat |**7/7 PASS**|
| unchanged chatParity |**8/8 PASS**|
| ScanProgressPanel |**70/70 PASS**|
| terminalAnnouncement |**18/18 PASS**|
| **Итого** |**103/103 PASS**,4files, exit0, unhandled0,7.40s|

Literal clean env/OS-owned temp HOME/TMPDIR/cache, config:false/envDir:false/watch:false/cache:false, jsdom/one worker/no file parallelism, numeric harness host; network/DNS/listen/fetch deny preload до imports.100s child/115s outer bound не достигнут. Optional parity file output не включался; результаты только в stdout. Before/after **1108 source/test/config/existing evidence files:0 изменений**; временный harness/cache удалён. Никакого собственного concurrent full-root run.

Отдельный **свой** compiler-API check13 roots (три bugfix production, четыре mechanical-chat production, четыре runtime suites, maintained panel и nav) /1391 import-closure files: **0diagnostics**, noEmit/nonincremental/noncomposite. Scoped ESLint7 affected production/test files: **0errors/0warnings**. Check hashes всех13 roots неизменны после types/lint.

**Retained57:** raw `panel-ux-guards/run-1-results.json` независимо прочитан:57total/57passed/0failed/0pending/success=true. Current test hash совпал с `final-integrity-receipt.json`; сохранённый increment прочитан полностью. Сам author runtime receipt не содержал execution-time source hash: association в final integrity основана на saved patch/current hash и file mtime до runtime/types, не выдаётся за более сильную криптографическую аттестацию. Current mechanical production hashes и собственные fresh parity/types подтверждают применимость; новый повтор57 здесь не заявляется.

Maintenance действительно сохраняет все57 cases,44 titles без изменений/13 честных переименований. Удалённые refresh/cancel действия заменены **same-mounted dependency reconnect/actual cleanup abort**, не fresh empty remount. Exact signals, pending input identity/value, ignored-abort two generations,45s/120s budgets, one POST/no retry, durable GET recovery отдельно от aborted stream, receipt absence **в открытом modal**, current/historical/source/owner/consent/CAS/canary assertions остаются meaningful. Guards не засчитаны по прежнему failed setup; старые raw57 failures сохраняются как история, не latest FAIL.

**Nav18PASS** — owner/agent handoff, не ещё18 собственных runtime passes. Actual source прочитан и включён в собственные type/lint checks: два nav destinations, отдельные account/demo links, actual keyboard MemoryRouter transitions/current attributes и18 expanded cases сохранены;375/1280 в jsdom не physical mobile geometry. Report09/старый root2007PASS/64FAIL не арифметически пересчитан в новый all-green root. Parent root/build/browser/deploy evidence остаётся отдельным.

### 12.5. TASK57 — exact original-AC final acceptance

| Original AC | Независимая финальная disposition |
|---|---|
|57.1 Closed preload/GET background, explicit send/decision, UTF8/no normal refresh-stop, editor/source/session/report/preferences guards | **PASS**. Retained original maintained checks + current source, independently fresh questionLink7/chatParity8; no owner/consent/request regression. Native editor geometry/SR не заявлены. |
|57.2 DOM/ARIA/classes/text/lazy/key/mount и ordered/deferred-owner parity | **PASS** mechanical refactor. Четыре production modules unchanged от ранее reviewed extraction; golden parity8 вновь прошла без обновления. Typed open fix и B5 — отдельно разобранные bugfixes, не выдаются за новое поведение самого refactor. |
|57.3 Existing preload/failure/source/usage/editor tests, scoped TS/lint и independent review | **PASS**. Прежние13 и6TS исправлены; последующие panel57 meaningful cases raw PASS приняты после patch/source review, fresh own types0/lint clean. Независимый review завершён. Нет blanket full-suite PASS. |
|57.4 No API/CSS/summary/provider/budget/dependency change; dirty baseline preserved | **PASS** в task57 scope. Original operational body/effect/lazy/typed-boundary proof и saved dirty baseline применимы. Раздельные question-link/TASK22 и counter/TASK10 исправления не приписаны57 или автоматически всем FEAT8 scopes. |

**TASK57 GO.** Это не отказ от ранее найденных ошибок: все три successive test-debt slices получили concrete fixes/proof. Новые original gates не добавлены; полномочие закрыть leaf57 после GO дано пользователем явно.

### 12.6. Выполненная точная tracker closure57 и IDs

Пять разрешённых writes только на node **`19d5b1d9-0e05-4c6e-b03c-c35ec7a22d62`**:

| Mutation | Receipt |
|---|---|
| Per-original-AC `[review]` | comment `7a20d056-9e58-4b22-9812-24992d6f9608`; audit `daa1677f-8e32-4f79-8ad2-846b7e625764` |
| Own-task `declare_no_spec_impact` | declared_at `2026-11-11T02:16:27.834139Z`; audit `a37b4eae-8376-40d8-bf36-78004dd387f5` |
| Progress100 | audit `6b891ab9-a58b-49f3-a1d2-4dd7cd62ee59` |
| `testing → done` | audit `9da4cd2d-f8af-4bc6-84ce-2019343c4bd6`, `2026-11-11T02:16:37.323555Z` |
| `[done]` | comment `fefe8b47-4006-4edd-be3b-987b66cc0fe4`; audit `06a909b9-4953-47a9-bc5b-2b0ed98b855e` |

Точная reason сохранённой declaration:

> В DIP-TASK-57 механически выделены pure presentation projections, wrapperless typed view и локальный controller из ScanChatPanel внутри прежнего session/report/preferences-keyed ChatScope; operational body, effects/authority guards, DOM/lazy/ref/key lifetime и request/consent semantics сохранены по независимой parity-проверке текущих bytes. Актуализация тестовых setup и ожиданий проверяет уже принятый UX, не вводя нового документированного поведения. Отдельные question-link bugfix TASK22 и quiet-counts bugfix TASK10 не приписываются mechanical refactor и этой декларацией не меняют спецификацию.

Fresh list readback подтвердил57 **done /100%** (56/58 остались done). **FEAT8 не менялась:** перед и после наших writes она `in_progress`, `updated_at=2026-11-11T02:12:26.729090Z`, с parent progress comment `953c071f-5348-46ca-bdbe-9c8701cc7444`, появившимися отдельно от прежнего §11 checkpoint. Это изменение родителя не приписано reviewer8; никакого parent cascade, closure/comment/progress на FEAT8 не выполнено, хотя её три leaf children теперь done.

**Итог этапа:** оба concrete frozen fixes independently GO;57 точно закрыта по original AC с собственной mechanical no-spec-impact. TASK10/22/23/46/52 и родители не менялись. Только report17 локально дополнен; source/tests/Git/spec bodies/deltas/live/Docker/provider/runtime/deploy не тронуты. Whole-project/native/audible-SR acceptance не заявлена.
