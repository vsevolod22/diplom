# TASK54 frontend auth + report stability — focused Sol verification

2026-11-02. All writes tests-vite/tests-e2e only. No production/backend test changes, commits, live/native HTTP, real accounts, scanners, mail, provider/paid calls, Docker, CVE refresh, secret reads or deployment.

## Results actually executed

Latest validated scoped cases total **156PASS**:
- task54AuthSecurity.test.tsx **20/20PASS**, final2.94s; added4 cases after the combined run.
- ScanProgressPanel.test.tsx **68/68PASS**.
- reportPaging.test.tsx **62/62PASS**.
- task54FailurePresentation.test.tsx **6/6PASS**.

Combined command for the latter three plus the initial16auth cases:152/152PASS,4files,15.86s,serial1worker/no-file-parallelism. Final auth20-case rerunPASS. This is not a single156-case run or a broad UI suite.

- `node tests-e2e/task54-auth.mock.mjs`: **375×900PASS;1280×900PASS**. Per viewport4authPOSTs,scanPOST0/providerPOST0,unexpected0,pageErrors0,overflow0,tokenLeaked=false. All API mocked/intercepted, no backend or delivery used.
- Exact four changed/new UI test files ESLintPASS after final edits.
- TypeScript program rooted at those four files with project options,noEmit/incremental=false: **0diagnostics**. Not root typecheck/build/full suite.

Commands:
`pnpm exec vitest run tests-vite/ui/task54AuthSecurity.test.tsx tests-vite/ui/scans/task54FailurePresentation.test.tsx tests-vite/ui/scans/ScanProgressPanel.test.tsx tests-vite/ui/scans/reportPaging.test.tsx --maxWorkers=1 --no-file-parallelism`

Final supplemental auth:
`pnpm exec vitest run tests-vite/ui/task54AuthSecurity.test.tsx --maxWorkers=1 --no-file-parallelism`

## TASK54 coverage

- Exact change-password/revoke-all/confirm paths+bodies; same-origin/no-store/redirect:error.204 consumes noJSON. Passwords12–128UTF8bytes;6Cyrillic letters accepted, spaces not trimmed.
- Exact error/status pairs; wrong-current401 keeps verified account/draft and does not trigger /me/logout. Unknown/malformed/unexpected success remains uncertain without POST retry.
- Shared synchronous lock prevents duplicate submit; disabled pending form. Current204 invalidates sessiongeneration/private live-scans cache, preserves unrelated cache, navigates login.
- Ambiguous accountPOST triggers fresh/me, immediately hides private UI while pending, restores same-owner draft, no duplicatePOST/raw network text. Late204 after route or owner change revalidates but never stale redirects; replacement owner does not inherit draft.
- Reset unavailable state truthful, request disabled, manual retry GET-only. Three malformed readiness DTOs remain disabled, no automatic retry.
- Configured mock202 exact acceptance and normalizedemail, explicitly not proof of sending/delivery or account existence. Extra-key202 rejected.
- Real BrowserRouter/jsdom location + StrictMode/nonStrictMode: fragment captured/scrubbed; synthetic token absent from DOM/storage/querykeys/outgoing URLs; manual confirm exactbody only,204login. Query/extra-fragment/malformed tokens rejected. Ambiguous confirm fresh/me preserves transient passworddraft/token, no automatic POST replay.
- Browser independently checks native password input validation for6Cyrillic chars, current-password rejection, revoke204login, forgot status gate→configuredmock202, reset fragment URLstrip/title/manual204login at375/1280. Synthetic token not in observed console, requestURLs,DOM or storage.

## Report/runtime failure presentation

New6cases exercise actual ScanCheckFailure,ScanProgressPanel and ScanReportSections with strict-decoded synthetic DTOs after prior43DTOtest result:
- Safe generic RESOURCE_LIMIT without resource visible with stage/nextstep in progress and corresponding report.
- Each of Secrets/SBOM/CVE failed in a partial report while successful neighboring outputs remain readable; unmount/remount stable.
- Explicit SBOM disclosure; no invented100% or false checked-zero on failed stage.
- Missing/unknown raw reason has generic fixed copy; never echoes PRIVATE_RAW_MARKER.

