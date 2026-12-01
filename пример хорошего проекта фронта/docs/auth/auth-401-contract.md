# Auth/401 Session Contract

- Дата: 2026-03-01
- Статус: target contract (для синхронизации поведения в задачах TASK-009..TASK-015)
- Источник требований: `docs/rpd.md` (разделы про "401/редиректы размазаны" и сценарии A1-A3)

## Цель

Зафиксировать единый контракт обработки `401/invalid session`, чтобы:
- `shared/api` не зависел от app-routing логики;
- инвалидизация сессии выполнялась в одном месте;
- redirect на `/auth/login` инициировался только app/router-слоем.

## Контракт ответственности по слоям

| Слой | Ответственность | Запрещено |
|---|---|---|
| `shared/api` (HTTP-клиент) | Выполнить запрос, вернуть ответ/ошибку, сообщить о `401` через callback/event (`onUnauthorized`) | Делать прямой redirect (`window.location.*`, `redirect()`, `navigate()`) |
| `app/session-manager` | Единая реакция на инвалидную сессию: очистка auth state -> очистка query cache -> переход на `/auth/login` | Дублировать очистку сессии по разным feature-слоям |
| `features/auth/store` | Хранить/обновлять access token | Знать про `queryClient` и инфраструктурные side effects |
| `router guards/loaders` | Проверять доступ и использовать единый session contract | Вводить параллельные конкурирующие redirect-ветки при 401 |

Ключевое правило контракта: **HTTP-клиент не делает прямой redirect**.

## Сценарии A1-A3

### A1 — 401 на защищенном API-запросе после входа

```mermaid
sequenceDiagram
    participant UI as Feature/UI
    participant HTTP as shared/api client
    participant API as Backend API
    participant SM as app/session-manager
    participant AS as authStore
    participant QC as QueryClient
    participant R as App Router

    UI->>HTTP: protected request (Authorization)
    HTTP->>API: HTTP call
    API-->>HTTP: 401 Unauthorized
    HTTP->>SM: onUnauthorized(reason="api_401")
    Note over HTTP: No redirect in HTTP layer
    SM->>AS: clear access token
    SM->>QC: clear query cache
    SM->>R: navigate('/auth/login', replace=true)
```

### A2 — refresh на старте приложения (нет access token)

```mermaid
sequenceDiagram
    participant APP as AuthInitializer
    participant HTTP as public/shared API client
    participant API as Backend API
    participant SM as app/session-manager
    participant AS as authStore
    participant R as App Router

    APP->>HTTP: POST /auth/token/refresh/
    alt refresh success
        HTTP-->>APP: 200 + access_token
        APP->>AS: setAccessToken(token)
        APP-->>R: continue to protected app
    else refresh fail (401/4xx/5xx)
        HTTP-->>APP: error response
        APP->>SM: invalidateSession(reason="refresh_failed")
        SM->>AS: clear access token
        SM->>R: navigate('/auth/login', replace=true)
    end
```

### A3 — явный logout из UI

```mermaid
sequenceDiagram
    participant UI as User action
    participant SM as app/session-manager
    participant AS as authStore
    participant QC as QueryClient
    participant R as App Router

    UI->>SM: logout()
    SM->>AS: clear access token
    SM->>QC: clear query cache
    SM->>R: navigate('/auth/login', replace=true)
```

## Сверка с текущим кодом (as-is vs target)

| Точка | As-is (сейчас) | Target по контракту | Покрывается задачей |
|---|---|---|---|
| `src/shared/api/instance.ts` | На `401` вызывает `clearTokens()` и `window.location.href='/auth/login'` | Только `onUnauthorized` callback/event, без redirect | `TASK-009`, `TASK-010` |
| `src/features/auth/model/store/authStore.ts` | `clearTokens()` делает `queryClient.clear()` | Store очищает только auth state; cache clearing в session-manager | `TASK-011`, `TASK-012` |
| `src/app/providers/Router/loader/userLoader.tsx` | В `catch` делает локальный `redirect('/auth/login')` | Использует единый session contract без локальной redirect-дубликации | `TASK-013` |
| `src/app/providers/Router/AuthRoute.tsx` + `ProtectedRoute.tsx` | Локальные проверки/redirect на основе store | Единый источник истины о сессии, согласованный с session-manager | `TASK-014` |
| `src/app/providers/Router/AuthInitializer.tsx` + `CompanyGuard.tsx` | Частично дублируют logout/redirect решения | Единая цепочка `invalidateSession -> clear -> navigate` | `TASK-015` |

## Покрытие PRD-кейсов 401

| Кейс из PRD | Где покрыт в контракте |
|---|---|
| `401/invalid session -> logout -> /auth/login` | A1 (runtime 401), A2 (failed refresh on bootstrap) |
| refresh flow на старте приложения | A2 |
| ручной logout flow | A3 |

Итог: контракт однозначно покрывает все auth-сценарии A1-A3 из PRD и фиксирует единую границу ответственности между `shared/api`, session-layer и router.
