# Offline regression test maintenance — 2026-11-11

## Result and scope

**PASS: 6/6 owned files, 132/132 tests, 0 failed, 0 skipped.** Final exact-group run: 12.88s. Scoped ESLint and scoped `git diff --check` passed. This is an offline Vitest/jsdom regression package, not native-browser, provider, deployment or full-suite acceptance.

Authored changes are restricted to these six files under `tests-vite/ui/scans/`, plus this new handoff:

- `reportViewR2.test.tsx`
- `reportViewLabels.test.tsx`
- `openAiBrowser.test.tsx`
- `moduleapiBrowser.test.tsx`
- `chatBatch26.test.tsx`
- `chatUsageDisclosure.test.tsx`

Read `flownix-basics`, `.flownix`, `docs/product-experience-v2.md` §11 and `03-ai.md`. No tracker mutations or production-source edits. No full suite, build/typecheck, Git mutations, Docker, deployment, live/network/provider calls, environment/private data reads, or paid operations. Injected synthetic POSTs in tests are not provider requests. Existing dirty work was not reverted, staged or overwritten. Integration/deployment remains solely with the parent.

## Pre-edit byte baseline and retained evidence

Before editing, all six complete files were copied byte-for-byte into the confirmed ignored directory:

`test-results/completion20261111-testmaintenance/baseline/`

The same directory's `baseline-manifest.json` records UTC capture time, relative paths, byte lengths and SHA-256 hashes. `baseline-status.txt` records the already-dirty workspace; `baseline-owned.diff` is empty because these six files had no pre-existing modifications. No baseline was replaced with HEAD or with an edited file.

Full logs and JSON reports remain in `test-results/completion20261111-testmaintenance/`:

| Execution | Files / tests | Actual result | Evidence prefix |
|---|---|---|---|
| Original exact owned group | 6 / 128 | 92 pass, 36 fail | `baseline-` |
| First updated exact group | 6 / 128 | 117 pass, 11 fail | `updated-` |
| Targeted follow-up, R2 + OpenAI | 2 / 83 | 83 pass | `followup-` |
| Expanded exact group | 6 / 132 | 130 pass, 2 fail | `expanded-` |
| Final exact owned group | 6 / 132 | **132 pass** | `final-` |

Each prefix has `results.json` and `run.log`; `eslint.log` also records the scoped lint execution. Failed runs are retained, not represented as successful final evidence.

## Diagnosis of every original failure

The rows below expand to all **36** failing test instantiations in `baseline-results.json`. There were **10 report fixture/option failures, 23 removed-control failures, and 3 disclosure/source presentation failures**. No original case was skipped or deleted to obtain a pass.

| File / failed case(s) | Count | Root cause and repair; guards retained |
|---|---:|---|
| R2: vuln duplicate first page | 1 | A valid recovery fixture still echoed limit25 while the mounted report requests CVE7. Use seven-row fixtures and offset7. Duplicate rejection and cursor-free first-page recovery remain required. |
| R2: vuln exact400 `INVALID_PAGINATION`, `INVALID_REPORT_QUERY` | 2 | Same invalid initial limit25 fixture, then the old text next-button selector. Use CVE7 and scoped numbered-navigation controls. Clear old rows/navigation, preserve exact error classification and recover without cursor. |
| R2: vuln duplicate/overlap unseen continuation | 2 | Same initial fixture mismatch; continuation was offset25 instead of7. Align coordinates and use a synthetic report-v1 cursor. Duplicate/overlap still invalidate the entire confirmed history. |
| R2: vuln retained C4 → `INVALID_PAGINATION`, `INVALID_REPORT_QUERY`, duplicate | 3 | Same CVE7 mismatch prevented reaching the corruption path. Keep fixed query/snapshot hashes in the cursor, navigate page2/previous, and retain all C4 historical-data clearing and cursor-free recovery assertions. |
| R2: ordinary503 and failed C4 recovery | 1 | Same old page size/navigation assumptions. Seven-row first/page2 fixtures now reach the intended path; allowed snapshot retention, retrying the attempted cursor, disabled navigation after C4, and first-page reset remain checked. |
| Labels: all option values and payloads | 1 | Expected `[5,10,25,50]`, but the contract also supports7. Assert the full exact `[5,7,10,25,50]` option set and every payload. Keep standalone control coverage and separately test the report's fixed CVE7 presentation. |
| Batch26: authoritative pending | 1 | Removed normal refresh button. Use the same-scope client-reconnection seam after focus/online events; pending still disables mutation and sends zero POSTs. Assert normal refresh/stop controls are absent. |
| Batch26: same-owner stale snapshot/draft/focus | 1 | Removed refresh button and obsolete combined technical-summary label. Replace the injected client to restart the existing GET-only effect without changing report identity; open `Решения · 0`. Same editor node, draft/focus, stale warning and disabled Send/Save remain checked. Save is now proven enabled with a valid decision before the read, then disabled while pending. |
| Batch26: stale terminal retry during metadata read | 1 | Removed refresh button. Same-scope client replacement exercises the read; disabled retry is clicked and must neither replace the draft nor dispatch. |
| Batch26: read failure `SESSION`, `ACCESS`, `INVALID`, `STALE`, `LLM_HISTORY_UNAVAILABLE`, unknown error | 6 | Removed refresh button prevented all six failure branches. Gate the same-scope reconnect and reject it with each original error. Private history/sources disappear, access/session drafts clear, Send disables, internal error text stays hidden and POST count remains zero. |
| Batch26: owner change during ignored-abort read | 1 | Removed refresh button. Start the gated read through client replacement, then change the owner. Immediate draft/history reset and late old-owner suppression remain required, with zero POSTs. |
| Batch26: completed answer and immutable source after remount | 1 | Test explicitly prohibited native `details`, contrary to the integrated UX. Assert outer and per-item native disclosures start closed, open both, then verify the exact source ID, provenance, rule, evidence reference and line. Both mounts remain zero-POST. |
| Batch26: capacity failure | 1 | Removed normal refresh button. Exercise the retained error-only `Повторить загрузку` instead; require successful history recovery, honest shared-capacity copy, no deletion/refund claims and zero POSTs. |
| Batch26: metadata cancel | 1 | Manual cancel control intentionally removed. Replace that obsolete action with actual unmount cancellation: inspect the aborted signal, reopen an empty report and resolve the old ignored-abort promise. It must not publish private old history/sources/draft or send any POST. This is not a claim that a manual cancel button exists. |
| Batch26: metadata deadline | 1 | Removed refresh/cancel UI assumptions. Start a same-scope gated reconnect and advance the real operation's 45s bound. History hides, Send disables, error says read-only/no question sent, and late resolution cannot publish. |
| Batch26: changed policy before history finishes | 1 | Removed refresh button. Reconnect the injected client after policy drift; old history must disappear before the deferred history rejects. Zero-POST assertion remains. |
| Batch26: paid disclosure + draft-only retry | 1 | Full conditions moved from an inline summary into the existing usage modal; unmounted conditions cannot be queried as hidden inline content. Assert essential paid/uncapped/transfer/estimate/retention terms inline, inspect full OpenAI conditions in the modal, close it, then prepare the failed question without a paid POST. |
| ModuleAPI: typing/GET, explicit Send, durable reload | 1 | Shared helper waited for removed refresh button; inline disclosure and receipt queries also targeted the old location. Wait for `aria-busy=false`, inspect full conditions/receipt in the usage modal, then genuinely unmount/remount to read durable history. Exactly one POST and exact consent/report wire remain required; remount must add one history GET and display the saved answer. |
| ModuleAPI: substituted OpenAI/provider-reported receipt | 2 | Same removed-button helper blocked both rejection cases. Use settled region state; substituted receipts still fail closed without answer publication or retry, with exactly one original POST. |
| ModuleAPI: ready OpenAI cannot authorize ModuleAPI | 1 | Same helper. Provider mismatch still disables Send and performs zero POSTs. |
| ModuleAPI: policy changed after displayed consent | 1 | Same helper. Policy drift is still fenced before POST. |
| ModuleAPI: explicit failure, focus/reload/history GET | 1 | Same helper plus obsolete refresh/disclosure actions. Reopen the report, require no automatic resend or answer, and inspect current ModuleAPI conditions in the usage modal. Original one-POST guard remains. |
| OpenAI: paid uncapped chat `ndjson`, `json`, timeout | 3 | Removed-button helper, old inline disclosure summary, and deleted standalone opt-in sentence. Wait for settled region, verify essential terms inline/full conditions in modal, and assert actual explicit wire consent instead of the absent sentence. A saved generic free opt-in/typing/modal opening sends zero POSTs; Send sends exactly one with exact epoch/revision/report/policy/question. Provider-receipt rejection, timeout and non-publication guards remain. No summary grant is minted. |
| Usage disclosure: lifetime budget/retention/owner loss | 1 | Compact inline wording now says `ModuleAPI · платно`, `$5 на аккаунт за всё время`, `Хранение/обучение неизвестны`. Assert those exact facts plus estimate≠invoice, retaining blocked-send, transfer, nonzero/unknown accounting, full modal disclosure, owner-loss closure and GET-only assertions. |

