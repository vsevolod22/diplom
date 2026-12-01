# Волна C/Meetings Forms Dialogs Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/meetings/form/**` + `src/features/meetings/members/**` для participants surface + route integrations in `/meetings/create`, `/meetings/upload`, `/meetings/:id`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-132` + `TASK-133`.

## Интеграционные сценарии (Meetings Forms Dialogs Stack)

### MFDLG-I1 — Create page shell wiring for form sections and modal chain
- Маршрут: `/meetings/create`
- Шаги:
  1. Открыть create meeting page and wait for initial loading resolution.
  2. Validate shell composition for basic info, participants, and actions sections.
  3. Инициировать primary action and verify modal chain availability.
- Ожидается:
  - page composes `MeetingFormShell` with `meetingBasicInfoProps`, `participantsManagerProps`, and `meetingFormActionsProps`;
  - create flow keeps `CreateProjectDialog`, `EditReviewDialog`, and `UnsavedChangesDialog` in `modalsSlot`;
  - primary action in page-model remains review-first (`openEditDialog`) and does not bypass dialog orchestration.

### MFDLG-I2 — Upload page shell wiring for file action + form/dialog orchestration
- Маршрут: `/meetings/upload`
- Шаги:
  1. Открыть upload meeting page and validate shell rendering.
  2. Инициировать upload action and verify dialog payload bindings.
  3. Validate edit/unsaved branches remain connected after upload flow transitions.
- Ожидается:
  - page composes `MeetingFormShell` with upload `headerActions` and `ProcessingDialog` footer;
  - modal chain includes `UploadMeetingDialog`, `CreateProjectDialog`, `EditReviewDialog`, and `UnsavedChangesDialog`;
  - upload page-model preserves `handleUploadMeeting`, `handleContinueTooEarly`, and unsaved cleanup (`deleteMeetingAsync`) contracts.

### MFDLG-I3 — Shared form-entities pipeline for projects/participants and loading states
- Маршрут: `/meetings/create`, `/meetings/upload`
- Шаги:
  1. Select project and inspect participants data dependencies in create/upload flows.
  2. Validate create-project dialog bridge and project selection updates.
  3. Validate loading-state derivation for participants section under busy/project-dependent states.
- Ожидается:
  - `useMeetingFormEntities` remains the single integration point for `meetingBasicInfoProps`, participants-manager props, and create-project dialog props;
  - project options/selected project id/loading rules stay delegated to `form/model/meeting-form-entities-state`;
  - cross-feature queries are consumed through `form/meeting-form-dialog-dependencies.adapter` only.

### MFDLG-I4 — Meeting participants dialog integration across desktop/mobile variants
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть participants dialog from meeting actions.
  2. Validate participant search/add/remove flows and remove-guard behavior.
  3. Validate open/close behavior for both desktop `Dialog` and mobile `Drawer` variants.
- Ожидается:
  - `members/MeetingDialogs/MeetingParticipantsDialog` uses `useMeetingParticipantsAdapter` as integration source for participants/actions/loading;
  - dialog content is shared between desktop/mobile containers without diverging contracts;
  - open-state callbacks (`onOpenChange`) stay stable and are forwarded to parent integrations.

### MFDLG-I5 — Meeting settings dialog integration with edit permissions and delete branch
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть settings from meeting page actions.
  2. Validate model-driven rendering (skeleton/not-found/form) and read-only permissions branch.
  3. Инициировать delete confirmation branch and verify close/navigation path.
- Ожидается:
  - `MeetingPage` keeps settings state orchestration (`isSettingsOpen`, `handleOpenSettings`) and passes it into `MeetingSettingsDialog`;
  - `MeetingSettingsDialog` delegates data/editability/form props to `form/use-meeting-settings-dialog-model`;
  - delete flow uses centralized dialog branch with `deleteMeetingAsync`, close callback, and fallback navigation behavior.

### MFDLG-I6 — S1/S2 boundary and decomposition contracts remain stable in forms/dialogs modules
- Маршрут: internal module contract (`src/features/meetings/form/**` + `src/features/meetings/members/**`)
- Шаги:
  1. Проверить cross-feature dependencies still go through local meetings adapters.
  2. Проверить extracted helper modules continue to own derived query/search/access/loading logic.
  3. Ensure no rollback of boundary/decomposition outcomes from `TASK-132` and `TASK-133`.
- Ожидается:
  - `useMeetingParticipantsAdapter` and `useMeetingFormEntities` keep bounded integration boundaries from `TASK-132`;
  - `meeting-participants-state` and `form/model/meeting-form-entities-state` remain the single source for derived logic from `TASK-133`;
  - forms/dialogs route integrations consume these contracts without reintroducing inline duplicate logic.

## Локальные контракты и инварианты (`src/features/meetings/form/**` + `src/features/meetings/members/**`)

- `MFDLG-C1`: boundary contract from `TASK-132` remains stable: cross-feature dependencies for forms/dialogs are consumed via `form/meeting-form-dialog-dependencies.adapter`.
- `MFDLG-C2`: boundary contract from `TASK-132` remains stable: `members/use-meeting-participants-adapter` использует только публичные импорты из `features/auth`, `features/company` и `features/projects`.
- `MFDLG-C3`: decomposition contract from `TASK-133` remains stable: participant query/search/access/remove guards stay in `meeting-participants-state`.
- `MFDLG-C4`: decomposition contract from `TASK-133` remains stable: project options/selection/loading derivations stay in `form/model/meeting-form-entities-state`.
- `MFDLG-C5`: create/upload pages keep `MeetingFormShell` as route-level integration shell and keep dialog orchestration in page models.
- `MFDLG-C6`: meeting details page keeps participants/settings dialog orchestration (`MobileMeetingActions` + `MeetingSettingsDialog`) without contract divergence between desktop/mobile variants.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-132/133` baseline) | После (`TASK-134`) |
|---|---|---|
| Route-level visibility for forms/dialogs interactions | Boundary/decomposition contracts existed, but create/upload/details route interactions were implicit | Route-level scenarios across `/meetings/create`, `/meetings/upload`, and `/meetings/:id` are documented and regression-covered |
| Dialog orchestration consistency | Modal chains existed in page code, but lifecycle invariants were spread across hooks/files | Create/upload/settings/participants dialog orchestration is fixed as explicit S3 integration expectations |
| Shared form-entities guarantees | Helper modules existed after S2 without a dedicated integration checklist tying them to routes | `useMeetingFormEntities` integration behavior is documented with project/participants loading and create-project bridge invariants |
| Regression control for S1/S2 outcomes | Adapter/module extraction from `TASK-132/133` was validated mostly by local module tests | S3 checklist links those contracts to page-level flows and residual-risk boundaries |

## Доказательная база (автотесты)

- `tests/features/meetings/task-132-meetings-forms-dialogs-boundary.test.ts`
- `tests/features/meetings/task-133-meetings-forms-dialogs-internal-decomposition.test.ts`
- `tests/features/meetings/task-134-meetings-forms-dialogs-integration-contract.test.ts`
- `tests/docs/meetings/task-134-meetings-forms-dialogs-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for dialog animation/focus-trap nuances across desktop and mobile breakpoints.
- Asynchronous query timing differences can still produce environment-specific loading flicker for participants/project dependencies.
- Very large participant datasets still require staging validation for search responsiveness and dialog scroll performance.
