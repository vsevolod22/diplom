# Волна C/Meetings Pages Integration Stack Checklist

- Дата: 2026-03-02
- Область: `src/pages/dashboard/meeting/**` + meetings public contract `@/features/meetings`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-135` + `TASK-136`.

## Интеграционные сценарии (Meetings Pages Integration Stack)

### MPAGE-I1 — Meetings list page keeps query/recording/actions orchestration stable
- Маршрут: `/meetings`
- Шаги:
  1. Открыть meetings list page and verify list query contract.
  2. Инициировать add actions for recording and upload branches.
  3. Проверить create-project bridge for recording flow.
- Ожидается:
  - list query keeps `meetingQueryKeys.list(...)` + `kubbAuthRequestClient` + `getMeetingsNextCursor`;
  - page keeps actions routing (`openStartRecordingModal`, navigation to `/meetings/upload`);
  - recording orchestration keeps `StartRecordingModal`, `SaveRecordingModal`, `ScreenRecorder`, `CreateProjectDialog`, and `UnsavedChangesDialog`.

### MPAGE-I2 — Create meeting page keeps shell + dialogs + draft-guard contract
- Маршрут: `/meetings/create`
- Шаги:
  1. Открыть create meeting page and verify shell composition.
  2. Инициировать primary action and review dialog flow.
  3. Инициировать back/cancel branch and verify draft-guard path remains centralized.
- Ожидается:
  - page composes `MeetingFormShell` with `meetingBasicInfoProps`, `participantsManagerProps`, and `meetingFormActionsProps`;
  - modals slot keeps `CreateProjectDialog`, `EditReviewDialog`, `UnsavedChangesDialog`;
  - create page model keeps `useDraftMeetingGuard`, `useMeetingDialogs`, and `useMeetingPrefill` orchestration without route-level duplicates.

### MPAGE-I3 — Upload meeting page keeps upload/edit/unsaved integration contract
- Маршрут: `/meetings/upload`
- Шаги:
  1. Открыть upload page and verify shell rendering with upload header action.
  2. Инициировать upload flow and verify edit-review handoff.
  3. Проверить unsaved-confirm cleanup path for draft meeting.
- Ожидается:
  - page composes `MeetingFormShell` with `UploadMeetingDialog` and `ProcessingDialog`;
  - upload model preserves `detectMediaAttributes`, `submitMeeting`, and `onContinueTooEarly` flow;
  - unsaved branch keeps draft cleanup (`deleteMeetingAsync`) and stable navigation (`/meetings` or `/meetings/:id`).

### MPAGE-I4 — Meeting details page keeps view/chat/edit-review/settings/mobile actions stable
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть meeting details route and verify data fetch + role guard wiring.
  2. Открыть participants/share/settings actions from mobile actions block.
  3. Проверить comments/AI/review orchestration contracts stay connected.
- Ожидается:
  - details route keeps `useMeetingDetails`, `useMeetingUserRole`, and `MeetingSettingsDialog` wiring;
  - `CommentsSidebar`, `useMeetingChat`, and `useEditReviewController` stay integrated in page composition;
  - `MobileMeetingActions` keeps `ShareMeetingDialog` + `MeetingParticipantsDialog` triggers without contract drift.

### MPAGE-I5 — S1 boundary contract (`TASK-135`) remains stable across meeting pages after migration to `@/features/meetings`
- Маршрут: `src/pages/dashboard/meeting/**` (module-wide)
- Шаги:
  1. Check meeting pages imports for cross-feature meeting model contracts.
  2. Проверить `MeetingPage` and `MeetingInsightsTabs` use direct imports from `@/features/ai-chat` and `@/features/meetings`.
  3. Проверить no rollback to direct usage of compatibility root `@/features/meetings` или deep-import usage of `@/features/meetings/model`.
- Ожидается:
  - page layer keeps cross-feature access through direct feature public APIs;
  - meeting view chat/edit-review contracts stay rooted in `@/features/meetings`;
  - boundary guarantees from `TASK-135` remain valid for S3 integration flows without page-level bridge или compatibility root import.

### MPAGE-I6 — S2 decomposition contract (`TASK-136`) remains stable in create/upload prefill pipeline
- Маршрут: `/meetings/create`, `/meetings/upload`
- Шаги:
  1. Проверить create/upload prefill hooks still delegate shared logic into `meeting-prefill` module.
  2. Проверить shared module remains single source for location/entity/draft prefill primitives.
  3. Ensure route-level models consume the decomposed prefill contract without duplicate logic reintroduction.
- Ожидается:
  - both prefill hooks keep imports from `src/pages/dashboard/meeting/model/modules/meeting-prefill.ts`;
  - shared module still exports `applyMeetingLocationPrefill`, `applyMeetingEntityPrefill`, `syncDraftMeetingIdRef`, `toRoundedHalfHourTime`, `toClockTime`;
  - create/upload model integrations keep decomposed prefill behavior from `TASK-136` intact.

## Локальные контракты и инварианты (`src/pages/dashboard/meeting/**`)

- `MPAGE-C1`: meetings pages use direct feature public APIs for cross-feature interactions; `@/features/meetings` is the only external meetings entrypoint and `feature-internals.ts` is absent.
- `MPAGE-C2`: meetings list route keeps query + pagination integration via `meetingQueryKeys` and `getMeetingsNextCursor`.
- `MPAGE-C3`: create route keeps draft-guard and review dialog orchestration in page model hooks.
- `MPAGE-C4`: upload route keeps upload/edit/unsaved flow orchestration in page model hooks with draft cleanup.
- `MPAGE-C5`: meeting view route keeps chat/comments/edit-review/settings/mobile actions wiring without page-level contract drift.
- `MPAGE-C6`: create/upload prefill logic remains centralized in `meeting-prefill` shared module from `TASK-136`.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-135/136` baseline) | После (`TASK-137`) |
|---|---|---|
| Route-level integration baseline for meetings pages | Boundary and decomposition fixes existed, but route interactions were still spread across files | S3 checklist documents stable route contracts for `/meetings`, `/meetings/create`, `/meetings/upload`, `/meetings/:id` |
| Boundary outcomes visibility | Page-level bridge usage was enforced mostly by boundary-focused checks | S3 ties direct feature-public-import guarantees directly to page interaction scenarios |
| Prefill decomposition visibility | Shared prefill primitives existed after S2, but route-level expectations were implicit | S3 explicitly locks create/upload prefill invariants and links them to page model orchestration |
| Evidence consolidation | Evidence was split across task-specific tests | S3 checklist aggregates boundary + decomposition + integration evidence with residual risks |

## Доказательная база (автотесты)

- `tests/pages/dashboard/meeting/task-135-meetings-pages-boundary.test.ts`
- `tests/pages/dashboard/meeting/task-136-meetings-pages-internal-decomposition.test.ts`
- `tests/pages/dashboard/meeting/task-137-meetings-pages-integration-contract.test.ts`
- `tests/docs/meetings/task-137-meetings-pages-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for responsive modal layering and focus behavior on real mobile devices.
- Slow backend responses can still affect perceived transitions between upload/edit-review/unsaved branches.
- Very large meeting payloads (participants, transcript-linked comment navigation) still need staging performance validation.
