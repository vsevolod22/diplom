# Account/discovery audit — 2026-11-11

Repo `oldstartup/diplom`; project `520a0059-d0f2-4f86-8d93-fc15035a5715`. Read basics/execute-task, `.flownix`, fresh policy, complete DIP-TASK-47/53/54/comments, dependencies (all returned `{}`), DOC-2v16/3v9/7v4, relevant source/tests. All tasks remain `testing`; status alone is not a defect. Historical authoring HOLD text is superseded by apply receipts.

Paths are repository-relative. **PASS** means the identified source/controlled slice, never blanket native acceptance. **UNVERIFIED** is missing qualification, not a demonstrated bug.

Evidence abbreviations:
- **C:** `src/pages/scans/ScanCreatePage.tsx`
- **A:** `server/api/src/auth/auth.store.ts`
- **H:** `server/api/src/scans/image-search.ts`

## Per-AC findings

| Task / AC | Result / evidence / blocker |
|---|---|
| 47.1 Immutable submission, receipt, duplicate prevention | **UNVERIFIED** current regression completion; guards/key-before-dispatch present C:441–515; stale selectors block assertions. |
| 47.2 Transient `/me` outage versus logout/401/retry | **PASS controlled/source**; `src/features/scans/LiveScanSession.tsx:17–70`, `src/shared/api/auth/revalidateBrowserSession.ts:21–48`; auth40/40 below. Native injection not repeated. |
| 47.3 Fresh manual eligibility after403 | **UNVERIFIED** current regression; old button selector. Source denial latch/manual fresh path: `src/shared/api/scans/eligibilityClient.ts:31–54`, C:702–711. |
| 47.4 Allowlisted login/register return | **PASS source/controlled slice**; `src/shared/api/auth/authReturnTo.ts:1–7`, auth links/state/reset-return tests. Nov-6 comment calls recovery-return increment undeployed; current deployment parity **UNVERIFIED**. |
| 47.5 Initial list retry;401/403 separate | **UNVERIFIED** current regression; obsolete alert/button copy. Implemented at `src/pages/scans/ScanListPage.tsx:99–128`. |
| 53 Explicit repository/tag grammar/case | **FAIL** long repository normalization below; explicit case-preserved filter implemented H:23–30. |
| 53 Fixed transport/auth/bounded cursors | **PASS source**, not fresh API tests: `server/api/src/oci/gateway-transport.ts:9–37`, H:61–120, `browser-scans.controller.ts:25–30`. |
| 53 UI search/tags/paging/errors/shorthand/presets | **UNVERIFIED** complete regression; C:293–337,417–425,575–601. Seven presets retain six required examples (`src/pages/scans/imageSelection.ts:39–47`); exact-six wording is stale, not a removal requirement. |
| 53 Session/recovery/consent/demo fences | **UNVERIFIED** complete current matrix; C:437–489 and `src/shared/api/scans/pendingCreateIntent.ts:13–45` preserve manual recovery/original key. |
| 53 Reviews/typechecks/rollout/actual Hub smoke | **UNVERIFIED current tree**. Nov-2 comments attribute native smoke/preservation; owner-replacement/focus/reload gaps explicitly remain. No fresh lint/typecheck/native claim. |
| 54.1 Session/current-password/Origin/rate protection | **PASS source/controlled UI**; `server/api/src/auth/auth.controller.ts:124–152,197–217`; wrong-password/no-retry tests pass. Backend HTTP not rerun. |
| 54.2 Atomic invalidation/stale snapshots | **UNVERIFIED fresh concurrency**; A:210–228,237–270,297–310; existing `server/api/src/auth/auth.a3.test.ts:61–131` plus historical evidence. |
| 54.3 Random/hash-only/TTL/single-use/nondisclosure | **UNVERIFIED fresh backend execution**; A:275–310; controller:159–188; A3 tests:100–131,280–291. |
| 54.4 No secret echo/logging; trusted URL origin | **PASS source/frontend slice**; `server/api/src/auth/password-reset.service.ts:32–44,78–90`, `src/pages/auth/PasswordResetPage.tsx:45–65,103–129`; backend logging tests historical. |
| 54.5 Honest disabled reset/readiness | **PASS contract**; `server/api/src/auth/auth.module.ts:7–12`, reset service:32–48. Real delivery **UNVERIFIED/external operator gate**, intentionally disabled. |
| 54.6 Preservation/migration/negative tests/review | **UNVERIFIED current qualification**; additive initialization A:61–83, A3 migration test:36–58. Historical rollout does not prove current restart/session survival. |

## Smallest next-phase patch / write files

