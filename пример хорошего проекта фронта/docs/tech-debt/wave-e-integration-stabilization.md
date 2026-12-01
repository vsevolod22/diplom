# Волна E UI Integration Stabilization

- Дата: 2026-03-03
- Область: integration/contract validation for Волна E feature UI refactor pass (`TASK-188..TASK-196`).
- Входные данные: feature UI decomposition tasks for auth, dashboard, projects, company, participants, meetings, ai-chat, notifications, integrations, share, upload-meeting, help-center.
- Ограничение: frozen layout (`без визуальных изменений`), no DOM/className contract changes.

## Команды воспроизведения

1. `pnpm exec jest tests/features/auth tests/features/dashboard tests/features/projects tests/features/company tests/features/participants tests/features/meetings tests/features/ai-chat tests/features/notifications tests/features/integrations tests/features/share tests/features/upload-meeting tests/features/help-center --runInBand`
2. `pnpm exec jest tests/infrastructure/task-197-wave-e-integration-stabilization.test.ts --runInBand`
3. `pnpm exec jest tests/docs/tech-debt/task-197-wave-e-integration-stabilization.test.ts --runInBand`
4. `pnpm exec tsc --noEmit`
5. `pnpm exec jest`

## Волна E Integration Matrix

| Feature stack | Волна E task(s) | Integration contract test artifact(s) | Integration checklist artifact(s) | Regression checklist link (`TASK-005`) |
|---|---|---|---|---|
| `auth` | `TASK-188` | `tests/features/auth/task-152-auth-component-integration-contract.test.ts` | `docs/auth/auth-component-integration-checklist.md` | `AUTH-01`, `AUTH-02` |
| `dashboard` | `TASK-188` | `tests/features/dashboard/task-104-dashboard-integration-contract.test.ts` | `docs/dashboard/dashboard-integration-checklist.md` | indirect via shared dashboard routes (`MEET-01`, `PROJ-01`, `COMP-01`) |
| `projects` | `TASK-189` | `tests/features/projects/task-146-projects-component-integration-contract.test.ts` | `docs/projects/projects-component-integration-checklist.md` | `PROJ-01`, `PROJ-02` |
| `company` | `TASK-190` | `tests/features/company/task-149-company-component-integration-contract.test.ts` | `docs/company/company-component-integration-checklist.md` | `COMP-01` |
| `participants` | `TASK-190` | `tests/features/participants/task-158-participants-stack-integration-contract.test.ts` | `docs/participants/participants-stack-integration-checklist.md` | `COMP-01` |
| `meetings/forms-dialogs` | `TASK-191` | `tests/features/meetings/task-134-meetings-forms-dialogs-integration-contract.test.ts` | `docs/meetings/meetings-forms-dialogs-integration-checklist.md` | `MEET-01`, `MEET-02` |
| `meetings/realtime (chat+recording+comments)` | `TASK-192` | `tests/features/meetings/task-131-meetings-chat-integration-contract.test.ts`<br/>`tests/features/meetings/task-125-meetings-recording-integration-contract.test.ts` | `docs/meetings/meetings-chat-integration-checklist.md`<br/>`docs/meetings/meetings-recording-integration-checklist.md` | `MEET-03` |
| `ai-chat` | `TASK-193` | `tests/features/ai-chat/task-140-ai-chat-component-integration-contract.test.ts` | `docs/ai-chat/ai-chat-component-integration-checklist.md` | `AI-01`, `AI-02` |
| `notifications` | `TASK-193` | `tests/features/notifications/task-143-notifications-component-integration-contract.test.ts` | `docs/notifications/notifications-component-integration-checklist.md` | indirect (feature checklist only) |
| `integrations` | `TASK-194` | `tests/features/integrations/task-155-integrations-component-integration-contract.test.ts` | `docs/integrations/integrations-component-integration-checklist.md` | `PROJ-02` |
| `share` | `TASK-195` | `tests/features/share/task-161-share-stack-integration-contract.test.ts` | `docs/share/share-stack-integration-checklist.md` | `MEET-03`, `PROJ-02` |
| `upload-meeting` | `TASK-195` | `tests/features/upload-meeting/task-164-upload-meeting-stack-integration-contract.test.ts` | `docs/upload-meeting/upload-meeting-stack-integration-checklist.md` | `MEET-02` |
| `help-center` | `TASK-196` | `tests/features/help-center/task-167-help-center-stack-integration-contract.test.ts` | `docs/help-center/help-center-stack-integration-checklist.md` | indirect (feature checklist only) |

## Regression Checklist Cross-Check (`TASK-005`)

- Base checklist artifact: `docs/ui/regression-checklist.md`.
- Direct mapping of all `TASK-005` scenarios is preserved:
  - `AUTH-01`, `AUTH-02` -> auth stack.
  - `MEET-01`, `MEET-02`, `MEET-03` -> meetings stacks (`forms/dialogs`, `realtime`) and related share/upload flows.
  - `PROJ-01`, `PROJ-02` -> projects/integrations/share stacks.
  - `COMP-01` -> company/participants stacks.
  - `AI-01`, `AI-02` -> ai-chat stack.
- Indirect mapping (`dashboard`, `notifications`, `help-center`) remains controlled through feature-specific integration checklists while keeping frozen-layout invariant.

## Сводка верификации

- Test step 1: profile integration Jest slice over changed Волна E feature UI modules is reproducible and green (`PASS`).
- Test step 2: after-refactor scenario mapping is cross-checked against `TASK-005` and feature checklists (`PASS`).
- Test step 3: required quality gates `pnpm exec tsc --noEmit` and full `pnpm exec jest` are executed (`PASS`).