### Additional failures exposed during maintenance

The first updated run reached **8** previously masked R2 cases that still targeted `Далее · Уязвимости · сверху` instead of the numbered navigator. The new navigator also correctly rejects the previous opaque synthetic cursor. The fixture now supplies explicit synthetic `{v:1,q,r,o}` report-v1 coordinates; no production normalizer or backend code generates expected response metadata. The same run reached **3** OpenAI cases with the absent standalone opt-in sentence; they now test explicit wire consent and zero sends before the action.

The expanded run's **2** failures were in newly added count assertions: querying every descendant `listitem` also counted nested action bullets (21 instead of7). Correct the selector to direct finding-list children (`:scope > li`), not the expected count. Both pages still must contain exactly7 findings.

## Added regression protection

Four new test cases supplement the original128:

1. Exact7 finding rows on pages1/2, row ranges1–7/8–14, numbered page identity, unchanged synthetic query/snapshot hashes, requested `view=report-v1&limit=7`, offset7 and unchanged total pagination.
2. A mismatched limit25 response is rejected and cleared; retry requests page1 with limit7 and confirms exactly7 rows.
3. The actual report hides variable page-size selection, labels its fixed7 size and retains limit7 in exact sort/severity payloads.
4. A failed initial report history read retains only the explicit error retry. Retry makes exactly one history GET, no POST, restores the saved question and removes the error/retry control. Normal refresh/stop controls remain absent.

The client-replacement seam is dependency-level coverage of an existing GET-only effect, not a new user-facing refresh feature. User-facing reload coverage uses actual report remounts; minimizing the existing mounted widget is not misrepresented as reload.

## Final reproducible command

Run from the repository root:

```sh
pnpm exec vitest run --no-cache --maxWorkers=1 --no-file-parallelism \
  --reporter=default --reporter=json \
  --outputFile=test-results/completion20261111-testmaintenance/final-results.json \
  tests-vite/ui/scans/reportViewR2.test.tsx \
  tests-vite/ui/scans/reportViewLabels.test.tsx \
  tests-vite/ui/scans/openAiBrowser.test.tsx \
  tests-vite/ui/scans/moduleapiBrowser.test.tsx \
  tests-vite/ui/scans/chatBatch26.test.tsx \
  tests-vite/ui/scans/chatUsageDisclosure.test.tsx
```

| File | Final passing tests |
|---|---:|
| reportViewR2 | 47 |
| reportViewLabels | 2 |
| openAiBrowser | 38 |
| moduleapiBrowser | 21 |
| chatBatch26 | 22 |
| chatUsageDisclosure | 2 |
| **Total** | **132** |

## Remaining issues and parent boundary

- **No remaining failures in this exact owned regression package.** No new production defect was required to explain/fix these36 failures; production source was not changed to satisfy a test.
- The saved-matching-summary-consent mount/generation concern in `03-ai.md` remains unresolved by this lane. In particular, the unmodified ModuleAPI summary test still characterizes that older behavior. Passing these tests does not settle the passive-recovery policy conflict or authorize changing consent behavior.
- Unowned suites, real-provider outcomes, deployment/readiness, native browser geometry/accessibility and end-to-end retention remain outside this evidence. This package does not turn the earlier audit into blanket qualification or close any tracker task.

## Authorized follow-up: localized scan announcements

The user extended this lane only to three expectations in `tests-vite/ui/scans/ScanPages.test.tsx` (lines417/419/437 at edit time), plus this appended report. Before editing, the complete 45,552-byte file was saved as `test-results/completion20261111-testmaintenance/baseline/ScanPages.test.tsx`; `scanpages-baseline-manifest.json` records its hash and capture time. `scanpages-preexisting.diff` is empty. The baseline SHA-256 is `6ed2f517e063f50f93241088dd8e31eeda0782e1d1610d4f413eea4f8e95ab19`.

Only the expected text changed: `Этап скана: report` → `Этап скана: Проверка продолжается`. The synthetic input stage remains `report`. All100 snapshot-burst checks, initial silence, focus/selection, scroll position, terminal announcement/stability, and cross-scan reset/silence assertions remain unchanged. Full-file byte comparison against the baseline verifies exactly these three replacements and no other edits.

Ran only these two tests via the name filter below, both before and after the edit:

- `announces only stage and terminal transitions during fixture snapshot bursts without moving focus or scroll`
- `does not announce initial snapshot or reuse a prior scan announcement after scanId changes`

Baseline: **2 failed, 36 excluded by name filter**; both received the localized text while expecting raw `report`. Final: **2 passed, 0 failed, 36 excluded by name filter**, 1.24s. The remaining36 tests were not executed; this is not a full `ScanPages` pass. The earlier six-file132-test package was not rerun for this three-string follow-up.

```sh
pnpm exec vitest run --no-cache --maxWorkers=1 --no-file-parallelism \
  --reporter=default --reporter=json \
  --outputFile=test-results/completion20261111-testmaintenance/scanpages-final-results.json \
  tests-vite/ui/scans/ScanPages.test.tsx \
  --testNamePattern '(announces only stage and terminal transitions during fixture snapshot bursts without moving focus or scroll|does not announce initial snapshot or reuse a prior scan announcement after scanId changes)$'
```

Both executions are retained as `scanpages-baseline-{results.json,run.log}` and `scanpages-final-{results.json,run.log}` in the ignored evidence directory. Scoped whitespace validation passed. No production source, other tests, tracker state, environment or deployment was changed in this follow-up.

## TASK2 follow-up: full ScanPages regression maintenance

### Scope, baseline and actual results

The user subsequently authorized the **whole `ScanPages.test.tsx` group**, not the full suite. This follow-up edits only that test file and appends this section. The earlier three localized-announcement expectations were already present and are preserved. The accepted workbench/report/create UX was not rolled back to satisfy old tests; concurrent Create/Chat refactoring was not edited by this lane.

