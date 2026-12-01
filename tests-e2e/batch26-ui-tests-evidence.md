# Batch26 independent offline UI tests

Exact work `844c12c7-191d-4e8f-9f0f-77cb89278feb`, run `357a3a39-f286-457d-88c0-71e7bf5f0eb7`, agent `batch26-ui-tests`.

## Scope / provenance

Only NEW `tests-vite/ui/scans/chatBatch26.test.tsx` and `tests-e2e/batch26-*` written. Production, existing tests/config/fixtures and shared APIs read-only. No deployment/live site/private-account/browser-state access, paid/provider calls, Docker, 8080, CVE, secrets, Git writes or node closure. Existing landing loader unchanged.

All results below are **offline/synthetic**, never native AI acceptance. Vitest uses injected synthetic fetch/client failures and immutable existing fixtures. Uninjected global fetch rejects. Browser serves a test-only entry using the real working-tree `ScanChatPanel` and production styles via an isolated Vite server with `envDir:false`, no proxy and same-server-only GET routing; all API/network mutations denied. Its data and identity are synthetic. No existing live browser profile used.

## Results actually executed

- New independent Vitest suite: **21/21 passed**.
- New suite + existing `openAiBrowser.test.tsx`: **57/57 passed** (21 new + 36 existing). Includes existing OpenAI contract/consent/accounting boundary tests, not real paid dispatch.
- Scoped TypeScript: `pnpm exec tsc --project tests-e2e/batch26-types.tsconfig.json` PASS.
- Scoped ESLint for new TSX/MJS files PASS. Prettier applied to own five new code/config files only; subsequent TypeScript/ESLint PASS.
- Isolated current-worktree browser: **24/24 checks** (8 at each 320/375/1280), zero horizontal overflow, 0 POST / 9 synthetic reads per viewport / 0 denied API/external requests / 0 application page errors. Contexts/browser and Vite closed.
- Final browser evidence: `tests-e2e/batch26-browser-50e5cfe3-d591-44e2-bb38-41d4252085fe/aggregate.json` and `synthetic-masked-{320,375,1280}.png`. Screenshots mask every article, textarea and input; all input data is additionally synthetic. Intentionally blocked Vite development websocket yields an expected Vite websocket diagnostic, excluded from application-error counts only for that exact message.

## New coverage

1. Persisted failed/cancelled/interrupted states distinct from pending; terminal remount uses authoritative history, no fabricated HTTP/provider/reason/refund claims, no automatic POST.
2. Pending disables send; mount/focus/online/history refresh never resends. Failed retry preparation copies a draft and focuses composer only, including direct OpenAI uncapped disclosure case; no paid POST.
3. Same-owner/report refresh retains explicitly stale history, draft, same textarea instance and focus; send/decision/retry controls disabled. Read cancellation copy does not claim generation.
4. SESSION/ACCESS/INVALID/STALE/history-unavailable/unknown failures hide prior history/sources and disable send. Identity/access failure clears question draft; unknown untrusted diagnostics not rendered.
5. New owner and different report reset prior view/draft; late old-owner result cannot republish. Changed policy clears old view before unconfirmed history completes.
6. Read cancellation and 45-second absolute metadata deadline clear private prior view and ignore late completion; no new question claimed/sent.
7. Completed answer remount and exact immutable rule/evidence/line source remain explicitly navigable.
8. Global history-capacity error does not blame current chat alone or tell user to delete history; no automatic retry.
9. Responsive checks, navigable exact sources, stale-view fencing, draft focus, read-copy and access hiding through actual React UI in browser at all three widths.

## Honest history and outstanding checks

- Initial new suite against prepatch: **12 passed / 6 failed**. Failures reproduced terminal generic wording (3), clearing history, missing stale retry control and capacity blame.
- Source arrival was observed before acceptance. Next result **17/18**; final failure was own deferred raw-context property order differing from actual decoder output. Corrected by `chatContextSchema.parse` in the synthetic fixture, without weakening assertions or changing production. Expanded suite then 21/21, paid regression57/57.
- Browser setup initially failed before app mount because own HTML end tag was malformed. Fixed own file only. Early setup-failure aggregate directories retained, not relabelled product failures/PASS. HMR/no-error instrumentation added during diagnosis.
- Initial own paid usage mock had incorrect TypeScript null/partial unavailable return; corrected to exact client return shape. Final scoped typecheck passed.
- Separate broader existing chat run: **87 passed / 16 failed across 103**. `tests-e2e/batch26-ui-regression.json` preserved. Existing `ScanChatPanel.test.tsx`2 failures: old alert retention after refresh; old read cancellation button name. `publicChatUi.test.tsx`14 failures: old initial read wording, 12 occurrences of obsolete `Дополнительно` expectation, old `К источнику` link expectation (categories overlap not inferred from counts). Most indicate stale presentation assertions; no pre-batch baseline was executed here, so not all are attributed to this patch. Existing tests are outside this lane's write scope and must be reconciled by coordinator. No full-suite-green claim.
- No backend migration/capacity/service test, full root build/lint, native deployment/provider/restart or semantic-fidelity acceptance. Browser fixture is a valid synthetic legacy-profile/free transport; direct OpenAI-specific interactions are in Vitest/36 existing OpenAI tests, not native paid-browser proof.

## Sampled source stability, not whole-tree freeze

Browser captured SHA-256 before and after; all three matched. This is a non-atomic sample, not a full dependency closure or release freeze:

- `src/features/scans/ScanChatPanel.tsx`: `8c0818b3d0d6b3672caa60aec8dc027597b080f8630414d51c208e97285676ec`
- `src/features/scans/scan-a1.css`: `69b6d27c1ff74f29e3be31b85af048a8a26e90965a839b43a27f14ef1eea84d4`
- `src/pages/scans/scan-detail-a1.css`: `b4f39d1a02e84ed4b745fd30198331c61b27fa4df9d9c1321b191fa1c1379b10`

## Reproduction commands

```sh
pnpm exec vitest run tests-vite/ui/scans/chatBatch26.test.tsx tests-vite/ui/scans/openAiBrowser.test.tsx --maxWorkers=1 --no-file-parallelism
pnpm exec tsc --project tests-e2e/batch26-types.tsconfig.json
pnpm exec eslint tests-vite/ui/scans/chatBatch26.test.tsx tests-e2e/batch26-chat.renderer.tsx tests-e2e/batch26-chat.mock.mjs
node tests-e2e/batch26-chat.mock.mjs
```

Each mock-browser invocation creates a unique new batch26 evidence directory and terminates. All historical failed result files retained.
