# Волна A/Integrations интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/integrations/**` + key dashboard pages integrating the feature (`/projects`, `/projects/:projectId`, project creation entry points from meetings/main pages).
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-087` + `TASK-088`.

## Интеграционные сценарии (Ключевые Integrations Flows)

### INTEG-I1 - Create project flow reaches integrations step without contract drift
- Маршруты: `/projects`, `/meetings`, `/meetings/create`, `/meetings/upload`, `/main`
- Шаги:
  1. Открыть Create Project dialog from a page entry point.
  2. Завершить `info` and `members` steps, then go to `integrations`.
  3. Проверить integrations step shows providers and uses stable project id fallback.
- Ожидается:
  - `CreateProjectDialog` keeps explicit step union `info/members/integrations`;
  - members-next transition is done through `setCurrentStep('integrations')`;
  - integrations step renders `ProjectIntegrationsTab` with `projectId={createdProjectId ?? 'new-project'}`.

### INTEG-I2 - Project settings integrations tab keeps routing and role-gated behavior
- Маршрут: `/projects/:projectId` (settings dialog)
- Шаги:
  1. Открыть project settings dialog.
  2. Switch to Integrations tab from settings navigation.
  3. Проверить role-based read-only behavior is passed to integrations feature.
- Ожидается:
  - settings navigation contains `integrations` tab id and handler;
  - active integrations tab renders `ProjectIntegrationsTab`;
  - `currentUserRole` is passed from settings role resolution (`admin` override for elevated access).

### INTEG-I3 - Providers list and accordion orchestration remains stable after S2 decomposition
- Маршруты: create-project integrations step, project settings integrations tab
- Шаги:
  1. Открыть integrations UI with multiple providers.
  2. Проверить default expansion logic for disconnected providers.
  3. Try closing incomplete integration cards.
- Ожидается:
  - provider definitions are resolved through `getProjectIntegrations(projectId, t)`;
  - expansion sync uses `resolveExpandedIntegrationIds`;
  - closing incomplete cards is blocked through `keepIncompleteIntegrationsExpanded`.

### INTEG-I4 - Save/disconnect lifecycle keeps API + refetch contract
- Маршруты: any integrations tab context
- Шаги:
  1. Fill provider credentials and save.
  2. Disconnect provider credentials.
  3. Проверить existence state and UI connectivity marker are refreshed.
- Ожидается:
  - exists check uses `/api/v1/cred/{provider}/exists/`;
  - save/delete use `/api/v1/cred/{provider}/` and keep status-based error mapping;
  - successful save/delete triggers `existsQuery.refetch()` in integration credentials hook.

### INTEG-I5 - Integration row form behavior keeps edit/save/disconnect invariants
- Маршруты: any integrations tab context
- Шаги:
  1. Открыть provider card and switch between setup/edit states.
  2. Validate required field handling and submit/disconnect buttons.
  3. Проверить connected providers hide setup inputs and keep disconnect action.
- Ожидается:
  - form config is created via `createIntegrationFormConfig`;
  - submit path calls `providerState.saveCreds(values)` and resets to clean state;
  - disconnect path calls `providerState.deleteCreds()` and returns row to editable setup mode.

### INTEG-I6 - Boundary contracts from S1 are preserved in feature integration paths
- Маршруты: create/settings integrations entry points
- Шаги:
  1. Проверить integrations tab uses local auth/project adapters.
  2. Проверить no deep imports from unrelated feature internals reappear.
  3. Проверить public feature entrypoint remains stable.
- Ожидается:
  - integrations tab gets auth role from local `auth-boundary`;
  - integrations tab uses `IntegrationsProjectInfoHeader` from local `project-boundary`;
  - public entrypoint `src/features/integrations/index.ts` exports `ProjectIntegrationsTab`.

## Локальные контракты и инварианты (`src/features/integrations/**`)

- `INTEG-C1`: integrations keeps boundary contract from `TASK-087` (no deep imports from unrelated feature internals).
- `INTEG-C2`: auth/project dependencies are routed through local adapters (`auth-boundary`, `project-boundary`).
- `INTEG-C3`: accordion completion and expansion logic is centralized in `model/modules/project-integrations-tab-state`.
- `INTEG-C4`: provider existence/save/delete lifecycle keeps stable endpoints and status-based error mapping.
- `INTEG-C5`: integration row form orchestration stays local to feature UI/model without page-level side effects.
- `INTEG-C6`: create-project and project-settings entry points keep stable wiring to `ProjectIntegrationsTab`.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-087/088` baseline) | После (`TASK-089`) |
|---|---|---|
| Integration visibility on key pages | Boundary/decomposition improvements existed in feature code, but route-level scenarios were implicit | Key create/settings integration scenarios are explicitly documented and regression-covered |
| Accordion/complete behavior | Expansion and completion helpers were extracted in S2, but no scenario-level checklist existed | Expansion/close-blocking contracts are now fixed as integration invariants |
| Save/delete integration lifecycle | API and refetch behavior existed in hooks/tests without S3 scenario narrative | End-to-end save/disconnect/refetch expectations are documented for key pages |
| Cross-feature boundary confidence | S1 removed deep imports, but integration checkpoints were not summarized at page contracts level | S3 checklist and page-level contracts lock boundary expectations after S1+S2 |

## Доказательная база (автотесты)

- `tests/features/integrations/task-087-integrations-boundary.test.ts`
- `tests/features/integrations/task-088-integrations-internal-decomposition.test.ts`
- `tests/features/integrations/model/modules/project-integrations-tab-state.test.ts`
- `tests/features/integrations/model/api/use-integration-creds.test.ts`
- `tests/pages/dashboard/projects/task-089-integrations-integration-contract.test.ts`
- `tests/docs/integrations/task-089-integrations-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for full confidence in multi-step dialog behavior across mobile/desktop variants.
- Provider-specific backend validation differences can still produce edge-case error payloads outside current unit-level coverage.
- Real network instability during save/delete + refetch overlap needs staging verification with real API latency.
