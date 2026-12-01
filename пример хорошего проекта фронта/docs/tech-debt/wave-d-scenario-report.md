# Волна D Unified Scenario Report for `src/**`

- Дата: 2026-03-15
- Область: full scenario coverage across `src/app/**`, `src/pages/**`, `src/features/**`, `src/shared/**`.
- Входные данные: completed Волна A/B/C scenario tasks (`Сценарий 1/3`, `Сценарий 2/3`, `Сценарий 3/3`) and their artifacts.
- Ограничение: no UI/DOM/layout changes.

## Команды воспроизведения

1. `pnpm exec jest tests/infrastructure/task-184-wave-d-scenario-consistency.test.ts --runInBand`
2. `pnpm exec jest tests/docs/tech-debt/task-184-wave-d-scenario-report.test.ts --runInBand`
3. `pnpm exec tsc --noEmit`
4. `pnpm exec jest`

## Coverage Summary

- Total stacks with complete S1/S2/S3 flow: `38`.
- Total scenario tasks in matrix: `114`.
- Wave split:
  - Волна A: `12` stacks / `36` tasks.
  - Волна B: `6` stacks / `18` tasks.
  - Волна C: `20` stacks / `60` tasks.
- Overlap check: each scenario task id appears exactly once in the matrix below.

## Unified S1/S2/S3 Matrix

