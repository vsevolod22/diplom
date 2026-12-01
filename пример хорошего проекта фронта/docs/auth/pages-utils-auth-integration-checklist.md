# Волна B/Pages Utils Auth интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/pages/utils/auth/**` + auth route bindings in `src/app/providers/Router/RouterProvider.tsx` + auth lazy entrypoints in `src/pages/utils/index.ts`.
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-108` + `TASK-109`.

## Интеграционные сценарии (Ключевые Pages Utils Auth Flows)

### PAGES-AUTH-I1 - Auth router bindings for utility pages stay stable
- Маршруты: `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/verify-code`, `/auth/reset-password`
- Шаги:
  1. Открыть `RouterProvider` route tree.
  2. Проверить `auth` subtree keeps all utility auth routes.
  3. Проверить auth index fallback keeps `LoginPage`.
- Ожидается:
  - auth subtree remains under `path: 'auth'` + `element: <AuthRoute />`;
  - all five utility pages stay mapped to the same routes;
  - index auth route remains mapped to `LoginPage`.

### PAGES-AUTH-I2 - Auth utility page lazy entrypoints remain stable in pages/utils index
- Маршруты: `/auth/*` (entrypoint resolution through `@/pages/utils`)
- Шаги:
  1. Открыть `src/pages/utils/index.ts`.
  2. Проверить lazy exports for all auth utility pages.
  3. Проверить auth utility exports stay in the same public page-layer entrypoint.
- Ожидается:
  - `LoginPage`, `RegisterPage`, `ForgotPasswordPage`, `VerifyCodePage`, `ResetPasswordPage` are exported as lazy imports from `src/pages/utils/index.ts`;
  - router auth subtree consumes auth pages from `@/pages/utils`;
  - no additional page-level entrypoints are required for utility auth pages.

### PAGES-AUTH-I3 - Root public API contract from S1 remains the single cross-feature gateway
- Маршруты: `/auth/*` utility pages module-wide
- Шаги:
  1. Открыть all utility auth page entry files.
  2. Проверить they import forms directly from `@/features/auth`.
  3. Проверить deep imports from `@/features/auth/**` are absent in page entry files.
- Ожидается:
  - each utility page consumes form components through the root public API;
  - no local pages shim is required for auth forms after cleanup;
  - page files keep boundary isolation introduced in `TASK-108` by avoiding deep feature imports.

### PAGES-AUTH-I4 - Shared page composition contract from S2 remains centralized
- Маршруты: `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/verify-code`, `/auth/reset-password`
- Шаги:
  1. Открыть all utility auth page entry files.
  2. Проверить each page composes through `createAuthPage`.
  3. Проверить `createAuthPage` delegates shared layout to `AuthPageContainer`.
- Ожидается:
  - utility pages use shared `createAuthPage(...)` composition;
  - repeated layout container markup is centralized in `AuthPageContainer`;
  - `createAuthPage` keeps deterministic displayName and container wrapping behavior.

### PAGES-AUTH-I5 - Recovery chain and auth route grouping remain aligned with route contract
- Маршруты: `/auth/forgot-password`, `/auth/verify-code`, `/auth/reset-password`
- Шаги:
  1. Проверить recovery chain routes are present in one auth subtree.
  2. Проверить `AuthRoute` remains auth segment gate.
  3. Проверить protected dashboard subtree remains outside auth branch.
- Ожидается:
  - recovery pages keep stable route-level wiring inside the `auth` subtree;
  - auth route grouping does not conflict with protected routes;
  - auth utility integration remains limited to page-layer orchestration.

### PAGES-AUTH-I6 - Local pages/utils/auth invariants are documented as an S3 baseline artifact
- Маршруты: pages/utils/auth module-wide
- Шаги:
  1. Зафиксировать local invariants for `src/pages/utils/auth/**`.
  2. Задокументировать before/after delta for S1/S2 -> S3.
  3. Привязать automated evidence and residual risks.
- Ожидается:
  - checklist contains explicit invariants for router bindings, page entrypoints, adapter boundary and shared composition contracts;
  - scenario delta clarifies what became explicit in S3;
  - residual risks are listed for manual browser validation and backend-coupled flows.

## Локальные контракты и инварианты (`src/pages/utils/auth/**`)

- `PAGES-AUTH-C1`: utility auth routes remain centralized under the `auth` subtree in `src/app/providers/Router/RouterProvider.tsx`.
- `PAGES-AUTH-C2`: `src/pages/utils/index.ts` remains the single lazy-loading page-layer entrypoint for utility auth pages.
- `PAGES-AUTH-C3`: utility auth page entry files import feature forms only through the root public API `@/features/auth`.
- `PAGES-AUTH-C4`: `src/pages/utils/auth/**` keeps no local auth shim; auth forms enter pages only through the root public contract.
- `PAGES-AUTH-C5`: utility auth pages compose through `src/pages/utils/auth/model/modules/create-auth-page.ts`.
- `PAGES-AUTH-C6`: shared auth page wrapper layout remains centralized in `src/pages/utils/auth/ui/AuthPageContainer.ts` with no duplication in page entry files.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-108/109` baseline) | После (`TASK-110`) |
|---|---|---|
| Pages-utils-auth integration visibility | Boundary + decomposition changes existed, but S3 integration baseline was implicit | Integration scenarios for auth routes, entrypoints and shared page contracts are explicitly documented |
| Route-level auth wiring evidence | Route contracts were validated indirectly by previous task artifacts | S3 checklist locks auth utility route bindings and recovery-chain wiring in one module artifact |
| Boundary and composition continuity | Adapter and `createAuthPage` contracts were validated separately | S3 baseline unifies boundary + composition invariants as one pages-utils-auth integration contract |
| Evidence aggregation | Relevant checks were distributed between S1 and S2 tests | S3 combines dedicated integration contract test + checklist validation for regression control |

## Доказательная база (автотесты)

- `tests/pages/utils/auth/task-108-pages-utils-auth-boundary.test.ts`
- `tests/pages/utils/auth/task-109-pages-utils-auth-internal-decomposition.test.ts`
- `tests/pages/utils/auth/model/modules/create-auth-page.test.ts`
- `tests/pages/utils/auth/task-110-pages-utils-auth-integration-contract.test.ts`
- `tests/docs/auth/task-110-pages-utils-auth-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for full auth form behavior (validation, submit states, backend error mapping) with real API responses.
- Route wiring tests are source-level assertions and do not fully cover runtime navigation race conditions with async auth/session transitions.
- Future direct imports from `@/features/auth` must stay limited to the root public API; any slip into deep internals can reintroduce boundary drift and must stay guarded by regression tests.
