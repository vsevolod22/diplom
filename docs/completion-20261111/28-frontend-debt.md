# 28 — Targeted frontend debt audit after Create/Chat refactors

2026-11-11. **Read-only source audit; sole write is this report.** No source/tests/config edits, Flownix/Git, full tests/build, live service, Docker, provider/network/private operations. Final source freeze/deploy remains the parent’s decision.

## Result

**One confirmed P2 functional UX defect. No newly established P0/P1 or owner/consent bypass in the inspected slice.** This is not exhaustive security/browser acceptance. Do not manufacture three findings or reopen the accepted design because of stale test expectations.

Scope: current accepted report/account/history UX outside the refactor write sets. Reviewed `ScanDetailPage`, `ScanReportOverview`, `ScanReportSections`, `CursorReportPager`, `ReportViewControls`, `ScanListPage/useScanListPages`, account/security/reset pages, report preferences, advisory translation/card, summary and widget integration. Create modules and Chat controller/view are excluded from proposed writes; the Chat view was read only to resolve its fragment target.

## F1 — “Задать вопрос” cannot open the hidden chat widget

**P2 / confirmed interaction defect, not a security bypass or Create/Chat extraction regression.** The independent refactor GO is not contradicted: this is an existing integration mismatch around the extracted component.

### Exact evidence

- `src/pages/scans/ScanDetailPage.tsx:633–635`: the terminal-report navigation renders only `<a href="#scan-report-chat">Задать вопрос</a>`, with no open handler.
- `src/pages/scans/ScanDetailPage.tsx:897–903`: the chat is mounted through `ScanChatWidget`, not an inline visible panel.
- `src/features/scans/ScanChatWidget.tsx:10,16–20`: `open` starts false and is changed by explicit widget actions.
- `src/features/scans/ScanChatWidget.tsx:126–132`: the existing launcher calls `changeOpen(true)`; the portalled dialog has `hidden={!open}`.
- `src/features/scans/scan-chat-widget.css:20`: hidden widget is explicitly `display:none !important`.
- `src/features/scans/chat/ChatView.tsx:98–103`: `scan-report-chat` is the inner section, therefore initially under that hidden dialog. No hash/open listener exists in the widget.

### Scenario / reproduction

1. Open a successfully verified terminal live report, leaving chat closed initially.
2. Activate report navigation **“Задать вопрос”** using pointer or Enter.
3. Fragment targeting alone does not change `open`; the chat remains hidden. The offered navigation action does not reach the question UI.
4. Activate the existing fixed **“Открыть чат по отчёту”** launcher: the dialog opens normally. Chat itself is not unavailable.

### Bounded reproduction actually executed

One in-memory Node/TypeScript/React/JSDOM probe loaded the **actual current `ScanDetailPage` and `ScanChatWidget` source**, with a controlled completed-status/query seam and inert unrelated features. Inner chat was an inert section at the exact target ID verified in actual ChatView; no editor/provider was mounted.

Assertions passed: target initially has a hidden ancestor; navigation href is exact; clicking it leaves `dialog.hidden === true` and no accessible dialog; clicking actual launcher makes `dialog.hidden === false`; **fetch attempts = 0**. No test/source/evidence file was created. This proves the integration state mismatch, not real-browser scrolling or editor geometry.

### Smallest safe future patch — NOT APPLIED

Proposed production writes: **only `ScanDetailPage.tsx` and `ScanChatWidget.tsx`**.

1. Expose a narrowly typed **UI-open command** from the existing widget, e.g. an optional named imperative handle prop, destructured away from `ScanChatPanel` props. Its implementation reuses `changeOpen(true)`; keep all open/focus state and chat lifetime in the existing widget.
2. The page navigation prevents fragment-only default handling, checks current report/session applicability using its existing guard, then invokes that command. Preserve href/text/classes/DOM order, initial closed state, launcher and existing focus path. No hash-driven auto-open, transport changes, new async engine or effects above reset boundaries.
3. After freeze/deploy and explicit patch GO, add a focused integration regression for that navigation: pointer/Enter opens the existing dialog; initial mount remains closed; same mounted chat survives reopen; existing focus/Escape handling remains; stale/foreign scope cannot open it. Compare request trace against the existing closed-preload baseline: opening must add no generation/decision POST, not falsely assert zero existing GET preload.

