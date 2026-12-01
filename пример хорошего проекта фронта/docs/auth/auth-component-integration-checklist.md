# Волна C/Auth Component Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/auth/**` (component stack: `LoginForm`, `RegisterForm`, recovery forms + `model/modules/auth-form`) + `src/pages/utils/auth/**` page integration.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-150` + `TASK-151`.

## Интеграционные сценарии (Auth Component Stack)

### AUTHCOMP-I1 — Auth route tree keeps stable mapping to pages/utils auth entries
- Маршруты: `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/verify-code`, `/auth/reset-password`
- Шаги:
  1. Открыть router tree in `RouterProvider`.
  2. Проверить `auth` subtree keeps all five auth routes and index fallback.
  3. Проверить auth subtree remains guarded by `AuthRoute`.
- Ожидается:
  - `path: 'auth'` stays mapped to `element: <AuthRoute />`;
  - all key auth routes keep the same page bindings from `@/pages/utils`;
  - `index: true` fallback remains `LoginPage`.

### AUTHCOMP-I2 — Pages utils auth entries keep root public API + shared page composition
- Маршруты: `/auth/*` (pages entrypoints)
- Шаги:
  1. Открыть auth page entries in `src/pages/utils/auth/**`.
  2. Проверить each page imports forms directly from the root public API `@/features/auth`.
  3. Проверить each page composes through `createAuthPage`.
- Ожидается:
  - page entries consume forms only from `@/features/auth`;
  - page entries keep shared composition through `createAuthPage(...)`;
  - no deep `@/features/auth/**` imports appear in page entry files.

### AUTHCOMP-I3 — Feature auth forms keep centralized route navigation contract from S2
- Маршруты: `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/verify-code`, `/auth/reset-password`
- Шаги:
  1. Открыть `LoginForm`, `RegisterForm`, recovery forms.
  2. Проверить route transitions are delegated to `createAuthRouteHandler`/`navigateToAuthRoute`.
  3. Проверить route values are resolved via `AUTH_ROUTES`.
- Ожидается:
  - auth forms keep route handlers from `model/modules/auth-form`;
  - no local hardcoded auth route literals in form submit/navigation branches;
  - route contract remains centralized in `AUTH_ROUTES`.

### AUTHCOMP-I4 — Submit payload contracts remain delegated to auth-form helper modules
- Маршруты: `/auth/register`, `/auth/verify-code`, `/auth/reset-password`
- Шаги:
  1. Проверить register/verify/reset submit handlers.
  2. Проверить payload mapping uses helper functions from `auth-form-submit`.
  3. Проверить guarded behavior for missing email/token remains unchanged.
- Ожидается:
  - `RegisterForm` uses `buildRegisterSubmitPayload`;
  - `VerifyCodeForm` uses `buildVerifyRecoveryCodePayload` with `canSubmitCode`;
  - `ResetPasswordForm` uses `buildResetPasswordSubmitPayload` and keeps null-guard behavior.

### AUTHCOMP-I5 — Recovery chain keeps store handoff and deterministic navigation
- Маршруты: `/auth/forgot-password` -> `/auth/verify-code` -> `/auth/reset-password` -> `/auth/login`
- Шаги:
  1. Проверить forgot-password success stores email and navigates to verify-code.
  2. Проверить verify-code success stores token and navigates to reset-password.
  3. Проверить reset-password success clears recovery store and navigates to login.
- Ожидается:
  - recovery flow keeps `passwordRecoveryStore` handoff (`setEmail`, `setToken`, `clearData`);
  - verify page fallback without email returns to forgot-password;
  - reset-password success path keeps `clearData()` before login navigation.

### AUTHCOMP-I6 — No rollback of TASK-150/TASK-151 boundary and decomposition outcomes
- Маршруты: internal module contract (`src/features/auth/**` + `src/pages/utils/auth/**`)
- Шаги:
  1. Проверить page entries import auth forms через root public contract `@/features/auth`.
  2. Проверить feature/auth no longer keeps `auth-page-forms.adapter` or a replacement shim.
  3. Проверить extracted S2 helper modules stay consumed by auth forms.
- Ожидается:
  - boundary contract from `TASK-150` remains stable (pages import forms directly from the `@/features/auth` root public API);
  - decomposition contract from `TASK-151` remains stable (`auth-form-navigation`, `auth-form-submit`, `password-validator-state`);
  - integration remains stable without cross-feature regressions in auth component stack.

## Локальные контракты и инварианты (`src/features/auth/**` + `src/pages/utils/auth/**`)

- `AUTHCOMP-C1`: auth routes remain grouped under `AuthRoute` in `RouterProvider` and mapped to pages/utils auth entries.
- `AUTHCOMP-C2`: pages/utils auth entries keep root public API imports from `@/features/auth` plus shared composition (`createAuthPage`).
- `AUTHCOMP-C3`: auth forms keep route navigation via `createAuthRouteHandler`/`navigateToAuthRoute` and `AUTH_ROUTES`.
- `AUTHCOMP-C4`: submit payload mapping for register/verify/reset remains delegated to `auth-form-submit` helpers.
- `AUTHCOMP-C5`: password validator visibility stays centralized in `shouldShowPasswordValidator`.
- `AUTHCOMP-C6`: recovery chain keeps deterministic store handoff (`setEmail`, `setToken`, `clearData`) and route progression.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-150/151` baseline) | После (`TASK-152`) |
|---|---|---|
| Auth stack integration visibility | S1/S2 stabilized boundaries and helper decomposition, but module-wide integration expectations were implicit | S3 checklist makes route-level and form-to-page integration contracts explicit |
| Pages/auth to feature/auth wiring | Adapter contract existed and was tested in isolation | S3 binds adapter contract to router and page-entry integration scenarios |
| Recovery chain orchestration | Store handoff + helper usage existed in code and unit-level checks | S3 documents full chain invariants across forgot/verify/reset/login transitions |
| Regression control for S1/S2 | Boundary and decomposition tests were separate artifacts | S3 combines evidence into one integration baseline with explicit residual risks |

## Доказательная база (автотесты)

- `tests/features/auth/task-150-auth-component-boundary.test.ts`
- `tests/features/auth/task-151-auth-component-internal-decomposition.test.ts`
- `tests/pages/utils/auth/task-110-pages-utils-auth-integration-contract.test.ts`
- `tests/features/auth/task-152-auth-component-integration-contract.test.ts`
- `tests/docs/auth/task-152-auth-component-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for real backend-driven auth transitions and focus/keyboard behavior in forms.
- Concurrent-tab recovery actions can still create timing races around resend/verify state.
- Cookie/session refresh timing remains backend-coupled and must be revalidated in staging.
