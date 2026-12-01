# Auth и сессия

Эта страница показывает, как приложение поднимает auth-сессию, где хранит её состояние и что происходит при `401` или logout.

Если нужно понять, почему пользователь оказался на `/auth/login`, почему после refresh не теряется сессия или где правильно расширять инициализацию auth, начинать стоит с `src/main.tsx`, `src/features/auth/model/session/**` и `src/app/providers/router/**`.

## Что считается источником истины

Auth и сессия в проекте собраны из пяти зон:

| Зона               | Где лежит                                                    | За что отвечает                                                                                         |
| ------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Запуск приложения  | `src/main.tsx`                                               | поднимает приложение и связывает API-клиент с auth-сессией через `configureApiAuth(...)`                |
| Auth-хранилище     | `src/features/auth/model/store/authStore.ts`                 | хранит `access_token` и состояние сессии на клиенте                                                     |
| Session manager    | `src/features/auth/model/session/app-session-manager.ts`     | централизует установку и сброс сессии, очистку приватного query cache и redirect на login               |
| Инициализация auth | `src/features/auth/model/session/use-auth-initialization.ts` | ждёт восстановления store, проверяет access token и делает refresh на старте                            |
| Проверки в роутере | `src/app/providers/router/**`                                | разводит публичные и защищённые ветки, подготавливает current user и не пускает без доступа в dashboard |

Практический вывод: auth здесь нельзя описать только через `features/auth/**` или только через роутер. Рабочая цепочка идёт так: `main.tsx -> request-client -> auth store/session manager -> auth initialization -> router middleware/boundary`.

## Карта auth-сценария

```mermaid
sequenceDiagram
  participant Browser as Browser
  participant Main as src/main.tsx
  participant Store as useAuthStore
  participant Bootstrap as useAuthInitialization
  participant PublicAPI as refresh token endpoint
  participant Session as appSessionManager
  participant Router as RouterProvider

  Browser->>Main: старт приложения
  Main->>Main: configureApiAuth(getAccessToken, onUnauthorized)
  Main->>Router: mount RouterProvider
  Router->>Bootstrap: run auth initialization
  Bootstrap->>Store: дождаться persist hydration

  alt token валиден
    Bootstrap->>Session: establishSession(access_token)
  else token истёк
    Bootstrap->>PublicAPI: refresh через public client
    alt refresh успешен
      PublicAPI-->>Bootstrap: новый access_token
      Bootstrap->>Session: establishSession(access_token)
    else refresh завершился ошибкой
      Bootstrap->>Session: invalidateSession(api_401 | bootstrap_failed, redirect=false)
    end
  end

  Bootstrap-->>Router: инициализация завершена
```

Как читать схему:

- `main.tsx` связывает API-клиент с auth-state до первого продуктового запроса;
- bootstrap решает, можно ли доверять текущему access token;
- session manager остаётся одной точкой для logout и forced invalidation.

## Ключевые строительные блоки

## `useAuthStore`

Store хранит минимальное auth-состояние:

- `access_token`
- `sessionStatus`
- операции `setAccessToken`, `clearAccessToken`, `setSessionStatus`

Это важно: store не управляет навигацией и не пытается быть координатором сессии. Он только хранит auth-состояние на клиенте.

## `appSessionManager`

`src/features/auth/model/session/app-session-manager.ts` держит четыре ключевые операции:

- `establishSession(accessToken)`
- `invalidateSession({ reason, redirectToLogin })`
- `logout()`
- `setNavigateToLogin(callback)`

Что реально делает invalidation:

1. очищает `access_token`;
2. удаляет приватные query из `queryClient`;
3. по необходимости вызывает зарегистрированный переход на `/auth/login`.

Отсюда важное правило: код в `features` не должен сам изобретать отдельный logout-сценарий, если это реакция на невалидную сессию.

## `useAuthInitialization`

`src/features/auth/model/session/use-auth-initialization.ts` — это хук инициализации, который:

- ждёт hydration persisted store;
- сразу поднимает сессию, если токен ещё валиден;
- завершает инициализацию в состоянии `anonymous`, если токена нет;
- делает refresh через generated Kubb client, если токен истёк;
- при ошибке refresh сбрасывает сессию без немедленного forced redirect.

Именно поэтому роутер не создаётся слишком рано и не делает ложный redirect во время восстановления store.

