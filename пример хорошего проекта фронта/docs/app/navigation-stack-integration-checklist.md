# Волна C/Navigation Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/app/providers/layout/**` + sidebar/header/navigation ui contracts.
- Ограничения: без изменений UX/DOM/layout; только S3 integration stabilization and documentation after `TASK-174` + `TASK-175`.

## Интеграционные сценарии (Navigation Stack)

### NAVSTACK-I1 - HomeLayout keeps stable shell composition for protected dashboard routes
- Маршруты: protected dashboard subtree
- Шаги:
  1. Открыть `src/app/providers/layout/Layout.tsx` and verify `Suspense -> SidebarProvider -> LayoutSidebar/LayoutHeader/Outlet` composition.
  2. Проверить `SidebarInset` keeps content container for page route rendering.
  3. Проверить no alternate layout shell is introduced for the same protected route surface.
- Ожидается:
  - one stable shell entrypoint remains in `HomeLayout`;
  - header/sidebar/outlet structure is unchanged after S1+S2;
  - protected dashboard pages still render through the same layout tree.

### NAVSTACK-I2 - Header integration remains stable for notifications and settings entrypoint
- Маршруты: `/settings` + header-level notifications surface
- Шаги:
  1. Открыть `LayoutHeader` and verify notifications are rendered via `LayoutNotificationsDialog`.
  2. Проверить settings navigation remains a `Link` to `/settings`.
  3. Проверить header keeps the same sidebar toggle contract via `useSidebar`.
- Ожидается:
  - notifications integration stays behind layout boundary facade;
  - settings profile entrypoint remains stable;
  - header interaction contract is unchanged for responsive shell usage.

### NAVSTACK-I3 - Sidebar navigation sections keep route coverage and module-level wiring
- Маршруты: `/`, `/projects`, `/meetings`, `/company`, `/settings`
- Шаги:
  1. Открыть `sidebarConfig.ts` and verify navigation route set for main/projects/meetings/company/settings.
  2. Проверить `LayoutSidebar` renders sectioned navigation through `SIDEBAR_LINK_SECTIONS.map(...)`.
  3. Проверить link rendering remains delegated to `SidebarLinkMenuItems`.
- Ожидается:
  - key route links stay present in sidebar configuration;
  - S2 section decomposition remains active in runtime;
  - sidebar link rendering path is deterministic and centralized.

### NAVSTACK-I4 - Footer actions keep help/logout behavior on a single action pipeline
- Маршруты: `/help-center` + logout flow from sidebar footer
- Шаги:
  1. Проверить `LayoutSidebar` creates `handleFooterAction` via `createSidebarFooterActionHandler`.
  2. Проверить `help` action navigates to `/help-center`.
  3. Проверить `logout` action opens confirmation dialog and confirms via `layoutSessionManager.logout()`.
- Ожидается:
  - footer action branching stays delegated to model/modules action pipeline;
  - help-center navigation remains stable and explicit;
  - logout remains centralized through app session manager contract.

### NAVSTACK-I5 - Boundary facade keeps cross-domain imports isolated
- Маршруты: layout runtime source contracts (`src/app/providers/layout/**`)
- Шаги:
  1. Проверить `layout-navigation-boundary.ts` imports `@/features/notifications`.
  2. Проверить `layout-navigation-boundary.ts` imports `@/app/session`.
  3. Проверить `LayoutHeader` and sidebar runtime use only the exported facade symbols from this owner boundary.
- Ожидается:
  - cross-domain imports are localized in `layout-navigation-boundary.ts`;
  - layout runtime files avoid direct feature/session imports outside this boundary;
  - S1 boundary guarantees remain intact after S2 decomposition without reviving adapter shims.

### NAVSTACK-I6 - S3 artifact captures integration delta and regression evidence
- Маршруты: navigation stack module-wide
- Шаги:
  1. Зафиксировать local navigation-stack invariants after `TASK-174/175`.
  2. Задокументировать before/after integration delta.
  3. Привязать automated evidence and residual risks for follow-up validation.
- Ожидается:
  - checklist consolidates integration contracts and invariants in one S3 artifact;
  - regression entrypoint is explicit via dedicated integration tests;
  - residual risks are visible for manual validation planning.

## Локальные контракты и инварианты (`src/app/providers/layout/**`)

- `NAVSTACK-C1`: `HomeLayout` keeps one shell composition path: `SidebarProvider -> LayoutSidebar -> LayoutHeader -> Outlet`.
- `NAVSTACK-C2`: `LayoutHeader` keeps notifications through `LayoutNotificationsDialog` and settings link to `/settings`.
- `NAVSTACK-C3`: Sidebar navigation keeps route coverage for `/`, `/projects`, `/meetings`, `/company`, `/settings`.
- `NAVSTACK-C4`: Footer actions stay delegated through `createSidebarFooterActionHandler` + `runSidebarFooterAction`.
- `NAVSTACK-C5`: Logout confirmation flow remains `open dialog -> confirm -> layoutSessionManager.logout()`.
- `NAVSTACK-C6`: Direct imports from `@/features/notifications` and `@/app/session` stay localized to `layout-navigation-boundary.ts`.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-174/175` baseline) | После (`TASK-176`) |
|---|---|---|
| Integration visibility | Boundary and decomposition assertions existed in separate artifacts | S3 consolidates shell/header/sidebar/footer integration contracts in one checklist |
| Route-level coverage | Route links and actions were checked mostly at module level | S3 binds key route surfaces (`/`, `/projects`, `/meetings`, `/company`, `/settings`, `/help-center`) to one contract |
| Boundary sustainability | S1 adapter isolation and S2 modules were validated independently | S3 revalidates both layers together against runtime integration entrypoints |
| Regression control | Assertions were split across previous task tests | Dedicated `TASK-176` integration contract + checklist test provide stable regression baseline |

## Доказательная база (автотесты)

- `tests/app/providers/layout/task-174-navigation-stack-boundary.test.ts`
- `tests/app/providers/layout/task-175-navigation-stack-internal-decomposition.test.ts`
- `tests/app/providers/layout/task-176-navigation-stack-integration-contract.test.ts`
- `tests/docs/app/task-176-navigation-stack-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for responsive sidebar behavior (mobile toggle, collapse/expand state, sticky header overlap).
- Localization and long-label edge cases in sidebar/menu items can affect layout density and should be smoke-tested in staging.
- Real session invalidation timing during logout depends on backend latency and can expose race conditions not visible in source-level checks.