1. **Source-proven bug:** H:40 silently drops repository hits longer than120, although transport grammar allows255 total/128 per segment. A synthetic valid `61×a/61×b` hit is discarded; actual upstream existence was not tested. Validate canonical repository using existing `isHubSearchRepository`, retaining endpoint/auth/resource guards. Proposed writes: **H** and `server/api/src/scans/image-search-generic.test.ts` (long-valid/over-bound controls).
2. **Test maintenance:** proposed writes `tests-vite/ui/scans/sessionLaunchRecovery.test.tsx`, `pendingCreateRemount.test.tsx`, `task53RepositoryTags.test.tsx`. Update obsolete eligibility/button/list copy (C:667,711; list:122–126), `/Настройки ·/`, and open actual collapsed disclosures. Preserve key/payload/count/owner/consent assertions. No frontend redesign justified; unreached assertions remain unverified.

## Executed checks

Exactly two commands; prefix `./node_modules/.bin/vitest run --configLoader runner --no-cache --maxWorkers=1 --no-file-parallelism`:
- `tests-vite/ui/{task54AuthSecurity,authRevalidationGate}.test.tsx`: **40/40 PASS**,3.00s.
- Three scan test files above: **32 PASS/12 FAIL**,21.10s. Final captured trace `task53RepositoryTags.test.tsx:226` awaits obsolete eligibility text. Selector repair is not yet proof all12 resolve.

No further tests/backend fixtures, network/live8081/8080, credentials/env inspection, users/emails, Docker/deployment, Git mutations, source/tests/spec/tracker/status changes. Only this report written; dirty UI preserved. Parent alone deploys later.

## Implementation follow-up — explicit user GO, 2026-11-11

The audit above is preserved as the pre-change checkpoint, including its failures. This follow-up changes only the five authorized source/test files plus this appendix and ignored evidence; no tracker/spec/status operations occurred.

### Implemented

- `server/api/src/scans/image-search.ts`: removed the legacy120-character upstream-result cutoff/duplicate repository regex; canonicalize official names to `library/name`, then validate the exact canonical repository with existing `isHubSearchRepository`. Bounds remain255 total/128 per segment; no trimming, lowercasing, URL interpretation, auth/admission/egress/redirect/cursor/quota relaxation.
- `server/api/src/scans/image-search-generic.test.ts`: added120/121/123/254/255-length coverage,128-character official-name/segment boundaries, deduplication, noncanonical/over-bound/control/URL rejection, and injected long-repository→case-preserved tag/fixed-Hub flow. Discovery still grants no scan authorization.
- Maintained exactly `tests-vite/ui/scans/{sessionLaunchRecovery,pendingCreateRemount,task53RepositoryTags}.test.tsx`: current copy/checkbox names, real disclosure opening, and current recovery/empty-state absence assertions. Same-key/payload, late-receipt, owner/401/logout clearing, manual fresh eligibility, new consent, eight-intent/no-eviction, request-count/no-auto-launch guards remain. The exact read-only information-dialog trigger is not an intent control: all other control-disablement assertions remain, with added open/close checks proving unchanged pending payload/one POST/busy state. No blanket dialog exemption or skipped tests.

### Exact validation outcomes

Evidence directory: `test-results/completion20261111-account/` (ignored by `.gitignore:9`). Six pre-edit byte-exact copies, original-path SHA256 manifest, incremental `increment.patch`, and `final-sha256.json` preserve dirty baselines. Five-file aggregate (sorted repo path + NUL + raw bytes): `54014f6d08850d3586cd389422a7e76d7f42abef152c82a314547d11a1dea2f5`.

1. Before production fix, `node --import tsx --test --test-name-pattern='repository normalization|repository discovery retains' src/scans/image-search-generic.test.ts` from `server/api`: **2 PASS/2 expected FAIL**,429.17ms. Both failing assertions reproduced discarded valid names/zero retained candidates, not fixture errors; `api-before-fix.log` retained.
2. After fix, `node --import tsx --test --test-concurrency=1 src/scans/image-search-generic.test.ts src/scans/image-search.test.ts`: **24/24 PASS**,0skip/fail,3047.70ms; `api-after-fix.log`. All transport/controller seams injected; no HTTP listener, DB, user creation, or actual network.
3. Initial maintenance run: **42 PASS/2 FAIL**,33.03s; only read-only dialog-trigger disablement assertions failed (`ui-maintenance-first.log`). After explicit dialog safety coverage,44/44 passed; after strengthening the stale absence assertion, final same three-file Vitest command from the audit, with `--reporter=verbose`: **44/44 PASS**,48.42s (`ui-maintenance-final-v2.log`). No guard case removed/muted; assertion counts61→61,74→81,61→61.
4. Final ESLint on exact five files: **PASS/no diagnostics** (`scoped-eslint-final.log`). Compiler API using existing API/root tsconfigs, exact2 API/3 UI roots plus import closure, `noEmit:true,incremental:false,composite:false`: **0 diagnostics** in both groups (`scoped-types-final.json`). Not a full-suite/build claim.

