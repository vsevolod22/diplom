# Волна A/Projects интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/projects/**` + key dashboard pages integrating projects (`/projects`, `/projects/:projectId`).
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-072` + `TASK-073`.

## Интеграционные сценарии (Ключевые Projects Pages)

### PROJ-I1 — Projects list page loading, search and status tabs
- Маршрут: `/projects`
- Шаги:
  1. Открыть projects page.
  2. Switch tabs (`new/all/archive`) and use search.
  3. Проверить list refreshes by current filter/query.
- Ожидается:
  - list query is driven by `useListProjects({ q, status })`;
  - tab-to-status mapping stays consistent (`statusFilterByTab`);
  - empty/loading states remain stable without layout changes.

### PROJ-I2 — Create project dialog and list refresh contract
- Маршрут: `/projects`
- Шаги:
  1. Открыть create project dialog from page header.
  2. Close dialog without create.
  3. Create a project and close dialog.
- Ожидается:
  - dialog state is controlled by `useProjectsPageModel`;
  - closing dialog triggers `refetch()`;
  - successful create path triggers `onProjectCreated -> refetch()`.

### PROJ-I3 — Project card navigation to details
- Маршруты: `/projects` -> `/projects/:projectId`
- Шаги:
  1. Click project card in list.
  2. Открыть details page for selected project.
- Ожидается:
  - navigation uses `navigate(`/projects/${projectId}`)`;
  - details page resolves project + meetings context with current project id.

### PROJ-I4 — Project settings dialog (about/access) and delete flow
- Маршрут: `/projects/:projectId`
- Шаги:
  1. Открыть settings/about and access actions from details header.
  2. Delete project via settings dialog.
  3. Проверить post-delete route.
- Ожидается:
  - details page opens `ProjectSettingsDialog` with stable `defaultTab`;
  - delete success path navigates to `/projects`;
  - page-model settings close/delete callbacks keep list refetch contract.

### PROJ-I5 — Project members integration in access tab
- Маршрут: `/projects/:projectId` (settings/access)
- Шаги:
  1. Открыть access tab in settings.
  2. Add/update/remove members.
  3. Reopen settings and verify member list consistency.
- Ожидается:
  - access flows use centralized member helpers from `model/utils/project-members`;
  - users query/invalidation uses stable project query-key contracts;
  - no cross-feature deep imports are required for members flow.

### PROJ-I6 — Project context reuse in meetings flows
- Маршруты: `/projects/:projectId` + meetings actions from details page
- Шаги:
  1. Инициировать start/upload meeting actions in project details.
  2. Ensure selected project context is passed to meetings flow.
- Ожидается:
  - project options are derived from current projects list + current project fallback;
  - create project from recording flow keeps selected project and refetches projects list;
  - integrations stay in app/page layer without modifying feature layout/UI contracts.

## Локальные контракты и инварианты (`src/features/projects/**`)

- `PROJ-C1`: no deep imports from unrelated `@/features/*` internals inside `src/features/projects/**`.
- `PROJ-C2`: projects API hooks use local adapters (`format-project-error`, `meeting-query-key-adapter`) instead of foreign feature internals.
- `PROJ-C3`: members normalization/mapping is centralized in `model/utils/project-members` and reused from modules.
- `PROJ-C4`: query key and invalidation behavior is stable via `project-query-keys` (including project meetings compatibility matching).
- `PROJ-C5`: public projects API is exposed through `src/features/projects/index.ts` and consumed from pages via stable exports.
- `PROJ-C6`: page-level dialog close/delete/create flows keep explicit `refetch` synchronization contracts.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-072/073` baseline) | После (`TASK-074`) |
|---|---|---|
| Feature boundaries | Projects contained deep imports to internals of other features | Boundary contract is fixed and validated with automated checks |
| Members logic placement | Members mapping/normalization logic was duplicated across modules | Shared helpers in `model/utils/project-members` are the single source of truth |
| Query invalidation behavior | Risk of drift between project and meetings query-key matching | Stable query-key/invalidation contracts are documented and covered |
| Page integration contracts | Dialog close/delete/create refresh flow was implicit | Key page integration behavior is explicitly documented and regression-tested |

## Доказательная база (автотесты)

- `tests/features/projects/task-072-projects-boundary.test.ts`
- `tests/features/projects/task-073-projects-internal-decomposition.test.ts`
- `tests/features/projects/model/utils/project-members.test.ts`
- `tests/features/projects/model/api/project-query-keys.test.ts`
- `tests/features/projects/model/api/task-054-project-kubb-migration.test.ts`
- `tests/pages/dashboard/project-details/model/task-064-use-project-details-data-kubb-client.test.ts`
- `tests/pages/dashboard/projects/task-074-projects-integration-contract.test.ts`

## Остаточные риски

- Manual browser E2E is still required for full confidence in combined modal flows (create/settings/recording) on slow networks.
- Mobile-specific visibility toggling (`shouldHideContent`) can regress with future layout changes outside current task scope.
- Backend timing and partial API failures (project users + meetings fetch in parallel) need staging verification.