Before these edits, the complete current file was saved to `test-results/completion20261111-testmaintenance/scanpages-full/ScanPages.baseline.test.tsx`: **45,657 bytes**, SHA-256 **`7d14e41dc404dd2e9282f6a9bce4e8c0d3bdd4538e27b641ee9b73db24af2468`**. `baseline-manifest.json` records capture time; `preexisting.diff` preserves the earlier three replacements relative to Git. The existing report was also copied to `09-report.baseline.md`, so append-only report preservation can be checked. No earlier evidence was overwritten.

| Whole-file execution | Passed | Failed | Skipped | Duration |
|---|---:|---:|---:|---:|
| Current-UX baseline, before editing | 11 | **27** | 0 | 9.95s |
| First maintenance pass | 32 | 6 | 0 | 4.05s |
| Follow-up | **38** | **0** | **0** | 3.35s |
| Final full-file confirmation | **38** | **0** | **0** | **2.86s** |

Each execution is retained as `{baseline,updated,followup,final}-{results.json,run.log}` in `scanpages-full/`. Scoped `pnpm exec eslint tests-vite/ui/scans/ScanPages.test.tsx` and scoped whitespace checks passed. No test was deleted, skipped or replaced with a snapshot; the original38 expanded cases remain38. Three titles now describe the accepted UI: state-area row activation instead of progress-area activation, limits in the information dialog, and metadata in the information dialog.

### Every baseline failure, separated from production semantics

IDs below follow the27 failing instances in `scanpages-full/baseline-results.json`. All were stale presentation/setup expectations; **no production defect was needed to explain them**. That verdict is scoped to these failures, not a claim that the product has no bugs.

| IDs / original failing case(s) | Diagnosis and concrete repair | Meaningful guards retained or strengthened |
|---|---|---|
| **1 — active-row polling through completion** | Accepted history rows no longer embed `ScanProgressPanel` or percentages. Assert the exact active state and localized stage detail, then authoritative `Завершён`; require no progressbar, percentage, fabricated estimate or ETA. | One list call, one status call, no overlapping slow poll, exact scanId/AbortSignal, unchanged link node/focus, no local1s timer, no further polling after completion. The obsolete100% **list** copy is not restored; detail-progress contracts are separate. |
| **2–3 — queued/cancelling polling and empty reload** | The old progress group and `Обновить список сначала` are absent. Inspect the actual row's exact `В очереди`/`Отменяем проверку` detail and use `Обновить список`. | One active-row GET; exact argument; exactly two list calls after manual reload; confirmed empty state; no continued GET during60s. |
| **4–7 — terminal-only completed/partial/failed/cancelled lists** | Removed progress group. Require each exact terminal badge and no progressbar/percentage on the linked row. | All four original terminal cases remain; one list call, zero status GETs over60s. |
| **8–9 — polling HTTP401/403 with cached running row** | Removed progressbar plus updated403 wording. Establish the visible running link, then require distinct401/403 error wording and removal of that exact private row. | Cached rows cannot survive access loss; no progressbar; one list call and one GET even after60s. This is stronger than merely finding no now-obsolete progressbar. |
| **10 — list capability/access becomes unavailable** | Removed progressbar/group. Check actual running link before capability loss, then require the link itself to disappear. | Unavailable≠empty text, no private row/progressbar, no additional list read or GET. |
| **11 — static demo fixtures do not poll/read live list** | Removed progress group. Assert actual demo row, `Выполняется` and `Поиск секретов`, with no progressbar. | Exactly one fixture page call and zero live-list calls over60s. |
| **12 — demo labels / partial is not0CVE or100%** | Global demo note was restyled; terminal progress is intentionally collapsed; digest/platform confirmation moved to `Данные проверки`. Match the exact demo note, open terminal details, inspect exact unconfirmed target data in the modal, then close it. | Completion≠safety note count, incomplete per-check semantics, unknown target, no demo cancellation, no0CVE, no100%, no raw `secretValue`. |
| **13 — filtered-zero vs empty/unsupported** | `SECRET_DETECTED` appears both in the inline rule and collapsed technical text. Wait for the named secrets region and select its exact visible `code`, not an ambiguous body-wide regex. | Filtered-empty copy, explicit reset, original rule returns after reset, unsupported coverage remains distinct from zero. |
| **14 — demo records explicitly marked** | Old uppercase demo banner copy was replaced by a global `role=note`. Assert its entire actual text. | Demo image remains explicitly synthetic; no relabelling as a real result. |
| **15 — ordered records/links/facts without decorative animation** | New `.workbench-v2__records`/`__record` markup, status badges and metadata replace progress panels; the per-row demo sentence was intentionally removed in favor of the global note (§7.62). | Ordered direct rows, visible DOM, heading/ARIA identity, exact demo hrefs, one native link per row, no nested interactive control, explicit status and scan ID metadata, no percentage or opacity0 hiding. Demo marking is covered by the global-note cases, not silently discarded. |
| **16 — whole record via progress area** | That area no longer exists. The corresponding instance now activates the status badge, the actual non-title area of the same native link. | All three activation instances remain: title, state area and keyboard. Each must navigate to the original exact destination; keyboard focus assertion remains. Modified/middle-click behavior is unchanged. |
| **17 — coverage outcomes/reasons/metadata** | `Подробности · что удалось проверить` is now `Исходы и ограничения проверок`, open by default. Assert that open state rather than clicking and accidentally closing the coverage. | All five exact outcome labels/data attributes, exact tile count, reason placement, hidden technical reason, decorative icon semantics, no misleading badges, exact checks/policy/scanner/DB metadata, native open/close toggling and one safety note. |
| **18 — compact report** | The accepted single pageh1 is `Отчёт по образу`; coverage disclosure has the new name/default-open state. | Require exactly oneh1, no decorative reading card/divider or AI summary heading in demo, incomplete results and accessible failed-check reason. |
| **19 — category filter keyboard/focus** | Same duplicate rule text as case13. Await the region and query exact visible inline `code`. | Select identity/focus, selection value, Escape behavior, empty-filter result, restored original rule, no new dialog. |
| **20 — scope and launch limits disclosure** | The public DockerHub/Linux scope is inline; detailed limits are in the accepted existing `Ограничения проверки` modal, not native `details`. | Exact publicHub/Linuxamd64/image scope, original size/time/eligibility limit facts, real open/close, added Escape/focus-return, correct vulnerability checkbox value, disabled demo launch and zero fetches. |
| **21 — collapsed metadata must not hide failures** | Coverage remains open; terminal progress remains collapsed; report facts use `Данные проверки` modal. | Failed reason visible before/after metadata inspection, default-collapsed terminal details, exact report ID/state inside the modal, Escape/focus-return. |
| **22 — canonical input/check errors and stale ARIA** | Checks legend is `2 Проверки`; checkbox accessible labels now combine title/helper without the old ` · ` separator. Update only those selectors. | Invalid URL + empty checks still produce exactly two alerts, correct `aria-invalid`, descriptions/error IDs, actual error content, no cross-wired picker ARIA, and complete clearing after valid input/check restoration. Zero fetches remains required. |
| **23 — live cancellation confirmation/authoritative GET** | `Статус` is now a modal fact, not inline page text. Query the exact visible report state badge instead of opening a modal during the cancellation-focus scenario. | Entire confirmation focus loop/Escape/cancel behavior, one POST despite double click, pending disablement, state remains running until separate GET, exact status-read counts, no intermediate results, no false0/100%, no additional POST. |
| **24–25 — lost cancellation response → cancelled/running GET** | Same relocated status fact. Assert the exact current report badge. | One POST, independent authoritative GET, cancelled hides false error/actions while running retains the manual-recheck error, no automatic POST on focus/online/invalidation, no results/SBOM/vuln reads. |
| **26 — confirmed SBOM demo create never networks** | Old `Состав образа ·` label removed. Open native `Тестовые образы`, select the example, then match the complete actual SBOM accessible label. | Require value`sbom`, checkbox actually selected, explicit target confirmation, launch still disabled and fetch never called. |
| **27 — fixture/unconfigured launch stays disabled** | Old vulnerability/SBOM names and inline private-registry sentence changed. Match complete current checkbox labels and exact inline public scope. | Correct `vuln`/`sbom` values, no Host checkbox, correct scope and disabled launch. Existing canonical-input validation is not weakened. |