This uses the already inspected sibling patterns: opora `ProductCatalog.tsx:6–15` explicit typed presentation commands; autobrief `AskAiWidgetSession.tsx:140–180` composition; metaopora `use-file-upload-form.ts:10–37` ownership inside the established keyed lifetime. No donor domain/state/transport migration or redesign.

## Candidates deliberately not promoted to defects

- Existing detail/status/source-navigation paths retain owner/session/current-query and stale-snapshot checks (`ScanDetailPage.tsx:139–193,339–411,654–680`). No demonstrated authority bypass was found here.
- Report counts keep unknown separate from zero (`ScanReportOverview.tsx:62–94,125–165`). Numbered pager’s page-count allocation is bounded by current report-v1 count max1000 (`src/shared/api/scans/reportView.ts:34–35`), so an “unbounded pagination allocation” finding would be unsupported.
- Account mutation locks, private verification gate, owner-keyed security forms and reset token scrub/current-operation checks were inspected; no new actionable defect established. Native delivery/concurrency and all auth state-space remain outside this audit.
- Closed chat preload, explicit Send, retained drafts, removed normal refresh/stop, quiet announcements and accepted landing are not proposed for reversal. Test maintenance failures alone are not product defects.

## Current-byte binding / limits

SHA-256, rechecked unchanged after the probe:

- `ScanDetailPage.tsx`: `a962aab969ef6af9313dde23c8baea3e05cbd85cd355200ad25463b3f43bdf67`
- `ScanChatWidget.tsx`: `11be086403492b22dee08388448042ab42e89beec863ae19d8b4e2c30c2913a1`
- `scan-chat-widget.css`: `72c26266f767d1df5d9e0864de22c511b3a2f4ccc8e66fbf98493622db8dab92`

No full/focused test suite, lint/typecheck, browser, live or provider operation was run. Historical report06 B1–B4 are already fixed and are not re-reported. The evidence applies to these inspected bytes, not an attestation of final freeze or deployment. **Parent handoff: one narrow follow-up candidate after freeze; no source patch authorized/performed here.**

## F1 implementation follow-up — explicit owner GO, 2026-11-11

The preceding audit remains the historical pre-fix record. **F1 is now FIXED in source and the bounded regression below; not deployed by this lane.** No other debt item or redesign was introduced.

### Contract / authorized scope

Read exact `DIP-TASK-22` and every returned comment; dependencies20/21/25/26 are done. Read current **DIP-DOC-2v16**, **DIP-DOC-9v13**, **DIP-DOC-15v9**: accessible actions/focus and stale owner/status restrictions; scanner-first report with separately eligible terminal chat; opening/read/typing are not Send or generation consent. Historical HOLD/proposal wording was not mistaken for the current saved revision. This repair makes an existing navigation action work under those contracts, without changing provider/admission/consent/retention or creating a duplicate spec. Posted `[progress]` in TASK22; `[decision]` records the final implementation/freeze. Task status/progress/closure and DOC bodies/deltas are unchanged.

Production writes are exactly **`ScanDetailPage.tsx` + `ScanChatWidget.tsx`**, at the original paths. One NEW test: `tests-vite/ui/scans/refactor/questionLinkOpensChat.test.tsx`. No ChatView/useScanChat/ScanChatPanel, CSS, dependencies or existing test writes.

### Surgical fix

- Widget exports typed `ScanChatWidgetControl.open()` through an optional named `controlRef`, registered with `useImperativeHandle`. The control prop is removed before spreading panel props. It delegates only to existing `changeOpen(true)`.
- The reference belongs to existing keyed `ScanDetailContent`; link keeps href/text/position, prevents fragment-only default navigation and invokes the handle only when existing `sourceNavigationCurrent()` confirms matching owner/generation, successful current non-invalidated idle query and exact status snapshot.
- Widget open/focus/draft state, portal, initial closed state, lazy composer, close/Escape/source navigation and all request operations remain where they were. No queued/automatic opening, new request, refresh/cancel UI or global engine.
- Mechanical check: **both existing effects in each file and all8 Detail reset keys are exact before/after**. Chat refactor golden DOM/request expectations pass unchanged.