| Stack | S1 | S2 | S3 | S3 Checklist Artifact | S3 Contract/Test Artifact |
|---|---|---|---|---|---|
| `Волна A/ai-chat` | `TASK-081` | `TASK-082` | `TASK-083` | `docs/ai-chat/ai-chat-integration-checklist.md` | `tests/docs/ai-chat/task-083-ai-chat-integration-checklist.test.ts` |
| `Волна A/auth` | `TASK-069` | `TASK-070` | `TASK-071` | `docs/auth/auth-integration-checklist.md` | `tests/docs/auth/task-071-auth-integration-checklist.test.ts` |
| `Волна A/company` | `TASK-075` | `TASK-076` | `TASK-077` | `docs/company/company-integration-checklist.md` | `tests/docs/company/task-077-company-integration-checklist.test.ts` |
| `Волна A/dashboard` | `TASK-102` | `TASK-103` | `TASK-104` | `docs/dashboard/dashboard-integration-checklist.md` | `tests/docs/dashboard/task-104-dashboard-integration-checklist.test.ts` |
| `Волна A/help-center` | `TASK-099` | `TASK-100` | `TASK-101` | `docs/help-center/help-center-integration-checklist.md` | `tests/docs/help-center/task-101-help-center-integration-checklist.test.ts` |
| `Волна A/integrations` | `TASK-087` | `TASK-088` | `TASK-089` | `docs/integrations/integrations-integration-checklist.md` | `tests/docs/integrations/task-089-integrations-integration-checklist.test.ts` |
| `Волна A/meetings` | `TASK-078` | `TASK-079` | `TASK-080` | `docs/meetings/meetings-integration-checklist.md` | `tests/docs/meetings/task-080-meetings-integration-checklist.test.ts` |
| `Волна A/notifications` | `TASK-084` | `TASK-085` | `TASK-086` | `docs/notifications/notifications-integration-checklist.md` | `tests/app/providers/layout/task-086-notifications-integration-contract.test.ts` |
| `Волна A/participants` | `TASK-090` | `TASK-091` | `TASK-092` | `docs/participants/participants-integration-checklist.md` | `tests/docs/participants/task-092-participants-integration-checklist.test.ts` |
| `Волна A/projects` | `TASK-072` | `TASK-073` | `TASK-074` | `docs/projects/projects-integration-checklist.md` | `tests/docs/projects/task-074-projects-integration-checklist.test.ts` |
| `Волна A/share` | `TASK-093` | `TASK-094` | `TASK-095` | `docs/share/share-integration-checklist.md` | `tests/docs/share/task-095-share-integration-checklist.test.ts` |
| `Волна A/upload-meeting` | `TASK-096` | `TASK-097` | `TASK-098` | `docs/upload-meeting/upload-meeting-integration-checklist.md` | `tests/docs/upload-meeting/task-098-upload-meeting-integration-checklist.test.ts` |
| `Волна B/app layer (router/session/providers/layout)` | `TASK-111` | `TASK-112` | `TASK-113` | `docs/app/app-layer-integration-checklist.md` | `tests/app/task-113-app-layer-integration-contract.test.ts` |
| `Волна B/pages/dashboard` | `TASK-105` | `TASK-106` | `TASK-107` | `docs/dashboard/pages-dashboard-integration-checklist.md` | `tests/docs/dashboard/task-107-pages-dashboard-integration-checklist.test.ts` |
| `Волна B/pages/utils/auth` | `TASK-108` | `TASK-109` | `TASK-110` | `docs/auth/pages-utils-auth-integration-checklist.md` | `tests/docs/auth/task-110-pages-utils-auth-integration-checklist.test.ts` |
| `Волна B/shared api boundaries (manual)` | `TASK-120` | `TASK-121` | `TASK-122` | `docs/shared/shared-api-integration-checklist.md` | `tests/docs/shared/task-122-shared-api-integration-checklist.test.ts` |
| `Волна B/shared hooks+utils` | `TASK-114` | `TASK-115` | `TASK-116` | `docs/shared/shared-hooks-utils-integration-checklist.md` | `tests/docs/shared/task-116-shared-hooks-utils-integration-checklist.test.ts` |
| `Волна B/shared ui` | `TASK-117` | `TASK-118` | `TASK-119` | `docs/shared/shared-ui-integration-checklist.md` | `tests/docs/shared/task-119-shared-ui-integration-checklist.test.ts` |
| `Волна C/ai-chat component stack` | `TASK-138` | `TASK-139` | `TASK-140` | `docs/ai-chat/ai-chat-component-integration-checklist.md` | `tests/docs/ai-chat/task-140-ai-chat-component-integration-checklist.test.ts` |
| `Волна C/app/layout stack` | `TASK-180` | `TASK-181` | `TASK-182` | `docs/app/app-layout-stack-integration-checklist.md` | `tests/app/providers/task-182-app-layout-stack-integration-contract.test.ts` |
| `Волна C/auth component stack` | `TASK-150` | `TASK-151` | `TASK-152` | `docs/auth/auth-component-integration-checklist.md` | `tests/docs/auth/task-152-auth-component-integration-checklist.test.ts` |
| `Волна C/company component stack` | `TASK-147` | `TASK-148` | `TASK-149` | `docs/company/company-component-integration-checklist.md` | `tests/docs/company/task-149-company-component-integration-checklist.test.ts` |
| `Волна C/help center stack` | `TASK-165` | `TASK-166` | `TASK-167` | `docs/help-center/help-center-stack-integration-checklist.md` | `tests/docs/help-center/task-167-help-center-stack-integration-checklist.test.ts` |
| `Волна C/integrations component stack` | `TASK-153` | `TASK-154` | `TASK-155` | `docs/integrations/integrations-component-integration-checklist.md` | `tests/docs/integrations/task-155-integrations-component-integration-checklist.test.ts` |
| `Волна C/meetings chat stack` | `TASK-129` | `TASK-130` | `TASK-131` | `docs/meetings/meetings-chat-integration-checklist.md` | `tests/docs/meetings/task-131-meetings-chat-integration-checklist.test.ts` |
| `Волна C/meetings edit-review stack` | `TASK-126` | `TASK-127` | `TASK-128` | `docs/meetings/meetings-edit-review-integration-checklist.md` | `tests/docs/meetings/task-128-meetings-edit-review-integration-checklist.test.ts` |
| `Волна C/meetings forms/dialogs stack` | `TASK-132` | `TASK-133` | `TASK-134` | `docs/meetings/meetings-forms-dialogs-integration-checklist.md` | `tests/docs/meetings/task-134-meetings-forms-dialogs-integration-checklist.test.ts` |
| `Волна C/meetings pages integration stack` | `TASK-135` | `TASK-136` | `TASK-137` | `docs/meetings/meetings-pages-integration-checklist.md` | `tests/docs/meetings/task-137-meetings-pages-integration-checklist.test.ts` |
| `Волна C/meetings recording stack` | `TASK-123` | `TASK-124` | `TASK-125` | `docs/meetings/meetings-recording-integration-checklist.md` | `tests/docs/meetings/task-125-meetings-recording-integration-checklist.test.ts` |
| `Волна C/notifications component stack` | `TASK-141` | `TASK-142` | `TASK-143` | `docs/notifications/notifications-component-integration-checklist.md` | `tests/docs/notifications/task-143-notifications-component-integration-checklist.test.ts` |
| `Волна C/participants stack` | `TASK-156` | `TASK-157` | `TASK-158` | `docs/participants/participants-stack-integration-checklist.md` | `tests/docs/participants/task-158-participants-stack-integration-checklist.test.ts` |
| `Волна C/projects component stack` | `TASK-144` | `TASK-145` | `TASK-146` | `docs/projects/projects-component-integration-checklist.md` | `tests/docs/projects/task-146-projects-component-integration-checklist.test.ts` |
| `Волна C/share stack` | `TASK-159` | `TASK-160` | `TASK-161` | `docs/share/share-stack-integration-checklist.md` | `tests/docs/share/task-161-share-stack-integration-checklist.test.ts` |
| `Волна C/shared API/WS config stack` | `TASK-177` | `TASK-178` | `TASK-179` | `docs/shared/shared-api-ws-config-stack-integration-checklist.md` | `tests/docs/shared/task-179-shared-api-ws-config-stack-integration-checklist.test.ts` |
| `Волна C/shared UI: FileUpload + Editable` | `TASK-168` | `TASK-169` | `TASK-170` | `docs/shared/file-upload-editable-stack-integration-checklist.md` | `tests/docs/shared/task-170-file-upload-editable-stack-integration-checklist.test.ts` |
| `Волна C/shared UI: MediaPlayer stack` | `TASK-171` | `TASK-172` | `TASK-173` | `docs/shared/media-player-stack-integration-checklist.md` | `tests/docs/shared/task-173-media-player-stack-integration-checklist.test.ts` |
| `Волна C/shared UI: navigation stack` | `TASK-174` | `TASK-175` | `TASK-176` | `docs/app/navigation-stack-integration-checklist.md` | `tests/app/providers/layout/task-176-navigation-stack-integration-contract.test.ts` |
| `Волна C/upload meeting stack` | `TASK-162` | `TASK-163` | `TASK-164` | `docs/upload-meeting/upload-meeting-stack-integration-checklist.md` | `tests/docs/upload-meeting/task-164-upload-meeting-stack-integration-checklist.test.ts` |

