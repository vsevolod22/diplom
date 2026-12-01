# Волна C/Shared API-WS Config Stack интеграционный чек-лист

- Дата: 2026-03-03
- Область: `src/shared/api/ws/**` + manual API runtime boundaries (`src/shared/api/instance.ts`, `src/shared/api/request-client.ts`) and key websocket consumers on `/ai-chat`, `/meetings/:id`, and dashboard notifications.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-177` + `TASK-178`.

## Интеграционные сценарии (Shared API-WS Config Stack)

### WSCFG-I1 - Shared WS runtime keeps one adapter/facade chain for base URL, URL build, and log sanitization
- Маршруты: shared runtime (`src/shared/api/ws/**`)
- Шаги:
  1. Открыть `resolve-ws-base-url.ts` and verify runtime config is read via `ws-runtime-config.shared-config-adapter`.
  2. Открыть `build-ws-url.ts` and verify URL normalization + query/token composition are delegated to `model/modules`.
  3. Открыть `sanitize-ws-log.ts` and verify log/url/event sanitization is exported from dedicated S2 modules.
- Ожидается:
  - WS runtime keeps one S1 adapter entrypoint for environment config;
  - S2 decomposition modules remain the only source for URL normalization/search params/sanitization logic;
  - facades stay thin and do not inline previous helper internals.

### WSCFG-I2 - Notifications socket keeps shared WS contracts for URL composition and safe diagnostics
- Маршруты: dashboard shell notifications surface
- Шаги:
  1. Открыть `notifications-websocket.service.ts` and verify URL is built via `resolveWsBaseUrl` + `buildWsUrl`.
  2. Проверить debug/error branches use `sanitizeWsLogPayload`/`extractWsEventContext`.
  3. Проверить reconnect/degraded flow remains in the same service pipeline without local WS URL builders.
- Ожидается:
  - notifications socket uses shared WS base-url and URL-builder contracts;
  - token-like values in diagnostics stay sanitized through shared helpers;
  - no feature-local hardcoded WS endpoint logic appears.

### WSCFG-I3 - AI chat and meetings chat consumers keep unified WS URL/token/log contracts
- Маршруты: `/ai-chat`, `/meetings/:id`
- Шаги:
  1. Открыть `ai-chat-websocket.service.ts` and verify thread URL is built through `buildWsUrl` + `resolveWsBaseUrl`.
  2. Проверить AI chat fallback remains origin-based (`window.location.host`) and does not hardcode domains.
  3. Открыть meeting chat socket service and verify chat URL and diagnostics use the same shared WS helpers.
- Ожидается:
  - AI chat and meetings chat keep unified URL composition/token query handling;
  - reconnect/error branches reuse shared sanitize/extract contracts;
  - route-level WS consumers stay aligned with shared runtime boundary.

### WSCFG-I4 - Meetings recorder pipeline keeps shared WS URL contract end-to-end
- Маршруты: `/meetings` recording flow
- Шаги:
  1. Открыть `meeting-recorder-ws-url.ts` and verify recorder URL is built via `resolveWsBaseUrl` + `buildWsUrl`.
  2. Открыть `useWebSocketRecorder.ts` and verify recorder startup uses `buildMeetingRecorderWsUrl`.
  3. Проверить recorder error/diagnostic branches use shared WS sanitization helpers.
- Ожидается:
  - recorder URL/token composition is centralized in shared WS helpers;
  - recorder runtime does not duplicate WS URL composition;
  - recorder diagnostics remain sanitized with shared contracts.

### WSCFG-I5 - Manual API runtime boundaries keep adapter-driven base URL and auth middleware split
- Маршруты: `/auth/login`, `/company`, `/projects/:id`, `/meetings/:id`
- Шаги:
  1. Открыть `src/shared/api/instance.ts` and verify base URL comes from `getApiClientConfig` adapter.
  2. Открыть `src/shared/api/request-client.ts` and verify `kubbPublicRequestClient`/`kubbAuthRequestClient` share one adapter-based base URL source.
  3. Проверить auth request mode resolves token and unauthorized callback through `auth-middleware` ports.
- Ожидается:
  - manual API runtime boundaries keep `shared/config` access isolated to local adapters;
  - request clients keep auth/public split through middleware ports;
  - unauthorized pipeline remains centralized and integration-safe.

### WSCFG-I6 - S3 artifact consolidates integration delta and regression evidence after S1+S2
- Маршруты: module-wide
- Шаги:
  1. Зафиксировать local invariants for shared WS runtime + manual API runtime boundaries.
  2. Задокументировать before/after integration delta from `TASK-177` and `TASK-178`.
  3. Привязать automated evidence and residual risks for follow-up validation.
- Ожидается:
  - one S3 checklist consolidates scenario coverage and invariants;
  - regression entrypoint is explicit through dedicated `TASK-179` integration tests;
  - residual risks remain visible for manual E2E/staging validation planning.

## Локальные контракты и инварианты (`src/shared/api/ws/** + manual api runtime boundaries`)

- `WSCFG-C1`: `resolveWsBaseUrl` uses only `ws-runtime-config` adapter + `resolveWsBaseUrlCandidate` module.
- `WSCFG-C2`: `buildWsUrl` keeps URL normalization/search-params logic delegated to `model/modules`.
- `WSCFG-C3`: `sanitize-ws-log` remains a facade over core/payload/event sanitization modules.
- `WSCFG-C4`: websocket consumers (`notifications`, `ai-chat`, `meeting chat`, `meeting recorder`) compose URLs via shared WS helpers.
- `WSCFG-C5`: manual API runtime boundaries (`instance`, `request-client`) resolve base URL only through `api-client-config` adapter.
- `WSCFG-C6`: direct `shared/config/api/config` imports remain isolated to adapter layer files.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-177/178` baseline) | После (`TASK-179`) |
|---|---|---|
| Integration visibility | Boundary (S1) and decomposition (S2) checks existed in separate artifacts | S3 consolidates shared WS + manual runtime integration flows into one checklist and contract test |
| Route/surface coverage | WS consumers and runtime boundaries were validated mostly per module | S3 binds `/ai-chat`, `/meetings/:id`, notifications, and recorder runtime to one integration contract |
| Boundary sustainability | Adapter isolation and module decomposition were checked independently | S3 revalidates adapter isolation and S2 facades together against real consumer entrypoints |
| Regression control | Assertions were distributed across `TASK-177/178` and local unit tests | Dedicated `TASK-179` integration artifacts provide a stable baseline for follow-up waves |

## Доказательная база (автотесты)

- `tests/shared/task-177-shared-api-ws-config-stack-boundary.test.ts`
- `tests/shared/task-178-shared-api-ws-config-stack-internal-decomposition.test.ts`
- `tests/shared/task-179-shared-api-ws-config-stack-integration-contract.test.ts`
- `tests/shared/api/ws/build-ws-url.test.ts`
- `tests/shared/api/ws/resolve-ws-base-url.test.ts`
- `tests/shared/api/ws/sanitize-ws-log.test.ts`
- `tests/shared/api/auth-middleware.test.ts`
- `tests/features/notifications/model/notifications-websocket.service.test.ts`
- `tests/features/ai-chat/model/ai-chat-websocket.service.test.ts`
- `tests/features/meetings/model/api/chat/chat-websocket.service.test.ts`
- `tests/features/meetings/hooks/meeting-recorder-ws-url.test.ts`
- `tests/docs/shared/task-179-shared-api-ws-config-stack-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for websocket behavior under offline/online transitions, background tabs, and browser-specific reconnect policies.
- Real backend/network jitter can still produce environment-specific ordering/timing differences across chat/notifications/recorder streams.
- Regenerated API clients or schema updates can indirectly affect manual runtime boundaries and should stay under CI regression checks.
