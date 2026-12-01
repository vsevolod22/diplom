# Auth final-freeze focused regression

Commands:

`pnpm exec vitest run tests-vite/ui/loadingProfileReport.test.tsx --maxWorkers=1 --no-file-parallelism -t 'background identity GET'`

1 FAIL, 6 skipped. Sole failing assertion: previously open report-preferences disclosure is closed after same-owner background GET. Security disclosure and all three password draft fields restore; changed owner closes security disclosure and clears all three fields; pending private UI hidden; POST0. Soft assertion preserves the failure while allowing remaining owner/reset assertions to execute. Source `src/pages/auth/DemoAuthPage.tsx` report-preferences details is still uncontrolled (around line479 in inspected source), unlike controlled security section. No production fix made. If agreed open-context guarantee is security-only, classify preferences reset separately rather than claim all disclosures preserved.

`node tests-e2e/auth-background-focus.mock.mjs`

Final one-viewport375 mocked-auth browser scenario PASS: initial GET + three held background GETs = GET4, POST0, external/unexpected0. Real DOM focus behavior on current-worktree Vite: pending hides private form/email, same owner restores open password disclosure, draft and focused input; moving focus to public link while pending prevents focus stealing; changed owner clears draft/closes disclosure and does not restore old input focus. No native authenticated journey, scans or providers. Browser/server closed.

Evidence: `tests-e2e/test-results/auth-background-focus-e4fd4373-26ac-4f56-ac8b-fe1aa5c73e18/results.json`.

Earlier runner attempt retained at `auth-background-focus-ffc3a271-e20a-4902-a54b-f864e62ef88c/results.json`: failed to trigger a second GET because synthetic visibilitychange was dispatched on document without bubbling, while TanStack subscribes on window. Test-only runner corrected to dispatch on window; not reported as production failure. No cache/production hook injection.

Only prepared auth case and one focused browser scenario executed; no report suites/full suite/native POST/deploy.
