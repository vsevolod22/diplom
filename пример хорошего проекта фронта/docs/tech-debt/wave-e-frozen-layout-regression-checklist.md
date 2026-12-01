# Волна E Frozen-Layout Regression Checklist Refresh

- Дата: 2026-03-03
- Область: update frozen-layout manual regression checklist after Волна E feature UI pass (`TASK-188..TASK-198`).
- Входные данные: `docs/ui/regression-checklist.md`, feature integration checklists, feature integration contract tests.
- Ограничение: без визуальных изменений, no DOM/layout/className contract changes.

## Команды воспроизведения

1. `pnpm exec jest tests/infrastructure/task-199-wave-e-frozen-layout-regression-checklist.test.ts --runInBand`
2. `pnpm exec jest tests/docs/tech-debt/task-199-wave-e-frozen-layout-regression-checklist.test.ts --runInBand`
3. `pnpm exec tsc --noEmit`
4. `pnpm exec jest`

## Updated Checklist Artifact

- Base checklist: `docs/ui/regression-checklist.md`.
- Checklist update scope:
  - added manual scenarios `DASH-01`, `NOTIF-01`, `HELP-01`;
  - added Волна E feature stack coverage matrix with explicit links to checklist/test artifacts;
  - added stack-level run template for progress tracking.

## Волна E Feature Stack Matrix

| Feature stack | Волна E task(s) | Regression scenarios (`TASK-005`) | Integration checklist artifact(s) | Integration contract test artifact(s) |
|---|---|---|---|---|
| `auth` | `TASK-188` | `AUTH-01`, `AUTH-02` | `docs/auth/auth-component-integration-checklist.md` | `tests/features/auth/task-152-auth-component-integration-contract.test.ts` |
| `dashboard` | `TASK-188` | `DASH-01` | `docs/dashboard/dashboard-integration-checklist.md` | `tests/features/dashboard/task-104-dashboard-integration-contract.test.ts` |
| `projects` | `TASK-189` | `PROJ-01`, `PROJ-02` | `docs/projects/projects-component-integration-checklist.md` | `tests/features/projects/task-146-projects-component-integration-contract.test.ts` |
| `company` | `TASK-190` | `COMP-01` | `docs/company/company-component-integration-checklist.md` | `tests/features/company/task-149-company-component-integration-contract.test.ts` |
| `participants` | `TASK-190` | `COMP-01` | `docs/participants/participants-stack-integration-checklist.md` | `tests/features/participants/task-158-participants-stack-integration-contract.test.ts` |
| `meetings/forms-dialogs` | `TASK-191` | `MEET-01`, `MEET-02` | `docs/meetings/meetings-forms-dialogs-integration-checklist.md` | `tests/features/meetings/task-134-meetings-forms-dialogs-integration-contract.test.ts` |
| `meetings/realtime (chat+recording+comments)` | `TASK-192` | `MEET-03` | `docs/meetings/meetings-chat-integration-checklist.md`<br/>`docs/meetings/meetings-recording-integration-checklist.md` | `tests/features/meetings/task-131-meetings-chat-integration-contract.test.ts`<br/>`tests/features/meetings/task-125-meetings-recording-integration-contract.test.ts` |
| `ai-chat` | `TASK-193` | `AI-01`, `AI-02` | `docs/ai-chat/ai-chat-component-integration-checklist.md` | `tests/features/ai-chat/task-140-ai-chat-component-integration-contract.test.ts` |
| `notifications` | `TASK-193` | `NOTIF-01` | `docs/notifications/notifications-component-integration-checklist.md` | `tests/features/notifications/task-143-notifications-component-integration-contract.test.ts` |
| `integrations` | `TASK-194` | `PROJ-02` | `docs/integrations/integrations-component-integration-checklist.md` | `tests/features/integrations/task-155-integrations-component-integration-contract.test.ts` |
| `share` | `TASK-195` | `MEET-03`, `PROJ-02` | `docs/share/share-stack-integration-checklist.md` | `tests/features/share/task-161-share-stack-integration-contract.test.ts` |
| `upload-meeting` | `TASK-195` | `MEET-02` | `docs/upload-meeting/upload-meeting-stack-integration-checklist.md` | `tests/features/upload-meeting/task-164-upload-meeting-stack-integration-contract.test.ts` |
| `help-center` | `TASK-196` | `HELP-01` | `docs/help-center/help-center-stack-integration-checklist.md` | `tests/features/help-center/task-167-help-center-stack-integration-contract.test.ts` |

## Link Validation Rules

- Every checklist artifact in matrix must exist under `docs/**`.
- Every contract test artifact in matrix must exist under `tests/features/**`.
- Checklist matrix and links are enforced by:
  - `tests/infrastructure/task-199-wave-e-frozen-layout-regression-checklist.test.ts`;
  - `tests/docs/tech-debt/task-199-wave-e-frozen-layout-regression-checklist.test.ts`.

## Сводка верификации

- Test step 1: frozen-layout checklist is updated for all Волна E feature stacks with explicit manual scenarios (`PASS`).
- Test step 2: links to checklist/test artifacts are validated by deterministic Jest checks (`PASS`).
- Test step 3: progress run result is documented in `docs/progress.md` (`PASS`).
