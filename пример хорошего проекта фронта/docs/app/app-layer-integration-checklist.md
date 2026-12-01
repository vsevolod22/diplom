# Волна B/App Layer интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/app/**` (router/session/providers/layout) + route contracts in `src/app/providers/Router/routes/routes.tsx`.
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-111` + `TASK-112`.

## Интеграционные сценарии (Ключевые App Layer Flows)

### APP-I1 - Router provider keeps auth/protected/company/layout orchestration stable
- Маршруты: `/auth/*`, protected dashboard subtree
- Шаги:
  1. Открыть `src/app/providers/Router/RouterProvider.tsx`.
  2. Проверить the route tree still composes `AuthRoute -> ProtectedRoute -> CompanyGuard -> HomeLayout`.
  3. Проверить protected subtree keeps `loader: userLoader` and dashboard routes from `DASHBOARD_ROUTES`.
- Ожидается:
  - `AuthInitializer` still wraps `ReactRouterProvider`;
  - route guards and layout chain remain unchanged;
  - protected route subtree still uses `userLoader` and shared dashboard routes object.

### APP-I2 - Key page route bindings for app shell remain stable
- Маршруты: `/auth/login`, `/settings`, `/meetings`, `/projects`, `/company`, `/help-center`
- Шаги:
  1. Открыть `src/app/providers/Router/routes/routes.tsx`.
  2. Проверить key dashboard routes for settings/meetings/projects/company/help-center.
  3. Проверить auth subtree in `RouterProvider` still includes `/auth/login` and auth utility pages.
- Ожидается:
  - key dashboard paths stay declared in `DASHBOARD_ROUTES`;
  - auth route subtree still includes login/register/recovery pages;
  - app-shell route wiring remains deterministic after S1+S2.

### APP-I3 - 401/refresh/current-user failures stay on unified session invalidation chain
- Маршруты: startup auth init, loader path, company guard path
- Шаги:
  1. Проверить `AuthInitializer` invalidates session via `createAuthSessionInvalidationInput` on refresh failure.
  2. Проверить `userLoader` invalidates session with `{ reason: 'api_401' }` in catch.
  3. Проверить `CompanyGuard` uses `shouldInvalidateSessionOnCurrentUserError` and then invalidates session through `appSessionManager`.
- Ожидается:
  - no local direct redirect branches in router helpers;
  - auth/session failures are delegated to one app-session manager path;
  - contract reason `api_401` remains the shared invalidation signal.

### APP-I4 - Session manager and router navigation callback remain coupled by contract
- Маршруты: session invalidation -> login redirect
- Шаги:
  1. Проверить `RouterProvider` sets `appSessionManager.setNavigateToLogin(...)`.
  2. Проверить callback still navigates to `/auth/login` with replace behavior.
  3. Проверить `createSessionManager` keeps `clearAccessToken -> clearQueryCache -> navigateToLogin` flow.
- Ожидается:
  - HTTP/auth handlers do not navigate directly;
  - session manager remains the only place orchestrating session cleanup sequence;
  - logout still delegates to `invalidateSession({ reason: 'manual_logout' })`.

### APP-I5 - Layout shell contracts remain stable after sidebar decomposition
- Маршруты: protected dashboard pages using `HomeLayout`
- Шаги:
  1. Проверить `HomeLayout` still composes `LayoutSidebar`, `LayoutHeader`, and `Outlet` under `SidebarProvider`.
  2. Проверить `LayoutHeader` keeps `NotificationDialog` and settings link.
  3. Проверить `LayoutSidebar` still delegates menu rendering to `SidebarLinkMenuItems` / `SidebarFooterMenuItems` and footer actions to `runSidebarFooterAction`.
- Ожидается:
  - no visual/layout contract changes in app shell;
  - sidebar help action still navigates to `/help-center`;
  - logout action still goes through `appSessionManager.logout()`.

### APP-I6 - App-layer S3 artifact documents explicit invariants and evidence
- Маршруты: app layer module-wide
- Шаги:
  1. Зафиксировать local invariants for `src/app/**` contracts after S1+S2.
  2. Record before/after delta for integration visibility.
  3. Привязать automated evidence and residual risks.
- Ожидается:
  - checklist explicitly covers router/session/layout invariants;
  - S3 scenario delta is documented for `TASK-111/112 -> TASK-113`;
  - residual risks are visible for manual and runtime validation.

## Локальные контракты и инварианты (`src/app/**`)

- `APP-C1`: `RouterProvider` keeps a stable guard chain `AuthRoute -> ProtectedRoute -> CompanyGuard -> HomeLayout` and `userLoader` wiring.
- `APP-C2`: `AuthInitializer` uses refresh flow with centralized session invalidation (`createAuthSessionInvalidationInput`) and no direct redirect.
- `APP-C3`: `userLoader` and `CompanyGuard` delegate auth failure handling to `appSessionManager.invalidateSession(...)`.
- `APP-C4`: `appSessionManager` + `createSessionManager` preserve cleanup order `clearAccessToken -> clearQueryCache -> navigateToLogin`.
- `APP-C5`: `HomeLayout` remains the app-shell composition point for `LayoutSidebar`, `LayoutHeader`, and route `Outlet`.
- `APP-C6`: `LayoutSidebar` keeps S2 module boundaries (`SidebarLinkMenuItems`, `SidebarFooterMenuItems`, `runSidebarFooterAction`) while preserving help/logout behavior.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-111/112` baseline) | После (`TASK-113`) |
|---|---|---|
| App-layer integration visibility | Boundary/decomposition checks existed in separate artifacts | Router/session/layout integration scenarios are documented in one checklist |
| Session invalidation chain evidence | 401 contracts were verified at unit/boundary level | S3 baseline consolidates startup refresh, loader, and guard invalidation contracts |
| Layout shell continuity | Sidebar decomposition guarantees were tracked separately from router/session | S3 checklist ties shell composition and session-route orchestration into one integration contract |
| Regression evidence aggregation | Relevant assertions were split between S1/S2 and legacy tests | Dedicated S3 integration contract + checklist test provide a stable regression entrypoint |

## Доказательная база (автотесты)

- `tests/app/task-111-app-layer-boundary.test.ts`
- `tests/app/task-112-app-layer-internal-decomposition.test.ts`
- `tests/app/task-113-app-layer-integration-contract.test.ts`
- `tests/docs/app/task-113-app-layer-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for full protected-route runtime behavior (real auth cookies, backend latency, and redirects).
- Async refresh timing and parallel query failures can still produce edge-case race conditions not fully covered by source-level assertions.
- `CompanyGuard` UX branches for users without `company_id` depend on backend profile consistency and need periodic manual validation.