### Boundaries / parent handoff

`websiteBList.test.tsx` and all production UI were read-only. Protected-file comparisons observed concurrent changes in ScanCreatePage, ScanListPage, ScanStatusAnnouncement, ScanSummaryPanel and websiteBList; these were not edited/reverted here. No whole-tree freeze/preservation claim is inferred; baseline copies remain intact.

Separate pre-existing wire mismatch, NOT fixed or relaxed: C:42 bounds suggestion labels to256, while H:45 constructs tag labels as repository + ` · ` + tag. A255-character repository with `ReleaseCandidate` produces274 characters and would fail that UI decoder. The new API flow test proves backend preservation, not this browser boundary. Parent/UI owner should coordinate a narrowly bounded label-contract fix/regression separately; production UI was outside this authorization.

The normalization defect and named controlled regressions now have scoped PASS; native Hub smoke, current deployment parity, reset delivery, backend auth concurrency/migration/restart qualification and broad task acceptance remain unverified as applicable. No Git commands/mutations, Flownix mutations, Docker/live/provider/network operations or migrations. Parent alone coordinates deployment.

## Label-boundary follow-up — explicit narrow parent GO, 2026-11-11

This follow-up supersedes the preceding **NOT fixed** label-boundary handoff, without rewriting that historical checkpoint. Specific diagnosis/write scope was announced before edits.

### Diagnosis and demonstrated failure

- Backend `ImageSearchSessions.search()` calls actual `normalizeImageSuggestions()`: tag labels are `repository + " · " + tag`. Existing canonical bounds255/128 yield a maximum **386-character discovery label** and **405-character full tag reference**. Only the label failed the picker's256-character check; no reference grammar expansion was needed.
- Backend list `targetLabel` is `registry/repository@digest` (`server/api/src/ledger/ledger.ts:1471–1479`); status emits the same pinned reference. Maximum public pinned length is348. `src/shared/api/scans/scanTransport.ts` has no256 limit on list labels; its status reference decoder already accepts this canonical length. Both existing decoders pass a348-character pinned-target control, so neither was patched.
- New `tests-vite/ui/scans/discoveryLabelBoundary.test.tsx` feeds injected Hub results through the real backend page generator/normalizer into the real mounted picker. Labels are not manually fabricated. Auth/runtime/eligibility are controlled fixtures, not live APIs. Before any production edit, the256-character positive control passed; **257- and386-character actual returned labels failed** at the missing-tag-button assertion after verified backend label/reference emission. `before-fix.log`:1 PASS/2 expected FAIL,8 unselected by the positive-case filter,5.82s. This was a reproduced product boundary, not a fixture/import failure or hypothetical length calculation.

### Minimal fix and validation

The sole production byte change is C:42 discovery-item `label.max(256)` → `label.max(255 + ' · '.length + 128)` (**386**). No exported label-bound constant exists; no dependency or new shared module was added. All reference/repository grammar, field types, reason256 limit, paging/cursor/generation checks, cross-repository identity, confirmation/session/admission guards and API shapes remain byte-identical.

Full new focused test file: **11/11 PASS**,0fail/skip,9.93s. It covers actual256/257/386 labels, explicit selection preserving full reference/case, fresh eligibility without consent/scan POST, and rejection of387-character/empty labels, reason257, tag129, repository256, cross-repository tags and inconsistent confirmation. Existing list/status348-character controls pass unchanged. Command: `./node_modules/.bin/vitest run --configLoader runner --no-cache --maxWorkers=1 --no-file-parallelism --reporter=verbose tests-vite/ui/scans/discoveryLabelBoundary.test.tsx`.

Exact source/new-test ESLint: **PASS/no diagnostics**. Root-tsconfig compiler API over those2 roots/import closure, noEmit/incremental=false/composite=false: **0 diagnostics**. Evidence: `test-results/completion20261111-account/label-boundary/{before-fix.log,after-fix.log,scoped-eslint.log,scoped-types.json,increment.patch,baseline-sha256.json,final-sha256.json}`.

Pre-existing dirty C/report bytes were copied before edits; exact full-source equality against baseline plus only that single replacement is verified. C SHA256 `c757b582b1bb110d3477cc58215cc0903c76d08bb903ee9204256a98eeb32a53`; new test `3a5e71065cc3cc9559648bcf40dc82113c49e30a886817cb1a59d57bfd52526e`. All123 protected-file hashes match, including the frozen3 UI maintenance files, websiteBList and previous backend fix/tests. No auth, styles/layout, backend production, API-shape, generic string-limit, dependency, Git, tracker/spec/status, network/provider/live, Docker or migration changes. Native Hub availability/viewport rendering/deployment are not claimed; parent coordinates deployment.
