# Волна A/Participants интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/participants/**` + key integration points on `/projects`, `/projects/:projectId`, `/meetings`, `/meetings/create`, `/meetings/upload`, `/meetings/:id`.
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-090` + `TASK-091`.

## Интеграционные сценарии (Ключевые Participants Pages)

### PART-I1 — Create project dialog participants step
- Маршрут: `/projects` (create-project flow)
- Шаги:
  1. Открыть create project dialog and go to members step.
  2. Search/add/remove members via participants picker.
  3. Proceed to project creation.
- Ожидается:
  - dialog composes `ParticipantsManager` with `buildParticipantSuggestions` source map;
  - participants list keeps dedupe and role/position mapping contracts;
  - project payload always includes creator id and selected members.

### PART-I2 — Project access tab participants management
- Маршрут: `/projects/:projectId` (settings/access tab)
- Шаги:
  1. Открыть project settings access tab.
  2. Add participant from company suggestions.
  3. Remove participant with confirmation dialog.
- Ожидается:
  - tab reuses `ParticipantsManager` and local `project-members` adapters;
  - add/remove actions go through project API hooks (`addProjectUsers`, `deleteProjectUserAsync`);
  - creator/current-role guards keep remove and toolbar permissions stable.

### PART-I3 — Meeting create page participants block
- Маршрут: `/meetings/create`
- Шаги:
  1. Открыть create meeting page and select project.
  2. Search/add/remove participants in form block.
  3. Continue through review/save flow.
- Ожидается:
  - page composes `MeetingFormShell` and injects `participantsManagerProps`;
  - `useMeetingFormEntities` builds participants contract through `useParticipantsManager`;
  - participants payload remains part of meeting create/update mutations.

### PART-I4 — Meeting upload page participants block
- Маршрут: `/meetings/upload`
- Шаги:
  1. Открыть upload page and attach file.
  2. Fill participants section and continue upload flow.
  3. Завершить edit-review/unsaved branches.
- Ожидается:
  - upload page composes `MeetingFormShell` with shared participants contract;
  - participants state comes from `useMeetingFormEntities` (`getParticipantsManagerProps`);
  - review/unsaved branches do not bypass participants manager wiring.

### PART-I5 — Meeting participants dialog from list/details
- Маршруты: `/meetings`, `/meetings/:id`
- Шаги:
  1. Открыть participants dialog from meetings list card action.
  2. Открыть participants dialog from meeting details mobile actions.
  3. Проверить dialog shell behavior for add/remove actions.
- Ожидается:
  - both surfaces use `MeetingParticipantsDialog` with meeting/project/company ids;
  - dialog renders `ParticipantsManager` and consistent badge/search contracts;
  - no layout-specific forks in participants logic.

### PART-I6 — Meeting participants adapter search/mutation lifecycle
- Маршруты: `/meetings`, `/meetings/:id` (dialog adapter runtime)
- Шаги:
  1. Инициировать participants query/load for target meeting.
  2. Execute add/remove operations.
  3. Search available candidates with exclusion of project/current participants.
- Ожидается:
  - adapter uses centralized query contracts and invalidates participants + meeting queries together;
  - add/remove permissions are guarded by role/creator/elevated access checks;
  - suggestion search excludes project users and already linked participants.

## Локальные контракты и инварианты (`src/features/participants/**`)

- `PART-C1`: feature exports public API through `src/features/participants/index.ts` (`ParticipantsManager`, `useParticipantsManager`, participant types).
- `PART-C2`: `useParticipantsManager` delegates reusable state/suggestion logic to `model/modules` contracts from `TASK-091`.
- `PART-C3`: `ParticipantsToolbar` uses centralized filter helper + excluded ids (`selectedParticipantIds` + `currentUserId`).
- `PART-C4`: projects integration points (`CreateProjectDialog`, `ProjectAccessTab`) reuse `ParticipantsManager` with local adapters and do not duplicate picker core logic.
- `PART-C5`: meetings form flow (`MeetingFormShell`, `useMeetingFormEntities`, create/upload page models) keeps shared participants manager contract.
- `PART-C6`: meeting dialog flow (`ParticipantsDialog`, `useMeetingParticipantsAdapter`) keeps centralized query invalidation and permission guards for participant mutations.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-090/091` baseline) | После (`TASK-092`) |
|---|---|---|
| Integration visibility | Boundary/decomposition fixes existed, but cross-page participants behavior was implicit | Key participants scenarios across projects + meetings are documented and regression-covered |
| Project flows | Create/access integrations reused participants contracts without consolidated S3 checklist | Create-project + project-access contracts are explicitly fixed as integration invariants |
| Meeting form flows | Shared participants manager wiring existed in create/upload models, but no single S3 contract | Create/upload participants lifecycle is documented as one stable contract chain |
| Meeting dialog flows | Adapter and dialog contracts existed without end-to-end scenario baseline | List/details dialog wiring, permission guards and invalidation lifecycle are tracked explicitly |

## Доказательная база (автотесты)

- `tests/features/participants/task-090-participants-boundary.test.ts`
- `tests/features/participants/task-091-participants-internal-decomposition.test.ts`
- `tests/features/participants/model/modules/participant-suggestions.test.ts`
- `tests/features/participants/model/modules/participants-manager-state.test.ts`
- `tests/features/projects/modules/create-project/project-participants.test.ts`
- `tests/features/meetings/modules/MeetingDialogs/meeting-participants-mappers.test.ts` проверяет owner-файл `src/features/meetings/members/meeting-participants-mappers.ts`
- `tests/features/participants/task-092-participants-integration-contract.test.ts`
- `tests/docs/participants/task-092-participants-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for combobox focus/keyboard navigation and dialog accessibility nuances on mobile/desktop.
- Concurrent participant mutations from multiple tabs/users can still introduce ordering races that are only partially covered by unit-level checks.
- Real backend permission matrix differences (role payload variants) should be revalidated in staging for meeting/project participant actions.