## Reported failures — reproduced and resolved, no unexplained remainder

### Two listGET tests

Reproduced **2FAIL** using `-t 'list GET'`. Old tests invalidated queryKey `...scope,'list'`; new one-page list does not observe that removed aggregate query. Thus no new401/403request occurred and prior progress correctly remained. Changed tests trigger real manual action **«Обновить список сначала»**. Both nowPASS with original requirements intact: prior private progress hidden on actual401/403, alert shown, no individual detailGET.

The two separate initial-list indeterminate/no-N+1 tests alreadyPASS unchanged. Entire scoped progress file now68PASS, not just the two fixes.

### Paging33 failures

Reproduced **33FAIL/29PASS** on original current dirty testfile. Source inspection + sequential test repair established test drift:
- UI labels CVE/Secrets/SBOM replaced by Уязвимости/Возможные секреты/Пакеты; SBOM now closed details, not region. Integration helper explicitly clicks its actual summary before inventory interactions. Custom isolated pager tests keep their CVE label.
- Error/reset/content-drift copy changed to user-safe Russian. Updated exact text only; existing row clearing/retention, disabled controls, old cursor rejection, fresh-first-page retry, late-response abort and access-loss assertions remain.
- Identical wholeTotal/matchedCount is no longer printed twice. Primary whole-report total still asserted; unnecessary duplicate now explicitly absent. Unknown != checkedzero assertions retained with new wording.
- CRITICAL headline now Russian «Критическая оценка»; exact fixed version assertion retained.

After initial named-selector repair37PASS/25FAIL; JSON preserved separately. After remaining copy/disclosure adjustments **62/62PASS**, including all C4 Back/forward same-ID mutations, nested source content/fingerprint tests, ownership/late-page fences and failed-cursor retries. No production source modification or guard weakening. JSON intermediate reports contain synthetic report data only.

### Auth harness corrections

Initial reset tests used MemoryRouter location probe to infer real address-bar scrub; changed to actual BrowserRouter/history and pathname-only probe (the test must not invent a DOM token leak itself). Browser independently confirmed actual URL stripped before confirmation. Browser first stopped on ambiguous getByLabel('Новый пароль') matching both SiteLayout region and passwordinput; narrowed to form.getByLabel. No product/token-leak defect established from either harness failure.

## Source boundary / fingerprints

Auth9 aggregate sortedpath+NUL+bytes **a1e02da4e1ecd3415b440917ae69a2bbdd23f0e4cfe9d299533bdb103225bfb5**, byte-match to final d6handoff confirmed. Includes title-map +2lines; both recovery titles browserPASS.

Runtime SHA256:
- ScanCheckFailure.tsx `5e8244c88b6284116ec449dd060f9f4257d5115fc4125af4eecc059d08e8e506`
- ScanProgressPanel.tsx `9349f3fb1b30dc28ffa6382026e7f5f17486790cf16fd4b70ba1a13130c51cc1`
- ScanReportSections.tsx `6dfc41d570a7d5bb67e60b02c82ac937c47226257c2e4881cdc9b1fd01ae59ee`

No production blocker reproduced in observed scope. Backend cryptographic/token/session behavior belongs to separate API lane; actual delivery/operator configuration/native rollout/SR/contrast/zoom are not qualified. No task closure.

## Baseline / commit handoff / writes

Before edits, original dirty ScanProgressPanel.test.tsx/reportPaging.test.tsx copied to `tests-e2e/test-results/task54-sol-baseline-20261102-1420/`. Final `increment-final.patch` and `manifest-final.json` there are relative to those copies, NOT HEAD. JSON intermediate paging failures retained. New test/runner files had no predecessor. Coordinator owns commits; none made here.

Modified:
- tests-vite/ui/scans/ScanProgressPanel.test.tsx
- tests-vite/ui/scans/reportPaging.test.tsx

New:
- tests-vite/ui/task54AuthSecurity.test.tsx
- tests-vite/ui/scans/task54FailurePresentation.test.tsx
- tests-e2e/task54-auth.mock.mjs
- this evidence + baseline/patch manifests.

Test lane frozen after final report. Historical evidence unchanged.