The first updated run exposed six **test-maintenance** mistakes, not product defects: cases13/19 queried the region synchronously before its query-backed mount; cases20/22/26/27 assumed a whitespace separator between `<strong>` and `<small>`. The recorded accessible names concatenate those elements in jsdom. The tests now await the region and assert complete actual checkbox names plus canonical values. No source change was made to manufacture a separator.

### Preservation and evidence limits

- All original API call-count, exact scanId/AbortSignal, owner/access-loss, source/technical metadata, unknown/zero, demo/live, focus/scroll, announcement-burst/terminal/reset, and cancellation retry assertions remain substantive. New UI assertions use visibility/exact text/value checks, not snapshots or weaker truthiness substitutions. Existing unrelated `toBeTruthy` assertions were not mass-reformatted.
- The earlier three localized stage expectations remain byte-identical to this follow-up's baseline. No CVE pagination fixture needed adjustment in this file; the previous CVE7 regression package remains separate evidence.
- Full-file final command: `pnpm exec vitest run --no-cache --maxWorkers=1 --no-file-parallelism --reporter=default --reporter=json --outputFile=test-results/completion20261111-testmaintenance/scanpages-full/final-results.json tests-vite/ui/scans/ScanPages.test.tsx` — **38/38 PASS, no name filter, no skips**.
- `source-at-baseline.json` records public-source hashes for attribution; these are not a production freeze or deployment attestation. At the review check before final execution, none of the six observed source files had changed since this run's baseline. Concurrent refactors must preserve DOM; this lane neither overwrote nor integrated them.
- **Remaining failures in this file: zero.** No new production semantic bug was found in the27 failures. No full suite, native browser/SR, live/provider/network operation, Git mutation, tracker write or deployment was performed. The earlier132-test package was not rerun or combined into a fictitious single170-test execution. Parent integration and production-policy/audit caveats above remain open.

## Four-file chat UX regression debt: 52 failures resolved

### Scope, immutable baseline and exact executions

New user-authorized scope: only `tests-vite/ui/scans/{ScanChatWidget,reportSourceNavigationChat,chatRecoveryDrafts,publicChatUi}.test.tsx`, plus this appended report. Other agents' tests and the refactored production `chat/{useScanChat,ChatView,chatPresentation}` files were not edited. No production bug was required to explain the observed failures; this is not a claim of global product correctness.

All four complete pre-edit files and the prior report were copied into the confirmed ignored directory `test-results/completion20261111-testmaintenance/chat-ux-four/`. `baseline-manifest.json` records timestamp, paths, full byte sizes and SHA-256 hashes. `preexisting.diff` is empty; these four files were clean at handoff. Prior report sections and all earlier evidence are preserved.

| Owned file | Pre-edit bytes | SHA-256 |
|---|---:|---|
| ScanChatWidget | 10,331 | `d1f9a3aa3411c01891f67f9f626cdb16cc9c2001882be96f1f76ebd4c514c01b` |
| reportSourceNavigationChat | 6,327 | `afcd1275ea642a90d238f43f8273ceae9c2bc3b40517d1fe4c8ae04957305a50` |
| chatRecoveryDrafts | 20,254 | `2b0560c8719217d89d8c02fac97a17c605bede8191008b431323af109d389230` |
| publicChatUi | 32,931 | `bf5d8f690223275a058943b1ac20cf65e0631f2ba0e228c08379caa8d6e81a73` |

Exactly **three** focused executions, all of the same four-file group:

| Execution | Pass | Fail | Skip | Duration |
|---|---:|---:|---:|---:|
| Baseline, before edits | 7 | **52** | 0 | 48.62s |
| Updated expectations/setup | 58 | 1 | 0 | 6.17s |
| Final confirmation | **59** | **0** | **0** | **6.25s** |

Per-file final: **widget9/9, source-navigation4/4, decision-drafts18/18, public-chat28/28**. The baseline failures were respectively9,4,18,21. `baseline-`, `updated-` and `final-` each have `results.json` and `run.log`; `eslint.log` records scoped lint. No hidden fourth run or broader suite was used. The one intermediate failure was another old TEMP-card text expectation: identifier and non-CVE classification are now separate elements. Both exact facts are asserted separately, including after reload; the expected identifier/kind was not changed.

### Honest coverage adaptation: no replacement refresh/stop UI

Normal refresh/stop controls remain absent. The widget's original lazy-open expectation is superseded by the accepted **closed, mounted, GET-only preload** contract: the test waits for background completion while the editor/window are hidden, requires one history GET and two scanner-source page calls, then proves opening adds no reads. The obsolete zero-total-requests-before-open assertion is replaced by this positive preload/zero-mutation contract, not removed without a replacement.

The old imperative-refresh button scenarios are no longer user-reachable. They now use the already-supported injected-client dependency replacement to restart the actual GET connection effect **inside the same mounted report/owner/preferences scope**. This is deliberately labeled dependency-level reconnect coverage, not user-facing manual-refresh coverage. No hidden callback or restored button is added to production. In the draft-preservation cases, the exact decision textarea is checked by object identity, value and focus **before, during pending read, and after completion**; selected finding authorization must survive only when identity/content/fences match. A fresh remount with a new empty draft is not substituted for these assertions.

Error cases use the real error-only `Повторить загрузку` action, which retains the existing mounted draft and makes only GETs. Actual report remount remains the mechanism for durable citation reload. Widget minimize/reopen remains mounted and must not abort/resend the existing POST or add fresh reads.

### Every baseline failure

IDs are file-local assertion positions in `baseline-results.json`: W=widget, N=source navigation, D=decision drafts, U=public chat. Only failing U positions are listed; its other7 cases already passed. Together these rows cover all **52** failing instances, with no skipped/deleted case.

