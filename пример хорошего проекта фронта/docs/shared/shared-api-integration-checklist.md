# Волна B/Shared API Boundaries (Manual) интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/shared/api/** (manual only)` + key integration points on `/auth/login`, `/settings`, `/company`, `/projects/:id`, `/meetings/:id` and websocket-driven flows (`ai-chat`, `notifications`, `meeting chat`, `meeting recorder`).
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-120` + `TASK-121`.

## Интеграционные сценарии (Ключевые Shared API Flows)

### SAP-I1 - App bootstrap keeps shared API auth contract as a single session invalidation entrypoint
- Маршруты: `/auth/login` + all protected dashboard routes
- Шаги:
  1. Открыть `src/main.tsx` and verify `configureApiAuth` is configured once.
  2. Проверить `getAccessToken` is resolved via auth store and `onUnauthorized` routes to `appSessionManager.invalidateSession`.
  3. Открыть router/session contract files and verify 401 handling keeps one invalidation reason.
- Ожидается:
  - API bootstrap wires auth token access through shared API port;
  - unauthorized responses trigger centralized session invalidation (`api_401`), not feature-local redirect logic;
  - router loader/session helpers remain aligned with the same invalidation contract.

### SAP-I2 - Kubb request-clients keep auth/public split through shared middleware ports
- Маршруты: `/auth/login`, `/company`, `/projects/:id`, `/meetings/:id`
- Шаги:
  1. Открыть `src/shared/api/request-client.ts`.
  2. Проверить auth branch obtains token only through `getAuthMiddlewareAccessToken` and reports 401 via `notifyAuthMiddlewareUnauthorized`.
  3. Проверить callers relying on direct authenticated download headers (`use-download-meeting-share`) use the same token source.
- Ожидается:
  - generated client runtime stays coupled to shared auth middleware contract;
  - 401 handling path is consistent for auth request-client and app session manager;
  - token source remains centralized without feature-local auth wiring duplication.

### SAP-I3 - Error parsing stays centralized through `parseApiErrorDetail` across feature APIs
- Маршруты: `/auth/login`, `/company`, `/projects/:id`, `/meetings/:id`
- Шаги:
  1. Открыть `src/shared/api/parse-api-error-detail.ts` and verify facade delegates to `model/modules` helpers from S2.
  2. Открыть representative feature API hooks (auth/company/projects/meetings) and verify they use shared parser.
  3. Проверить query retry policy also consumes the same parser contract.
- Ожидается:
  - feature-level API error mapping does not fork parser logic;
  - `parseApiErrorDetail` remains the single runtime normalization contract;
  - 401-specific retry behavior is stable via shared query client.

### SAP-I4 - Shared query client and session manager keep one cache invalidation path
- Маршруты: `/settings`, `/company`, `/notifications`, `/meetings/:id`
- Шаги:
  1. Открыть `src/shared/api/query-client.ts` and confirm 401 retry is disabled.
  2. Открыть `src/app/session/app-session-manager.ts` and verify query cache clearing is centralized there.
  3. Открыть loader/feature flows that use `queryClient` and confirm they depend on shared instance.
- Ожидается:
  - no duplicated per-feature query client instances appear;
  - cache invalidation after session invalidation stays in app/session layer;
  - feature/query flows consume shared query client without contract drift.

### SAP-I5 - WebSocket URL + sanitization contract stays shared across all socket services
- Маршруты: `/meetings/:id`, `/ai-chat`, notifications panel
- Шаги:
  1. Открыть shared ws helpers (`build-ws-url`, `sanitize-ws-log`).
  2. Проверить notifications, ai-chat, and meeting chat services compose URL/logging through those helpers.
  3. Проверить meeting recorder ws URL helper also uses the same shared URL builder.
- Ожидается:
  - all sockets derive URLs through `buildWsUrl` (no hardcoded ws URL builders);
  - debug/error logging paths sanitize token-like data with shared helper;
  - ws contract remains unified across domains after S1/S2 boundaries.

### SAP-I6 - Manual shared API boundaries remain explicit after S1+S2
- Маршруты: module-wide
- Шаги:
  1. Проверить `src/shared/api/instance.ts` still uses local `ports/adapters` from S1.
  2. Проверить `api-client-config` and `api-paths` boundary files remain the only bridge to shared config/schema-compat.
  3. Проверить S3 artifacts include integration contract test + checklist doc linked in evidence.
- Ожидается:
  - manual shared API runtime boundaries remain explicit and local;
  - S2 decomposition of parse helpers is preserved while consumed by app/features;
  - integration documentation captures before/after delta and residual risks in one artifact.

## Локальные контракты и инварианты (`src/shared/api/** (manual only)`)

- `SAP-C1`: app bootstrap configures `configureApiAuth` once and routes unauthorized handling through centralized session invalidation.
- `SAP-C2`: generated Kubb runtime (`request-client.ts`) resolves auth token and 401 callbacks exclusively through shared auth middleware ports.
- `SAP-C3`: API error normalization remains centralized in `parseApiErrorDetail` facade with S2 helper modules, consumed by app/features/query-client.
- `SAP-C4`: shared query-client retry policy and cache clear behavior remain aligned with session manager contract (401 -> no retry, invalidate session path).
- `SAP-C5`: websocket stacks (`notifications`, `ai-chat`, `meeting chat`, `meeting recorder`) rely on shared `buildWsUrl` and ws log sanitization helpers.
- `SAP-C6`: manual shared API boundaries from S1 (`instance` ports/adapters) remain explicit and do not regress into cross-layer direct coupling.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-120/121` baseline) | После (`TASK-122`) |
|---|---|---|
| Integration visibility | S1 and S2 validated boundaries/decomposition in isolation | Unified S3 checklist documents cross-module shared API integration on key routes and socket flows |
| Auth/session alignment | `configureApiAuth` + session invalidation chain existed without one S3 registry | Explicit scenario captures bootstrap, loader, and middleware unauthorized path in one contract |
| Error parsing consistency | `parseApiErrorDetail` decomposition was covered mostly at module level | S3 confirms parser consumption across auth/company/projects/meetings and query retry policy |
| WS runtime confidence | WS URL/sanitization helpers existed and were tested as utilities | S3 connects shared ws helpers with all current socket services and recorder URL builder |

## Доказательная база (автотесты)

- `tests/shared/task-120-shared-api-boundary.test.ts`
- `tests/shared/task-121-shared-api-internal-decomposition.test.ts`
- `tests/shared/task-122-shared-api-integration-contract.test.ts`
- `tests/docs/shared/task-122-shared-api-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for auth/session races around refresh-cookie expiration and concurrent tab behavior.
- WebSocket reconnect behavior can differ by browser/network policies (offline/online transitions, background tabs) and needs periodic staging smoke checks.
- Generated schema/runtime updates in `kubb/**` can still affect manual shared API boundaries indirectly; boundary tests should remain in CI gate.
