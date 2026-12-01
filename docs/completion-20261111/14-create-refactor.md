# DIP-TASK-56 — Create separation, 2026-11-11

## Scope and baseline

Read exact task/comments/dependencies, `.flownix`, plan11 and React skills. No tracker/status/spec mutations. The parent-reported 23:33:45 deployed baseline was not independently inspected over HTTP.

Before edits, preserved **221 current source/test/config files**, not Git versions, under ignored `test-results/refactor56/baseline/`; hashes: `baseline-manifest.json`. Original page: **769 lines / 60,024 bytes**, SHA-256 `c757b582b1bb110d3477cc58215cc0903c76d08bb903ee9204256a98eeb32a53`.

## Implementation / metrics

Only existing production write: `src/pages/scans/ScanCreatePage.tsx`. Added three production files in `src/features/scans/create/`:

| Responsibility | Before | Final lines |
|---|---:|---:|
| Page composition + unchanged CSS imports | 769 | 9 |
| `scanCreateSchema.ts`: exact schemas, types, pure selection/repository projections | inline | 73 |
| `ScanCreateView.tsx`: typed, wrapperless existing JSX | inline | 311 |
| `useScanCreate.ts`: original mounted controller and RHF bindings | inline | 547 |

Total production lines **769 → 940**; explicit contracts add lines, not a claimed performance improvement. Stage1 page was 516 lines with effects still local. Only after stage1 tests/lint/types passed was the controller mechanically relocated into a hook called by that same page, inside the existing `LiveScanSession` keyed provider. No new key, wrapper, global engine or separate discovery lifecycle. `useImageDiscovery.ts` was deliberately not added.

Patterns, not business logic: autobrief `AskAiWidget/use-ask-ai-widget-view.ts` and `AskAiWidgetSession.tsx` (typed composition); metaopora `use-file-upload-form.ts` (RHF inside keyed lifetime), `use-transfer-report.ts` (projection), `transfers-characterization.test.tsx` (DOM evidence); opora `ProductCatalog.tsx`, `product-access-query.ts`, `login-form.control.ts` (view/schema ownership). Exact donor paths are recorded in plan11; no donor dependency/store/auth rules copied.

## AC evidence

- **PASS — characterization before extraction:** new `tests-vite/ui/scans/refactor/createParity.test.tsx`, 4 cases, 15 complete DOM/property/focus recordings and 7 inline snapshots. Only generated Radix IDs normalize; literal IDs/classes/ARIA/text/order stay exact. Request UUIDs are deterministic, not erased. Baseline test bytes frozen before extraction, unchanged thereafter; no post-extraction snapshot updates.
- **PASS — parity:** all 15 full DOM **and trace** JSON recordings byte-identical before/final. Includes pagination/focus, disclosures/dialog during deferred POST, consent reset, fresh preflight, uncertain receipt, StrictMode/remount/manual recovery/original key, abort-ignoring stale discovery, owner-key remount, demo rejection. Main trace: 3 runtime GET + 3 catalog GET + 4 eligibility POST + 1 create POST. StrictMode/remount: 12 runtime GET + 4 eligibility POST + 2 identical-key creates. Demo: zero requests.
- **PASS — static preservation:** `extraction-verification.json`: all **54 hook calls**, including **9 effect/layout-effect calls**, exact bodies/dependencies/order; four schema initializers and seven controller functions exact. Entire JSX byte-identical except explicit handler/registration relocations. View owns zero controller hooks. Label386/grammar, 350ms discovery debounce, 15s deadline, 150ms eligibility scheduling, quiet countdown, runtime key and all mounted/session/focus/consent guards retained.
- **PASS — focused tests:** baseline **60/60 (37.46s)**; stage1 **60/60 (37.35s)**; final **60/60 (37.27s)**. Six files: new parity4, `task53RepositoryTags`19, `pendingCreateRemount`6, `sessionLaunchRecovery`19, `createCountdownAnnouncement`1, `discoveryLabelBoundary`11. Logs: `before-tests.log`, `stage1-tests.log`, `after-tests.log`.

Command: `./node_modules/.bin/vitest run --configLoader runner --no-cache --maxWorkers=1 --no-file-parallelism --reporter=verbose` plus those six exact paths under `tests-vite/ui/scans/`; baseline alone used `--update` to establish new snapshots before production edits.

- **PASS — scoped ESLint / TypeScript:** before, stage1, final exit0, zero diagnostics. Exact-file ESLint; compiler API roots only owned files plus imports, root tsconfig, noEmit/nonincremental. Logs/scripts in `test-results/refactor56/`.
- **PASS — protected bytes:** three frozen tests, countdown, label-boundary and `websiteBList` unchanged. Concurrent changes observed in `ScanChatPanel.tsx` and other-agent-owned `ScanPages.test.tsx`; neither written nor reverted here. Initial broad inventory assertion flagged that concurrent ScanPages delta, not a test/behavior failure. Detailed attribution/hashes: `final-verification.json`.
- **UNVERIFIED / parent gates:** independent review, browser/pixel/responsive comparison, production bundle measurements and deployment. No full suite/build, Git, Docker, live service, credentials, provider/network calls or migrations. No observed scoped behavior drift; do not treat unit parity as deployment acceptance.
