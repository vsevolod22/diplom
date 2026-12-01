# Волна B/Shared UI интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/shared/ui/**` + key integration points on `/help-center`, `/meetings/upload`, `/meetings/:id`, `/meetings/:id/edit-review`, `/settings`.
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-117` + `TASK-118`.

## Интеграционные сценарии (Ключевые Shared UI Flows)

### SUI-I1 - Shared DashboardShell primitives stay the page-shell contract
- Маршруты: `/help-center`, `/settings`, `/projects/:id`
- Шаги:
  1. Открыть `src/features/dashboard/modules/index.ts`.
  2. Проверить modules barrel directly re-exports `BackButton`, `DashboardPageHeader`, `DashboardPageLayout` from `@/shared/ui/DashboardShell`.
  3. Проверить help-center/support pages use the same shared shell primitives without feature-local layout forks.
- Ожидается:
  - dashboard shell entrypoint remains `src/shared/ui/DashboardShell/**`;
  - help-center pages compose `DashboardPageHeader` + `DashboardPageLayout` through shared UI;
  - page shell wiring remains stable after S1/S2.

### SUI-I2 - Help-center support flow keeps FileUpload compound contract
- Маршруты: `/help-center`
- Шаги:
  1. Открыть `SupportModalForm` and verify `FileUpload`, `FileUploadList`, `FileUploadTrigger` usage from shared UI.
  2. Открыть `SupportFileUpload` and verify item rendering via `FileUploadItem`, `FileUploadItemPreview`, `FileUploadItemDelete`.
  3. Проверить upload control remains composed from shared primitives without custom duplicated internals.
- Ожидается:
  - support modal uses shared `FileUpload` root/list/trigger contract;
  - file item preview/delete actions are provided by shared UI primitives;
  - no feature-local reimplementation of file-upload item behaviors.

### SUI-I3 - Upload meeting dialog keeps FileUpload dropzone/list integration
- Маршруты: `/meetings/upload`
- Шаги:
  1. Открыть `UploadMeetingDialog` and verify `FileUpload`, `FileUploadDropzone`, `FileUploadList`, `FileUploadTrigger`.
  2. Проверить selected file rendering goes through `UploadMeetingFileItem`.
  3. Открыть `UploadMeetingFileItem` and verify it uses shared item primitives (`FileUploadItem*`).
- Ожидается:
  - upload dialog keeps one shared upload contract for dropzone + list + replace trigger;
  - file card rendering remains delegated to shared FileUpload item primitives;
  - flow behavior stays stable with no layout or API drift.

### SUI-I4 - Editable integration remains stable in transcript and time-picker flows
- Маршруты: `/meetings/:id/edit-review`, `/settings`
- Шаги:
  1. Открыть `TranscriptTab` and verify editing branches use `Editable.Root/Area/Preview/Input`.
  2. Открыть `TimePicker` and verify manual time input uses the same Editable compound API.
  3. Открыть `src/shared/ui/Editable/Editable.tsx` and verify S2 modules (`model/store`, `editable-interactions`) remain wired.
- Ожидается:
  - transcript and time-picker rely on the same shared Editable contract;
  - no duplicated inline editable state machine appears in feature/page code;
  - S2 decomposition internals remain active in the shared component.

### SUI-I5 - Meeting player keeps MediaPlayer composition contract
- Маршруты: `/meetings/:id`
- Шаги:
  1. Открыть `MeetingVideoPlayer` and verify composition through shared `MediaPlayer` primitives.
  2. Проверить both audio and video branches stay inside shared player controls/seek/volume contract.
  3. Открыть `src/shared/ui/MediaPlayer/MediaPlayer.tsx` and verify public exports (`MediaPlayer`, `Root`, store hooks) remain intact.
- Ожидается:
  - meeting view keeps shared media controls/seek/settings/fullscreen composition;
  - player variants (audio/video) remain within the same shared player API;
  - shared media-player public contract stays stable for consumers.

### SUI-I6 - animate-ui progress keeps counting-number boundary adapter chain
- Маршруты: module-wide
- Шаги:
  1. Открыть `progress.tsx` and verify value rendering uses shared `CountingNumber`.
  2. Открыть `counting-number.tsx` and verify in-view behavior is owned directly by the component.
  3. Проверить hook source stays in shared hooks layer through direct `useIsInView` import.
- Ожидается:
  - progress value animation remains delegated to shared counting-number primitive;
  - counting-number keeps local in-view ownership without reviving a shim layer;
  - hook dependency remains explicit and layer-safe (`@/shared/hooks/use-is-in-view`).

## Локальные контракты и инварианты (`src/shared/ui/**`)

- `SUI-C1`: `DashboardShell` primitives are consumed as a shared page-shell contract directly or through the dashboard feature public boundary without feature-level layout forks.
- `SUI-C2`: file upload flows (help-center, meetings upload) compose only shared FileUpload primitives (`Root`, `Dropzone`, `List`, `Trigger`, `Item*`).
- `SUI-C3`: editable interactions on key flows (`TranscriptTab`, `TimePicker`) reuse shared `Editable` compound API and S2 store/modules internals.
- `SUI-C4`: meeting playback on `/meetings/:id` composes shared `MediaPlayer` primitives and keeps stable public exports.
- `SUI-C5`: animate-ui progress value rendering continues through `CountingNumber` and its direct `useIsInView` dependency from shared hooks.
- `SUI-C6`: root shared UI barrel (`src/shared/ui/index.ts`) preserves public exports used by upper layers (`Editable`, `FileUpload`, `TimePicker`, `UnsavedChangesDialog`).

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-117/118` baseline) | После (`TASK-119`) |
|---|---|---|
| Integration visibility | S1 and S2 covered boundary/decomposition checks separately | Unified S3 checklist captures shared UI integration across key routes and flows |
| Editable confidence | `Editable` decomposition was verified in isolation | Transcript + TimePicker integration points are documented and regression-covered together |
| FileUpload confidence | FileUpload primitives were used in multiple flows without one S3 summary | Help-center and meetings-upload contracts are consolidated in one integration artifact |
| Player and animate-ui chain | MediaPlayer and counting-number boundary details were implicit | Explicit scenarios document MediaPlayer wiring and the direct counting-number owner chain |

## Доказательная база (автотесты)

- `tests/shared/task-117-shared-ui-boundary.test.ts`
- `tests/shared/task-118-shared-ui-internal-decomposition.test.ts`
- `tests/shared/task-119-shared-ui-integration-contract.test.ts`
- `tests/docs/shared/task-119-shared-ui-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for drag-and-drop edge cases in FileUpload (OS/browser-specific DnD APIs and file permission prompts).
- Media playback controls can differ by browser policies (autoplay/fullscreen/PiP availability) and require periodic smoke checks on real devices.
- Responsive editable behavior (`TranscriptTab`, `TimePicker`) depends on viewport/input-method combinations and should be validated in staging.
