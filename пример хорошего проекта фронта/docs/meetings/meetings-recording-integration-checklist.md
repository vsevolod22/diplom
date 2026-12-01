# Волна C/Meetings Recording Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: канонический owner `src/features/meetings/media/**` + recording orchestration in `/meetings`; legacy `modules/RecordMeetingVideo/**` и `hooks/**` допускаются только как temporary shim.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-123` + `TASK-124`.

## Интеграционные сценарии (Meetings Recording Stack)

### MREC-I1 — Meetings list wiring for recording flow entrypoints

- Маршрут: `/meetings`
- Шаги:
  1. Открыть meetings list page and trigger the add menu.
  2. Начать recording from actions menu.
  3. Проверить modal chain render lifecycle.
- Ожидается:
  - page composes `StartRecordingModal`, `SaveRecordingModal`, `ScreenRecorder` from `useRecordingFlow`;
  - recording flow entrypoint uses `openStartRecordingModal`;
  - create-project branch is available from start modal via `onCreateProject`.

### MREC-I2 — Start modal project selection and validation

- Маршрут: `/meetings`
- Шаги:
  1. Открыть start recording modal.
  2. Enter meeting link and select project (including "none" option).
  3. Validate start button behavior for empty/valid input.
- Ожидается:
  - selection/validation rules are delegated to `start-recording-modal-state` helpers;
  - modal preserves current project contracts and create-project action branch;
  - start action is blocked when validation fails.

### MREC-I3 — Draft meeting bootstrap before capture starts

- Маршрут: `/meetings`
- Шаги:
  1. Начать recording with valid link and project.
  2. Wait for draft meeting create/update sequence.
  3. Проверить recorder receives resolved `meetingId`.
- Ожидается:
  - `useRecordingFlow` creates draft and updates it before capture start;
  - `meetingId` is persisted in flow state/ref for save/discard branches;
  - failures open unified recording error dialog with cleanup path.

### MREC-I4 — Screen capture and websocket recorder handshake

- Маршрут: `/meetings`
- Шаги:
  1. Начать active recording session.
  2. Validate display media + optional microphone setup.
  3. Validate websocket recorder start with resolved meeting id.
- Ожидается:
  - `ScreenRecorder` orchestrates `useDisplayMedia`, `useCombinedMediaStream`, `useWebSocketRecorder`;
  - websocket recorder uses `useAuthStore` from `@/features/auth` plus `meeting-recorder-ws-url` contracts from `TASK-123`;
  - missing `meetingId` fails fast and routes through recording error path.

### MREC-I5 — Stop and save branch to create-meeting page

- Маршрут: `/meetings` -> `/meetings/create`
- Шаги:
  1. Stop recording from preview.
  2. Confirm save action in `SaveRecordingModal`.
  3. Проверить navigation payload for create page.
- Ожидается:
  - save branch closes modal and navigates to `/meetings/create` through flow helper;
  - navigation state includes start time, meeting URL, meetingId, project metadata;
  - flow state is reset after successful save transition.

### MREC-I6 — Stop and discard/error cleanup branch

- Маршрут: `/meetings`
- Шаги:
  1. Stop recording and discard in modal, or force recording error.
  2. Проверить draft cleanup and modal lifecycle.
  3. Re-open recording and ensure clean state.
- Ожидается:
  - discard/error path deletes draft meeting when id exists;
  - save modal close without save triggers discard branch exactly once;
  - flow state/reset invariants keep subsequent starts stable.

## Локальные контракты и инварианты (`src/features/meetings/media/**`)

- `MREC-C1`: boundary contract from `TASK-123` is preserved: recorder hooks use `useAuthStore` from `@/features/auth` and avoid deep auth-store imports.
- `MREC-C2`: decomposition contract from `TASK-124` is preserved: modal/project-selection and recorder stats/connection logic stay delegated to `model/modules`.
- `MREC-C3`: `/meetings` page keeps recorder integration shell: `StartRecordingModal` + `SaveRecordingModal` + conditional `ScreenRecorder`.
- `MREC-C4`: `useRecordingFlow` remains the single orchestration point for draft create/update/delete and save/discard/error branches.
- `MREC-C5`: `ScreenRecorder` keeps capture pipeline contracts (`display media` -> `combined stream` -> `ws recorder`) and requires resolved `meetingId`.
- `MREC-C6`: websocket URL/token contracts stay centralized in `meeting-recorder-ws-url` and `useWebSocketRecorder`, with token access limited to the auth public store contract.

## Дельта сценариев (до/после S1+S2)

| Сценарий                                  | До (`TASK-123/124` baseline)                                                                     | После (`TASK-125`)                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Integration visibility for recording flow | Boundary and internal decomposition were fixed, but route-level scenario contracts were implicit | End-to-end recording scenarios for `/meetings` and save transition to `/meetings/create` are documented and regression-covered |
| Draft lifecycle consistency               | Draft create/update/delete behavior existed in flow hook without consolidated S3 checklist       | Draft bootstrap/save/discard/error branches are fixed as explicit integration invariants                                       |
| Recorder handshake guarantees             | Direct auth-store selector + WS URL and modular recorder helpers existed as local contracts      | Capture + websocket handshake expectations are now linked to route-level behavior and evidence tests                           |
| Failure cleanup expectations              | Error/discard cleanup logic existed in code paths without integrated checklist                   | Unified cleanup invariants and residual-risk boundaries are documented for regression control                                  |

## Доказательная база (автотесты)

- `tests/features/meetings/task-123-meetings-recording-boundary.test.ts`
- `tests/features/meetings/task-124-meetings-recording-internal-decomposition.test.ts`
- `tests/features/meetings/task-125-meetings-recording-integration-contract.test.ts`
- `tests/docs/meetings/task-125-meetings-recording-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for screen-share permissions and device-specific capture behavior.
- Unstable network conditions may still cause environment-specific websocket chunk timing differences.
- Long recording sessions require staging validation for memory/CPU impact and background-tab throttling.
