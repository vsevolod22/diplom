# Волна A/Company интеграционный чек-лист

- Дата: 2026-03-29
- Область: `src/features/company/**` + thin route integration `src/pages/dashboard/company/CompanyPage.tsx`.
- Ограничения: без изменений UX/DOM/layout; актуальный документ отражает post-refactor contracts после screen-level переноса orchestration внутрь `features/company`.

## Интеграционные сценарии (Ключевые Company Pages)

### COMP-I1 — Company route keeps thin wrapper and delegates screen composition to feature
- Маршрут: `/company`
- Шаги:
  1. Открыть company page with and without assigned `company_id` in current user profile.
  2. Дождаться загрузки текущего пользователя и данных компании.
  3. Проверить `loading / no-company / error / ready` branches и tab rendering.
- Ожидается:
  - `src/pages/dashboard/company/CompanyPage.tsx` остается thin route wrapper над `CompanyPageFeature`;
  - `CompanyPageFeature` сам владеет `useCurrentUser()` + `useCompanyDetails(companyId)` и напрямую рендерит `CompanyOverviewSkeleton`, `CompanyOverviewError` или `CompanyOverviewSection`;
  - coarse-grained `activeTab` / dialog / delete-confirm flow остается в `useCompanyPageFlowStore`.

### COMP-I2 — Add member dialog keeps RHF boundary and submit-time auth lookup
- Маршрут: `/company`
- Шаги:
  1. Открыть add-member dialog from overview.
  2. Заполнить форму участника и инициировать submit (`schema validate -> lookup -> mutation`).
  3. Проверить dialog closes on success and list can be refreshed.
- Ожидается:
  - `CompanyPageFeature` передает в `CompanyMemberAddDialog` только `companyId` и `currentUserEmail`, без page-level submit callback chain;
  - dialog сам читает `open` из `useCompanyPageFlowStore`, а close/reset orchestration держит локально через `handleOpenChange`;
  - RHF/Zod boundary остается в `useCompanyMemberForm()` + `CompanyMemberFormFields`, но работает с transport-aligned полями `full_name / email / spec / role`;
  - lookup выполняется в `useCompanyMemberAddSubmit()` через `fetchListUsers(queryClient, ...)`, а exact-match интерпретация остается в feature utility `resolveUserLookup(...)`;
  - успешный submit идет через `useCompanyMemberService().addMember(...)` и закрывает dialog тем же `handleOpenChange(false)`, который одновременно очищает форму.

### COMP-I3 — Edit member dialog and update flow
- Маршрут: `/company`
- Шаги:
  1. Открыть edit-member dialog from user card action.
  2. Change member values and submit.
  3. Проверить dialog closes and data contract remains stable.
- Ожидается:
  - `CompanyPageFeature` находит `selectedMember` внутри `company?.members` и передает его в `CompanyMemberEditDialog` вместе с `companyId`;
  - edit dialog использует shared `useCompanyMemberForm({ values })` для externally-driven reseed вместо отдельного `useEffect/reset` hook;
  - update flow идет через `useCompanyMemberService().updateMember({ companyId, memberId, role, spec })`;
  - identity-поля остаются readonly через `CompanyMemberFormFields readOnlyIdentity`.

### COMP-I4 — Delete member confirmation flow
- Маршрут: `/company`
- Шаги:
  1. Инициировать member delete action.
  2. Confirm deletion in page-level confirm dialog.
  3. Проверить pending state and completion behavior.
- Ожидается:
  - confirm dialog управляется `pendingDeleteMember` внутри `useCompanyPageFlowStore`;
  - delete flow использует `useCompanyMemberService().deleteMember(...)`;
  - cancel/success path очищает `pendingDeleteMember`, а invalidation остается централизованной в company API utilities.

### COMP-I5 — Self-protection guards in member actions
- Маршрут: `/company`
- Шаги:
  1. Try delete action on current user row.
  2. Try add-member flow using current user email.
  3. Проверить operation is blocked with warning feedback.
- Ожидается:
  - self-delete блокируется в `CompanyOverviewSection` до открытия confirm dialog (`member_delete.self_forbidden`);
  - self-add блокируется внутри `useCompanyMemberAddSubmit()` через RHF field error на `email` (`member_add.self_forbidden`);
  - доступ к add/edit/delete action buttons остается завязан на `resolveCompanyMembersAccess(...).canManageMembers`.

### COMP-I6 — Error and retry path stay feature-local
- Маршрут: `/company`
- Шаги:
  1. Открыть page when company query fails (or company is missing).
  2. Проверить error message and retry contract.
  3. Retry loading from feature callback.
- Ожидается:
  - no-company path рендерится как `CompanyOverviewError` с `errors.no_company_assigned`;
  - error path рендерится как `CompanyOverviewError` с `errorMessage ?? errors.company_load_failed`;
  - retry path is delegated to query `refetch`;
  - route layer не получает назад shell-state contract и не вводит альтернативных redirect branches.

## Локальные контракты и инварианты (`src/features/company/**`)

- `COMP-C1`: `/company` route keeps thin wrapper semantics; screen assembly now belongs to `CompanyPageFeature`.
- `COMP-C2`: `CompanyPageFeature` gates company query by `companyId` and owns `loading / no-company / error / ready` branches directly.
- `COMP-C3`: add/edit dialogs use shared `useCompanyMemberForm` + `CompanyMemberFormFields`; add dialog resets on close through local `handleOpenChange`, edit dialog reseeds through `values`.
- `COMP-C4`: `useCompanyPageFlowStore` хранит только coarse-grained UI flow (`activeTab`, dialog open state, `editingMemberId`, `pendingDeleteMember`) и не дублирует server/form state.
- `COMP-C5`: add/update/delete member flows централизованы в `useCompanyMemberService`; add dialog lookup normalization and company query invalidation остаются feature-local.
- `COMP-C6`: self-delete guard живет в overview section, self-add guard живет в `useCompanyMemberAddSubmit`; оба срабатывают до mutation call.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-075/076` baseline) | После (`TASK-077`) |
|---|---|---|
| Integration visibility | Boundary/decomposition changes existed, but page-level integration expectations were implicit | Key `/company` scenarios are explicitly documented with stable expected behavior |
| Add-member wiring | Lookup/validation extraction was done in S2, but not tracked as end-to-end scenario | S3 checklist fixes lookup->submit->close contract as integration invariant |
| CRUD mutation orchestration | Service-level centralization existed, but page orchestration risks were not summarized | Add/edit/delete flows and confirm states are documented and regression-covered |
| Error/retry handling | Shell state contract existed in code only | Error/retry and no-company behavior are explicitly part of integration checklist |

## Доказательная база (автотесты)

- `tests/features/company/task-075-company-boundary.test.ts`
- `tests/features/company/task-076-company-internal-decomposition.test.ts`
- `tests/features/company/model/modules/member-add-dialog/member-add-dialog-form-stack.test.ts`
- `tests/features/company/model/api/use-company-details.test.ts`
- `tests/features/company/model/api/use-list-company-users.test.ts`
- `tests/features/company/model/services/company-member.service.test.ts`
- `tests/pages/dashboard/company/task-077-company-integration-contract.test.ts`

## Остаточные риски

- Manual browser E2E is still required to validate modal focus/scroll and confirmation UX under real backend latency.
- Concurrent mutations (parallel add/update/delete from multiple tabs) are not fully covered by current unit-level integration checks.
- Role/permission regressions for mixed backend role payloads require staging verification with real user fixtures.
