# Волна C/Notifications Component Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/notifications/**` (component stack: `NotificationDialog`, `NotificationList`, `NotificationGroup`, `NotificationItem`) + dashboard shell integration in `src/app/providers/layout/**`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-141` + `TASK-142`.

## Интеграционные сценарии (Notifications Component Stack)

### NOTIFCOMP-I1 — Dashboard shell keeps notifications entrypoint stable on key routes
- Маршруты: `/meetings`, `/projects`, `/company`
- Шаги:
  1. Открыть any dashboard route with `LayoutHeader`.
  2. Проверить bell button and notifications dialog entrypoint.
  3. Проверить settings avatar link remains available in header.
- Ожидается:
  - `LayoutHeader` keeps mounting `NotificationDialog` from feature layer;
  - dashboard header composition is unchanged for all key dashboard routes;
  - notifications entrypoint remains colocated with settings/profile controls.

### NOTIFCOMP-I2 — Dialog orchestration keeps open/close and settings deep-link contracts
- Маршрут: dashboard header notifications popover
- Шаги:
  1. Открыть notifications dialog from bell button.
  2. Открыть one notification and verify close-on-redirect behavior.
  3. Click settings icon and verify deep-link navigation.
- Ожидается:
  - popover open-state remains local in `NotificationDialog` (`isOpen`);
  - successful `handleOpenNotification` closes dialog only after redirect;
  - settings action uses `/settings#notifications` deep-link.

### NOTIFCOMP-I3 — List state machine keeps loading/error/empty/grouped rendering behavior
- Маршрут: dashboard header notifications popover
- Шаги:
  1. Check loading branch with empty groups.
  2. Check error branch and retry action with empty groups.
  3. Check grouped rendering when notifications exist.
- Ожидается:
  - loading/error branches are gated by `!hasAnyNotifications`;
  - retry action remains wired to `onRetry`;
  - grouped rendering is driven by helper-produced view models.

### NOTIFCOMP-I4 — Group interactions keep helper-driven toggle/split/clear contracts
- Маршрут: dashboard header notifications popover
- Шаги:
  1. Expand/collapse a group with more than three notifications.
  2. Проверить overflow rendering and scroll viewport behavior.
  3. Инициировать clear-group action while pending state is active.
- Ожидается:
  - toggle metadata and list splitting come from shared helper module;
  - expanded viewport behavior stays helper-driven and bounded;
  - clear-group action respects pending/empty gating.

### NOTIFCOMP-I5 — Notification card actions keep keyboard/click/archive behavior stable
- Маршрут: dashboard header notifications popover
- Шаги:
  1. Открыть notification by click and by keyboard (`Enter`/`Space`).
  2. Archive notification from card action button.
  3. Repeat actions while pending state is active.
- Ожидается:
  - card keeps `role="button"` + keyboard activation contract;
  - archive action prevents parent click propagation and calls archive handler;
  - pending state blocks open/archive actions consistently.

### NOTIFCOMP-I6 — No rollback of `TASK-141/142` boundary and decomposition outcomes
- Маршрут: internal feature contract (`src/features/notifications/**`)
- Шаги:
  1. Проверить auth access remains behind notifications local boundary.
  2. Проверить component stack still delegates shared logic to helper module.
  3. Проверить no direct cross-feature imports were reintroduced in component files.
- Ожидается:
  - boundary contract from `TASK-141` remains stable (`auth-boundary` + local adapter/port);
  - decomposition contract from `TASK-142` remains stable (`notification-component-helpers`);
  - component files keep integration behavior without inlining helper logic back.

## Локальные контракты и инварианты (`src/features/notifications/**`)

- `NOTIFCOMP-C1`: dashboard shell integration remains stable via `LayoutHeader -> NotificationDialog`.
- `NOTIFCOMP-C2`: `NotificationDialog` remains the orchestration boundary for popover state and action handlers.
- `NOTIFCOMP-C3`: `NotificationList` keeps helper-driven group orchestration (`hasNotificationGroupItems`, `buildNotificationGroupViewModels`).
- `NOTIFCOMP-C4`: `NotificationGroup` keeps helper-driven toggle/splitting/badge/viewport contracts.
- `NOTIFCOMP-C5`: `NotificationItem` keeps keyboard/open/archive interaction contracts with pending-state gating.
- `NOTIFCOMP-C6`: `TASK-141/142` outcomes remain intact (auth boundary adapter + component helper module).

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-141/142` baseline) | После (`TASK-143`) |
|---|---|---|
| Route-level visibility of component stack | Boundary and decomposition fixes existed, but route-level component integration expectations were implicit | Dashboard header integration on `/meetings`, `/projects`, `/company` is explicitly documented and regression-covered |
| Dialog/list/group/card orchestration | Component interaction contracts existed in code and unit tests, but not as S3 integration scenarios | End-to-end component-stack interactions are fixed in explicit integration scenarios and contract tests |
| Protection from S1/S2 rollback | `TASK-141/142` covered boundary/decomposition in isolation | S3 checklist binds S1/S2 invariants to route-level integration behavior and residual-risk tracking |

## Доказательная база (автотесты)

- `tests/features/notifications/task-141-notifications-component-boundary.test.ts`
- `tests/features/notifications/task-142-notifications-component-internal-decomposition.test.ts`
- `tests/features/notifications/task-143-notifications-component-integration-contract.test.ts`
- `tests/docs/notifications/task-143-notifications-component-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for popover focus/keyboard behavior across responsive breakpoints.
- High-frequency notification streams can still produce timing races between local optimistic state and server updates.
- Route transitions during async notification actions require staging verification for edge-case interruption timing.
