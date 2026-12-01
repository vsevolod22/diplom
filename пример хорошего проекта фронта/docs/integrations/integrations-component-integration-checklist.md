# Волна C/Integrations Component Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/integrations/**` (component stack: `ProjectIntegrationsTab`, `IntegrationRow`, `model/modules/*`) + key integration entrypoints in `src/features/projects/modules/create-project/**` and `src/features/projects/modules/settings/**`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-153` + `TASK-154`.

## Интеграционные сценарии (Integrations Component Stack)

### INTEGCOMP-I1 — Create project flow keeps integrations step wiring stable
- Маршруты: `/projects`, `/meetings`, `/meetings/create`, `/meetings/upload`, `/main`
- Шаги:
  1. Открыть Create Project dialog from any route entrypoint.
  2. Move from `info` to `members`, then to `integrations`.
  3. Проверить integrations tab receives stable `projectId` fallback during creation flow.
- Ожидается:
  - `CreateProjectDialog` keeps explicit step union `info/members/integrations`;
  - transition to integrations stays via `setCurrentStep('integrations')`;
  - integrations step renders `ProjectIntegrationsTab projectId={createdProjectId ?? 'new-project'}`.

### INTEGCOMP-I2 — Project settings dialog keeps integrations tab and role propagation
- Маршрут: `/projects/:projectId` (settings dialog)
- Шаги:
  1. Открыть Project Settings dialog.
  2. Switch to `integrations` tab from settings navigation.
  3. Проверить elevated access is propagated as `admin` while read-only users keep role-based restrictions.
- Ожидается:
  - settings tab union keeps `integrations` id;
  - active integrations branch renders `ProjectIntegrationsTab`;
  - role propagation remains `currentUserRole={hasElevatedSettingsAccess ? 'admin' : effectiveRole}`.

### INTEGCOMP-I3 — Integrations tab keeps boundary contracts and S2 decomposition orchestration
- Маршруты: create-project integrations step, project settings integrations tab
- Шаги:
  1. Открыть integrations tab in both entrypoints.
  2. Проверить auth/project dependencies are read through boundary facades.
  3. Проверить expansion/close behavior still uses extracted S2 helper modules.
- Ожидается:
  - auth role uses `useIntegrationsCurrentUserRole` from `auth-boundary`;
  - header uses `IntegrationsProjectInfoHeader` from `project-boundary`;
  - state orchestration uses `resolveExpandedIntegrationIds`, `keepIncompleteIntegrationsExpanded`, `isProjectIntegrationComplete`;
  - provider mapping/state resolution uses `createIntegrationProviderById`, `resolveIntegrationProviderState`, `buildIntegrationExistsById`.

### INTEGCOMP-I4 — Integration row keeps helper-driven form and action lifecycle
- Маршруты: any integrations tab context
- Шаги:
  1. Открыть integration card and switch setup/edit modes.
  2. Инициировать save and disconnect paths.
  3. Проверить button labels/disabled states and input types are delegated to extracted row-state helpers.
- Ожидается:
  - form contract remains delegated to `createIntegrationFormConfig`;
  - row action labels/disabled states stay delegated to `integration-row-state` helpers;
  - save path calls `providerState.saveCreds(values)` and disconnect path calls `providerState.deleteCreds()`.

### INTEGCOMP-I5 — API exists/save/delete lifecycle keeps status mapping and refetch contract
- Маршруты: any integrations tab context
- Шаги:
  1. Инициировать exists-check, save and delete operations for provider credentials.
  2. Проверить API endpoints and error-to-toast mapping.
  3. Проверить successful mutations still force exists-refetch.
- Ожидается:
  - exists query key/endpoint stays `/api/v1/cred/{provider}/exists/`;
  - save/delete endpoints stay `/api/v1/cred/{provider}/`;
  - status mapping for `400`, `401/403`, `429` remains in place;
  - `useIntegrationCreds` keeps `await existsQuery.refetch()` after successful save/delete.

### INTEGCOMP-I6 — No rollback of TASK-153/TASK-154 boundary and decomposition outcomes
- Маршрут: internal module contract (`src/features/integrations/**`)
- Шаги:
  1. Проверить boundary files still route cross-feature imports through dedicated adapters.
  2. Проверить S2 extracted modules (`project-integrations-provider-state`, `integration-row-state`, `ProjectIntegrationsSkeletonList`) remain consumed by runtime components.
  3. Проверить feature public entrypoint is unchanged.
- Ожидается:
  - only dedicated adapters in integrations model import from `@/features/auth`/`@/features/projects`;
  - `ProjectIntegrationsTab` and `IntegrationRow` keep delegation to extracted S2 modules;
  - public API remains `src/features/integrations/index.ts -> ProjectIntegrationsTab`.

## Локальные контракты и инварианты (`src/features/integrations/**` + integrations entrypoints in projects)

- `INTEGCOMP-C1`: create/settings entrypoints keep stable integration wiring to `ProjectIntegrationsTab` without ad-hoc route branches.
- `INTEGCOMP-C2`: auth/project dependencies in integrations runtime are routed through local boundary facades from `TASK-153`.
- `INTEGCOMP-C3`: tab-level expansion and provider-state orchestration remains delegated to extracted S2 helper modules.
- `INTEGCOMP-C4`: row-level submit/edit/delete orchestration remains delegated to `integration-row-state` helpers and provider-state callbacks.
- `INTEGCOMP-C5`: exists/save/delete API lifecycle keeps status-based error mapping and post-success refetch.
- `INTEGCOMP-C6`: feature entrypoint and boundary/decomposition contracts from `TASK-153/154` stay intact after S3 integration stabilization.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-153/154` baseline) | После (`TASK-155`) |
|---|---|---|
| Integration stack visibility on key entrypoints | S1/S2 stabilized boundaries and decomposition inside integrations, but route-level component integration expectations were implicit | S3 makes create/settings integration contracts explicit and regression-covered |
| Regression control for tab/row decomposition | Extracted helpers existed, but no scenario-level narrative linked them to entrypoint behavior | S3 checklist links helper contracts to route integration behavior and save/delete lifecycle |
| Boundary confidence after refactor | Adapter boundaries were tested in isolation | S3 binds boundary/decomposition guarantees to full component-stack integration checkpoints |

## Доказательная база (автотесты)

- `tests/features/integrations/task-153-integrations-component-boundary.test.ts`
- `tests/features/integrations/task-154-integrations-component-internal-decomposition.test.ts`
- `tests/features/integrations/task-155-integrations-component-integration-contract.test.ts`
- `tests/docs/integrations/task-155-integrations-component-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for full confidence in accordion UX and dialog behavior across desktop/mobile breakpoints.
- Provider-specific backend payload variations can still produce edge-case validation/error details not covered by static contract tests.
- Concurrent save/delete/refetch actions under unstable network latency still need staging verification with real API timing.
