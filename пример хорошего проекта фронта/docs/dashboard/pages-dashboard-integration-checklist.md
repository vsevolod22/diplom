# Волна B/Pages Dashboard интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/pages/dashboard/**` + router bindings in `src/app/providers/Router/routes/routes.tsx`.
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-105` + `TASK-106`.

## Интеграционные сценарии (Ключевые Pages Dashboard Flows)

### PAGES-DASH-I1 - Router bindings and page entrypoints stay stable for key dashboard routes
- Маршруты: `/`, `/meetings`, `/meetings/create`, `/meetings/upload`, `/meetings/:id`, `/projects`, `/projects/:projectId`, `/settings`, `/company`, `/help-center`
- Шаги:
  1. Открыть dashboard routes registry.
  2. Проверить route -> page element mapping for key dashboard pages.
  3. Проверить `src/pages/dashboard/index.ts` keeps lazy exports for the same page entrypoints.
- Ожидается:
  - `DASHBOARD_ROUTES` keeps stable mapping for `MainPage`, `MeetingsPage`, `MeetingPage`, `ProjectsPage`, `ProjectDetailsPage`, `SettingsPage`, `CompanyPage`, `HelpCenterPage`;
  - create/upload meeting routes stay bound to `CreateMeetingPage` and `UploadMeetingPage`;
  - dashboard pages index remains the single lazy-loading entrypoint for dashboard route pages.

### PAGES-DASH-I2 - Page layer consumes cross-feature contracts through direct feature public APIs
- Маршруты: `/`, `/meetings`, `/projects/:projectId`, page model hooks
- Шаги:
  1. Открыть key pages and page model hooks.
  2. Проверить imports of cross-feature contracts go directly through `@/features/**` public APIs.
  3. Проверить direct deep imports from `@/features/*/model|modules|ui|hooks|lib` are not used in key page-level files.
- Ожидается:
  - `MainPage`, `MeetingsPage`, `ProjectDetailsPage` and `useProjectDetailsData` consume cross-feature helpers via direct feature public imports;
  - page integration code does not reintroduce deep imports from `@/features/*/(model|modules|ui|hooks|lib)`;
  - page integration code keeps boundary isolation introduced in `TASK-105` without a page-level super-barrel.

### PAGES-DASH-I3 - Shared recording-flow contract from S2 stays consistent across key pages
- Маршруты: `/`, `/meetings`, `/projects/:projectId`
- Шаги:
  1. Открыть `MainPage`, `MeetingsPage`, `ProjectDetailsPage`.
  2. Проверить all pages use `useRecordingFlow` from `src/pages/dashboard/model/hooks/useRecordingFlow.ts`.
  3. Проверить each page keeps consistent modal orchestration (`StartRecordingModal`, `SaveRecordingModal`, `ScreenRecorder`, `UnsavedChangesDialog`).
- Ожидается:
  - key pages share the same recording-flow entrypoint;
  - recording lifecycle/modals are wired without local duplicate orchestration blocks;
  - create-project callbacks remain integrated with recording flow (`onCreateProject`, selected project sync).

### PAGES-DASH-I4 - Meetings and project-details list integration keeps typed query and pagination contracts
- Маршруты: `/meetings`, `/projects/:projectId`
- Шаги:
  1. Проверить meetings list query contract and pagination wiring.
  2. Проверить project details meetings query contract and pagination wiring.
  3. Проверить list normalization keeps `getMeetingItems` + `mapMeeting` flow.
- Ожидается:
  - meetings list uses `meetingQueryKeys.list(...)` and `getMeetingsNextCursor`;
  - project details data uses `projectQueryKeys.meetingsPath(...)` and `getMeetingsNextCursor`;
  - both paths keep `kubbAuthRequestClient` and normalized items mapping contract.

### PAGES-DASH-I5 - Key page integrations with projects/meetings/ai-chat/company flows remain stable
- Маршруты: `/`, `/meetings`, `/projects`, `/projects/:projectId`, `/company`
- Шаги:
  1. Проверить dashboard pages still compose feature-level UI blocks via established page contracts.
  2. Проверить project details keeps `AskAiWidget` integration and settings/create dialogs.
  3. Cross-check existing page-level integration contract tests for projects/company/meetings/ai-chat/integrations.
- Ожидается:
  - page composition remains unchanged from user perspective;
  - key integration points covered by dedicated page contract tests stay valid after S1+S2;
  - no contract drift between page orchestration and feature entrypoints.

### PAGES-DASH-I6 - Local pages-dashboard invariants are documented as an S3 baseline artifact
- Маршруты: pages dashboard module-wide
- Шаги:
  1. Зафиксировать local invariants for `src/pages/dashboard/**`.
  2. Задокументировать before/after delta for S1/S2 -> S3.
  3. Привязать automated evidence and residual risks.
- Ожидается:
  - checklist contains explicit invariants for boundary adapter, recording-flow and route/page entrypoints;
  - scenario delta clarifies what became explicit in S3;
  - residual risks are listed for manual E2E and runtime latency edges.

## Локальные контракты и инварианты (`src/pages/dashboard/**`)

- `PAGES-DASH-C1`: `src/pages/dashboard/index.ts` remains the single lazy-loading public entrypoint for dashboard route pages.
- `PAGES-DASH-C2`: cross-feature contracts in page layer are consumed through direct feature public APIs; `feature-internals.ts` is absent.
- `PAGES-DASH-C3`: `useRecordingFlow` in `src/pages/dashboard/model/hooks/useRecordingFlow.ts` remains the shared recording orchestration contract for `/`, `/meetings`, `/projects/:projectId`.
- `PAGES-DASH-C4`: recording helper logic stays centralized in `src/pages/dashboard/model/modules/recording-flow.ts`, with hook-level delegation.
- `PAGES-DASH-C5`: meetings/project-details query contracts keep typed key + pagination wiring (`meetingQueryKeys`/`projectQueryKeys` + `getMeetingsNextCursor`).
- `PAGES-DASH-C6`: page-level integrations for projects/company/meetings/ai-chat/integrations remain covered by dedicated contract tests without UI/layout changes.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-105/106` baseline) | После (`TASK-107`) |
|---|---|---|
| Pages-dashboard integration visibility | Boundary and decomposition changes existed, but S3 module-level integration baseline was implicit | Integration scenarios for routes, adapter boundaries and shared recording-flow are explicitly documented |
| Cross-feature access control in page layer | Adapter boundary existed and was partially asserted | S3 checklist consolidates direct feature-public-import expectations for key pages and model hooks in one artifact |
| Recording-flow stabilization across key pages | Shared hook/helpers were introduced in S2 | S3 locks multi-page recording orchestration invariants and evidence links |
| Evidence aggregation | Relevant contracts were spread across several task-specific tests | S3 baseline unifies docs + integration contract test + prior evidence references |

## Доказательная база (автотесты)

- `tests/pages/dashboard/task-105-dashboard-boundary.test.ts`
- `tests/pages/dashboard/task-106-dashboard-internal-decomposition.test.ts`
- `tests/pages/dashboard/projects/task-074-projects-integration-contract.test.ts`
- `tests/pages/dashboard/company/task-077-company-integration-contract.test.ts`
- `tests/pages/dashboard/meeting/task-080-meetings-integration-contract.test.ts`
- `tests/pages/dashboard/task-083-ai-chat-integration-contract.test.ts`
- `tests/pages/dashboard/projects/task-089-integrations-integration-contract.test.ts`
- `tests/pages/dashboard/task-107-pages-dashboard-integration-contract.test.ts`
- `tests/docs/dashboard/task-107-pages-dashboard-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for responsive modal stacking and recording-flow UX on real devices.
- Infinite-scroll behavior for meetings/project-details under real API latency/concurrency is only partially covered by source-level contract tests.
- Future direct deep imports from feature internals into `src/pages/dashboard/**` can reintroduce boundary drift and should keep being guarded by regression tests.
