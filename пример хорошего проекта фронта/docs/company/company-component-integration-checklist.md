# Волна C/Company Component Stack интеграционный чек-лист

- Дата: 2026-03-29
- Область: `src/features/company/**` (component stack: `CompanyPageFeature`, `CompanyOverviewSection`, `CompanyMemberAddDialog`, `CompanyMemberEditDialog`, `CompanyMemberDeleteDialog`, `CompanyMemberFormShell`) + thin route integration in `src/pages/dashboard/company/**`.
- Ограничения: без изменений UX/DOM/layout; актуальный документ фиксирует post-refactor feature-local composition без page-level prop shuttle.

## Интеграционные сценарии (Company Component Stack)

### COMPCOMP-I1 — Route layer stays thin, component-stack composition lives inside feature
- Маршрут: `/company`
- Шаги:
  1. Открыть company page.
  2. Проверить shell and dialogs composition.
  3. Инициировать delete-confirm dialog open/close actions.
- Ожидается:
  - `CompanyPage` рендерит только `CompanyPageFeature`;
  - `CompanyPageFeature` локально композирует `CompanyOverviewSection`, `CompanyMemberEditDialog`, `CompanyMemberAddDialog`, `CompanyMemberDeleteDialog`;
  - delete confirm orchestration остается feature-local в `useCompanyPageFlowStore`.

### COMPCOMP-I2 — Feature entry keeps query gating and direct ready/loading/error rendering
- Маршрут: `/company`
- Шаги:
  1. Load page with and without `companyId` in user context.
  2. Проверить loading/error/ready/no-company branches.
  3. Проверить dialogs остаются feature-local и не зависят от ready prop bag.
- Ожидается:
  - `useCompanyDetails(companyId)` остается gated by `Boolean(companyId)` / feature `enabled`;
  - state branches собираются напрямую внутри `CompanyPageFeature`;
  - dialogs могут быть смонтированы постоянно, а их open-state остается в `useCompanyPageFlowStore`.

### COMPCOMP-I3 — Member add dialog keeps store-driven smart composition
- Маршрут: `/company` (add member dialog)
- Шаги:
  1. Открыть add-member dialog and fill form fields.
  2. Инициировать submit path (schema validate -> lookup -> field/root error or submit).
  3. Проверить close behavior after successful submit.
- Ожидается:
  - `CompanyPageFeature` передает в add dialog только `companyId` и `currentUserEmail`;
  - open-state читается из `useCompanyPageFlowStore`, а close/reset path инкапсулирован в локальном `handleOpenChange`;
  - form contract остается в `useCompanyMemberForm` + `CompanyMemberFormFields` + `CompanyMemberFormShell`;
  - submit-time lookup делегирован `fetchListUsers(queryClient, ...)` inside `useCompanyMemberAddSubmit`, а lookup interpretation вынесен в `resolveUserLookup(...)`;
  - success path keeps `await addMember(...)` and closes through the same `handleOpenChange(false)` branch that resets RHF state.

### COMPCOMP-I4 — Member edit dialog keeps values-driven sync and submit behavior
- Маршрут: `/company` (edit member dialog)
- Шаги:
  1. Открыть edit-member dialog for selected member.
  2. Проверить default values are restored on open and role can be changed.
  3. Отправить and verify pending/submit contract remains stable.
- Ожидается:
  - `CompanyPageFeature` вычисляет `selectedMember` и передает его в edit dialog вместе с `companyId`;
  - dialog держит form contract через shared `useCompanyMemberForm({ values })`, а не через отдельный edit-form hook;
  - default synchronization идет от `selectedMember` к `values`, без imperative `reset(..., { keepDirtyValues: true })`;
  - submit path остается централизованным в `useCompanyMemberService().updateMember(...)`, без внешнего `onSubmit` prop.

### COMPCOMP-I5 — Feature stack keeps CRUD and self-protection orchestration contracts
- Маршрут: `/company`
- Шаги:
  1. Инициировать add/update/delete member actions.
  2. Try self-delete and self-add scenarios.
  3. Проверить confirm/cancel branch for delete action.
- Ожидается:
  - add/update/delete flows remain delegated to `useCompanyMemberService`;
  - self-delete guard живет в `CompanyOverviewSection`, self-add guard — в `useCompanyMemberAddSubmit`;
  - delete confirm state remains driven by `pendingDeleteMember` в feature-local store.

### COMPCOMP-I6 — No rollback of `TASK-147/148` boundary and decomposition outcomes
- Маршрут: internal feature contract (`src/features/company/**` + `src/pages/dashboard/company/**`)
- Шаги:
  1. Проверить auth access in component stack remains explicit through public auth hooks only.
  2. Проверить flow store and member access helpers remain owner-local inside feature.
  3. Проверить no new page-level orchestration hook or shell prop-bag is reintroduced.
- Ожидается:
  - boundary contract from `TASK-147` remains stable as direct imports from `@/features/auth` public API only;
  - feature decomposition contract remains stable around `company-page-members` and `useCompanyPageFlowStore`;
  - route integration remains stable through `CompanyPageFeature` + `useCompanyPageFlowStore` contract.

## Локальные контракты и инварианты (`src/features/company/**` + `src/pages/dashboard/company/**`)

- `COMPCOMP-C1`: route layer composes company stack only through `CompanyPageFeature`.
- `COMPCOMP-C2`: `CompanyPageFeature` keeps company query gating and direct rendering of `loading / no-company / error / ready` states.
- `COMPCOMP-C3`: add-member dialog keeps public-auth lookup + shared RHF/Zod validation flow through submit-time `fetchListUsers`, local `handleOpenChange`, and `useCompanyMemberAddSubmit`.
- `COMPCOMP-C4`: edit-member dialog keeps form control contract through shared `useCompanyMemberForm({ values })` and selected-member props from `CompanyPageFeature`.
- `COMPCOMP-C5`: member CRUD and cache invalidation orchestration remains centralized in `useCompanyMemberService`.
- `COMPCOMP-C6`: owner-based split remains intact: feature-local flow store + member access helper modules, without page-level model resurrection.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-147/148` baseline) | После (`TASK-149`) |
|---|---|---|
| Route-level visibility of company component stack | S1/S2 stabilized boundaries/helpers inside company modules, but route-level expectations were implicit | `/company` component-stack integration contracts are explicit and regression-covered |
| Dialog orchestration across add/edit/delete flows | Add/edit/delete logic existed in code and targeted tests, but not fixed as S3 integration scenarios | End-to-end page-model to dialog orchestration contracts are documented and protected |
| Protection from S1/S2 rollback | `TASK-147/148` validated boundary/decomposition mostly in isolation | S3 checklist binds S1/S2 invariants to route integration behavior and residual-risk tracking |

## Доказательная база (автотесты)

- `tests/features/company/task-147-company-component-boundary.test.ts`
- `tests/features/company/task-148-company-component-internal-decomposition.test.ts`
- `tests/features/company/task-149-company-component-integration-contract.test.ts`
- `tests/docs/company/task-149-company-component-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for modal focus/scroll behavior across desktop/mobile breakpoints.
- Concurrent member mutations from multiple tabs can still produce timing races under unstable network conditions.
- Role/permission edge cases with mixed backend payloads still require staging verification with real fixtures.
