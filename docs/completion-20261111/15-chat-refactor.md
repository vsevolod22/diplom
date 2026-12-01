# DIP-TASK-57 — Chat separation, 2026-11-11

## Scope and outcome
Implemented the chat lane only; this is NOT a claim that all frontend refactoring or task acceptance is complete.
Read exact TASK57, its AC, `.flownix`, React skills, plan11 and donor source patterns.
No tracker/status/spec/Git/deploy/Docker/live/network/provider operations; parent owns review/deployment/status.

Production writes:
- `src/features/scans/ScanChatPanel.tsx`: 1067 → 28 lines; original session/report/preferences-keyed shell retained.
- `src/features/scans/chat/chatPresentation.ts`: 147 lines; pure copy/labels/input/connection projections and snapshot types.
- `src/features/scans/chat/ChatView.tsx`: 507 lines; typed wrapperless rendering, source disclosures, original lazy composer.
- `src/features/scans/chat/useScanChat.ts`: 461 lines; local state/refs/operations, inside SAME keyed `ChatScope`.
New test only: `tests-vite/ui/scans/refactor/chatParity.test.tsx` (466 lines).
Existing tests were read/run only. No CSS/widget/editor/summary/shared API/backend/dependency changes.

## Baseline and staged gate
Before production edits, copied current dirty bytes to `test-results/refactor57/ScanChatPanel.before.tsx`.
Original: 56882 bytes / 1067 lines; SHA-256 `367ff3836d93d7c5b18f86a27390de5c70322efa9732033d3d505b80914fb578`.
`baseline-manifest.json` records selected existing-test hashes; final verification confirms all unchanged.
Characterization goldens were captured against original production, then verified without updates.
Stage1 extracted pure projections/view, keeping operations/effects in place: parity 8/8, same existing outcomes, TS/lint PASS.
Only after that gate, Stage2 mechanically extracted controller; parity again 8/8, no golden updates.
No generic state engine, global authority, new retry behavior or donor business logic was introduced.

Donor patterns, not code/behavior migration:
- `oldstartup/autobrief/src/features/ai-chat/modules/AskAiWidget/use-ask-ai-widget-view.ts:33–85`: controller/view composition, NOT its open-gated reads/streaming/session logic.
- `oldstartup/metaopora-new/web/src/features/workspaces/modules/transfers/model/form/use-file-upload-form.ts:10–37`: controller hook stays beneath original keyed boundary.

## Acceptance evidence
| Area | Result | Evidence |
|---|---|---|
| DOM/ARIA/classes/text/source IDs/lazy placement | PASS, characterized states | 20 full normalized DOM checkpoints byte-identical; only generated React/Radix ID tokens/references normalized |
| GET-only closed preload, StrictMode, retained mount/draft | PASS | ordered traces + widget close/reopen identity; no normal refresh/stop restored |
| Explicit question/decision, UTF-8, source and usage disclosures | PASS | exact POST bodies/counts; source-page reads/cache trace; 2049-byte blocker; free/paid/unknown-readiness dialogs; counters/receipt |
| Owner/preferences fences and pending/scroll/focus rules | PASS within test scope | ignoring-abort late owner response hidden; fresh-owner GETs; preference reset; click-time authority; retry is draft-only; followLatest opt-out |
| Guard/effect/reset semantics | PASS, mechanical check | controller body, readiness guard, policy fence, keyed wrapper, SourceList and JSX byte-identical to original segments |
| Scoped TypeScript + ESLint | PASS | final `stage2-types.log`, empty `stage2-eslint.log`; imports compiled transitively, no build output |
| Existing maintained focused tests | PASS 30/30 | preload2, failure-history14, usage2, composer lifecycle/selection-adapter12 |
| Existing widget/source suites | FAIL, unchanged baseline debt | widget9 + source4 fail before AND after both stages; exact title/status matrix unchanged |
| Real BlockNote/viewport pixels; independent review | UNVERIFIED | Chromium qualification requires a loopback fixture server; not run under no-network boundary. Independent reviewer/parent still required |

## Existing debt / limits
Widget failures assume no closed preload or select removed “Обновить историю”. Source failures expect superseded source structure/copy or removed refresh controls.
Did not edit these tests, weaken production guards or restore rejected UI to make them green.
No new production bug was observed in this bounded evidence; this is not exhaustive behavioral/pixel proof.
The editor adapter proves lifecycle/controlled focus routing, not real ProseMirror geometry/selection.
No full suite, build, live service or paid call was run. Accepted landing/UI design remains outside this writeset.

## Reproduction / handoff
All local evidence is ignored under `test-results/refactor57/`:
- `baseline-existing.json`, `baseline-parity*.json`, baseline DOM and raw source;
- `stage1-*.json`, `stage2-parity.json`, `stage2-existing.json`, stage2 DOM;
- `verification.json`: 9 mechanical checks PASS, 20 DOM comparisons PASS, line counts and unchanged existing outcomes.
Runner explicitly includes only named tests, disables config/env loading/cache/watch and uses one worker.
`node test-results/refactor57/check.mjs stage2-parity parity` → 8 PASS.
`node test-results/refactor57/check.mjs stage2-existing existing` → 30 PASS / 13 known FAIL (exit1).
`node test-results/refactor57/types.mjs stage2` → scoped TS PASS.
Scoped ESLint ran only the four production files and new parity test → exit0.
Parent: independent review and authorized isolated real-editor/pixel verification before acceptance/deploy; task status unchanged here.