| Cases | Diagnosis / adaptation | Preserved acceptance boundary |
|---|---|---|
| **W1** | Old lazy mount/no-read contract contradicts accepted background preload. Require hidden mounted editor, one history GET, two source-page reads, GET-only requests and no extra read on ready opening. | Hidden window remains inaccessible until open; real open focuses the composer; no POST or provider invocation. |
| **W2** | Shared helper waited for removed refresh control. Wait for region `aria-busy=false`. | Minimize does not unmount; same input/value; launcher focus; reopening causes no reads. |
| **W3** | Same stale helper. | Escape restores launcher focus; keyboard reopening focuses editor. |
| **W4** | Same stale helper. | Minimized window does not intercept report Escape. |
| **W5** | Same stale helper. | Original in-flight signal remains un-aborted while minimized, same pending draft disabled, saved reply publishes on completion, exactly one POST across reopen. |
| **W6–W7** | Same helper, plus citation action now lives inside closed native outer/per-item source disclosures. Open both explicitly. | Navigation handler exactly once; successful navigation preserves report focus and dismisses window; refusal leaves it open. |
| **W8** | Same stale helper. | Exact2048/2049 UTF-8 boundary, invalid flag/disabled Send/zero POST, Markdown payload unchanged and exactly one explicit POST. |
| **W9** | New scope now immediately preloads another hidden panel rather than leaving no editor in the DOM. Require old input removal and closed window, then empty new input on opening. | Scope-key draft reset and widget lifecycle remain real; old draft is not carried into the new mounted scope. |
| **N1** | Test forbade native source details. Require closed outer/per-item disclosures, open both, then inspect canonical section link. | Exact href/category, visible section-not-exact-finding warning, one navigation, all GET-only, no translation/global fetch. |
| **N2** | Historical provenance sentence changed. Read actual historical warning after opening both disclosures and retain exact citation DOM identity. | Historical source remains readable but never renders a current-report navigation link or invokes reveal handler. |
| **N3** | Refresh/cancel controls removed. Same-scope dependency reconnect starts an actual blocked GET read. | Same focused question node/draft while pending; Send and source navigation unavailable; retained old link cannot dispatch; navigation restored only after successful read; zero POST/translation. |
| **N4** | Removed refresh button and old provenance selector. Fail the reconnect and query the current actual provenance text. | Prior source/link cleared rather than treated as fresh; clicking retained old link cannot dispatch; GET-only/no translation. The new text selector avoids a vacuously absent obsolete sentence. |
| **D1–D2** | Public/legacy readiness-TIMEOUT helper waited for refresh; readiness details moved to the usage modal, manual decisions to `Решения`. | Exactly one readiness/history read, authoritative failed turn visible, no alert on allowed TIMEOUT fallback, Send remains disabled/zero POST, full unknown-readiness notice and enabled manual-decision editor. |
| **D3–D4** | Successful same-scope refresh, revision unchanged/advanced: trigger dependency reconnect, not remount. | Actual textarea identity/value/focus survives pending read; Save disables while pending; exact selected finding retained; saved decision/payload has original source; draft/selection clear only after successful save. |
| **D5** | Shared helper/old combined details label. | Unrelated successful chat preserves the decision draft and checked source; exactly one chat POST, question clears after confirmed answer. |
| **D6–D7** | Public/legacy ABORTED, SESSION, ACCESS, REPORT_UNAVAILABLE and STALE matrix was blocked by helper. | Every original loop branch still fails closed, hides saved history/decision fields and disables Send, including direct form submit; zero POST. |
| **D8–D9** | Removed refresh-button disable/enable assertions. Inspect busy state and retained error retry instead. | Exact45s deadline, original signal abort, late readiness TIMEOUT cannot publish history, no decision/source exposure or Send permission, zero POST. |
| **D10–D11** | Failed metadata read/chat: dependency reconnect for the read branch; actual error-only retry for subsequent recovery. | Selected source authorization revoked even after later success; actual decision draft retained; saved payload has `findingIds:[]`, exactly one decision POST and no saved sources. |
| **D12–D13** | Changed epoch/policy refresh uses same-scope reconnect. | Draft retained, old selection cleared, final payload and persisted decision contain no previously authorized sources. |
| **D14** | Same-policy refresh with missing finding uses reconnect and re-verifies original transport pages. | Old ID absent, replacement source unchecked, draft survives, final `findingIds:[]` and empty sources. |
| **D15** | Public readiness TIMEOUT refresh uses same-scope dependency reconnect, not a fresh draft. | Two readiness/history reads and four actual secret-source page calls; original decision draft/selection retained after unchanged verification; Send disabled; manual save has exact original source and exactly one decision POST. |
| **D16** | Same-ID content drift refresh uses reconnect. | Changed rule remains a different authorization despite same findingId; old source label gone, new one unchecked, draft survives, zero POST before save and one source-free decision POST after it. |
| **D17–D18** | Shared helper/old combined details label. | Different owner and same-owner reauthentication both reset draft/source selection; fresh session starts empty and disabled, with zero POST. |
| **U1** | Removed refresh helper; receipt moved into the usage modal. Await settled controller, inspect actual receipt there, close modal before further input. | Two submits dispatch once; pending state, no optimistic answer, explicit second Send with exact revision/question/consent and two confirmed replies. |
| **U2** | Removed refresh helper. | Retry preparation only fills/focuses draft; no POST; explicit Send remains required. |
| **U3–U7** | Configuration/provider/unavailable/quota/no-evidence errors: removed normal refresh replaced by error-only retry. Redundant connection fallback is now intentionally silent when the detailed alert exists. | Original exact error patterns/private-diagnostic exclusions, disabled Send while unconfirmed, enabled retained draft after successful GET recovery, exactly one original POST. |
| **U10** | Unknown quota details moved to modal; compact unknown-not-zero notice remains inline. | Both inline and full modal descriptions stay honest; unknown is neither zero nor guaranteed admission. |
| **U11** | Duplicate-only failure now recovers through retained error retry. | No answer invented, focus triggers no read, explicit retry adds GETs but never invokes `client.chat` twice. |
| **U12** | Public scope facts moved to modal; selectable sources moved into native `Решения`/`Основания решения`. | All52 sources read through both exact cookie-transport endpoints, original CVE51/TEMP1 partition and Node-unknown caution; no `52 CVE` claim or POST. The collection transport's50-row page size is not incorrectly changed to report UI CVE7. |
| **U13** | Receipt/modal and nested citation details, with TEMP ID/classification now separate nodes. | Framed completion + matching durable history, exact citation ID/tabindex, TEMP not CVE, deb ecosystem, absent package/version/fix/advisory facts remain unknown, provenance, no inappropriate external/current-section link, reload retains exact source with total one POST. |
| **U16–U18** | Missing/unsafe key or blocked quota: readiness in usage modal, manual decisions in their own disclosure. | Original blocker pattern, no generation POST even on direct submit, but exactly one explicit manual-decision POST to the correct endpoint. |
| **U19** | History outage setup blockers now live in usage modal. | Retained readiness/history blocker visible despite context failure; private canary hidden, zero POST. |
| **U20** | Old model/consent inline summaries removed. Require essential free-profile/data-transfer/retention uncertainty inline and full model/provider/unverified-generation policy in modal. | No paid fallback, no false ZDR/no-storage claim, disabled empty Send, no legacy consent checkbox, all GET-only. |
| **U21** | Malformed readiness detail moved to modal. | Unknown readiness cannot authorize Send or reveal extra/private fields. |
| **U22** | Readiness recheck failure uses real error retry and modal diagnostics; no normal refresh. | Exact readiness checks2 then3; focus/online cannot add checks, same question retained through retry, no POST when key becomes missing. |
| **U23** | Absent-policy setup diagnostics moved to modal. | Owner history remains independent; configuration/provider blockers both visible, Send disabled and all GET-only. |
| **U27** | Wrong-report readiness detail moved to modal. | Existing report-revision mismatch still alerts, stays unknown and cannot enable Send. |
| **U28** | Unknown public-count/coverage facts moved to modal. | Unknown partition never rebuilt as checked0CVE/TEMP/DLA; unknown OS/Node coverage remains explicit; no secret-source read. |

### Preservation, result and boundaries

- No original call-count or source-selection assertion was loosened or removed except W1's explicitly superseded zero-read expectation. Other original `toHaveLength`, call-count/argument and checked/unchecked assertions are retained textually, with additional positive preload and pending-draft checks.
- Closed native disclosure setup now explicitly tests both source levels before asserting visible actions; current/historical/citation/source-content/epoch/policy/owner guards still run against the real controller and transport fixtures.
- **Final group:59/59 PASS; remaining failures in this scope:0.** This is not a root-UI/full-suite pass and is not subtracted from the parent's partial206-failure result as though they were one execution. No production edits, other test-file edits, Git/Flownix mutation, Docker, live/provider/paid call or deployment was performed. Parent owns integration and all unowned failures.

