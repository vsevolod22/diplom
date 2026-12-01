# Волна C/Upload Meeting Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/upload-meeting/**` + key integration entrypoints in `src/pages/dashboard/meeting/upload/**`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-162` + `TASK-163`.

## Интеграционные сценарии (Upload Meeting Stack)

### UPLOADSTACK-I1 — Upload page shell keeps feature public API wiring and modal pipeline stable
- Маршрут: `/meetings/upload`
- Шаги:
  1. Открыть upload meeting page.
  2. Инициировать attach action from header button.
  3. Проверить upload/create-project/edit-review/unsaved dialogs remain composed in one shell pipeline.
- Ожидается:
  - `UploadMeetingPage` imports `UploadMeetingDialog` from `@/features/upload-meeting` public API;
  - header action keeps `onClick={openUploadDialog}` and variant switch by `isFileAttached`;
  - `MeetingFormShell` keeps `UploadMeetingDialog`, `CreateProjectDialog`, `EditReviewDialog`, `UnsavedChangesDialog` under `modalsSlot`.

### UPLOADSTACK-I2 — Upload page model keeps attach/user guards and upload dialog state contracts
- Маршрут: `/meetings/upload`
- Шаги:
  1. Инициировать primary action without attached file.
  2. Инициировать primary action without current user id.
  3. Attach file and verify dialog state + label wiring.
- Ожидается:
  - `useCreateMeetingsPageModel` keeps guard toasts for missing file and missing user;
  - media attributes still come from `detectMediaAttributes` and upload submit keeps `doTranscribe: false`;
  - `useMeetingDialogs` remains canonical source for `isUploadDialogOpen`, `meetingUploadFile`, `uploadDialogProps`, `uploadButtonLabel`.

### UPLOADSTACK-I3 — Submit orchestration keeps create/update + upload + rollback + edit-review continuation flow
- Маршруты: `/meetings/upload`, `/meetings/:id`
- Шаги:
  1. Отправить create flow with file.
  2. Отправить edit flow with file.
  3. Simulate upload failure for new meeting and verify rollback.
- Ожидается:
  - `useMeetingMutations` keeps sequence `create/update -> upload -> onSuccess`;
  - rollback contract remains: upload error for new meeting triggers best-effort `deleteMeetingAsync`;
  - edit-review continuation path still uses `handleContinueTooEarly` and navigates to `/meetings/:id` after successful update.

### UPLOADSTACK-I4 — Shared/API dependency stays behind the explicit shared boundary, while auth stays on the page owner
- Маршрут: internal runtime contracts
- Шаги:
  1. Проверить non-adapter files in upload stack do not import shared request-client/i18n internals directly.
  2. Проверить upload current-user dependency stays on the page owner import from `@/features/auth`.
  3. Проверить shared boundary remains explicit in `shared-boundary.ts`.
- Ожидается:
  - direct imports of `@/shared/api/request-client` and `@/shared/config/i18n/i18n` are isolated in `shared-boundary.ts`;
  - feature runtime avoids direct `@/features/auth` imports;
  - page-model reads current user directly through `useCurrentUser` from `@/features/auth`.

### UPLOADSTACK-I5 — Payload decomposition from S2 remains canonical for create/update paths
- Маршруты: `/meetings/upload`, `/meetings/:id`
- Шаги:
  1. Проверить create/update submit path in `useMeetingMutations`.
  2. Проверить continue-too-early path in upload page model.
  3. Проверить payload helper exports stay reusable.
- Ожидается:
  - `useMeetingMutations` builds request payload via `buildUploadMeetingMutationPayload`;
  - `handleContinueTooEarly` updates meeting via `buildUploadMeetingBasePayload`;
  - `upload-meeting-form-payload.ts` remains source of `buildUploadMeetingBasePayload`, `collectUploadMeetingMemberIds`, `buildUploadMeetingMutationPayload`.

### UPLOADSTACK-I6 — Feature boundary and downstream adapters keep stable upload contracts
- Маршрут: feature integration entrypoints
- Шаги:
  1. Проверить upload feature public API exports stay explicit.
  2. Проверить meetings upload adapter imports only feature public API.
  3. Проверить dashboard upload mutation path keeps direct feature public import contract.
- Ожидается:
  - `src/features/upload-meeting/index.ts` keeps `UploadMeetingDialog` and `useUploadMeetingFile` exports;
  - `src/features/meetings/model/api/upload-meeting-file/use-upload-meeting-file.ts` imports from `@/features/upload-meeting` only;
  - `useMeetingMutations` reads upload hook via `@/features/upload-meeting`.

## Локальные контракты и инварианты (`src/features/upload-meeting/**` + `src/pages/dashboard/meeting/upload/**`)

- `UPLOADSTACK-C1`: upload page shell keeps one modal composition pipeline with upload/create-project/edit-review/unsaved dialogs.
- `UPLOADSTACK-C2`: upload dialog state and attach label are centralized in `useMeetingDialogs`.
- `UPLOADSTACK-C3`: submit preconditions remain strict (`meetingUploadFile`, `user?.id`) before network mutation.
- `UPLOADSTACK-C4`: create/update submit payload composition stays delegated to `upload-meeting-form-payload` helpers.
- `UPLOADSTACK-C5`: shared/api cross-module imports remain isolated in the dedicated `shared-boundary.ts`, while auth stays on the page owner.
- `UPLOADSTACK-C6`: upload feature public boundary and downstream meeting/dashboard consumers keep explicit, non-deep import contracts without `feature-internals.ts`.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-162/163` baseline) | После (`TASK-164`) |
|---|---|---|
| Integration visibility across upload flow | S1/S2 fixes existed as boundary/decomposition tests and source changes, but post-refactor integration map was split | S3 consolidates key route/runtime scenarios and invariants in one checklist |
| Boundary sustainability | Adapter boundaries were introduced in S1, but follow-up integration checkpoints for page-level orchestration were implicit | S3 explicitly ties shared/auth boundary rules to upload page/model runtime surfaces |
| Payload decomposition regression control | S2 introduced `upload-meeting-form-payload` reuse, but no single S3 matrix connected create/update/continue paths | S3 locks payload helper usage and mutation sequence as explicit integration contracts |

## Доказательная база (автотесты)

- `tests/features/upload-meeting/task-162-upload-meeting-stack-boundary.test.ts`
- `tests/features/upload-meeting/task-163-upload-meeting-stack-internal-decomposition.test.ts`
- `tests/features/upload-meeting/task-164-upload-meeting-stack-integration-contract.test.ts`
- `tests/docs/upload-meeting/task-164-upload-meeting-stack-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for drag-and-drop quirks, focus handling and keyboard navigation in upload dialog + modal stack.
- Storage-provider edge cases (expired presigned URLs, provider-specific multipart constraints, flaky network retries) still require staging validation.
- End-to-end behavior around continue-too-early and unsaved dialog transitions should be rechecked with real backend timings and failures.