### Before → after evidence

Actual dirty bytes copied **before editing** to ignored `test-results/question-link-p2-20261111/baseline/`; `before-manifest.json` hashes227 public source/test/config files. No Git version used.

| Source | Before SHA-256 | Frozen after SHA-256 |
|---|---|---|
| `ScanDetailPage.tsx` | `a962aab969ef6af9313dde23c8baea3e05cbd85cd355200ad25463b3f43bdf67` | `7293d8ea79adb71c37e1d9354e7bc04bddf27f65c1bfb0dcbcaff011c5738032` |
| `ScanChatWidget.tsx` | `11be086403492b22dee08388448042ab42e89beec863ae19d8b4e2c30c2913a1` | `424540df9553c41193ab033bb230ebd3fa987c81a1ef792a713a514bebca0a8a` |

New test: **238 lines /13,231 bytes**, SHA-256 `ab1e6c0ba2440472236f402a1f6f4dd623f878cf80f17f7c368a7781abcddcc7`.

**Exactly two focused test validations**, same command, no snapshot update:

```sh
./node_modules/.bin/vitest run --configLoader runner --no-cache \
  --maxWorkers=1 --no-file-parallelism --reporter=verbose \
  tests-vite/ui/scans/refactor/questionLinkOpensChat.test.tsx \
  tests-vite/ui/scans/refactor/chatParity.test.tsx
```

1. **RED before production edit:** new regression5 expected FAIL at missing dialog after actual link activation;2 stale-scope negative cases PASS; existing parity8/8 PASS. Aggregate10PASS/5FAIL,8.10s. `validation1-red.{log,json}`.
2. **GREEN final bytes:** new regression **7/7 PASS**, existing parity **8/8 PASS**; aggregate **15/15 PASS**,3.52s. `validation2-green.{log,json}`.

New regression mounts actual Detail/Widget/ChatPanel/controller/view/client; only unrelated summary/category sections and rich-editor geometry are isolated. Controlled textarea exposes the real widget focus selector; this is not native BlockNote qualification. Cases prove pointer/Enter opens the existing portal and focuses the same composer; minimize/Escape retains mount/draft and restores launcher focus; reopen adds zero requests; deferred preload does not duplicate reads or steal manually moved focus; explicit pending Send survives reopen with exactly **one chat POST**, no summary/translation/decision POST; in-flight status revalidation and mismatched session generation/owner cannot open through the page control.

Closed-preload positive control is exact: context/history/usage/context =4 GETs,2 source-page reads,1 status GET. Not falsely described as zero preload. Existing8 parity cases also retain StrictMode traces, paid/disclosure, source and owner fences.

Exact3-file ESLint: **exit0/no diagnostics**. Scoped compiler API (those3 roots + imports, existing root tsconfig, noEmit/nonincremental): **0 diagnostics**. Receipts: `scoped-checks.json`, `scoped-{lint,types}.log`, `mechanical-check.json`, `increment.patch`.

### Source freeze / parent handoff

**Frozen at2026-11-11T02:08:13.498052+00:00**. Aggregate SHA-256 of sorted repository-relative path + NUL + raw bytes for production2 + new test: **`4dc9b793e4d8a87a6f8748f3a3db84cfebb8e507422e06b3bf24861b9572585c`**. `source-freeze.json` binds exact files/metrics; no further source/test edits after GREEN.

No other production file changed against baseline. Create/Chat refactor production, CSS and existing chatParity stayed byte-identical. Concurrent changes observed in agent9-owned `scanShellNavigation.test.tsx` and `ScanChatPanel.test.tsx`; neither was written/reverted here, so no blanket whole-tree/test freeze is claimed. Report’s pre-fix body is retained unchanged before this appendix.

No full suite/build, browser/live/Docker/provider/Git/migration/private operation. Controlled chat POST is synthetic, not a provider generation. Parent alone owns final integration/deploy and any native browser acceptance. TASK22 is **not closed**; broader original AC are not declared complete by this narrow fix.
