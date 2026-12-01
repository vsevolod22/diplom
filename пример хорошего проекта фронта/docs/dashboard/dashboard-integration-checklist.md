# Волна A/Dashboard интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/dashboard/**` + key dashboard page integrations on `/meetings/:id` and `/projects/:projectId`.
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-102` + `TASK-103`.

## Интеграционные сценарии (Ключевые Dashboard Flows)

### DASH-I1 - Dashboard routes keep key page bindings for meeting and project details
- Маршруты: `/meetings/:id`, `/projects/:projectId`
- Шаги:
  1. Открыть dashboard routes registry.
  2. Проверить route -> page element mapping for meeting and project details pages.
  3. Проверить dashboard pages index exports the same page entrypoints.
- Ожидается:
  - `DASHBOARD_ROUTES.meetingView` keeps `path: '/meetings/:id'` and `element: <MeetingPage />`;
  - `DASHBOARD_ROUTES.projectDetails` keeps `path: '/projects/:projectId'` and `element: <ProjectDetailsPage />`;
  - `src/pages/dashboard/index.ts` lazily exports `MeetingPage` and `ProjectDetailsPage`.

### DASH-I2 - Meeting details page keeps dashboard header composition contract
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть meeting details page source.
  2. Проверить dashboard header import and composition path.
  3. Проверить back-navigation wiring stays in page layer.
- Ожидается:
  - page imports `DashboardPageHeader` from `@/features/dashboard`;
  - meeting header renders via `<DashboardPageHeader ... onBack={handleBack} />`;
  - page does not import dashboard-shell primitives directly from `@/shared/ui/DashboardShell`.

### DASH-I3 - Project details page and loading skeleton keep dashboard layout/header contracts
- Маршрут: `/projects/:projectId`
- Шаги:
  1. Открыть project details page source.
  2. Проверить dashboard layout/header composition path.
  3. Проверить loading skeleton composes the same layout boundary.
- Ожидается:
  - page imports `DashboardPageHeader` and `DashboardPageLayout` from `@/features/dashboard`;
  - main page renders `<DashboardPageLayout>` with `<DashboardPageHeader>`;
  - `ProjectDetailsSkeleton` imports and renders `DashboardPageLayout` from `@/features/dashboard`;
  - page/skeleton do not import `@/shared/ui/DashboardShell` directly.

### DASH-I4 - Dashboard feature public boundary stays module-only after S2 decomposition
- Маршруты: feature integration entrypoints
- Шаги:
  1. Проверить feature public exports in `src/features/dashboard/index.ts`.
  2. Проверить compatibility entrypoints delegate to `./modules`.
  3. Проверить modules barrel re-exports directly from `@/shared/ui/DashboardShell`.
- Ожидается:
  - public API remains `BackButton`, `DashboardPageHeader`, `DashboardPageLayout`;
  - compatibility files re-export through `./modules` only;
  - `src/features/dashboard/modules/index.ts` remains the single feature-level bridge to `@/shared/ui/DashboardShell`.

### DASH-I5 - Shared shell consumers in foreign features stay on shared layer, not dashboard feature
- Маршруты: feature-level integration points (`help-center`, meeting form shell)
- Шаги:
  1. Проверить `help-center` shell imports.
  2. Проверить meetings form shell imports.
  3. Проверить these consumers do not import `@/features/dashboard`.
- Ожидается:
  - `HelpCenterView`, `SupportModal`, `MeetingFormShell`, `MeetingFormShellSkeleton` import shell components from `@/shared/ui/DashboardShell`;
  - foreign feature shell consumers do not import `@/features/dashboard`, preserving boundary contract from `TASK-102`.

### DASH-I6 - Shared dashboard-shell primitives keep responsive/back-navigation invariants
- Маршруты: shared UI runtime (`src/shared/ui/DashboardShell/**`)
- Шаги:
  1. Проверить header component responsive composition.
  2. Проверить back-button text source and wiring.
  3. Проверить layout wrapper keeps baseline container contract.
- Ожидается:
  - `DashboardPageHeader` composes `BackButton`, uses `useIsMobile`, and reads `t('common.back')`;
  - `BackButton` keeps click handler + label composition contract for icon/text variants;
  - `DashboardPageLayout` keeps stable container classes and children slot.

## Локальные контракты и инварианты (`src/features/dashboard/**`)

- `DASH-C1`: `src/features/dashboard/index.ts` remains the single public boundary for dashboard shell compatibility exports.
- `DASH-C2`: compatibility entrypoints (`BackButton.tsx`, `DashboardPageHeader.tsx`, `DashboardPageLayout.tsx`) stay thin re-export files and delegate to `./modules`.
- `DASH-C3`: `src/features/dashboard/modules/index.ts` remains the only feature-level integration point with `@/shared/ui/DashboardShell`.
- `DASH-C4`: key dashboard pages (`MeetingPage`, `ProjectDetailsPage`, `ProjectDetailsSkeleton`) consume dashboard shell from `@/features/dashboard`, not from shared deep paths.
- `DASH-C5`: foreign feature consumers (`help-center`, meeting form shell) continue using `@/shared/ui/DashboardShell` directly and do not depend on `@/features/dashboard`.
- `DASH-C6`: shared shell primitives preserve responsive header/back behavior and layout container contract without visual regressions.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-102/103` baseline) | После (`TASK-104`) |
|---|---|---|
| Integration visibility | Boundary and decomposition fixes existed, but page-level integration expectations were implicit | Meeting/project dashboard-shell scenarios are explicitly documented and regression-covered |
| Page consumption contract | Key pages consumed dashboard shell without a dedicated S3 baseline artifact | `/meetings/:id` and `/projects/:projectId` contracts are fixed in checklist + contract tests |
| Feature/shared split confidence | S1/S2 established adapter split, but no single integration document consolidated it | S3 checklist captures feature boundary, shared adapter chain and foreign-consumer rules in one artifact |
| Evidence aggregation | Evidence was spread across S1/S2 tests | S3 combines boundary + decomposition + integration tests into a single reference baseline |

## Доказательная база (автотесты)

- `tests/features/dashboard/task-102-dashboard-boundary.test.ts`
- `tests/features/dashboard/task-103-dashboard-internal-decomposition.test.ts`
- `tests/features/dashboard/task-104-dashboard-integration-contract.test.ts`
- `tests/docs/dashboard/task-104-dashboard-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for responsive header wrapping/back-button interactions on real viewports.
- Route-level lazy loading timing/suspense behavior for dashboard pages is not fully covered by source-level contract tests.
- Any future direct page imports from `@/shared/ui/DashboardShell` can bypass feature boundary expectations and should be tracked via boundary regression checks.
