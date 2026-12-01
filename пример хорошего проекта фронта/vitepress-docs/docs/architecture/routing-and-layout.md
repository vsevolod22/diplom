# Маршрутизация и каркас интерфейса

Эта страница показывает, как пользователь доходит от старта приложения до конкретного экрана внутри dashboard и где в этом пути заканчивается роутер, а где начинается логика страниц и доменных модулей.

Если нужно добавить новый экран, понять redirect или разобраться, почему пользователь не попадает в dashboard, начинать стоит с `src/app/providers/router/RouterProvider.tsx` и `src/app/providers/router/routes/routes.tsx`.

## Что отвечает за маршрутизацию

Маршрутизация в проекте собрана в одном месте и проходит через четыре уровня:

1. инициализация auth до создания роутера;
2. публичная ветка `/auth/*`;
3. защищённая dashboard-ветка;
4. отдельные ветки для ошибок маршрутизации и `404`.

Граница ответственности такая:

- `src/app/providers/router/**` решает, какое дерево маршрутов доступно пользователю;
- `src/app/providers/layout/**` даёт общий каркас dashboard;
- `src/pages/**` дают точки входа страниц;
- `src/features/**` подключаются уже внутри страниц и корневых компонентов feature-модулей.

## Карта маршрутов

```mermaid
flowchart TD
  Main["src/main.tsx<br/>ThemeProvider + QueryClientProvider"] --> Bootstrap["RouterProvider<br/>useAuthInitialization()"]
  Bootstrap --> Ready{"инициализация завершена?"}
  Ready -->|нет| Loader["Loader type='page'"]
  Ready -->|да| Router["createBrowserRouter('/')"]

  Router --> Auth["/auth/*<br/>guestOnlyMiddleware"]
  Router --> Dashboard["authenticatedMiddleware"]

  Dashboard --> User["userLoader"]
  User --> Access["DashboardAccessBoundary"]
  Access -->|нет company_id| Fallback["экран с ограниченным доступом"]
  Access -->|есть доступ| Layout["HomeLayout<br/>Sidebar + Header + Outlet"]

  Layout --> Routes["DASHBOARD_ROUTES"]
  Routes --> Pages["Main / Meetings / Projects / Company / Help Center / Settings"]
```

Как читать схему:

- роутер не создаётся, пока `useAuthInitialization()` не завершит инициализацию сессии;
- `/auth/*` и dashboard расходятся внутри одного дерева маршрутов;
- layout появляется только после `authenticatedMiddleware`, `userLoader` и `DashboardAccessBoundary`.

## Поток до первого маршрута

### 1. `src/main.tsx`

На старте приложение поднимает базовую инфраструктуру:

- `ThemeProvider`
- `QueryClientProvider`
- `RouterProvider`
- `Toaster`
- `configureApiAuth(...)` из `src/shared/api/request-client.ts`

Последний пункт важен: API-клиент связывается с auth-сессией ещё до первого маршрута.

### 2. `RouterProvider`

`src/app/providers/router/RouterProvider.tsx` ждёт `useAuthInitialization()` из auth-модуля. Пока инициализация не завершена, пользователь видит `Loader type="page"`.

После инициализации `RouterProvider`:

- создаёт `createBrowserRouter(...)`;
- регистрирует в `appSessionManager` callback перехода на `/auth/login`;
- монтирует уже готовое дерево маршрутов.

## Публичная auth-ветка

Публичные auth-страницы живут внутри `path: 'auth'` и проходят через `guestOnlyMiddleware`.

Это означает:

- `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/verify-code`, `/auth/reset-password` доступны только гостю;
- если access token уже есть, middleware сразу отправляет пользователя в приватную зону через `AUTH_ROUTES.home`.

Сами страницы остаются тонкими точками входа из `src/pages/utils/**`. Формы и логика отправки лежат в `src/features/auth/**`.

## Защищённая ветка dashboard

Dashboard идёт по одной общей цепочке:

`authenticatedMiddleware` -> `userLoader` -> `DashboardAccessBoundary` -> `HomeLayout` -> `DASHBOARD_ROUTES`

### `authenticatedMiddleware`

`src/app/providers/router/middleware/auth-middleware.ts` делает две проверки:

- есть ли `access_token` в `useAuthStore`;
- можно ли заранее получить current user через `currentUserResponseQueryOptions()`.

Если токена нет или `currentUser` отвечает `401`, middleware отправляет пользователя на login ещё до рендера dashboard.

