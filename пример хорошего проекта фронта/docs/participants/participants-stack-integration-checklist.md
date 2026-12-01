# Волна C/Participants Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/participants/**` + key integration entrypoints in `src/features/projects/modules/create-project/**`, `src/features/projects/modules/settings/**`, `src/features/meetings/**`, `src/pages/dashboard/meeting/**`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-156` + `TASK-157`.

## Интеграционные сценарии (Participants Stack)

### PARTCOMP-I1 — Create project flow keeps participants step wiring stable
- Маршруты: `/projects`, `/meetings`, `/meetings/create`, `/meetings/upload`
- Шаги:
  1. Открыть Create Project dialog from any entrypoint.
  2. Move from `info` to `members`, then continue to `integrations`.
  3. Add/remove users in members step before project creation.
- Ожидается:
  - `CreateProjectDialog` keeps explicit step union `info/members/integrations`;
  - members step renders `ParticipantsManager` with `currentUserId` and suggestion pool from `buildParticipantSuggestions`;
  - payload keeps creator id in `allMemberIds` and appends selected participants without duplicates.

### PARTCOMP-I2 — Project settings access tab keeps participants management contracts
- Маршрут: `/projects/:projectId` (settings/access tab)
- Шаги:
  1. Открыть project settings access tab.
  2. Add participant from company suggestions.
  3. Remove participant via confirm dialog.
- Ожидается:
  - tab reuses `ParticipantsManager` and local project-member adapters;
  - add/remove paths remain `addProjectUsers` and `deleteProjectUserAsync`;
  - toolbar/remove permissions keep creator-role guards and creator-protection behavior.

### PARTCOMP-I3 — Meeting create/upload pages keep shared participants manager chain
- Маршруты: `/meetings/create`, `/meetings/upload`
- Шаги:
  1. Открыть create/upload page and select project.
  2. Interact with participants block before submit.
  3. Continue submit/review flow.
- Ожидается:
  - page shells pass `participantsManagerProps` into `MeetingFormShell`;
  - `MeetingFormShell` renders `ParticipantsManager` through shared form slot;
  - `useMeetingFormEntities` keeps `useParticipantsManager` orchestration for project users + company suggestions.

### PARTCOMP-I4 — Meeting participants dialog keeps list/details integration parity
- Маршруты: `/meetings`, `/meetings/:id`
- Шаги:
  1. Открыть participants dialog from list card actions.
  2. Открыть participants dialog from meeting details mobile actions.
  3. Try add/remove actions for allowed and forbidden roles.
- Ожидается:
  - both surfaces compose `MeetingParticipantsDialog` with meeting/project/company ids;
  - dialog uses `useMeetingParticipantsAdapter` and keeps forbidden-add guard toast;
  - remove flow keeps role/creator/project guards and confirmation dialog behavior.

### PARTCOMP-I5 — Participants adapter keeps query, search and invalidation lifecycle
- Маршруты: `/meetings`, `/meetings/:id` (adapter runtime)
- Шаги:
  1. Load meeting participants query.
  2. Execute add/remove mutations.
  3. Search candidates with project/meeting exclusions.
- Ожидается:
  - query key remains `/api/v1/meeting-user/{meeting_id}/`;
  - add/remove lifecycle still invalidates both participants and meeting query groups;
  - search lifecycle keeps `buildMeetingParticipantSearchSuggestions` and excludes project users + existing participants.

### PARTCOMP-I6 — No rollback of TASK-156/TASK-157 boundary and decomposition outcomes
- Маршрут: internal participants contracts (`src/features/participants/**`)
- Шаги:
  1. Проверить shared imports stay behind dedicated participants adapters/facade.
  2. Проверить S2 helper modules remain active in manager hook, toolbar, and columns runtime paths.
  3. Проверить feature public API exports stay stable.
- Ожидается:
  - only participants adapters import `@/shared/config/i18n/i18n` and `@/shared/utils/roles`;
  - manager/runtime keeps delegation to `participants-manager-transitions`, `participants-toolbar-state`, `participants-display`;
  - public entrypoint still exports `ParticipantsManager` and `useParticipantsManager`.

## Локальные контракты и инварианты (`src/features/participants/**` + participants entrypoints in projects/meetings)

- `PARTCOMP-C1`: create-project and project-settings access flows keep `ParticipantsManager` wiring through local project adapters.
- `PARTCOMP-C2`: meeting create/upload flows keep shared participants contract chain (`useMeetingFormEntities -> MeetingFormShell -> ParticipantsManager`).
- `PARTCOMP-C3`: meeting list/details dialog surfaces keep one `MeetingParticipantsDialog` contract with adapter-backed add/remove/search lifecycle.
- `PARTCOMP-C4`: query invalidation after participants mutations keeps dual invalidation contract (participants + meeting queries).
- `PARTCOMP-C5`: participants shared boundary remains centralized in `model/shared-boundary.ts` with dedicated i18n/roles adapters.
- `PARTCOMP-C6`: S2 helper decomposition remains active in runtime paths for manager transitions, toolbar state, and participant display metadata.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-156/157` baseline) | После (`TASK-158`) |
|---|---|---|
| Integration visibility on key pages | S1/S2 fixed boundaries and decomposition inside participants, but route-level integration checkpoints were implicit | S3 checklist fixes integration contracts across projects and meetings entrypoints with explicit regression checkpoints |
| Meeting dialog/search/mutation lifecycle confidence | Adapter contracts existed without one consolidated S3 scenario map | S3 aligns query/search/mutation contracts and list/details dialog parity into one stable integration baseline |
| Boundary/decomposition regression control | Boundary and helper tests existed in isolation | S3 links boundary + decomposition guarantees to cross-page participants integration scenarios |

## Доказательная база (автотесты)

- `tests/features/participants/task-156-participants-stack-boundary.test.ts`
- `tests/features/participants/task-157-participants-stack-internal-decomposition.test.ts`
- `tests/features/participants/task-158-participants-stack-integration-contract.test.ts`
- `tests/docs/participants/task-158-participants-stack-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for combobox keyboard/focus behavior and dialog accessibility details on mobile/desktop.
- Concurrent participant mutations from multiple tabs/users can still expose ordering races that unit-level checks only partially cover.
- Real backend permission matrix variants should still be validated in staging for add/remove participant flows.