## `configureApiAuth(...)`

`src/main.tsx` вызывает `configureApiAuth(...)` из `src/shared/api/request-client.ts` и передаёт туда:

- `getAccessToken` через `useAuthStore.getState()`;
- `onUnauthorized`, который вызывает `appSessionManager.invalidateSession({ reason: 'api_401' })`.

Это ключевой мост между `shared/api` и слоем auth/сессии.

## Нормальный сценарий: от старта до dashboard

### 1. Старт приложения

`src/main.tsx` поднимает `ThemeProvider`, `QueryClientProvider`, `RouterProvider`, `Toaster` и auth bridge для request client.

### 2. Восстановление auth-хранилища

`useAuthInitialization()` ждёт, пока persisted store закончит восстановление. Пока этого не произошло, `RouterProvider` показывает loader.

### 3. Проверка access token

Дальше bootstrap идёт по трём веткам:

- валидный token: сессия поднимается сразу;
- токена нет: инициализация завершается без сетевого запроса;
- token expired: выполняется один refresh через public client.

### 4. Создание роутера

Когда инициализация завершена, `RouterProvider` создаёт дерево маршрутов и регистрирует в `appSessionManager` callback перехода на login.

### 5. Защищённая зона

После этого роутинг уже разводит публичные и защищённые ветки:

- `guestOnlyMiddleware` отвечает за `/auth/*`;
- `authenticatedMiddleware` и `userLoader` готовят current user;
- `DashboardAccessBoundary` решает, можно ли открывать dashboard при текущем `company_id`.

## Что происходит при `401`

Главное правило проекта: реакция на `401` централизована.

```mermaid
flowchart TD
  Request["Защищённый запрос<br/>kubbAuthRequestClient"] --> Api["backend API"]
  Api --> Response{"status === 401?"}
  Response -->|нет| Continue["ответ идёт в query/mutation"]
  Response -->|да| Unauthorized["configureApiAuth.onUnauthorized"]
  Unauthorized --> Session["appSessionManager.invalidateSession(api_401)"]
  Session --> Clear["clear access token<br/>+ remove private queries"]
  Clear --> Redirect["navigate('/auth/login')"]
```

Практический смысл:

- `401` не нужно вручную обрабатывать в каждой feature;
- auth-граница сообщает об ошибке один раз;
- финальное действие остаётся у session manager.

## Где current user входит в эту схему

`authenticatedMiddleware` в `src/app/providers/router/middleware/auth-middleware.ts` заранее делает `ensureQueryData(currentUserResponseQueryOptions())` и кладёт current user в router context.

`userLoader` потом просто отдаёт это значение, а `DashboardAccessBoundary` использует его как первый источник истины.

Это даёт две выгоды:

- dashboard не стартует без подготовленного current user;
- router и UI читают один и тот же user contract, а не два разных источника.

## Где безопасно расширять сценарий

| Если меняется                              | Куда идти сначала                                               |
| ------------------------------------------ | --------------------------------------------------------------- |
| login/register/recovery UI                 | `src/features/auth/modules/**`, затем `src/pages/utils/auth/**` |
| bootstrap и refresh access token           | `src/features/auth/model/session/use-auth-initialization.ts`    |
| logout и forced invalidation               | `src/features/auth/model/session/app-session-manager.ts`        |
| допуск в public/protected routes           | `src/app/providers/router/middleware/*.ts`                      |
| доступ в dashboard при отсутствии компании | `src/app/providers/router/guard/DashboardAccessBoundary.tsx`    |
| реакция API-клиента на `401`               | `src/shared/api/request-client.ts`                              |

## Практические правила для новых изменений

- Не хранить дополнительные копии `access_token` вне `useAuthStore`.
- Не редиректить на `/auth/login` напрямую из feature-кода, если это реакция на невалидную сессию.
- Не дублировать `401`-логику в страницах, если её можно выразить через общий сценарий сессии.
- Не переносить route-guard решения в feature-компоненты.
- Если экрану нужен current user, сначала использовать существующий auth contract, а не новый параллельный store/query.

## Куда смотреть дальше

- [`Маршрутизация и каркас интерфейса`](/architecture/routing-and-layout) — как инициализация auth встраивается в дерево маршрутов.
- [`Auth`](/features/auth) — где начинаются пользовательские login/register/recovery сценарии.