### `userLoader`

`src/app/providers/router/loader/userLoader.ts` не делает отдельный запрос. Он просто отдаёт current user, который middleware уже положил в контекст роутера.

Это удобно: loader не дублирует auth-логику, а читает подготовленный результат.

### `DashboardAccessBoundary`

`src/app/providers/router/guard/DashboardAccessBoundary.tsx` решает бизнес-ветку доступа:

- если current user не удалось подтвердить, показывает запасной экран с `refresh/logout`;
- если у пользователя нет `company_id`, показывает экран с ограниченным доступом;
- если всё в порядке, рендерит `Outlet` и пропускает пользователя в `HomeLayout`.

Именно здесь проходит граница между «токен есть» и «пользователь действительно готов к dashboard».

### `HomeLayout`

`src/app/providers/layout/Layout.tsx` даёт общий каркас:

- `LayoutSidebar`
- `LayoutHeader`
- `Outlet`

Компоненты страниц из `src/pages/dashboard/**` не должны дублировать этот общий интерфейс.

## Карта маршрутов dashboard-зоны

Маршруты описаны в `src/app/providers/router/routes/routes.tsx` как `DASHBOARD_ROUTES`.

| URL                    | Точка входа страницы | Назначение                          |
| ---------------------- | -------------------- | ----------------------------------- |
| `/`                    | `MainPage`           | главный dashboard-экран             |
| `/settings`            | `SettingsPage`       | настройки пользователя и приложения |
| `/meetings`            | `MeetingsPage`       | список встреч                       |
| `/meetings/create`     | `CreateMeetingPage`  | создание встречи                    |
| `/meetings/upload`     | `UploadMeetingPage`  | загрузка встречи                    |
| `/meetings/:id`        | `MeetingPage`        | просмотр встречи                    |
| `/projects`            | `ProjectsPage`       | список проектов                     |
| `/projects/:projectId` | `ProjectDetailsPage` | детали проекта                      |
| `/company`             | `CompanyPage`        | экран компании                      |
| `/help-center`         | `HelpCenterPage`     | поддержка и FAQ                     |

Практический вывод: для обычного dashboard-экрана почти всегда меняется именно `routes.tsx`, а не `RouterProvider.tsx`.

## Как навигация layout связана с картой маршрутов

Sidebar-конфигурация живёт отдельно от `DASHBOARD_ROUTES`:

- `src/app/providers/layout/LayoutSidebar/model/constants/sidebar-config.ts`
- `src/app/providers/layout/LayoutSidebar/model/constants/sidebar-link-sections.ts`

Это важное разделение:

- роутер определяет, существует ли экран;
- layout определяет, как пользователь до него добирается.

Поэтому новый маршрут не обязан автоматически становиться основным пунктом sidebar.

## Где править на практике

| Если меняется                         | С чего начать                                                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| URL, redirect, доступ к экрану        | `src/app/providers/router/RouterProvider.tsx`, `src/app/providers/router/routes/routes.tsx`                            |
| логика допуска в приватную зону       | `src/app/providers/router/middleware/auth-middleware.ts`, `src/app/providers/router/guard/DashboardAccessBoundary.tsx` |
| подготовка current user для dashboard | `src/app/providers/router/loader/userLoader.ts`                                                                        |
| sidebar/header каркас                 | `src/app/providers/layout/**`                                                                                          |
| конкретный dashboard-экран            | `src/pages/dashboard/**`                                                                                               |

## Как безопасно добавлять новый маршрут в dashboard

Рабочий порядок такой:

1. создать точку входа страницы в `src/pages/dashboard/**`;
2. экспортировать его из `src/pages/dashboard/index.ts`;
3. добавить объект маршрута в `src/app/providers/router/routes/routes.tsx`;
4. только потом решать, нужен ли экрану пункт в sidebar или другая точка входа в навигации.

Если новый экран должен жить в текущем каркасе dashboard, `RouterProvider.tsx` обычно трогать не нужно.

## Куда смотреть дальше

- [`Auth и сессия`](/architecture/auth-and-session) — как инициализация auth и `401` связаны с деревом маршрутов.
- [`Слои и границы`](/architecture/layers-and-boundaries) — почему router/layout живут в `app`, а экранный сценарий — в `pages`.
- [`Как добавить новый экран и маршрут`](/cookbook/add-new-page-and-route) — короткая практическая инструкция по тем же шагам.
