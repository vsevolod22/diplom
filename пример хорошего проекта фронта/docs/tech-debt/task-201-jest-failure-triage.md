# TASK-201 Jest Failure Triage Report

- Generated at: **2026-03-03 14:53:49 UTC**
- Command: `pnpm exec jest --runInBand --json --outputFile /tmp/task-201-current-jest-report.json`
- Failing suites: **58**
- Failing tests: **105**

## Classification Summary

- Category `broken-runtime-code`: **0**
- Category `stale-test`: **52**
- Category `stale-doc-checklist`: **1**
- Category `infrastructure-problem`: **5**

- Action `fix-code`: **1**
- Action `fix-test`: **56**
- Action `fix-doc`: **1**

- Relation `regression-after-task-202`: **1**
- Relation `outside-scope-task-202`: **57**

## Per-Suite Triage

| Suite | Category | Action | Relation | Priority | Reason |
|---|---|---|---|---|---|
| `tests/docs/ai-chat/task-083-ai-chat-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/ai-chat/task-140-ai-chat-component-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/app/task-113-app-layer-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/app/task-176-navigation-stack-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/app/task-182-app-layout-stack-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/auth/task-071-auth-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/auth/task-110-pages-utils-auth-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/auth/task-152-auth-component-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/company/task-077-company-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/company/task-149-company-component-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/dashboard/task-104-dashboard-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/dashboard/task-107-pages-dashboard-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/help-center/task-101-help-center-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/help-center/task-167-help-center-stack-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/integrations/task-089-integrations-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/integrations/task-155-integrations-component-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/kubb/task-060-api-layer-release-readiness.test.ts` | stale-doc-checklist | fix-doc | outside-scope-task-202 | P1 | Legacy task-prefixed checklist path is missing on disk after docs file renames (`task-*.md` -> canonical names). |
| `tests/docs/meetings/task-080-meetings-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/meetings/task-125-meetings-recording-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/meetings/task-128-meetings-edit-review-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/meetings/task-131-meetings-chat-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/meetings/task-134-meetings-forms-dialogs-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/meetings/task-137-meetings-pages-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/notifications/task-086-notifications-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/notifications/task-143-notifications-component-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/participants/task-092-participants-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/participants/task-158-participants-stack-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/performance/task-048-hot-path-baseline.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Section title expectation is stale: tests require English `Reproducible Commands`, docs now use localized `Воспроизводимые команды`. |
| `tests/docs/projects/task-074-projects-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/projects/task-146-projects-component-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/share/task-095-share-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/share/task-161-share-stack-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/shared/task-116-shared-hooks-utils-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/shared/task-119-shared-ui-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/shared/task-122-shared-api-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/shared/task-170-file-upload-editable-stack-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/shared/task-173-media-player-stack-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/shared/task-179-shared-api-ws-config-stack-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/tech-debt/task-001-baseline-report.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Section title expectation is stale: tests require English `Reproducible Commands`, docs now use localized `Воспроизводимые команды`. |
| `tests/docs/tech-debt/task-184-wave-d-scenario-report.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Top-level report heading expectation is stale (`# TASK-...`), docs now use new canonical titles. |
| `tests/docs/tech-debt/task-185-wave-d-src-coverage-registry.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Top-level report heading expectation is stale (`# TASK-...`), docs now use new canonical titles. |
| `tests/docs/tech-debt/task-186-wave-d-final-report-v3.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Top-level report heading expectation is stale (`# TASK-...`), docs now use new canonical titles. |
| `tests/docs/tech-debt/task-187-wave-e-feature-ui-coverage-registry.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Top-level report heading expectation is stale (`# TASK-...`), docs now use new canonical titles. |
| `tests/docs/tech-debt/task-197-wave-e-integration-stabilization.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Top-level report heading expectation is stale (`# TASK-...`), docs now use new canonical titles. |
| `tests/docs/tech-debt/task-198-wave-e-ui-quality-audit.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Top-level report heading expectation is stale (`# TASK-...`), docs now use new canonical titles. |
| `tests/docs/tech-debt/task-199-wave-e-frozen-layout-regression-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Top-level report heading expectation is stale (`# TASK-...`), docs now use new canonical titles. |
| `tests/docs/tech-debt/task-200-wave-e-feature-ui-coverage-final-report.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Top-level report heading expectation is stale (`# TASK-...`), docs now use new canonical titles. |
| `tests/docs/tech-debt/task-201-wave-e-finalization-report.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Top-level report heading expectation is stale (`# TASK-...`), docs now use new canonical titles. |
| `tests/docs/ui/task-005-regression-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Regression-checklist schema check expects legacy bullet label `Expected`, docs now use localized `Ожидается`. |
| `tests/docs/upload-meeting/task-098-upload-meeting-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/docs/upload-meeting/task-164-upload-meeting-stack-integration-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Checklist contract heading expectation is stale (`Local Contracts and Invariants`), docs now use localized headings. |
| `tests/infrastructure/task-184-wave-d-scenario-consistency.test.ts` | infrastructure-problem | fix-test | outside-scope-task-202 | P0 | Scenario-matrix parser expects `\| `Wave ...` rows; current report format diverged, parser returns empty set. |
| `tests/infrastructure/task-186-wave-d-program-readiness.test.ts` | infrastructure-problem | fix-test | outside-scope-task-202 | P0 | Pending-task allowlist hardcodes `TASK-187..TASK-201`; current backlog includes `TASK-202`, so readiness assertion is outdated. |
| `tests/infrastructure/task-197-wave-e-integration-stabilization.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Top-level report heading expectation is stale (`# TASK-...`), docs now use new canonical titles. |
| `tests/infrastructure/task-199-wave-e-frozen-layout-regression-checklist.test.ts` | stale-test | fix-test | outside-scope-task-202 | P2 | Wave E checklist section title changed to localized variant (`Волна E ...`), while tests still expect legacy English heading. |
| `tests/infrastructure/task-200-wave-e-feature-ui-coverage-final-report.test.ts` | infrastructure-problem | fix-test | outside-scope-task-202 | P0 | Hardcoded baseline lookup (`git show 5b95a119:docs/tech-debt/wave-e-feature-ui-coverage-registry.tsv`) points to path absent in baseline commit. |
| `tests/infrastructure/task-201-wave-e-release-readiness.test.ts` | infrastructure-problem | fix-test | outside-scope-task-202 | P0 | Duplicate TASK-201 IDs in tasks registry cause map collision; dependency check reads pending integration TASK-201 without `TASK-200` dependency. |
| `tests/infrastructure/task-202-targeted-dialog-exception-closure.test.ts` | infrastructure-problem | fix-code | regression-after-task-202 | P0 | Suite explicitly expects `TASK-202` status `done`, but task is still `pending`; dependency gate fails by design until TASK-202 closure. |

## Priority Fix Plan

1. **P0 / Infrastructure unblockers**
   - Deduplicate task identifiers in `docs/tasks/tasks.json` (two `TASK-201` entries) or make infrastructure tests id-disambiguation-safe.
   - Update infra gates that hardcode pending range (`TASK-187..TASK-201`) to include current backlog policy (`TASK-202`).
   - Fix baseline commit/path lookup in `task-200` suite (`git show` target is invalid for current baseline commit).
   - Close `TASK-202` or relax `task-202-targeted-dialog-exception-closure` expectation while task remains pending.
2. **P1 / Docs artifact continuity**
   - Restore compatibility for legacy task-prefixed doc paths (`docs/**/task-*.md`) or migrate tests to canonical doc paths in one wave.
3. **P2 / Brittle content assertions cleanup**
   - Replace strict English-heading string assertions with schema-level checks resilient to localization/copy updates.
4. **Verification**
   - Re-run `pnpm exec jest --runInBand` after each priority wave and then run full gate: `pnpm exec tsc --noEmit && pnpm exec jest`.
