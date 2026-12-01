# Волна C/Share Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/share/**` + key integration entrypoints in `src/features/meetings/list/modules/MeetingsCard/**` and `src/pages/dashboard/meeting/view/ui/**`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-159` + `TASK-160`.

## Интеграционные сценарии (Share Stack)

### SHARESTACK-I1 — Meetings list card actions keep share trigger wiring stable
- Маршрут: `/meetings`
- Шаги:
  1. Открыть meetings card action dialogs.
  2. Инициировать share dialog from card actions.
  3. Close/reopen and ensure trigger does not leak click propagation.
- Ожидается:
  - `MeetingActionDialogs` composes `ShareMeetingDialog` with `meetingId` and `meetingTitle`;
  - share trigger stays isolated with `sr-only` button and `onClick={(event) => event.stopPropagation()}`;
  - `onShareOpenChange` is passed to `ShareMeetingDialog` unchanged.

### SHARESTACK-I2 — Meeting details mobile actions keep default-open and trigger contracts
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть meeting details page with mobile actions.
  2. Открыть share dialog from share button.
  3. Инициировать `defaultShareOpen` scenario and verify one-time auto-open.
- Ожидается:
  - `MobileMeetingActions` composes `ShareMeetingDialog` with the same `meetingId`/`meetingTitle` contract;
  - `shareTriggerRef` is used for imperative open path;
  - `queueMicrotask(() => shareTriggerRef.current?.click())` keeps deferred one-shot open behavior.

### SHARESTACK-I3 — Share dialog keeps unified mobile/desktop shells with reducer-driven form state
- Маршруты: `/meetings`, `/meetings/:id`
- Шаги:
  1. Открыть share dialog in mobile viewport.
  2. Открыть share dialog in desktop viewport.
  3. Close dialog and reopen with defaults.
- Ожидается:
  - both `Drawer` and `Dialog` paths render shared `ShareMeetingDialogForm` and `ShareMeetingDialogSubmitButton`;
  - form state uses `useReducer` + `shareMeetingDialogFormReducer`;
  - close path resets form by `createShareMeetingDialogResetAction(defaultValues)`.

### SHARESTACK-I4 — Submit orchestration keeps action-specific request and callback flow
- Маршруты: `/meetings`, `/meetings/:id`
- Шаги:
  1. Отправить with `email` action.
  2. Отправить with `download` action.
  3. Проверить toast and callback routing for both paths.
- Ожидается:
  - submit plan is built by `createShareMeetingDialogSubmitPlan`;
  - request/callback routing is delegated to `createShareMeetingDialogSubmitExecution`;
  - success callback remains action-specific (`onSendEmail` for email, `onDownload` for download).

### SHARESTACK-I5 — Shared API boundary remains explicit and adapter-driven
- Маршруты: internal share runtime contracts
- Шаги:
  1. Проверить share API hooks use only local boundary facade.
  2. Проверить deep imports of shared api/config stay isolated in `share-api.shared-adapter.ts`.
  3. Проверить access token and API base URL are read through boundary ports.
- Ожидается:
  - `use-send-meeting-share-email` and `use-download-meeting-share` import from `../share-boundary`;
  - non-adapter files under `src/features/share/**` do not directly import `@/shared/api/*` or `@/shared/config/api/config` internals covered by S1;
  - boundary exports `requestShareMeetingEmail`, `readShareMeetingAccessToken`, `readShareApiBaseUrl` remain canonical access points.

### SHARESTACK-I6 — No rollback of TASK-159/TASK-160 outcomes in feature public contract
- Маршрут: feature integration entrypoints
- Шаги:
  1. Проверить `src/features/share/index.ts` public API stays stable.
  2. Проверить S2 modules remain active in runtime path.
  3. Проверить share form composition remains local (`ActionSelector/FileTypeToggle/FormatToggle/EmailField`).
- Ожидается:
  - feature public export remains `ShareMeetingDialog` only;
  - dialog runtime keeps using `share-meeting-dialog-form-reducer` and `share-meeting-dialog-submit-executor`;
  - form composition stays inside local `src/features/share/modules/**` building blocks.

## Локальные контракты и инварианты (`src/features/share/**` + share entrypoints in meetings list/details)

- `SHARESTACK-C1`: meetings list and details routes keep one stable share entrypoint contract (`ShareMeetingDialog` with `meetingId`/`meetingTitle`).
- `SHARESTACK-C2`: one-shot default-open behavior for mobile details actions is preserved through `shareTriggerRef` + `queueMicrotask` path.
- `SHARESTACK-C3`: dialog state/update/reset remains reducer-driven (`shareMeetingDialogFormReducer`, `createShareMeetingDialogResetAction`).
- `SHARESTACK-C4`: submit branching remains centralized in `createShareMeetingDialogSubmitPlan` + `createShareMeetingDialogSubmitExecution` without inline duplication.
- `SHARESTACK-C5`: share API/config access remains behind `model/share-boundary.ts` and `model/adapters/share-api.shared-adapter.ts`.
- `SHARESTACK-C6`: feature public API and local form composition contracts remain stable after S1/S2 decomposition.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-159/160` baseline) | После (`TASK-161`) |
|---|---|---|
| Integration visibility across key pages | S1/S2 fixed boundaries and decomposition, but integration checkpoints were distributed between tests and code | S3 consolidates route-level share scenarios and invariants in one explicit checklist |
| Submit lifecycle regression control | Reducer + submit executor existed, but no single post-S2 integration matrix linked them to route wiring | S3 maps page wiring, submit orchestration, and callback routing into one stabilized contract set |
| Boundary sustainability | Shared API boundary moved to adapter/facade in S1, but follow-up integration documentation was implicit | S3 explicitly links boundary constraints to list/details integration surfaces and evidence artifacts |

## Доказательная база (автотесты)

- `tests/features/share/task-159-share-stack-boundary.test.ts`
- `tests/features/share/task-160-share-stack-internal-decomposition.test.ts`
- `tests/features/share/task-161-share-stack-integration-contract.test.ts`
- `tests/docs/share/task-161-share-stack-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for drawer/dialog focus trapping and keyboard navigation nuances across mobile and desktop.
- Browser-specific download behavior (popup blockers, file handling policies, `Content-Disposition` variations) can differ from unit-level assumptions.
- Real backend share endpoint responses for email/download failure modes should still be revalidated in staging.
