# Batch25 browser handoff — native deployed UI, no deployment

Scope: exact harness work `1d2b9244-3202-4d9b-b307-b73c05cb0f1a`, run `25f71af1-a693-4acd-b533-80faf139ef45`, agent `batch25-browser`. Latest user handoff overrides older account-lifecycle assignment. Only new batch25-browser files written; production and other runners unchanged.

## Safety and provenance

- Actual deployed same-origin browser at 8081, existing own persistent session, own designated scan only. No mocks/fixtures counted as native evidence.
- Six finite invocations; 489 routed browser requests total; all observed API responses HTTP 200. Zero attempted non-GET requests, zero generation/provider requests, zero registration/scans/password/session lifecycle actions. Guard installed before navigation; only same-origin GET, own scan plus session/list reads allowed; 500-request per-run and wall-clock limits.
- Auto-summary forced OFF before app execution, prior consent removed from browser preference records. No screenshots, traces, HAR, raw answers, page-text dumps or credential reads. Browser closed after every invocation.
- Private storage retained locally at `batch25-browser-final-evidence/private-storage.json`, mode 0600, plus earlier per-pass snapshots. These contain session credentials: NEVER publish/upload/print them or recursively upload evidence directories. Only aggregate JSON/this report are shareable.
- Guard unit tests are OFFLINE tests, not native product acceptance.

## Native results

- 375 and 1280 CSS-pixel widths: report visible, 25 initial rows, zero horizontal document overflow, auto-summary off. Chat eventually idle at both widths.
- API saved history: 2 turns, both failed, pending=false; saved summary GET 200/present. No raw content retained.
- Report pager: next enabled, offset 25, first row changes, 25 rows remain.
- Severity HIGH filter exercised through its real collapsed disclosure, 25 visible rows; restored original value. This confirms control interaction, not exhaustive semantic verification of every filtered row.
- Question draft accepts text/focus and survives explicit read refresh. Reload clears the unsent draft; report returns. No send click. Refresh completion was not asserted in that draft subtest.
- Focused initial-load samples: busy at ~1s and ~5s; by ~15s idle, two failed articles and two generic no-answer messages; remained idle at ~50s. A separate 18s sample also showed both failed articles. These distinguish loading delay from server pending status. Other reload samples remained busy at their observation deadline; do not call this a deterministic stuck-state defect.
- Account confirmed identity present (email never captured), 4 disclosure elements, preferences initially closed; explicit preferences disclosure opens and auto-summary value is `off`. Zero account horizontal overflow at desktop. Four password DOM inputs exist inside disclosures, not proof they are visible. No password fields filled, no security action submitted.

## Concrete handoff for Astra/coordinator

1. **Persisted failed chat loses actionable error context.** Native idle DOM renders two failed articles with two instances of “Ответ пока не получен.” and no alert. Users cannot distinguish the known failed attempts from unfinished work or discover why they failed after reload. `src/features/scans/ScanChatPanel.tsx:563-601` branches all non-completed states to generic copy; `:47-70` maps transient errors but does not render a durable per-turn failure explanation. Recommend distinct terminal-state text and bounded safe failure/recovery guidance, preserving paid-attempt history and requiring explicit consent for any retry. No automatic retry.
2. **Read refresh hides previous history and uses request-cancellation copy.** Native refresh sets busy and removes visible history during metadata reads; source `ScanChatPanel.tsx:362-383` clears snapshot before reading context/history plus all sources (`:271-315`, `llmSummaryClient.ts:358-424`). `ScanChatPanel.tsx:545-550` tells the user that a request may still complete even for read-only refresh. With server pending=false, distinguish “loading saved history” from generation/pending and preserve a clearly stale prior view where safe. Long initialization was observed; source links identify candidate paths, not a proven performance root cause.
3. **Draft reload behavior is explicit loss, not persistence.** Current source question state is local (`ScanChatPanel.tsx:210`), and native reload clears it. No cross-reload draft persistence claim should be made. Session/owner change draft destruction is intentional (`:385-405`), distinct from normal read refresh preservation.

## Runner limitations / honest non-passes

- Initial exact-label draft selector timed out; replaced by scoped textarea. Early report readiness sampling was too short; later focused idle samples supersede it.
- Filter label was a different/hidden control and timed out; resolved by native select option + opening ancestor disclosures. Account disclosure initial descendant-summary selector was ambiguous; direct-child selector succeeded in account-only pass.
- Error-bearing aggregate files retained; no failed runner invocation relabelled PASS.
- No lifecycle/restart-session/revoke/privacy invalidation experiment (prohibited this pass); no separate mobile account/focus-resumption test; no paid chat retry or provider health inference. No comprehensive row-by-row filter assertion. No source/deployed parity claim: source anchors describe current working tree, runtime stayed unchanged.

## Files / commands

- `batch25-browser-readonly.mjs`: read-only report/draft/metadata runner.
- `batch25-browser-focused.mjs`: finite timing/filter/account follow-up.
- `batch25-browser-guard.test.mjs`: offline request-fence tests.
- Shareable aggregates: `batch25-browser-evidence/aggregate.json`, `batch25-browser-followup-evidence/aggregate.json`, `batch25-browser-final-evidence/aggregate.json`, `batch25-browser-focused-evidence.json`, `batch25-browser-controls-evidence.json`, `batch25-browser-account-evidence.json`.
- Executed `node --test tests-e2e/batch25-browser-guard.test.mjs` (2 passed), browser runner default/`--followup`/`--final`, focused runner default/`--controls`/`--account`. Existing evidence paths intentionally fail exclusive creation on rerun; do not blindly rerun or delete evidence to rerun.

No deploy, Git operation, broad task closure, Docker/8080/DB/env/secrets/CVE action performed.
