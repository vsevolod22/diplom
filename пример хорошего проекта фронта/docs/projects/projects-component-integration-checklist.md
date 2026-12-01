# Волна C/Projects Component Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/projects/**` (component stack: `CreateProjectDialog`, `ProjectSettingsDialog`, `ProjectAccessTab`) + key route integrations in `src/pages/dashboard/projects/**` and `src/pages/dashboard/project-details/**`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-144` + `TASK-145`.

## Интеграционные сценарии (Projects Component Stack)

### PROJCOMP-I1 — Projects list page keeps component-stack orchestration through page model
- Маршрут: `/projects`
- Шаги:
  1. Открыть projects list page.
  2. Открыть and close create project dialog.
  3. Открыть and close project settings dialog from project card actions.
- Ожидается:
  - `ProjectsPage` mounts `CreateProjectDialog` and `ProjectSettingsDialog` from projects public API;
  - create/settings open-state orchestration remains delegated to `useProjectsPageModel`;
  - mobile content-visibility contract remains route-local (`shouldHideContent`) without layout rewrites.

### PROJCOMP-I2 — Project details page keeps projects component stack integrated with recording/actions
- Маршрут: `/projects/:projectId`
- Шаги:
  1. Открыть project details page and trigger settings/access actions.
  2. Инициировать create project flow from recording modal path.
  3. Проверить close/success callbacks keep project list synchronization.
- Ожидается:
  - details page mounts `CreateProjectDialog` and `ProjectSettingsDialog` with stable props wiring;
  - create success path still updates recording selection and refetches projects list;
  - delete success path still routes back to `/projects`.

### PROJCOMP-I3 — CreateProjectDialog keeps multi-step flow and centralized S2 helper usage
- Маршрут: projects create dialog flow (`info -> members -> integrations`)
- Шаги:
  1. Открыть create dialog and switch between steps.
  2. Add participants and trigger create action.
  3. Проверить integrations step and finish flow behavior.
- Ожидается:
  - dialog keeps 3-step state machine (`info`, `members`, `integrations`);
  - submit payload/member mapping remains delegated to `create-project-submit` module helpers;
  - participant suggestions remain delegated to local `project-participants` helper.

### PROJCOMP-I4 — ProjectSettingsDialog keeps tab routing, unsaved handling and delete orchestration
- Маршрут: project settings dialog (`about`, `access`, `integrations`)
- Шаги:
  1. Открыть settings dialog and switch tabs.
  2. Инициировать unsaved-changes branch from about tab.
  3. Инициировать delete flow and confirm post-action handling.
- Ожидается:
  - tab switch + pending actions remain coordinated in dialog layer;
  - unsaved state handling remains centralized (`pendingAction`, `UnsavedChangesDialog`);
  - delete flow stays coordinated by dialog and `onDeleteSuccess` callback contract.

### PROJCOMP-I5 — ProjectAccessTab keeps participant management and role-gating contracts
- Маршрут: `/projects/:projectId` (settings/access)
- Шаги:
  1. Открыть access tab and inspect participants toolbar/actions.
  2. Add/remove participant and verify refetch side effect.
  3. Validate creator-protection and role-based toolbar visibility.
- Ожидается:
  - access tab keeps participant mapping via shared project-members utils;
  - add/remove flows still call project users mutations and refetch on success transitions;
  - creator/role gating remains based on centralized `project-settings-access` helpers.

### PROJCOMP-I6 — No rollback of `TASK-144/145` boundary and decomposition outcomes
- Маршрут: internal feature contract (`src/features/projects/**`, projects route integrations)
- Шаги:
  1. Проверить auth/company context is consumed directly from owner feature public APIs in component stack.
  2. Проверить S2 helper modules remain imported by create/settings components.
  3. Проверить no helper logic from `TASK-145` is inlined back into UI modules.
- Ожидается:
  - boundary contract from `TASK-144` stays stable: `CreateProjectDialog`, `ProjectAccessTab` и `ProjectSettingsDialog` используют `useCurrentUser` из `@/features/auth`, а project create/access flows используют `useListCompanyUsers` из `@/features/company` без промежуточных adapters;
  - decomposition contract from `TASK-145` stays stable (`create-project-submit`, `project-settings-access`);
  - route integrations remain stable without cross-feature deep imports in component files.

## Локальные контракты и инварианты (`src/features/projects/**` + `src/pages/dashboard/projects/**`)

- `PROJCOMP-C1`: projects pages keep consuming component stack through stable exports (`CreateProjectDialog`, `ProjectSettingsDialog`) without direct internal rewiring.
- `PROJCOMP-C2`: create/settings/access flows keep auth/company dependencies on direct owner imports (`useCurrentUser`, `useListCompanyUsers`) without reviving local adapter layers.
- `PROJCOMP-C3`: create dialog submit/title/member mapping remains delegated to `model/modules/create-project/create-project-submit`.
- `PROJCOMP-C4`: settings/access role derivation remains delegated to `model/modules/project-settings/project-settings-access`.
- `PROJCOMP-C5`: participants mapping/suggestion/search integration remains delegated to `model/utils/project-members` and local helper modules.
- `PROJCOMP-C6`: page-level integration callbacks keep refetch/navigate synchronization for close/create/delete flows.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-144/145` baseline) | После (`TASK-146`) |
|---|---|---|
| Route-level visibility of component stack | S1/S2 fixed boundaries/helpers inside components, but key route orchestration expectations were implicit | `/projects` and `/projects/:projectId` integration contracts are explicit and regression-covered |
| Component interactions across create/settings/access | Multi-step and role-gating behavior existed in code and unit checks, but not formalized as S3 scenarios | Route-to-component interaction contracts are documented and protected by dedicated integration contract tests |
| Protection from S1/S2 rollback | `TASK-144/145` validated boundaries and decomposition in isolation | S3 checklist binds S1/S2 invariants to page integration behavior and residual-risk tracking |

## Доказательная база (автотесты)

- `tests/features/projects/task-144-projects-component-boundary.test.ts`
- `tests/features/projects/task-145-projects-component-internal-decomposition.test.ts`
- `tests/features/projects/task-146-projects-component-integration-contract.test.ts`
- `tests/docs/projects/task-146-projects-component-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for combined modal layering (recording + create project + settings) across breakpoints.
- Parallel async mutations in access flow can still produce timing races under unstable network conditions.
- Route transitions during pending create/delete flows still require staging verification for interruption edge cases.
