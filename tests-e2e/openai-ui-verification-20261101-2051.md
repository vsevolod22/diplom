# Independent OpenAI browser-contract / paid-consent verification

Date: 2026-11-01. Agent: GPT-6.1-Sol / Zed. User handoff: frontend d6e, backend ba0; these identifiers are coordinator context, not independently verified deployment/version hashes. Test-only lane; no production changes, no server/API test execution, no native scan/provider request, no secret/private-env access, no 8080 or deploy/lifecycle operations. Existing dirty work retained; no commit or task status change.

## Four root type errors reproduced and fixed

`pnpm exec tsc --noEmit --incremental false` initially reported exactly:

- backendChatWire.test.ts:48 TS2339: providers is not present on OpenAI disclosure.
- llmSummary.test.tsx:775 TS2322: spread of the disclosure union with arbitrary model cannot satisfy the exact OpenAI literal branch.
- llmSummary.test.tsx:1202 TS2345: same union-spread issue in the deliberately invalid free-model fixture.
- summaryRecoveryClient.test.ts:269 TS2339: maxPrice is not present on OpenAI disclosure.

Corrections: explicit provider-discriminant checks; retain narrowed OpenRouter fixture aliases for deliberately invalid OpenRouter mutations. No casts hiding the union, no widened production contracts. Existing dirty changes in these files were preserved.

## New executable coverage

`tests-vite/ui/scans/openAiBrowser.test.tsx`: 34 passing cases.

- Read exact current `server/api/src/llm/provider-browser-contract.ts`. Call only its pure in-memory disclosure projection, not provider runtime or controllers. Exact capped/uncapped output equals independent expected browser DTO, including monetaryLimit, prices, budgets/nulls, costBasis, no-training and zeroDataRetentionVerified=false. Summary and chat schemas decode the exact allowed DTOs.
- Both paid modes render visible Russian cost/egress/ZDR warnings. Cost details expand to the actual configured rates and request/user/scan caps; uncapped explicitly says it is paid, not free.
- Old free autoSummary opt-in causes zero paid POST. A real click on the paid enable button persists exact provider/policy/disclosure consent and sends exactly one controlled POST with the current consent policy hash.
- Existing paid grant does not authorize changed policy hash, changed input rate or changed monetary mode, even on focus/online.
- Saved capped/uncapped summary restores on component remount and new same-owner session through two passive GETs, no paid consent, no POST and no translation. This is controlled lifecycle/reload-equivalent coverage, NOT an actual native browser reload or native successful-summary durability claim. Existing mock browser suite separately exercises actual page.reload for durable legacy restore.
- Malformed OpenAI mode/budgets, null/zero/negative/mixed budgets, false ZDR assertion, wrong model/costBasis, legacy free/provider fields, invalid/zero/unknown price keys fail schema/client decoding; UI exposes an error without enabling paid consent or POST.
- Paid and free receipts are provider-bound. NDJSON accepts matching and rejects mismatching receipt sources in both directions, without retry. JSON contract decoding/provider-match is checked separately. The current browser intentionally negotiates NDJSON and rejects JSON success even for a matching receipt: no claim that JSON success is supported by its chat POST path.
- Actual ScanChatPanel rejects mismatching NDJSON/JSON controlled replies visibly, shows separate paid-chat consent/uncapped warning and publishes no unverified answer.
- Paid summary provider errors and ignored-abort generation timeout render Russian messages with no automatic resend. Paid chat ignored-abort timeout renders the actual Russian instruction to refresh history before retry; no repeated POST.

All fetches in this new suite are controlled vi mocks; no real provider or network dispatch. No API/server test files were run.

## Validation results

1. Targeted:
   `pnpm exec vitest run tests-vite/ui/scans/openAiBrowser.test.tsx tests-vite/ui/scans/backendChatWire.test.ts tests-vite/ui/scans/llmSummary.test.tsx tests-vite/ui/scans/summaryRecoveryClient.test.ts --maxWorkers=1 --no-file-parallelism --reporter=dot`
   **187/187 PASS, 4 files.**
2. Root typecheck:
   `pnpm exec tsc --noEmit --incremental false`
   **PASS** after narrowing corrections; zero errors.
3. Targeted lint:
   `pnpm exec eslint tests-vite/ui/scans/openAiBrowser.test.tsx tests-vite/ui/scans/backendChatWire.test.ts tests-vite/ui/scans/llmSummary.test.tsx tests-vite/ui/scans/summaryRecoveryClient.test.ts`
   **PASS**.
4. Full UI, serial / bounded:
   `pnpm exec vitest run --maxWorkers=1 --no-file-parallelism --reporter=json --outputFile=tests-e2e/test-results/openai-ui-full-20261101-2048.json`
   **1331/1331 PASS, 45 test files; failed=0, pending=0, success=true.** JSON's numTotalTestSuites=79 includes nested suite accounting; actual testResults.length=45.
5. Current mock browser flow:
   `pnpm exec playwright test --config tests-e2e/playwright.config.ts --workers=1 --output tests-e2e/test-results/openai-mock49-20261101-2048 --reporter=line`
   **49/49 PASS**, one worker, ~1.2 minutes. Synthetic API/browser evidence only, NOT native AI PASS.
6. New file formatted with Prettier; subsequent check **PASS**. Existing dirty files were not wholesale formatted.

Initial new-suite development run had four harness-expectation issues, retained in `tests-e2e/test-results/openai-ui-first-20261101-2046.json`: expecting negotiated JSON success although the client deliberately rejects it; expecting the generic error text for provider timeout instead of the actual timeout text; enabling fake timers after the real generation deadline had already been registered; mocking /chat/readiness instead of actual /readiness. These were corrected to actual contracts and timing, not production changes. Final failures: **zero**.

## Coordinator / Astra handoff

No newly demonstrated production defect in the exercised OpenAI frontend scope. This does not qualify activation, live provider quality, invoices/ZDR, native reload/chat or provider-paid durability; no live LLM budget was spent. Historical artifacts/failures remain intact. Writes were limited to the three named existing test files, the new tests-vite file, and new tests-e2e evidence/tool outputs (ordinary ignored test-tool caches may also be used by the runners).
