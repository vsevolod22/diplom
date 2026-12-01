# Волна A/Share интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/share/**` + key integration points on `/meetings` and `/meetings/:id`.
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-093` + `TASK-094`.

## Интеграционные сценарии (Ключевые Share Flows)

### SHARE-I1 - Meetings list action dialogs keep share trigger wiring stable
- Маршрут: `/meetings`
- Шаги:
  1. Открыть meetings list card action dialogs.
  2. Инициировать share dialog from card-level actions.
  3. Close/reopen dialog and verify no accidental card click propagation.
- Ожидается:
  - `MeetingActionDialogs` composes `ShareMeetingDialog` with `meetingId` and `meetingTitle`;
  - share trigger is isolated with `sr-only` button and `stopPropagation`;
  - `onShareOpenChange` callback is passed through unchanged.

### SHARE-I2 - Meeting details mobile actions keep share opening contracts
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть meeting details page on mobile action bar.
  2. Открыть share dialog from share button.
  3. Инициировать default-open scenario and verify one-time auto-open behavior.
- Ожидается:
  - `MobileMeetingActions` composes `ShareMeetingDialog` with same `meetingId`/`meetingTitle` contract;
  - share button trigger is wired through `shareTriggerRef`;
  - `defaultShareOpen` path opens dialog once via `queueMicrotask`.

### SHARE-I3 - Share dialog keeps unified mobile/desktop behavior after S2 decomposition
- Маршруты: `/meetings`, `/meetings/:id`
- Шаги:
  1. Открыть dialog in mobile viewport.
  2. Открыть dialog in desktop viewport.
  3. Close dialog and reopen with defaults.
- Ожидается:
  - both `Drawer` and `Dialog` paths render the same `ShareMeetingDialogForm` and `ShareMeetingDialogSubmitButton`;
  - state defaults are centralized via `createShareMeetingDialogFormState`;
  - closing dialog resets action/fileType/format/email state to defaults.

### SHARE-I4 - Email share submit flow keeps request and callback contracts
- Маршруты: `/meetings`, `/meetings/:id`
- Шаги:
  1. Select `email` action in share dialog.
  2. Fill email and submit.
  3. Проверить toast + callback behavior.
- Ожидается:
  - submit planning is created by `createShareMeetingDialogSubmitPlan`;
  - email request goes through `useSendMeetingShareEmail` and `kubbAuthRequestClient`;
  - success path calls `onSendEmail` with normalized payload.

### SHARE-I5 - Download share submit flow keeps auth and file mapping contracts
- Маршруты: `/meetings`, `/meetings/:id`
- Шаги:
  1. Select `download` action in share dialog.
  2. Отправить download and inspect request headers/url contract.
  3. Проверить file naming fallback behavior.
- Ожидается:
  - download request goes through `useDownloadMeetingShare`;
  - auth header token is resolved only from `getAuthMiddlewareAccessToken`;
  - file type/format are normalized via `resolveShareFileName` and `resolveShareFileFormat`.

### SHARE-I6 - Public feature boundary and local submodule contracts stay explicit
- Маршруты: feature integration entrypoints
- Шаги:
  1. Проверить public exports from `src/features/share/index.ts`.
  2. Проверить dialog form composes local selectors/toggles/email field only.
  3. Проверить no cross-feature direct imports appear inside `src/features/share/**`.
- Ожидается:
  - feature public API remains `ShareMeetingDialog`;
  - form composition stays local (`ActionSelector`, `FileTypeToggle`, `FormatToggle`, `EmailField`);
  - boundary constraint from `TASK-093` remains intact.

## Локальные контракты и инварианты (`src/features/share/**`)

- `SHARE-C1`: `ShareMeetingDialog` remains the single public entrypoint exported by `src/features/share/index.ts`.
- `SHARE-C2`: dialog submit path is centralized via `createShareMeetingDialogSubmitPlan` and does not duplicate payload/toast branching inline.
- `SHARE-C3`: dialog form defaults and submit-disabled state are delegated to `share-meeting-dialog-state` helpers.
- `SHARE-C4`: email and download paths remain isolated in dedicated API hooks (`useSendMeetingShareEmail`, `useDownloadMeetingShare`).
- `SHARE-C5`: share integration points on meetings list/details keep stable wiring (`MeetingActionDialogs`, `MobileMeetingActions`).
- `SHARE-C6`: boundary rule from S1 remains valid: no direct imports from other feature internals inside `src/features/share/**`.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-093/094` baseline) | После (`TASK-095`) |
|---|---|---|
| Integration visibility | Boundary and decomposition refactors were completed, but page-level share scenarios were implicit | Key share scenarios across meetings list/details are explicitly documented and regression-covered |
| Meetings list/details wiring | Share dialog usage existed in card/mobile actions without a single S3 checklist | Entry-point contracts for list/details share wiring are fixed as integration invariants |
| Submit flow confidence | Email/download branching was centralized in S2, but not documented as end-to-end scenario deltas | End-to-end submit contracts (plan, hooks, toasts, callbacks) are documented and tracked |
| Boundary confidence | S1 removed cross-feature dependency in share API, but integration narrative was scattered | S3 checklist consolidates boundary + integration contracts for post-S1/S2 stabilization |

## Доказательная база (автотесты)

- `tests/features/share/task-093-share-boundary.test.ts`
- `tests/features/share/task-094-share-internal-decomposition.test.ts`
- `tests/features/share/model/modules/share-meeting-dialog-state.test.ts`
- `tests/features/share/model/modules/share-meeting-dialog-submit.test.ts`
- `tests/features/share/model/api/use-download-meeting-share.test.ts`
- `tests/features/share/task-095-share-integration-contract.test.ts`
- `tests/docs/share/task-095-share-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for drawer/dialog focus trapping and keyboard navigation nuances across devices.
- Browser-specific download behavior (popup blockers, content-disposition parsing variants) can differ from unit-level assumptions.
- Backend share endpoint variations (status/body shape for email/download failures) should be revalidated in staging.
