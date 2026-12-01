# Frontend refactor proposal — 2026-11-11

## Scope / evidence
Research only; NEW GO after parent deploy.
Only this document written; no other mutations/runtime/network. Secrets/vendor/generated excluded.
Donor paths: `oldstartup/`-relative; proposed writes: diplom-relative.
Measured current files: ScanCreatePage769, ScanSummaryPanel761, ScanChatPanel1067, ScanDetailPage910 lines.
Problem: mixed rendering/orchestration/validation/lifetime guards, not length alone.

## Inspected patterns, NOT domain imports
- `autobrief/src/features/ai-chat/modules/AskAiWidget/use-ask-ai-widget-view.ts:33–85`: composes conversation/history/session/transport hooks.
- `autobrief/src/features/ai-chat/modules/AskAiWidget/AskAiWidgetSession.tsx:140–180`: typed views; no streaming/retry/session/style copying.
- `metaopora-new/web/src/features/workspaces/modules/transfers/model/form/use-file-upload-form.ts:10–37`: RHF inside keyed form delegates operations.
- `metaopora-new/web/src/features/workspaces/modules/transfers/model/flow/use-transfer-report.ts:16–54`: scope-aware projection separates query/commands.
- `opora-platform-web/src/features/product-access/ui/ProductCatalog.tsx`: typed callback-only view; `model/product-access-query.ts`: explicit query options, but mock-backed.
- `opora-platform-web/src/features/auth/model/form/login-form.control.ts`: schema/defaults/RHF ownership, not auth-rule/normalization/dependency migration.
- `metaopora-new/web/tests-vite/ui/refactoring/b/transfers-characterization.test.tsx:28–43`: DOM/class/ARIA characterization; normalize generated IDs only.

## Target architecture
Route/keyed shell → feature controller → typed view/pure projections.
RHF owns form fields; existing Query owns server snapshots; mounted controllers own operation/draft state.
Keep AbortController/generation/verified-source refs local; no global store, generic async engine or new library.
Retain good existing boundaries: `useScanListPages`, `scanProgressPresentation`, `EligibilityClient`, `ReportRemediation`.

## Disjoint proposed ownership
P = `src/features/scans/`; T = `tests-vite/ui/scans/refactor/`. New files are explicitly listed.

| Lane | Existing write | New exclusive files |
|---|---|---|
| A/Create | `src/pages/scans/ScanCreatePage.tsx` | P`create/scanCreateSchema.ts`, P`create/ScanCreateView.tsx`, P`create/useScanCreate.ts`, P`create/useImageDiscovery.ts`; T`createParity.test.tsx` |
| B/Summary | P`ScanSummaryPanel.tsx` | P`summary/SummaryView.tsx`, P`summary/summaryPresentation.ts`, P`summary/useScanSummary.ts`; T`summaryParity.test.tsx` |
| C/Chat | P`ScanChatPanel.tsx` | P`chat/ChatView.tsx`, P`chat/chatPresentation.ts`, P`chat/useScanChat.ts`; T`chatParity.test.tsx` |

1. Per lane: characterize current baseline, then extract pure schema/projections and wrapperless JSX; effects stay put.
2. Separate review/GO: mechanically extract controller inside SAME keyed child; A extracts discovery only after create parity.
No shared-file ownership; direct imports, no cross-lane barrels. Existing tests are read/run-only unless separately assigned.
Detail/pager/navigation, shell/widget/editor, CSS/landing, shared API/session/preferences, backend/config remain untouched initially.

## Before → after invariants
- Identical tags/order/classes/text/IDs/ARIA, selectors including `:has`, dialogs/disclosures, focus/scroll and lazy/mount boundaries.
- Same owner/session/report/preferences keys; no private-data flash or moving hooks above reset boundary.
- Same request graph/counts/deadlines/abort handling; injected clients ignoring abort cannot publish late results.
- Create: canonical checks/reference, fresh eligibility, consent reset, same-intent key reuse and uncertain-receipt recovery unchanged.
- Summary: authorized auto-summary remains authorized-only; GET recovery, marker/disclosure/quota/postflight/source checks unchanged.
- Chat: preload while closed preserved; no restored refresh/stop; explicit Send/decision, UTF-8 limits, history/source guards unchanged.
- Preserve B1–B4 quiet announcements, completed-only100, unknown≠zero, scanner-first content and visible paid/privacy conditions.

## Proposed proof / stop gates
- New lane parity tests: normalized DOM AND ordered request traces (partial order for concurrent reads), deferred/late responses, StrictMode/remount/owner change.
- A: existing `task53RepositoryTags`, `pendingCreateRemount`, `sessionLaunchRecovery`, countdown tests.
- B: existing `llmSummary`, `llmSummaryPage`, `summaryRecoveryClient`, paragraph/source tests.
- C: existing chat preload/failure/draft recovery, source-navigation and widget/editor tests.
- Parent-controlled isolated browser comparison: deterministic fixtures/fonts/clock,320/375/1280, reduced-motion, long history, dialogs, unknown/partial/error states; zero pixel/behavior drift, no blanket snapshot updates.
- Scoped lint/typecheck/build/import-cycle checks after each slice; preserve bundle/lazy boundaries, claim no speedup without measurement.
- Capture POST-deploy dirty-byte baseline and current test-debt receipt first. Stop on guard/request/DOM drift; narrow extraction rather than rewrite assertions or relax validation.

No tests/build/browser executed during this research. Donor patterns are inspected source, not certified quality or permission to migrate their domain behavior.
