# Independent dedicated translation readiness verification — 2026-11-01

Test-only lane. No production edits, server/API test execution, live/native/provider calls, secrets/private-env access, 8080, deployment or lifecycle operations. Existing dirty work and historical evidence retained; no commit.

## Final source inspected

- Frontend advisoryTranslationContract.ts: strict operation=translation, provider.name=OpenRouter, exact catalog profile, precise blockers/status/localReady; history-store-unavailable excluded from blockers; history field informational only.
- advisoryTranslationClient.ts: actual GET endpoint translation/readiness, not shared summary/chat readiness.
- Backend provider-browser-contract.ts final TranslationReadiness type: history informational, not a blocker.
- public-readiness.ts final translationReadiness(policy, credential, quotaAvailable, quotaCompatible): four arguments, no history dependency; uncapped incompatible policy emits quota-policy-incompatible.
- translation.service.ts final readiness method: owner/report fence before metadata, quota snapshot/compatibility and translation-specific runtime credential status; no historyRuntime probe or summary provider selection. This is source inspection, not execution of the HTTP service.

## Fixture changes

Changed tests-vite/ui/scans/advisoryTranslationFixtures.ts:

- Dedicated translationReadinessWire calls the actual pure backend readiness producer with explicit non-secret in-memory arguments, then decodes via the frontend strict translation schema.
- Default readiness correctly retains history=unavailable while localReady=true and blockers=[].
- Fetch fixture accepts readiness only at exact /api/v1/browser/scans/<scanId>/llm/translation/readiness with GET; no suffix-wide shared readiness stub.

Changed tests-vite/ui/scans/AdvisoryTranslationPanel.test.tsx:

- Missing-key/pre-POST changed-readiness fixtures now use dedicated DTO.
- Existing allowed-route assertion tightened to /llm/translation paths only, removing shared /llm/readiness permission.
- Existing unallowed-disclosure checks retain no-translate assertions. Four model/endpoint forgeries now fail earlier at the strict readiness decoder: explicitly assert schema rejection and exact safe refusal text. The other cases retain the original consent-mismatch message assertion. No blanket stubs and no deletion of negative cases.

## New executable regression coverage

New tests-vite/ui/scans/translationReadiness.test.tsx: 16 cases.

1. Actual client GETs only the exact dedicated route, same-origin/no-store/redirect-error, with real backend-projected DTO and zero POST.
2. Real summary and translation UI coexist: selected capped OpenAI summary context remains OpenAI, while translation uses independent OpenRouter dedicated readiness, translates successfully, and sends exactly one controlled translation POST. No shared summary readiness request, paid summary grant or summary POST; original finding unchanged.
3. OpenAI summary readiness substituted at dedicated route fails schema/client/UI decoding; no POST.
4. Legacy OpenRouter summary readiness also cannot substitute for dedicated operation DTO.
5. Uncapped shared quota produces valid quota-policy-incompatible refusal and visible warning, zero translation POST even on focus/online.
6. Both informational history values available/unavailable allow translation when actual config/key/quota dependencies are ready; no history route calls.
7. Malformed/missing operation, OpenAI provider substitution, historical history-store blocker, contradictory incompatible-policy readiness, missing-key/quota contradictions, fabricated generation proof and extra metadata fail closed without POST.

All fetches are mocked; backend calls are pure readiness/disclosure producers, not provider transports or runtime/key functions.

## Actual reproduction / results

Before fixture changes, scoped UI/client run: 37 FAIL / 51 PASS. Failures originated from old shared-readiness DTO fixtures no longer accepted by dedicated decoding.

After switching the shared fixture to actual dedicated DTO: 84 PASS / 4 FAIL; the remaining four expected an older consent-mismatch message although forged model/endpoint metadata was now rejected earlier by the strict decoder. This intermediate result is preserved in tests-e2e/test-results/translation-scoped-first-20261101-2136.json.

Final scoped command:
`pnpm exec vitest run tests-vite/ui/scans/translationReadiness.test.tsx tests-vite/ui/scans/AdvisoryTranslationPanel.test.tsx tests-vite/ui/scans/advisoryTranslationClient.test.ts --maxWorkers=1 --no-file-parallelism --reporter=dot`

**104/104 PASS, 3 files.**

Root TypeScript:
`pnpm exec tsc --noEmit --incremental false`

**PASS.** Two transient test-only union errors for model/endpoint were fixed with exact catalog-listed-unprobed narrowing, not a widened contract.

Scoped ESLint for the three changed/new translation test files: **PASS**.

Full serial UI:
`pnpm exec vitest run --maxWorkers=1 --no-file-parallelism --reporter=json --outputFile=tests-e2e/test-results/translation-ui-full-20261101-2138.json`

**1359/1359 PASS, 46 files, failed=0, pending=0, success=true.** Includes prior paid-grant mutation regressions; old reports remain historical and are not rewritten.

Mock e2e:
`pnpm exec playwright test --config tests-e2e/playwright.config.ts --workers=1 --output tests-e2e/test-results/translation-mock49-20261101-2138 --reporter=line`

**49/49 PASS**, one worker, ~1.2 minutes. No e2e implementation or production fixture routes were altered to bypass the strict decoder.

## Handoff

No demonstrated new production defect in this tested scope. Dedicated readiness with history informational now passes the real browser decoder and controlled UI flows. This is not live OpenRouter/OpenAI qualification, native AI PASS, paid activation approval or native reload proof. No provider request or live budget was spent.
