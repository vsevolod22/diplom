# Волна A/Meetings интеграционный чек-лист

- Дата: 2026-03-01
- Область: root public contract `@/features/meetings` + owner-подмодули `core/list/form/media/review/comments/members` + key dashboard meetings pages (`/meetings`, `/meetings/create`, `/meetings/upload`, `/meetings/:id`).
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-078` + `TASK-079`.

## Интеграционные сценарии (Ключевые Meetings Pages)

### MEET-I1 — Meetings list loading/search/sort and cards wiring
- Маршрут: `/meetings`
- Шаги:
  1. Открыть meetings list page.
  2. Использовать search and change sort order.
  3. Scroll list to trigger pagination and open card actions.
- Ожидается:
  - list query stays on `meetingQueryKeys.list(...)` + `kubbAuthRequestClient`;
  - list maps API payload through `getMeetingItems/getMeetingsNextCursor` + `mapMeeting`;
  - page renders `MeetingsCard` with stable sort and actions wiring.

### MEET-I2 — Recording flow from meetings list
- Маршрут: `/meetings`
- Шаги:
  1. Открыть add menu and start recording flow.
  2. Go through `StartRecordingModal` -> active `ScreenRecorder`.
  3. Stop recording and handle save/discard in `SaveRecordingModal`.
- Ожидается:
  - draft meeting create/update/delete contracts stay centralized;
  - save path navigates to `/meetings/create` with state payload;
  - discard/error path cleans recording state and draft meeting consistently.

### MEET-I3 — Create meeting page shell and draft-guard flow
- Маршрут: `/meetings/create`
- Шаги:
  1. Открыть create meeting page.
  2. Fill data, open review dialog and continue save flow.
  3. Инициировать back/cancel with unsaved data.
- Ожидается:
  - page composes `MeetingFormShell` through `useCreateMeetingsPageModel`;
  - modals slot includes `CreateProjectDialog`, `EditReviewDialog`, `UnsavedChangesDialog`;
  - navigation and draft cleanup go through `useDraftMeetingGuard` and model callbacks.

### MEET-I4 — Upload meeting page and processing/unsaved flow
- Маршрут: `/meetings/upload`
- Шаги:
  1. Открыть upload page and attach file.
  2. Отправить upload and open review/edit dialog.
  3. Close review flow with unsaved confirmation branch.
- Ожидается:
  - page composes `MeetingFormShell` + `UploadMeetingDialog` + `ProcessingDialog`;
  - upload model uses centralized submit/update/delete hooks without page-level duplicates;
  - unsaved confirm flow deletes draft when needed and returns to stable route.

### MEET-I5 — Meeting details review/chat/settings integration
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть meeting details page.
  2. Открыть settings/share/participants actions and review tabs.
  3. Использовать comments sidebar and Ask AI widget with meeting/project context.
- Ожидается:
  - details data comes from `useMeetingDetails`;
  - access role gating comes from `useMeetingUserRole`;
  - comments and AI interactions keep `meetingId/projectId` contracts and do not break layout.

### MEET-I6 — Meeting details fallback/access guards and navigation
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть invalid or inaccessible meeting id.
  2. Проверить not-found/error rendering.
  3. Использовать back action.
- Ожидается:
  - fallback branch shows stable not-found/error state;
  - membership/creator guard prevents unauthorized content rendering;
  - back action uses `history.back` fallback to `/meetings`.

## Локальные контракты и инварианты (`@/features/meetings` + owner-подмодули `src/features/meetings/**`)

- `MEET-C1`: meetings feature keeps boundary contract from `TASK-078`: no direct `@/pages/*` imports, а внешний мир использует только `@/features/meetings`, без legacy root shim.
- `MEET-C2`: `MeetingsCard` desktop/mobile use shared `useMeetingCardActions` + `MeetingActionDialogs` contract from `TASK-079`, при этом owner surface списка идёт через `list/index.ts`.
- `MEET-C3`: meetings list page uses stable query contract (`meetingQueryKeys.list` + kubb request client).
- `MEET-C4`: create/upload pages compose `MeetingFormShell` and keep modal contracts (`CreateProjectDialog`, `EditReviewDialog`, `UnsavedChangesDialog`) через root public API и owner-подмодули `form/review`.
- `MEET-C5`: meeting view keeps integrated contracts for `useMeetingDetails`, `useMeetingUserRole`, comments sidebar, and Ask AI widget; публичный meeting-domain contract для страницы идёт через `@/features/meetings`.
- `MEET-C6`: create/upload/view flows preserve navigation invariants to `/meetings` and `/meetings/:id` via page-model handlers.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-078/079` baseline) | После (`TASK-080`) |
|---|---|---|
| Integration visibility across key routes | Boundary/decomposition fixes existed but route-level expectations were implicit | `/meetings`, `/meetings/create`, `/meetings/upload`, `/meetings/:id` scenarios are explicitly documented and regression-covered |
| Meetings card actions/dialogs | Shared hook/adapter extraction existed, but list-page behavior was not documented end-to-end | List-page integration contract now fixes sort/search/pagination + action dialogs expectations |
| Create/upload draft flows | Draft/edit/unsaved behaviors were implemented in page models without S3 scenario checklist | S3 checklist fixes explicit create/upload lifecycle contracts and navigation outcomes |
| Meeting details orchestration | View page combined settings/review/comments/AI contracts but without consolidated scenario baseline | Details page interactions and guards are tracked as stable integration invariants |

## Доказательная база (автотесты)

- `tests/features/meetings/task-078-meetings-boundary.test.ts`
- `tests/features/meetings/modules/MeetingsCard/task-079-meetings-card-decomposition.test.ts`
- `tests/features/meetings/model/hooks/useMeetingCardActions.test.ts`
- `tests/pages/dashboard/meeting/list/task-064-meetings-page-kubb-client.test.ts`
- `tests/pages/dashboard/meeting/view/model/hooks/task-039-useMeetingDetails-wiring.test.ts`
- `tests/pages/dashboard/meeting/task-080-meetings-integration-contract.test.ts`
- `tests/docs/meetings/task-080-meetings-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for recorder media permissions and device-specific capture edge cases.
- Long-running upload + edit-review race conditions (slow backend and retries) are only partially covered by unit-level tests.
- Large transcript/comment payload performance on low-end mobile devices requires staging validation.