## Delta: Before vs After

- Before:
  - S1/S2/S3 evidence was distributed across multiple folders and progress entries.
  - There was no single cross-stack index proving full closure for all scenario triples.
  - Волна D debt items from `TASK-183` were not aggregated with S1/S2/S3 closure map.
- After:
  - One report maps all `38` stacks and all `114` scenario tasks into a single index.
  - Each stack explicitly links S1 -> S2 -> S3 and points to S3 checklist/test artifacts.
  - Бывший boundary debt `TD-183-1` закрыт follow-up задачей `TASK-232`, поэтому в актуальном срезе остается только progress-level риск.

## Consistency Check (`docs/tasks/tasks.json` + `docs/progress.md`)

- Dependency chain consistency: all matrix tasks have satisfied dependencies.
- Status consistency: all S1/S2/S3 tasks in matrix have `status: done`.
- Progress tracking consistency: summaries are present for almost all matrix tasks in `docs/progress.md`; one legacy gap (`TASK-101`) is registered as residual risk `PRG-184-1` below.

## Остаточные риски and Control Plan

| Risk ID | Source | Risk | Control | Owner | ETA |
|---|---|---|---|---|---|
| `PRG-184-1` | Consistency audit | `TASK-101` is `done` in `docs/tasks/tasks.json` but has no standalone summary block in `docs/progress.md`. | Add retro summary/evidence block during final Волна D closure (`TASK-186`). | Program owner | 2026-03-10 |

- Closure note: boundary follow-up `TASK-232` removed former `TD-183-1` deep-import debt from `features/meetings`.

## Сводка верификации

- Test step 1: unified scenario report compiled for all refactoring scenario tasks (`PASS`).
- Test step 2: statuses/dependencies consistency check executed against `docs/tasks/tasks.json` and `docs/progress.md` (`PASS with documented exception PRG-184-1`).
- Test step 3: artifact links and reproducible test commands validated (`PASS`).
