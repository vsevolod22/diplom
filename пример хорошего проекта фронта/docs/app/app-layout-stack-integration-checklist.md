# Волна C/App Layout Stack интеграционный чек-лист

- Дата: 2026-03-03
- Область: `src/app/providers/**` + `src/app/styles/**` + shell layout entrypoints.
- Ограничения: без изменений UX/DOM/layout; только S3 integration stabilization and documentation after `TASK-180` + `TASK-181`.

## Интеграционные сценарии (App/Layout Stack)

### APPLAYOUT-I1 - Router provider keeps auth/protected/company/layout chain stable
- Маршруты: `/auth/*`, protected dashboard subtree
- Шаги:
  1. Открыть `src/app/providers/Router/RouterProvider.tsx`.
  2. Проверить route chain remains `AuthRoute -> ProtectedRoute -> CompanyGuard -> HomeLayout`.
  3. Проверить protected subtree still uses `loader: userLoader` and `DASHBOARD_ROUTES`.
- Ожидается:
  - `AuthInitializer` still wraps `ReactRouterProvider`;
  - route orchestration chain remains unchanged after S1+S2;
  - protected dashboard surface still resolves through one shell route branch.

### APPLAYOUT-I2 - Dashboard and auth route coverage remains stable for key pages
- Маршруты: `/auth/login`, `/settings`, `/meetings`, `/projects`, `/company`, `/help-center`
- Шаги:
  1. Открыть `src/app/providers/Router/routes/routes.tsx`.
  2. Проверить key dashboard routes remain in `DASHBOARD_ROUTES`.
  3. Проверить auth subtree in `RouterProvider` still includes login/register/recovery pages.
- Ожидается:
  - key app pages remain bound to the same route ids and paths;
  - auth pages remain isolated under `/auth/*`;
  - no alternate route source is introduced for core dashboard pages.

### APPLAYOUT-I3 - Session invalidation chain remains centralized across startup/loader/company guard
- Маршруты: startup refresh, loader current-user path, company guard user-fetch path
- Шаги:
  1. Проверить `AuthInitializer` uses `createAuthSessionInvalidationInput` on refresh failure.
  2. Проверить `userLoader` invalidates session with `{ reason: 'api_401' }`.
  3. Проверить `CompanyGuard` invalidates session via `appSessionManager` when `shouldInvalidateSessionOnCurrentUserError(error)` is true.
- Ожидается:
  - no direct browser redirect side effects in these modules;
  - `api_401` contract remains the shared invalidation reason;
  - invalid session paths still converge to one app session manager pipeline.

### APPLAYOUT-I4 - Theme pipeline remains integrated with app styles and dark-mode contract
- Маршруты: shell bootstrap + theme runtime (`main.tsx`, `ThemeProvider`, `index.css`, `globals.css`)
- Шаги:
  1. Проверить `main.tsx` still imports `./app/styles/index.css` and wraps runtime with `ThemeProvider`.
  2. Проверить `ThemeProvider` delegates to `theme-storage` and `theme-dom` modules.
  3. Проверить style tokens keep light/dark palettes and body-level token usage.
- Ожидается:
  - theme initialization and persistence remain centralized in S2 modules;
  - dark-mode class sync remains compatible with `@custom-variant dark` in app styles;
  - shell styling contract stays stable without layout structure changes.

### APPLAYOUT-I5 - Boundary adapters keep cross-domain imports isolated in app/providers runtime
- Маршруты: `src/app/providers/**` source contracts
- Шаги:
  1. Проверить only local adapters import cross-domain modules (`@/pages/*`, `@/features/auth`, `@/app/session`, `@/shared/hooks/useTheme/theme-provider-context`).
  2. Проверить router/theme/layout runtime files consume local boundaries (`router-boundary`, `theme-provider-boundary`, `layout-navigation-boundary`).
  3. Проверить no direct cross-domain imports are reintroduced in non-adapter provider files.
- Ожидается:
  - S1 boundary guarantees remain intact after S2 decomposition;
  - adapters stay the only allowed cross-domain dependency points;
  - provider runtime remains stable and explicit.

### APPLAYOUT-I6 - S3 artifact captures delta and evidence for regression control
- Маршруты: app/layout stack module-wide
- Шаги:
  1. Зафиксировать local app/layout invariants after `TASK-180/181`.
  2. Задокументировать before/after integration delta in one checklist.
  3. Привязать automated evidence and residual risks for manual follow-up.
- Ожидается:
  - one S3 artifact consolidates Router/Theme/Layout/Styles contracts;
  - regression entrypoint is explicit through dedicated integration tests;
  - residual risks are visible for release/staging validation.

## Локальные контракты и инварианты (`src/app/providers/** + src/app/styles/**`)

- `APPLAYOUT-C1`: `RouterProvider` keeps stable guard/layout chain `AuthRoute -> ProtectedRoute -> CompanyGuard -> HomeLayout` and `userLoader` wiring.
- `APPLAYOUT-C2`: `DASHBOARD_ROUTES` keeps key route coverage for `/settings`, `/meetings`, `/projects`, `/company`, `/help-center` and auth subtree keeps `/auth/login`.
- `APPLAYOUT-C3`: `AuthInitializer`, `userLoader`, and `CompanyGuard` keep centralized session invalidation via `appSessionManager`.
- `APPLAYOUT-C4`: `ThemeProvider` keeps S2 decomposition through `resolveInitialTheme`, `persistTheme`, and `syncThemeWithDom`.
- `APPLAYOUT-C5`: App styles keep dark-mode contract linkage (`.dark` class + `@custom-variant dark`) and tokenized body styling.
- `APPLAYOUT-C6`: Cross-domain imports in `src/app/providers/**` remain isolated to local adapters only.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-180/181` baseline) | После (`TASK-182`) |
|---|---|---|
| Integration visibility | Boundary and decomposition checks existed in separate artifacts | S3 consolidates Router/Theme/Layout/Styles integration contracts in one checklist |
| Route and shell coverage | Route chain and shell assertions were spread across prior tests | S3 binds key routes and shell bootstrap flow to one contract |
| Boundary sustainability | Adapter isolation was validated mainly at S1 boundary level | S3 revalidates adapter isolation together with runtime integration entrypoints |
| Regression control | Assertions were distributed across `TASK-180` and `TASK-181` tests | Dedicated `TASK-182` integration contract + checklist test provide stable baseline |

## Доказательная база (автотесты)

- `tests/app/providers/task-180-app-layout-stack-boundary.test.ts`
- `tests/app/providers/task-181-app-layout-stack-internal-decomposition.test.ts`
- `tests/app/providers/task-182-app-layout-stack-integration-contract.test.ts`
- `tests/docs/app/task-182-app-layout-stack-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for full route transitions and auth/session timing in real backend conditions.
- Theme switching and persisted preference restoration across tabs/devices should be periodically smoke-tested in staging.
- Long localized labels in shell/header/sidebar and content density can still introduce visual edge cases outside source-level tests.
