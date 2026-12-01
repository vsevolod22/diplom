# Website B1–B4 — focused frontend verification

2026-11-02, Sol test-only lane. No production edits, commits, native API, scans, paid/provider calls, deployment, Docker, CVE refresh, private env or secrets.

## Baseline / commit handoff

Before edits, original dirty copies of ScanChatPanel.test.tsx, llmSummary.test.tsx and vulnAdvisoryCard.test.tsx were saved under `tests-e2e/test-results/website-b-baseline-20261102-sol/`.

`increment-final.patch` and `manifest-final.json` in that directory describe only this lane's modifications against those copies, NOT against HEAD. Earlier increment.patch/manifest.json preserved. The four new test/runner files had no baseline predecessor. No git mutations performed; coordinator owns commits.

## Final execution

- Six explicitly named UI test files, filtered to B1/B2/B3/B4 plus eight neighboring existing security/recovery cases: **58 passed; 145 skipped**, serial/1 worker, final6.34s. Not a full UI suite.
- ESLint exact six test files: PASS after final edits.
- `node tests-e2e/website-b.mock.mjs`: **375×900 PASS; 1280×900 PASS**. All API intercepted; synthetic account/report only; no backend used. Each viewport listGET3 (first, intentional next503, explicit retry), forbiddenPOST0, overflow0, pageErrors0.
- Root typecheck/build/full suites/native/screenshots/screenreader/zoom/contrast not run.

Command:

`pnpm exec vitest run tests-vite/ui/scans/websiteBFailureRoutes.test.tsx tests-vite/ui/scans/websiteBList.test.tsx tests-vite/ui/scans/websiteBCreateFailures.test.tsx tests-vite/ui/scans/ScanChatPanel.test.tsx tests-vite/ui/scans/llmSummary.test.tsx tests-vite/ui/scans/vulnAdvisoryCard.test.tsx -t 'B1|B2|B3|B4|opens history and composer|supports a labelled keyboard|allows provider-disabled history|public pending state|legacy capability=true restores|labels the source union' --maxWorkers=1 --no-file-parallelism`

## Covered boundaries

### B1/B4 failureDetail and create

- Ten non-resource reasons + all nine resource variants; readonly parsed snapshot and fixed Russian next-step copy.
- Null/absent/malformed/unknown/extra-key/prototype/accessor rejected; getter not invoked. RESOURCE_LIMIT resource required; resource forbidden on non-limit.
- HTTP429 malformed detail cannot remove seven-second cooldown/rate classification;401/403 remain auth denials; raw upstream marker not echoed.
- Actual create eligibility decoder: negative HTTP200 detail presented, READY+detail rejected, malformed detail rejected; no scan authorization/POST. Fresh submit-time preflight denial presents resource diagnosis and sends no create.

### B2 report/AI

- Summary context total/selected/omitted visible outside closed explanation; full-report anchor; legacy explicitly unknown, no completeness inferred from citations. Real HTTP recovery client and strict decoder used, remount performs GET with no POST.
- CVE and non-CVE Debian TEMP identity visible. Deterministic normalizer input order produces equal finding; multiple same-source assessments retain their own ordinal, title, description and fixed version, never another assessment's text. Browser independently checks two same-source rows.
- Russian UTF8 counter2050/2048; boundary2048 accepted. URL, markup, token-like syntax, long encoded sequence, CANARY and bidi control rejected. Both question and decision retain full draft, aria-invalid/describedby reference actual elements; send/save disabled, no POST.
- partial/failed/cancelled explain completed-only summary/translation without claiming unchecked results are safe or disabling server-authorized saved-report chat.
- Narrow stale old selectors updated: heading now 'Задать вопрос по отчёту'; technical summary now 'Подробности · история решений, условия и использование'. Existing source/privacy/CAS/no-autoPOST assertions retained.

### B3 list

- First page visible after exactly one limit50 GET; no automatic cursor chain. Explicit next503 preserves accepted rows; explicit retry appends.
- Initial error has manual retry; failed first-page reload preserves existing history.
- Next401/403 hides accepted private rows. Session invalidation rejects late page completion and preserves unrelated query cache.
- Eight loaded active records: maxfive statusGET per tick, round-robin reaches all eight in two ticks, onlyone listGET/no history crawl.
- Transport rejects changed-bound/nondecreasing continuation cursor. Status401 surfaces auth and pauses refresh.
- Terminal rows say 'Подробности в отчёте.' instead of claiming missing results are pending.

### B4 routes/navigation

- Actual unknown route renders public404, proper title, no private history fetch.
- Rejected React.lazy import is caught by actual RouteErrorBoundary; no raw exception, no automatic fetch/replay; explicit recovery links/reload button.
- SiteLayout title/region focus changes on pathname only; rerender/poll simulation and query-filter navigation preserve draft/focus. Skip targets heading; honest semantic footer.
- Browser: landing truthful-copy guard, keyboard skip,404/title, create safe explanation, list failure/retry, report identities/associations, chat invalid draft; no horizontal overflow at375/1280.

## Findings and limits

**No production blocker reproduced in the covered scope.** Early local failures were harness mismatches, corrected without product edits: missing @/widgets alias in test import (production uses relative import), actual404 heading/period/selectors, status fixture lacked required result:null, timers originally installed after the real timer existed, normalizer emits an additional missing-text source assessment. Real decoder correctly rejected incomplete public summary fixture until server finding fields were supplied; not bypassed with a fake client.

Not qualified: native/deployed behavior, actual chunk/CDN failure in browser (lazy rejection tested in jsdom), screenreader speech/contrast/zoom, entire old UI suite, production release readiness sectionsA. B2 full paid disclosure/provider pipeline not newly exercised here; no providers invoked. Historical native/mocked results unchanged.

## Write set / source boundaries

New:
- tests-vite/ui/scans/websiteBFailureRoutes.test.tsx
- tests-vite/ui/scans/websiteBList.test.tsx
- tests-vite/ui/scans/websiteBCreateFailures.test.tsx
- tests-e2e/website-b.mock.mjs
- this evidence and test baseline/patch manifests

Modified existing tests only:
- tests-vite/ui/scans/ScanChatPanel.test.tsx
- tests-vite/ui/scans/llmSummary.test.tsx
- tests-vite/ui/scans/vulnAdvisoryCard.test.tsx

Production ownership remains d6 landing/create/routes/SiteLayout/imageFailure; B2 panels/feedback/card; B3 list/hook/transports. All untouched by this lane. TASK22/45/47 lifecycle/closure unchanged. Test lane frozen after final report.