```sh
pnpm exec vitest run --no-cache --maxWorkers=1 --no-file-parallelism \
  --reporter=default --reporter=json \
  --outputFile=test-results/completion20261111-testmaintenance/chat-ux-four/final-results.json \
  tests-vite/ui/scans/ScanChatWidget.test.tsx \
  tests-vite/ui/scans/reportSourceNavigationChat.test.tsx \
  tests-vite/ui/scans/chatRecoveryDrafts.test.tsx \
  tests-vite/ui/scans/publicChatUi.test.tsx
```

## Follow-up reviewer17 §10: два generic-типа и один полный root run

### Ровно две type-only коррекции

После замечания reviewer17 §10 сохранены полные текущие байты двух разрешённых файлов и предыдущий report09 в новом ignored namespace:

`test-results/completion20261111-testmaintenance/within-typing-root-validation/`

Baseline совпадает с reviewed hashes: widget — `6f803a0d59ccbb851972a40c28e76d4423f6f92aef5e9c1d48643cc28a2a3ee3`, source navigation — `6f731d8a7206853060b88c2ce08cdc37919a2cd04138297881620b369013270e`. Размеры11,280 и8,110 bytes соответственно; `baseline-manifest.json` содержит timestamp/paths/hashes.

Изменены только два выражения:

- `ScanChatWidget.test.tsx:62`: `sources.querySelector<HTMLDetailsElement>('li > details')!`;
- `reportSourceNavigationChat.test.tsx:90`: то же generic-выражение.

Побайтовое сравнение с baseline подтверждает ровно по одной такой замене в каждом файле. Нет `any`, cast, новых non-null assertions, изменений DOM/setup/control/assertions или ослабления проверки. Эти две typing-точки устраняют причину шести TS2345 в последующих `within(item)`.

### Targeted runtime и scoped TypeScript — PASS

1. Два affected runtime-файла: **13/13 PASS,2 files,0fail/0skip, exit0**; raw результат в `targeted-results.json`, лог в `targeted-run.log`, точный command/exit/timing в `targeted-receipt.json`.
2. Scoped compiler-API check повторяет **те же пять roots**, что reviewer17: четыре maintained chat suites и unchanged `refactor/chatParity.test.tsx`. **1360 files в import closure,0diagnostics, exit0**; `noEmit:true`, `incremental:false`, `composite:false`, без tsbuildinfo/emit. Root config прочитан как TypeScript JSON; runtime/env/provider не запускаются. Скрипт, diagnostics receipt и лог: `scoped-typecheck.mjs`, `scoped-typecheck.json`, `scoped-typecheck.log`.

Reviewer17's six diagnostics здесь не выдаются за собственный baseline compiler run: это атрибутированное замечание; собственный повтор после двух generic-исправлений действительно дал0. Scope изменённых тестов остаётся ровно два файла.

### Единственный полный root Vitest — FAIL, не blanket GREEN

Из root `oldstartup/diplom` выполнен ровно **один** полный запуск:

```sh
pnpm exec vitest run --maxWorkers=2 --no-file-parallelism \
  --reporter=default --reporter=json \
  --outputFile=test-results/completion20261111-testmaintenance/within-typing-root-validation/root-results.json
```

Внешний bound — **900s**; runner ограничивает дочернюю process group890s, оставляя резерв для завершения и записи exit/evidence. Timeout не наступил. **Реальный child exit1 и runner exit1** сохранены без маскирующего successful trailing command. Vitest duration **245.61s**, wrapper elapsed **246.126s**.

| Фактическая метрика | Результат |
|---|---:|
| Test files | **88** |
| Passed files | **86** |
| Failed files | **2** |
| Tests total | **2071** |
| Passed tests | **2007** |
| Failed tests | **64** |
| Pending/skipped/todo | **0** |
| Exit code | **1** |

Raw JSON отдельно сообщает `numTotalTestSuites=148`, `numPassedTestSuites=145`, `numFailedTestSuites=3`. Эти reporter suite counters не подменяют количество файлов:88 `testResults` objects и raw console footer подтверждают именно86PASS/2FAIL files. Aggregate tests2071=2007+64 совпадает в JSON и raw log.

Большой JSON не выводился/не читался целиком в agent context: runner читает его блоками и декодирует по одному result object файла. Raw файлы сохранены: `root-run.log` (2,863,602 bytes), `root-results.json` (1,754,347 bytes). `root-receipt.json` содержит точную команду, process return code, timeout flag и timing. Компактные данные — `root-summary.json`, **`root-failures.md` со всеми64 точными cases**, `root-failure-inventory.json` с исходными полными именами и первыми diagnostics. В отображении длинный одинаковый synthetic Unicode-параметр обозначен точным `.repeat(N)`, а bidi control экранирован; исходные names сохранены в JSON inventory.

### Точный оставшийся write-out-of-scope долг

| Нередактированный файл | Fail cases | Что действительно наблюдалось |
|---|---:|---|
| `tests-vite/ui/scans/ScanChatPanel.test.tsx` | **57** |56 cases не проходят setup, ожидающий удалённую кнопку `Обновить историю`; case `a cancelled noncooperative snapshot cannot overwrite a newer refresh generation` ожидает удалённую `Отменить обновление истории`. Полный список57 названий/параметров — cases1–57 в `root-failures.md`. Это наблюдаемые selector failures; underlying recovery/owner/abort/consent guards не объявляются заново проверенными по неуспешному setup. |
| `tests-vite/ui/scans/scanShellNavigation.test.tsx` | **7** |Три `preserves all three live entries and the current link at ...` для `/scans`, `/demo/scans`, `/scans/new`: ожидается `/demo/scans` внутри основного nav, actual links `/scans`, `/scans/new`. Четыре `preserves compact navigation at ...` для `/demo/scans`, `/demo/scans/new`, `/scans`, `/scans/new`: ожидается `scan-shell__compact-nav`, actual `scan-shell__navigation`. Exact cases58–64 в inventory; raw locations56/75. |

Следовательно, сообщение о frozen passing остальных observed файлов не равно результату этого полного запуска: фактический root run остаётся красным на двух перечисленных файлах. Они **не изменены**. Нет дополнительного full run, расширения write set, попытки вернуть удалённый UI или изменения production ради зелёного отчёта. Два generic fix и scoped TypeScript технически PASS; full-root acceptance — **FAIL до отдельного согласованного исправления64 cases**. Git mutations/Flownix writes/Docker/live/provider/deploy не выполнялись.

## ScanChatPanel: отдельное разрешённое исправление57 stale cases

### Scope и неизменяемый baseline

После предыдущего root FAIL пользователь разрешил менять **только `tests-vite/ui/scans/ScanChatPanel.test.tsx`**, этот report append и новый evidence namespace. Production, `scanShellNavigation.test.tsx` и все другие тесты не менялись. Полный suite **не запускался повторно**, freeze разрешения нет.

До редактирования файл сохранён целиком: `test-results/completion20261111-testmaintenance/panel-ux-guards/ScanChatPanel.test.tsx`, **45,097 bytes**, SHA-256 **`352d77032cc99c190e05904f3ed5dbb1fed7d7e7ae43a4b045095fb377376472`**. Там же timestamp/path/hash manifest и предыдущий report09 для append-only проверки.

Исходные **0PASS/57FAIL** — **retained evidence предыдущего единственного root run**, не новый standalone baseline run этого этапа. Все57 exact case names и initial failures перенесены из его compact inventory в `baseline-failures-retained.json`. После baseline выполнен всего **один** targeted runtime run, то есть лимит≤3 не исчерпан и не превышен. Подготовительный replace-script один раз остановился на проверке ожидаемого числа замен **до записи теста**; счётчик исправлен, тесты тогда не запускались.

