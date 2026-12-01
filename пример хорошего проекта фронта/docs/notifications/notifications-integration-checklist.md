# Волна A/Notifications интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/notifications/**` + key dashboard integration points (`src/app/providers/layout/**`, `/settings#notifications`).
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-084` + `TASK-085`.

## Интеграционные сценарии (Ключевые Notifications Flows)

### NOTIF-I1 — Header bell integration on dashboard shell
- Маршруты: `/meetings`, `/projects`, `/company` (dashboard shell with `LayoutHeader`)
- Шаги:
  1. Открыть any dashboard page with header.
  2. Click bell icon and open notifications popover.
  3. Проверить indicator and dialog composition.
- Ожидается:
  - `LayoutHeader` mounts `NotificationDialog` from feature layer;
  - popover open-state remains inside `NotificationDialog`;
  - indicator dot is controlled by `hasIndicator` from `useNotificationDialog`.

### NOTIF-I2 — Open notification lifecycle (read/ack + context navigation)
- Маршрут: header notifications popover
- Шаги:
  1. Открыть notifications dialog.
  2. Click unread info/action notification.
  3. Проверить read/ack and context redirect behavior.
- Ожидается:
  - read/ack action is selected by `isNotificationReadActionRequired` and notification type;
  - local status is synchronized via `getNotificationReadTargetStatus` + `updateNotificationStatus`;
  - redirect is performed only through `navigateToNotificationContext`.

### NOTIF-I3 — Archive/clear actions and query invalidation
- Маршрут: header notifications popover
- Шаги:
  1. Archive one notification.
  2. Очистить one group, then clear all.
  3. Retry from error state.
- Ожидается:
  - archive/group/all actions update local list state without popover crash;
  - invalidation goes through centralized query-key predicates (`list` + `counters`);
  - retry path uses hard-resync (`invalidate` + `refetch`) instead of manual state patching.

### NOTIF-I4 — WebSocket stream + reconnect resync contract
- Маршрут: header notifications popover (live updates)
- Шаги:
  1. Открыть notifications and receive WS event.
  2. Simulate reconnect/temporary disconnect.
  3. Проверить fallback resync behavior.
- Ожидается:
  - socket URL is built through `buildWsUrl` and `API_CONFIG.WS_BASE_URL` (no hardcoded host);
  - known events are applied through `applyNotificationSocketMessage`;
  - reconnect triggers throttled hard-resync from dialog model after bounded downtime/cooldown checks.

### NOTIF-I5 — Settings deep-link contract from dialog
- Маршрут: `/settings#notifications`
- Шаги:
  1. Открыть notifications dialog and click settings icon.
  2. Проверить navigation to settings page with `#notifications`.
  3. Проверить notifications section is visible in settings content.
- Ожидается:
  - dialog navigation uses `navigate({ pathname: '/settings', hash: '#notifications' })`;
  - settings page keeps `ScrollSpy.Section` for `SETTINGS_SECTION_IDS.notifications`;
  - section mounts `SettingsNotificationsSection` from notifications feature.

### NOTIF-I6 — Settings notifications toggles and persistence flow
- Маршрут: `/settings#notifications`
- Шаги:
  1. Toggle item/group controls in notifications settings.
  2. Simulate mutation success and error branches.
  3. Проверить final query cache consistency.
- Ожидается:
  - settings flow is centralized in `useSettingsNotifications`;
  - optimistic apply uses `syncQueryCache` + rollback on mutation failure;
  - final state is reconciled via query invalidation and normalized adapter payload.

## Локальные контракты и инварианты (`src/features/notifications/**`)

- `NOTIF-C1`: notifications boundary contract from `TASK-084` is preserved (auth token access only through local `auth-boundary`).
- `NOTIF-C2`: dialog helper logic remains decomposed per `TASK-085` modules (`items`, `navigation`, `query-keys`, `socket-events`).
- `NOTIF-C3`: dashboard shell integration is stable: `LayoutHeader` uses `NotificationDialog` without page-level side effects.
- `NOTIF-C4`: notification open/archive/clear flows keep centralized query invalidation and read/ack contract.
- `NOTIF-C5`: notifications WS contract remains env-driven (`API_CONFIG.WS_BASE_URL`) with bounded reconnect/degraded mode.
- `NOTIF-C6`: settings notifications integration remains adapter-driven with optimistic cache sync + rollback/invalidate guarantees.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-084/085` baseline) | После (`TASK-086`) |
|---|---|---|
| Integration visibility on key routes | Boundary/decomposition fixes existed in feature code, but route-level expectations were implicit | Dashboard header + `/settings#notifications` flows are explicitly documented and regression-covered |
| Dialog action orchestration | Read/ack/archive/clear contracts existed in `useNotificationDialog` without S3 scenario checklist | End-to-end action lifecycle and retry/resync rules are fixed as integration scenarios |
| WS reconnect behavior | Reconnect and hard-resync logic existed but was not recorded as integration invariant | Reconnect-resync thresholds and event handling are part of explicit scenario baseline |
| Settings deep link and toggle persistence | Settings section and adapters existed, but no consolidated integration contract | Dialog-to-settings hash navigation and settings persistence flows are now validated in S3 evidence |

## Доказательная база (автотесты)

- `tests/features/notifications/task-084-notifications-boundary.test.ts`
- `tests/features/notifications/task-085-notifications-internal-decomposition.test.ts`
- `tests/features/notifications/model/notifications-websocket.service.test.ts`
- `tests/features/notifications/modules/settings-notifications/model/use-update-notification-settings.test.ts`
- `tests/app/providers/layout/task-086-notifications-integration-contract.test.ts`
- `tests/docs/notifications/task-086-notifications-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for popover focus/keyboard behavior across different viewport breakpoints.
- Multi-tab notification interaction can still produce rare timing races between local optimistic state and WS events.
- Real backend/network instability (prolonged reconnect and delayed counters refresh) requires staging validation outside unit-level contracts.
