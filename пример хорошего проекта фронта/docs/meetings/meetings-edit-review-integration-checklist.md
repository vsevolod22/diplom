# Волна C/Meetings Edit-Review Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: review owner contract `src/features/meetings/review/index.ts` + текущая runtime-реализация `src/features/meetings/modules/edit-review/**` и `src/features/meetings/model/hooks/useEditReview*.ts` + edit-review route integrations in `/meetings/:id`, `/meetings/create`, `/meetings/upload`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-126` + `TASK-127`.

## Интеграционные сценарии (Meetings Edit-Review Stack)

### MEDIT-I1 — Meeting details page wiring for review controller and tabs shell
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть meeting details page.
  2. Проверить review section initializes controller and renders insights tabs.
  3. Toggle edit mode and save from sticky save bar.
- Ожидается:
  - `MeetingPage` creates `reviewController` via `useEditReviewController` with `meeting.id/projectId`;
  - `MeetingInsightsTabs` receives the same controller and renders `EditReviewTabs` shell;
  - save action is delegated to controller (`saveChanges`) and edit state drives `MeetingSaveBar` visibility.

### MEDIT-I2 — Quotes and highlight navigation between insights tabs and comments sidebar
- Маршрут: `/meetings/:id`
- Шаги:
  1. Select text in summary/transcript/todo and send quote to comments.
  2. Navigate back from comment quote to source location.
  3. Ensure active tab and highlight are synchronized.
- Ожидается:
  - `MeetingInsightsTabs` passes `onQuoteToChat`, `highlightedQuote`, `quoteNavigationToken`, `onClearHighlight` to `EditReviewTabs`;
  - `EditReviewTabs` resolves navigation via `resolveQuoteNavigationRequest` and highlight state via `resolveEditReviewQuoteHighlightState`;
  - comments sidebar contracts in `MeetingPage` preserve `pendingQuote` and quote-navigation callbacks.

### MEDIT-I3 — Dialog edit-review flow with tab-specific reset and processing branch
- Маршрут: `/meetings/create`, `/meetings/upload`
- Шаги:
  1. Открыть `EditReviewDialog` from create/upload flow.
  2. Switch tabs and trigger reset.
  3. Simulate summary processing state and continue flow.
- Ожидается:
  - `EditReviewDialog` initializes controller in forced editing mode (`initialEditing: true`, `exitEditModeOnSave: false`);
  - reset action routes to tab-specific handlers (`resetSummaryChanges` / `resetTranscriptChanges` / `resetTodoChanges`);
  - processing branch uses centralized `onContinueTooEarly` callback without dialog-local side effects.

### MEDIT-I4 — Create meeting page integration with edit-review dialog save contract
- Маршрут: `/meetings/create`
- Шаги:
  1. Открыть create page and fill required form fields.
  2. Инициировать primary action to open review dialog.
  3. Save from dialog and verify handoff to create-model submit pipeline.
- Ожидается:
  - `CreateMeetingsPage` composes `EditReviewDialog` via `useCreateMeetingsPageModel`;
  - model keeps `onPrimaryAction: openEditDialog` for review-first flow;
  - create dialog adapter (`use-meeting-dialogs`) wraps `onSave` in `handleSubmit` + `submitMeeting` contract.

### MEDIT-I5 — Upload flow integration with edit-review close/continue/unsaved branches
- Маршрут: `/meetings/upload`
- Шаги:
  1. Upload a file and open edit-review dialog after draft creation.
  2. Инициировать continue-too-early branch.
  3. Close dialog without save and verify unsaved cleanup path.
- Ожидается:
  - upload model opens edit-review after successful upload-submit (`setIsEditDialogOpen(true)`);
  - continue-too-early branch updates draft meeting via `updateMeetingAsync` and navigates to `/meetings/{id}`;
  - close-without-save path opens unsaved dialog and cleanup uses `deleteMeetingAsync` when draft id exists.

### MEDIT-I6 — S1/S2 boundary and decomposition contracts remain stable behind review owner contract
- Маршрут: owner contract `src/features/meetings/review/index.ts` -> internal runtime (`src/features/meetings/modules/edit-review/** + hooks`)
- Шаги:
  1. Проверить project assignees in edit-review data hook are obtained through local adapter.
  2. Проверить tabs/controller delegate derived logic to extracted model modules.
  3. Ensure no rollback of boundary changes from `TASK-126` and decomposition from `TASK-127`.
- Ожидается:
  - `review/index.ts` remains the canonical owner entrypoint for edit-review runtime while current implementation still resolves into legacy modules/hooks as compatibility internals;
  - `useEditReviewData` uses `useTodoProjectAssignees` from `meetings/todo` and avoids deep imports into project API internals;
  - `EditReviewTabs` delegates tab/highlight/navigation calculations to `model/edit-review-tabs-state`;
  - `useEditReviewController` delegates baseline/normalization logic to `model/modules/edit-review-controller-state`.

## Локальные контракты и инварианты (`src/features/meetings/review/index.ts` -> edit-review runtime internals)

- `MEDIT-C1`: boundary contract from `TASK-126` remains stable: внешний владелец для edit-review проходит через `src/features/meetings/review/index.ts`, а edit-review hooks read project users through `meetings/todo` and avoid deep `features/projects` internals.
- `MEDIT-C2`: decomposition contract from `TASK-127` remains stable: `EditReviewTabs` keeps tab/highlight/navigation computation in `model/edit-review-tabs-state`.
- `MEDIT-C3`: decomposition contract from `TASK-127` remains stable: `useEditReviewController` keeps baseline/transcript/form normalization in `model/modules/edit-review-controller-state`.
- `MEDIT-C4`: `/meetings/:id` integration shell remains stable: `MeetingPage` + `MeetingInsightsTabs` keep single controller source and save-bar interaction.
- `MEDIT-C5`: create flow keeps review-first save contract: dialog save is form-submit driven and initiated from page-model primary action.
- `MEDIT-C6`: upload flow keeps close/continue cleanup invariants: continue-too-early uses `updateMeetingAsync`; unsaved close uses centralized delete-and-finish branch.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-126/127` baseline) | После (`TASK-128`) |
|---|---|---|
| Route-level visibility for edit-review | Boundary/decomposition were fixed, but interactions across `/meetings/:id`, `/meetings/create`, `/meetings/upload` were implicit | Route-level edit-review integration scenarios are documented and regression-covered |
| Quote-driven collaboration flow | Quote highlighting/navigation existed in tabs/sidebar contracts without explicit S3 checklist | Quote-to-chat and quote-navigation invariants are fixed as explicit integration expectations |
| Dialog lifecycle consistency | Create/upload dialog branches (save, continue-too-early, unsaved close) existed in separate model hooks | Unified lifecycle contracts are documented and guarded by integration evidence tests |
| Regression control for S1/S2 outcomes | Adapter/module extraction from `TASK-126/127` existed as local tests only | S3 checklist ties those contracts to page-level behavior and residual-risk boundaries |

## Доказательная база (автотесты)

- `tests/features/meetings/task-126-meetings-edit-review-boundary.test.ts`
- `tests/features/meetings/task-127-meetings-edit-review-internal-decomposition.test.ts`
- `tests/features/meetings/task-128-meetings-edit-review-integration-contract.test.ts`
- `tests/docs/meetings/task-128-meetings-edit-review-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for text-selection UX (BlockNote/native selection) and browser-specific quote popover behavior.
- Clipboard and selection APIs (`navigator.clipboard`, `window.getSelection`) may differ across environments and require staging validation.
- Very large transcripts/todo lists still need performance validation for search/filter + quote-navigation smooth scrolling on low-end devices.
