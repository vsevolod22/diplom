# Волна A/Auth интеграционный чек-лист

- Дата: 2026-03-01
- Область: `src/features/auth/**` + related router/session integration points.
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-069` + `TASK-070`.

## Интеграционные сценарии (Ключевые Auth Pages)

### AUTH-I1 — Login route and submit flow
- Маршрут: `/auth/login`
- Шаги:
  1. Открыть login page via router.
  2. Отправить with invalid credentials.
  3. Отправить with valid credentials.
- Ожидается:
  - route is reachable via auth segment;
  - errors are mapped through shared translator;
  - success path keeps stable navigation behavior.

### AUTH-I2 — Register route and auth navigation links
- Маршрут: `/auth/register`
- Шаги:
  1. Открыть register page.
  2. Инициировать validation and submit flow.
  3. Использовать links back to login.
- Ожидается:
  - route is reachable and form works;
  - navigation uses centralized auth route contract.

### AUTH-I3 — Recovery chain (forgot -> verify -> reset)
- Маршруты: `/auth/forgot-password`, `/auth/verify-code`, `/auth/reset-password`
- Шаги:
  1. Начать recovery on forgot-password page.
  2. Проверить code step and OTP interaction.
  3. Завершить reset-password step.
- Ожидается:
  - all three routes are reachable;
  - verify-code flow uses extracted OTP module;
  - route transitions stay consistent.

### AUTH-I4 — Protected route without token
- Маршрут: protected app route (`/` subtree behind `ProtectedRoute`)
- Шаги:
  1. Очистить access token.
  2. Открыть protected route.
- Ожидается:
  - redirect to `/auth/login` is applied by router guard contract.

### AUTH-I5 — Auth route with valid token
- Маршрут: `/auth/*` subtree behind `AuthRoute`
- Шаги:
  1. Установить access token.
  2. Открыть `/auth/login` or `/auth/register`.
- Ожидается:
  - redirect away from auth pages is applied by router guard contract.

### AUTH-I6 — Forced session invalidation path (401)
- Поток: app session invalidation after unauthorized state.
- Шаги:
  1. Инициировать invalidation via shared auth/session contract.
  2. Проверить token cleanup and query cache cleanup.
  3. Проверить navigation to login through app session manager.
- Ожидается:
  - single invalidate pipeline is used;
  - no competing local redirect branches in auth module.

## Локальные контракты и инварианты (`src/features/auth/**`)

- `AUTH-C1`: no direct imports from unrelated `@/features/*` modules inside `src/features/auth/**`.
- `AUTH-C2`: auth forms use centralized `AUTH_ROUTES` instead of local route literals.
- `AUTH-C3`: auth forms use shared form-error helpers (`translateFormErrorMessage`, `getFormRootErrorMessage`) for RHF error text mapping.
- `AUTH-C4`: verify-code form uses extracted `VerificationCodeInput` component.
- `AUTH-C5`: router auth/protected guards use shared `route-guard-contract` selectors/predicates.
- `AUTH-C6`: session invalidation is delegated to app session manager contract.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-069/070` baseline) | После (`TASK-071`) |
|---|---|---|
| Boundary imports in auth | Recovery forms had direct dependency on `@/features/dashboard` back button | Auth module keeps local adapter (`AuthBackButton`), no cross-feature imports |
| Auth route literals usage | Route literals were duplicated in forms | Forms use centralized `AUTH_ROUTES` contract |
| Auth error mapping | Error translation logic duplicated per form | Shared RHF form-error helpers from `@/shared/utils` are reused |
| Verify code UI block | OTP slot markup lived inline in form | OTP UI extracted to `VerificationCodeInput` |
| Session invalidation behavior | Risk of competing local redirects across layers | Single invalidation chain through app session manager contract |

## Доказательная база (автотесты)

- `tests/features/auth/modules/reset-password/task-069-auth-boundary.test.ts`
- `tests/features/auth/modules/task-070-auth-internal-decomposition.test.ts`
- `tests/app/providers/Router/task-015-auth-session-contract.test.ts`
- `tests/app/session/task-012-session-boundary.test.ts`
- `tests/features/auth/model/api/login/use-login.test.ts`
- `tests/features/auth/model/api/register/use-register.test.ts`
- `tests/features/auth/model/api/password-recovery/use-password-recovery.test.ts`
- `tests/features/auth/model/api/password-recovery/use-verify-code.test.ts`
- `tests/features/auth/model/api/password-recovery/use-reset-password.test.ts`

## Остаточные риски

- Manual E2E in real browser (network/backend integrated) is still required for final release confidence on auth redirects.
- Concurrent-tab auth state race conditions are not fully covered by the current unit/integration test scope.
- Cookie refresh edge cases depend on backend response timing and should be revalidated in staging.