### Фактические проверки

| Проверка | Фактический результат |
|---|---|
| Весь `ScanChatPanel.test.tsx`, no name filter | **57/57 PASS,0FAIL/0skip/0todo, exit0** |
| Unhandled в runtime | **0**: Vitest exit0, raw log без unhandled/error markers |
| Bound/runtime | Child180s, outer195s; timeout=false, elapsed4.368s |
| Scoped TypeScript | **1 root +1350 import-closure files,0diagnostics, exit0**; noEmit/nonincremental/noncomposite |
| Scoped ESLint | **exit0**, diagnostics нет |

Точная runtime-команда:

```sh
pnpm exec vitest run --no-cache --maxWorkers=1 --no-file-parallelism \
  --reporter=default --reporter=json \
  --outputFile=test-results/completion20261111-testmaintenance/panel-ux-guards/run-1-results.json \
  tests-vite/ui/scans/ScanChatPanel.test.tsx
```

Она выполнена bounded runner командой `python3 test-results/completion20261111-testmaintenance/panel-ux-guards/run-targeted.py 1`, который не умеет запускать full root и не допускает больше трёх/повторных overwrite executions. Raw log — `run-1.log`; exact command/process status/aggregate/unhandled markers — `run-1-receipt.json`. Compiler-команда: `node test-results/completion20261111-testmaintenance/panel-ux-guards/scoped-typecheck.mjs`; результаты — `scoped-typecheck.{json,log}`. Scoped lint сохранён в `eslint.log`.

### Что адаптировано, а что не заменено пустыми assertions

- Общий helper ждёт реальный `aria-busy=false`, а не удалённый refresh button. Отсутствие normal refresh/cancel проверяется прямо. Panel mount по-прежнему автоматически делает только GET; вопрос не отправляется при mount/focus/typing.
- `Решения` и `Основания решения` открываются как реальные native disclosures. Receipt/model/provider/usage/report binding читаются внутри существующего `Данные и использование` modal; отсутствие receipt проверяется **в открытом modal**, а не становится vacuous PASS из-за отсутствующего portal. Оба уровня cited-source native details реально открываются перед проверками видимости, identity и навигации.
- Inline disclosure проверяет актуальный free-only/no-paid-fallback/transfer notice и **фактическую `no-storage` fixture declaration**, не старую copy про другой retention profile. Полный modal отдельно утверждает, что декларация/одобрение не доказывают соблюдение; реальные quota/remaining/admission/retention факты сохранены. Новый `scan-chat-send-label` включён в полный точный `aria-describedby` set; все IDs существуют.
- Обычные metadata rereads используют замену инъецированного client **в том же mounted owner/report/preferences scope**. Это запускает настоящий effect cleanup/GET reconnect и сохраняет реальные input nodes/drafts. Это **dependency-level coverage substitution**, не пользовательская refresh-команда. Error recovery использует существующий error-only `Повторить загрузку`; разрешённые durable reopen/remount scenarios остаются реальными remount.
- Удалённый Cancel button не возвращён. Его legacy scenarios теперь прерываются реальным cleanup при dependency replacement; проверяется actual aborted signal, а не только исчезновение текста. Keyboard-case сохраняет тот же input/value через reconnect и ровно один invocation. Pending-fetch case делает отдельный GET, который подтверждает server pending; поздний успешный HTTP body после client abort не публикует ни answer, ни receipt, draft не теряется, Send остаётся disabled и POST ровно один.
- Noncooperative snapshot case остаётся **одним mounted scope с двумя поколениями**, а не свежим пустым remount: старый ignored-abort context разрешается после публикации нового epoch, original signal aborted, оба history reads реально состоялись, старый вопрос отсутствует и modal по-прежнему показывает новый epoch.
- Framed Cancel substitution теперь названа `reconnect`. После partial usage/delta новый context GET намеренно gated: до его подтверждения нет answer, исходный POST signal aborted и **тот же draft node/value** сохранён. После отдельного GET может честно восстановиться уже durable completed answer, но receipt старого потока не публикуется и второго POST нет. Это не приписывается отменённому stream и не выдаётся за прежнюю UX Cancel-кнопку. Scan/session/error branches сохранены отдельно.
- Exact120s whole-operation/shared preflight+postflight budget и45s read deadline сохранены с сигналами44,999/45,000 и119,999/120,000. В45s case дополнительно доказаны тот же pending input/draft, read-only error и0POST. Owner/reauth, current-vs-historical source identity, fresh consent/mutation ID, CAS, unknown counts, inert Markdown, done/EOF/durable equality и backend diagnostic canaries не ослаблены.

### Test titles и точный case inventory

**Все57 expanded cases сохранены.44 titles не изменены;13 честно переименованы под текущую UI/coverage семантику.** Полная таблица57 `baseline title → final title`, с исходными literal параметрами в JSON: `test-title-map.md`, `test-title-map.json`, `final-test-titles.json`. Длинный `'я'.repeat(1025)` и bidi parameter в Markdown отображаются безопасно, literal name остаётся в JSON. IDs совпадают с предыдущим root inventory и порядком declaration.

| IDs / число | Итоговые test titles / параметры |
|---|---|
|1–3 /3 | `recovers a committed answer after an HTML 502 through GETs without repeating the paid POST`; `does not recover another mutation after uncertain delivery and never resends`; `shows an honest thinking indicator while the explicit chat request is pending` |
|4–6 /3 | `B2 %s explains saved-result scope without claiming unchecked results are safe`: partial, failed, cancelled |
|7–13 /7 | `B2 invalid question/decision explains rejection, keeps draft and sends no POST: %s`:2050-byte Unicode, URL, script markup, synthetic token,40-character sequence, CANARY, bidi-control text — те же7 fixtures/messages/byte limits |
|14 /1 | `cross-tab preference replacement aborts an explicit POST preflight synchronously, not only during React cleanup` |
|15 /1 | `opens history and composer automatically, exposes disclosure and never dispatches a question on mount or focus` |
|16 /1 | `supports a labelled keyboard composer; pending draft survives a dependency reconnect that aborts its single send` |
|17–21 /5 | Current question/one POST/late-page citations; fresh consent+mutation after error; verbatim historical English; same-owner reauthentication; provider-disabled manual decision with CAS/zero chat calls — точные неизменённые titles в map |
|22–26 /5 | `rechecks %s before dispatch, produces zero POST and resets consent`: revision, epoch, report, policy, disabled |
|27–36 /10 | `%s does not retry, echo diagnostics, remove findings or optimistically confirm anything`: LLM_HISTORY_CONFLICT, LLM_HISTORY_CAPACITY, LLM_CONTEXT_LIMIT, LLM_QUOTA_EXCEEDED, LLM_HISTORY_UNAVAILABLE, LLM_CONFIGURATION_UNAVAILABLE, LLM_PROVIDER_UNAVAILABLE, LLM_UNAVAILABLE, LLM_NO_EVIDENCE, LLM_REPORT_UNAVAILABLE |
|37–39 /3 | `shows classified provider HTTP %s from backend frames and recovers failed history through GET without repeating the question`:429,503,401; one original POST, failed-turn recovery and no automatic retry сохранены |
|40 /1 | `discard invalid current-report citation; historical sources are marked unresolved rather than current facts` |
|41 /1 | `dependency reconnect aborts the pending request and suppresses its late response while authoritative history still reports pending` |
|42 /1 | `whole chat operation is bounded at 120 seconds even when an injected client ignores abort` |
|43 /1 | `preflight and postflight reads share the same 120-second generation budget` |
|44 /1 | `passive dependency reconnect still stops at 45 seconds without losing its pending draft` |
|45 /1 | `scan A→B→A, owner switch and same-owner reauth never carry draft, consent or late answer`; A/B route and owner branch сохранены, separate same-owner durable reauth также case20 |
|46 /1 | `a dependency-aborted noncooperative snapshot cannot overwrite a newer reconnect generation` |
|47 /1 | `persisted pending state prevents overlapping chat/decision and is not polled or resent` |
|48 /1 | `policy change after completion withholds publication but recovers committed history through error-only GET retry` |
|49 /1 | `framed panel keeps partial nested fence inert/unpublished until done, EOF and full durable reply equality` |
|50–53 /4 | `framed panel refuses mismatching durable %s after valid done without optimistic confirmation`: reply, source, question, revision |
|54–57 /4 | `framed panel %s after partial usage/delta fences old delivery; only independent durable GET can recover it`: reconnect, scan, session, error; прежняя cancel-instance заменена описанным cleanup abort, не удалена |

