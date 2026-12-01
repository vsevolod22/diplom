# Волна A/Upload Meeting интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/upload-meeting/**` + key integration points on `/meetings/upload`, `/meetings`, `/meetings/:id`.
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-096` + `TASK-097`.

## Интеграционные сценарии (Ключевые Upload Meeting Flows)

### UPLOAD-I1 - Upload page shell keeps upload dialog wiring stable
- Маршрут: `/meetings/upload`
- Шаги:
  1. Открыть upload meeting page.
  2. Инициировать file attach action from header button.
  3. Проверить dialog mount path through `modalsSlot`.
- Ожидается:
  - `UploadMeetingPage` composes `UploadMeetingDialog` from `@/features/upload-meeting` public API;
  - header action uses `openUploadDialog` and attached-state button variant switch;
  - `MeetingFormShell` keeps upload dialog, create project dialog, edit-review dialog and unsaved dialog in one modal pipeline.

### UPLOAD-I2 - Upload dialog keeps single-file selection and dropzone state contracts
- Маршрут: `/meetings/upload`
- Шаги:
  1. Открыть upload dialog without file.
  2. Attach file, then attach replacement file.
  3. Проверить resulting selected file and title key behavior.
- Ожидается:
  - dialog delegates selected file state to `getUploadMeetingDialogFiles` + `pickUploadMeetingDialogFile`;
  - dropzone title key is resolved by `getUploadMeetingDropzoneTitleKey(Boolean(value))`;
  - upload list renders `UploadMeetingFileItem` with file name and size formatting.

### UPLOAD-I3 - Upload page model keeps submit guards and media detection contracts
- Маршрут: `/meetings/upload`
- Шаги:
  1. Инициировать submit without file.
  2. Инициировать submit without current user.
  3. Отправить valid form with attached file.
- Ожидается:
  - model shows attach/user guard toasts before mutation;
  - media attributes are derived via `detectMediaAttributes`;
  - submit payload to `submitMeeting` always includes `meetingId/file/fileId/forUserId` + optional media metadata and `doTranscribe: false`.

### UPLOAD-I4 - Meeting mutations keep create/update + upload + rollback sequence stable
- Маршруты: `/meetings/upload`, `/meetings/:id`
- Шаги:
  1. Отправить create flow with file.
  2. Отправить edit flow with file.
  3. Simulate upload failure in create flow.
- Ожидается:
  - `useMeetingMutations` builds single submit sequence: create/update meeting -> upload file pipeline;
  - when upload fails for a newly created meeting, rollback is attempted via `deleteMeetingAsync`;
  - success path calls `onSuccess(meetingId)` and opens edit-review continuation flow.

### UPLOAD-I5 - Upload pipeline keeps presigned-storage-finish transport contracts
- Маршрут: feature upload pipeline runtime
- Шаги:
  1. Request presigned upload URL.
  2. Upload file to storage with fields-aware transport.
  3. Finalize upload via finish endpoint.
- Ожидается:
  - presigned request uses `/api/v1/meeting/{meetingId}/file-upload/` with `file_id` and optional media params;
  - storage upload uses `POST` multipart when presigned fields exist, otherwise `PUT` octet-stream;
  - finish request uses `/api/v1/meeting/{meetingId}/file-upload/finish/` with `file_id`.

### UPLOAD-I6 - Feature boundary stays explicit for upload meeting integrations
- Маршруты: feature integration entrypoints
- Шаги:
  1. Проверить public exports in `src/features/upload-meeting/index.ts`.
  2. Проверить meetings adapter imports upload feature only via public API.
  3. Проверить upload error mapping remains local adapter-based.
- Ожидается:
  - feature public API exposes `UploadMeetingDialog` and `useUploadMeetingFile`;
  - meetings adapter `src/features/meetings/model/api/upload-meeting-file/use-upload-meeting-file.ts` imports from `@/features/upload-meeting` only;
  - error mapping inside `upload-meeting` goes through `format-upload-meeting-error` local adapter, not foreign feature internals.

## Локальные контракты и инварианты (`src/features/upload-meeting/**`)

- `UPLOAD-C1`: `src/features/upload-meeting/index.ts` remains the single public boundary for dialog + upload hook exports.
- `UPLOAD-C2`: `UploadMeetingDialog` keeps state helpers from `model/modules/upload-meeting-dialog-state` for deterministic single-file behavior.
- `UPLOAD-C3`: `useUploadMeetingFile` keeps three-stage orchestration via `requestUploadMeetingPresignedUrl` -> `uploadMeetingFileToStorage` -> `finishUploadMeetingFile`.
- `UPLOAD-C4`: `useMeetingMutations` keeps rollback contract: on upload failure after create, call `deleteMeetingAsync` best-effort cleanup.
- `UPLOAD-C5`: upload page model keeps submit preconditions (`file`, `current user`, form validity) before triggering network flow.
- `UPLOAD-C6`: boundary invariant from `TASK-096` remains active: no deep imports from other feature internals inside `src/features/upload-meeting/**`.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-096/097` baseline) | После (`TASK-098`) |
|---|---|---|
| Integration visibility | Boundary/decomposition fixes existed, but page-level upload scenarios were implicit | Upload page and pipeline scenarios are documented and regression-covered |
| Upload submit orchestration | `useMeetingMutations` and upload hook contracts existed without S3 integration checklist | Create/update/upload/rollback sequence is fixed as explicit integration invariant |
| Dialog + model coordination | S2 introduced model/modules helpers, but dialog/model interaction had no unified S3 baseline | File selection, submit guards and dropzone state contracts are captured in one checklist |
| Public boundary confidence | S1 fixed boundary and local error adapter, but evidence was split across prior tasks | S3 consolidates entrypoint boundary + integration evidence in one document |

## Доказательная база (автотесты)

- `tests/features/upload-meeting/task-096-upload-meeting-boundary.test.ts`
- `tests/features/upload-meeting/task-097-upload-meeting-internal-decomposition.test.ts`
- `tests/features/upload-meeting/model/modules/upload-meeting-file-pipeline.test.ts`
- `tests/features/upload-meeting/model/modules/upload-meeting-dialog-state.test.ts`
- `tests/features/upload-meeting/task-098-upload-meeting-integration-contract.test.ts`
- `tests/docs/upload-meeting/task-098-upload-meeting-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for drag-and-drop quirks, focus handling and keyboard accessibility inside upload dialog.
- Real storage-provider behavior for presigned URL expiry/content-type constraints should be revalidated in staging.
- Large file and unstable-network retries are only partially covered by unit-level contracts and require integration/stress validation.
