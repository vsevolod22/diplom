# Волна C/FileUpload + Editable Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/shared/ui/FileUpload/**` + `src/shared/ui/Editable/**` + key integration entrypoints in `src/features/help-center/**`, `src/features/upload-meeting/**`, and `src/features/meetings/**`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-168` + `TASK-169`.

## Интеграционные сценарии (FileUpload + Editable Stack)

### FUESTACK-I1 — Help-center support flow keeps shared FileUpload compound contract stable
- Маршрут: `/help-center`
- Шаги:
  1. Открыть `SupportModalForm` and verify composition through `FileUpload`, `FileUploadList`, `FileUploadTrigger`.
  2. Открыть `SupportFileUpload` and verify file item rendering through `FileUploadItem`, `FileUploadItemPreview`, `FileUploadItemDelete`.
  3. Проверить upload flow keeps one-file constraint and form-level validation gate.
- Ожидается:
  - help-center support form keeps shared upload primitives and does not fork upload internals;
  - file preview/delete remain delegated to shared item primitives;
  - submit button gate still depends on `formState.isValid` and submit lifecycle state.

### FUESTACK-I2 — Upload meeting dialog keeps dropzone/list/replace trigger integration
- Маршрут: `/meetings/upload`
- Шаги:
  1. Открыть `UploadMeetingDialog` and verify `FileUpload + FileUploadDropzone + FileUploadList + FileUploadTrigger` composition.
  2. Проверить selected file rendering stays delegated to `UploadMeetingFileItem`.
  3. Проверить `UploadMeetingFileItem` still uses shared `FileUploadItem*` primitives.
- Ожидается:
  - upload dialog keeps one shared contract for select/drop/replace/list;
  - dropzone + replace trigger behavior remain inside shared FileUpload runtime;
  - file card rendering remains delegated to shared item primitives.

### FUESTACK-I3 — FileUpload runtime keeps S2 decomposition modules and transfer pipeline active
- Маршрут: shared runtime (`src/shared/ui/FileUpload/**`)
- Шаги:
  1. Открыть `FileUpload.tsx` and verify imports from `model/store`, `model/modules/file-upload-file`, `model/modules/file-upload-transfer`.
  2. Проверить drop and paste branches still delegate to `assignFilesToInput` and `extractClipboardFiles`.
  3. Проверить metadata/preview/progress rendering still uses module helpers and store selectors.
- Ожидается:
  - S2 decomposition remains active in runtime path (store + file helpers + transfer helpers);
  - drag-and-drop and clipboard flows keep centralized transfer logic;
  - file-state transitions stay store-driven through explicit actions.

### FUESTACK-I4 — Transcript editing keeps shared Editable compound contract stable
- Маршрут: `/meetings/:id/edit-review`
- Шаги:
  1. Открыть `TranscriptTab` and verify editable speaker/text branches use `Editable.Root/Area/Preview/Input`.
  2. Проверить both desktop and mobile edit branches keep shared editable primitives.
  3. Проверить submit/cancel flows stay routed through shared Editable runtime.
- Ожидается:
  - transcript editing does not introduce feature-local editable state machines;
  - shared editable primitives remain canonical editing contract for transcript rows;
  - behavior parity remains intact across responsive branches.

### FUESTACK-I5 — Time input flows keep Editable-driven manual entry through TimePicker
- Маршрут: meetings form and todo deadline flows
- Шаги:
  1. Открыть `TimePicker` and verify manual input is composed with `Editable.Root/Area/Preview/Input`.
  2. Проверить `MeetingBasicInfo` consumes `TimePicker` from shared UI for meeting start time.
  3. Проверить `TodoDueDatePicker` consumes `TimePicker` for todo due-time editing.
- Ожидается:
  - manual time entry stays inside shared Editable lifecycle through TimePicker;
  - meeting forms and todo deadline flows reuse the same shared time-entry contract;
  - no feature-level duplication of editable time parsing controls.

### FUESTACK-I6 — S1 boundary isolation remains valid after S2 decomposition
- Маршрут: shared runtime (`src/shared/ui/FileUpload/**` + `src/shared/ui/Editable/**`)
- Шаги:
  1. Проверить direct shared internals imports remain isolated to local adapter files.
  2. Проверить boundary facades remain the only runtime dependency access points.
  3. Проверить no rollback of `TASK-168` constraints in non-adapter files.
- Ожидается:
  - `FileUpload` non-adapter files do not directly import `@/shared/utils`;
  - `Editable` non-adapter files do not directly import `@/shared/utils`, `composeRefs`, or `VisuallyHiddenInput`;
  - boundary files continue delegating to adapter contracts introduced in S1.

## Локальные контракты и инварианты (`src/shared/ui/FileUpload/**` + `src/shared/ui/Editable/**`)

- `FUESTACK-C1`: help-center support flow uses shared `FileUpload` primitives (`Root`, `List`, `Trigger`, `Item*`) without local reimplementation.
- `FUESTACK-C2`: meetings upload dialog keeps shared `FileUploadDropzone` and `FileUploadList` as canonical upload interaction contract.
- `FUESTACK-C3`: `FileUpload.tsx` keeps S2 runtime decomposition active (`model/store`, `file-upload-file`, `file-upload-transfer`).
- `FUESTACK-C4`: transcript editing on `/meetings/:id/edit-review` remains composed through shared `Editable` primitives.
- `FUESTACK-C5`: `TimePicker` manual input remains Editable-driven and reused by meetings form + todo deadline flows.
- `FUESTACK-C6`: S1 local boundary adapters remain exclusive deep-import points for shared internals in FileUpload/Editable stacks.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-168/169` baseline) | После (`TASK-170`) |
|---|---|---|
| Integration visibility | S1 boundary and S2 decomposition checks existed, but route-level integration contracts were fragmented | S3 consolidates help-center, upload-meeting, transcript, and time-entry integration scenarios in one artifact |
| Regression control | FileUpload/Editable runtime modules were verified mostly at boundary/unit level | S3 ties runtime module contracts to concrete integration consumers and routes |
| Boundary sustainability | Adapter boundaries were introduced in S1 | S3 documents and revalidates that boundary-only deep imports remain intact after S2 decomposition |

## Доказательная база (автотесты)

- `tests/shared/ui/task-168-file-upload-editable-stack-boundary.test.ts`
- `tests/shared/ui/task-169-file-upload-editable-stack-internal-decomposition.test.ts`
- `tests/shared/ui/task-170-file-upload-editable-stack-integration-contract.test.ts`
- `tests/docs/shared/task-170-file-upload-editable-stack-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for drag-and-drop and clipboard upload behavior differences across browsers/OS (`DataTransfer` and permission quirks).
- Focus trapping, keyboard interactions, and IME input in `Editable`/`TimePicker` flows can vary by device and should be smoke-tested in staging.
- Real backend/upload validation payload differences can still surface integration-level edge cases not visible in static contract tests.