Оригинальные call-count/argument assertions сохранены текстуально; единственная текстовая разница среди source-row count assertions — локальная переменная `sources → list`, точный `:scope > ul > li` count1 сохранён. Все новые abort/draft/POST/generation проверки — дополнительные ограничения. `increment.patch`, baseline и title map позволяют проверить это без доверия итоговой фразе PASS.

**Итог этого write scope:57/57 PASS, exit0, no unhandled; scoped TS0.** Production bug не потребовался для исправления; старые failures блокировали setup до исполнения meaningful branches, теперь они реально исполняются. Прежний полный root result64FAIL остаётся историческим результатом: математический пересчёт не подменяет новый root run. `scanShellNavigation.test.tsx` не изменялся и не перезапускался. Полный suite ждёт разрешения parent на freeze. Git/Flownix mutations, Docker, live/provider/paid calls и deploy не выполнялись.

## Финальный разрешённый full-root run после source/test freeze

Пользователь подтвердил freeze всех sources/tests и разрешил **ровно один** новый full-root запуск с `--maxWorkers=2 --no-file-parallelism`, child bound **900 секунд**. На этом этапе source/test edits не выполнялись. Предыдущий root FAIL остаётся историческим; ниже приведён новый **фактически выполненный** полный root результат, а не пересчёт отдельных targeted результатов.

### Команда, время и точный aggregate

Рабочая директория: `/Users/vsevolod/Documents/oldstartup/diplom`.

```sh
pnpm exec vitest run --no-cache --maxWorkers=2 --no-file-parallelism \
  --reporter=default --reporter=json \
  --outputFile=test-results/completion20261111-testmaintenance/final-root-freeze/results.json
```

Команда выполнена один раз через `python3 test-results/completion20261111-testmaintenance/final-root-freeze/run-once.py`. Runner создаёт exclusive `run-started.json` до запуска и отказывается от повторного выполнения, в том числе после ошибки/прерывания. Нет test-file/name filters, `.only`, retry run или другого повторного test execution на этом этапе.

| Показатель | Фактическое значение |
|---|---|
| Child/process exit | **0 / 0** |
| Test files — raw Vitest summary и `testResults` | **89 PASS / 0 FAIL / 89 total** |
| JSON test suites | **151 PASS / 0 FAIL / 0 pending / 151 total** |
| Tests | **2088 PASS / 0 FAIL / 0 pending / 0 todo / 2088 total** |
| JSON `success` | **true** |
| Unhandled | **0**: raw markers отсутствуют; JSON unhandled errors отсутствуют |
| Timeout | **false**; child bound900s, outer tool bound920s |
| Duration | Vitest raw summary **190.28s**; child wrapper elapsed **190.807s** |
| UTC execution window | `2026-11-11T02:14:06.004023+00:00` → `2026-11-11T02:17:16.911814+00:00` |

**151 JSON suites не равны числу файлов**: самостоятельный file inventory содержит89 файлов; raw summary также сообщает `Test Files 89 passed (89)`. Aggregate сохранён без нормализации в `receipt.json`. `failures.json` содержит пустые `failedCases` и `failedSuites`; скрытых failing cases/root causes для разбора в этом запуске нет.

Подтверждены именно в этом root run, без отдельных повторных прогонов:

| Frozen test file | PASS cases |
|---|---:|
| `tests-vite/ui/scans/scanShellNavigation.test.tsx` |18 |
| `tests-vite/ui/scans/ScanProgressPanel.test.tsx` |70 |
| `tests-vite/ui/scans/terminalAnnouncement.test.tsx` |18 |
| `tests-vite/ui/scans/refactor/questionLinkOpensChat.test.tsx` |7 |
| `tests-vite/ui/scans/refactor/chatParity.test.tsx` |8 |
| `tests-vite/ui/scans/ScanChatPanel.test.tsx` |57 |
| `tests-vite/ui/scans/ScanPages.test.tsx` |38 |

### Before/after source/test freeze

Перед запуском и сразу после завершения child сняты полные SHA-256 manifests: `freeze-before.json` и `freeze-after.json`. Они охватывают **1130 файлов**:572 production,305 test,235 support,18 configuration. Включены `src`, backend source/test trees, `tests-vite`, `tests-e2e`, public/scripts/deployment-support и перечисленные build/test/package config/lock files; точные roots/exclusions записаны в каждом manifest. Все89 реально исполненных test files присутствуют в обоих manifests.

Сравнение `freeze-comparison.json`: **0 added / 0 removed / 0 changed**, `unchanged=true`. Digest отсортированного списка path/kind/byte-count/SHA-256 одинаков до и после:

```text
c9a46a8cdf1f1aeba3053d1fdc094119b4cf05ac5b859c3065ad420f35dd155a
```

Manifest намеренно не читает environment/private/secret/trust stores и не охватывает зависимости, proof evidence, `dist`/build outputs, caches и `*.tsbuildinfo`: параллельные parent build/types не подменяются freeze-проверкой generated outputs. Symlinks не разыменовываются. Это проверка объявленных source/test/support roots, а не заявление о неизменности каждого байта всего рабочего каталога. Pre-existing dirty sources/tests сохранены байт-в-байт относительно непосредственно предзапускового freeze без Git/reset/stash.

### Evidence и границы приёмки

Все новые evidence находятся в **`test-results/completion20261111-testmaintenance/final-root-freeze/`**:

- `raw.log` — полный необрезанный stdout/stderr; `results.json` — исходный Vitest JSON,738143 bytes. Большой JSON не выводился целиком; извлечены aggregate, per-file statuses и failure inventory.
- `receipt.json` — exact argv, cwd, UTC timestamps, фактические child exit/bounds/elapsed, aggregate, no-unhandled и freeze comparison.
- `file-inventory.json`, `failures.json` —89 точных file results и пустой failure inventory.
- `freeze-before.json`, `freeze-after.json`, `freeze-comparison.json` — индивидуальные production/test/support/config hashes и сравнение.
- `09-report.before.md` — полный pre-append report baseline; `evidence-integrity.json` — evidence hashes и подтверждение append-only после этого дополнения.

**Итог: полный root Vitest PASS —89/89 файлов,2088/2088 тестов, exit0, no unhandled, source/test freeze сохранён.** Этот результат относится к root `vitest.config.ts` (`tests-vite` и `src` test/spec ts/tsx), а не к отдельным backend suites/E2E/deployment/live gates. Root run включает существующий isolated Chromium composer test; отдельный live/browser/provider/Docker/deploy запуск не выполнялся. Production/tests, Git и Flownix не менялись. Build и types на этом этапе принадлежат parent и здесь не запускались и не объявляются проверенными.
