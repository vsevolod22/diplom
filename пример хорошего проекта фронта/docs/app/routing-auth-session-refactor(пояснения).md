
# routing-auth-refactor-comments

Документ с пояснениями по каждому изменённому/добавленному/удалённому файлу в формате:

* **файл**
* **как было**
* **в чем была проблема**
* **почему это плохо**
* **как лучше**
* **как стало**

---

## 1. `src/app/providers/router/RouterProvider.tsx`

### Как было

* Router создавался внутри React-компонента через `useMemo(() => createAppRouter(), [])`.
* Для auth/private использовались компонентные guards:

  * `AccessRoute mode="auth"`
  * `AccessRoute mode="private"`
  * `CompanyGuard`
* На root route использовался `HydrateFallback`.
* Dashboard layout route содержал `loader: userLoader`, но доступ ограничивался в основном уже на уровне рендера компонентов.
* Навигация на login для session manager прокидывалась из provider через `setNavigateToLogin`.

### В чем была проблема

* Для **React Router Data Mode** защита маршрутов через компонентные guards не является строгой.
* Loaders запускаются раньше рендера и могут начать выполнять запросы еще до того, как `<Navigate />` от guard-компонента сработает.
* `HydrateFallback` здесь не решал задачу auth-bootstrap и в обычной SPA без framework mode не нужен.
* Создание router внутри компонента — не каноничный паттерн для Data Router.

### Почему это плохо

* Неавторизованный пользователь может инициировать loader/private data-flow до редиректа.
* При появлении новых loaders в дочерних dashboard routes поведение станет еще более хрупким.
* Архитектура распадается на два слоя:

  * router/data layer
  * render-time guards
    которые начинают дублировать ответственность.
* Код выглядит рабочим, но логика доступа становится нестрогой и сложнее для сопровождения.

### Как лучше

* Создавать router **вне React tree**.
* Перенести auth-проверку в **route middleware**.
* Использовать loader только для подготовки данных уже после успешного auth-gating.
* Использовать boundary-компонент для business-state (`нет компании`), а не для auth-state.

### Как стало

* Router вынесен в module scope.
* Добавлены middleware:

  * `guestOnlyMiddleware`
  * `authenticatedMiddleware`
* Удален `HydrateFallback`.
* Вместо `AccessRoute` и старого `CompanyGuard` используется `DashboardAccessBoundary`.
* RouterProvider теперь отвечает только за:

  * ожидание `useAuthInitialization`
  * регистрацию `navigateToLogin` для session manager
  * рендер `ReactRouterProvider`

---

## 2. `src/app/providers/router/guards/AccessRoute.tsx`

### Как было

* Универсальный guard-компонент:

  * если `mode="auth"` и пользователь авторизован — `<Navigate to="/" />`
  * если `mode="private"` и пользователь не авторизован — `<Navigate to="/auth/login" />`
  * иначе `<Outlet />`

### В чем была проблема

* Guard работал на render-уровне.
* В Data Router это поздно: matched loaders уже могли стартовать.

### Почему это плохо

* Такой guard создает иллюзию защиты, но не является строгим барьером.
* При появлении loaders на private-ветке возможны лишние запросы и побочные эффекты до редиректа.
* Компонент дублировал ответственность роутера.

### Как лучше

* Auth/public access контролировать middleware/loader redirect.
* На render-слое оставлять только UI/business boundaries.

### Как стало

* Файл **удален**.
* Его ответственность перенесена в:

  * `guestOnlyMiddleware`
  * `authenticatedMiddleware`

---

## 3. `src/app/providers/router/guards/CompanyGuard.tsx`

### Как было

* Guard-компонент вызывал `useCurrentUser()`.
* При `isLoading` показывал `Loader`.
* При `isError` показывал fallback UI.
* При отсутствии `user.company_id` показывал экран ограниченного доступа.
* При наличии компании — `<Outlet />`.

### В чем была проблема

* Компонент одновременно решал:

  * загрузку данных
  * обработку ошибок
  * business-access
  * навигационную/session-логику
* Он снова работал после рендера, а не до data execution.
* Дублировал источник истины о текущем пользователе вместе с route loader.

### Почему это плохо

* Один и тот же `current user` начинал жить в двух слоях:

  * route loader
  * react-query hook inside guard
* Появлялась неочевидность:

  * кто именно отвечает за получение пользователя
  * кто первый должен обрабатывать ошибку
* В долгую такой код провоцирует двойные refetch и путаницу.

### Как лучше

* Auth-check отделить от company-check.
* Current user подготовить в middleware/loader.
* Business-boundary оставить отдельным компонентом, который использует уже готовые route/query данные.

### Как стало

* Старый `CompanyGuard.tsx` **удален**.
* Вместо него добавлен `DashboardAccessBoundary.tsx`.
* Новый boundary:

  * использует `useRouteLoaderData`
  * может подтянуть те же данные через query с `initialData`
  * отвечает только за проверку `company_id`
  * не занимается auth redirect

---

## 4. `src/app/providers/router/loader/userLoader.tsx` → `src/app/providers/router/loader/userLoader.ts`

### Как было

* Loader вызывал `queryClient.ensureQueryData(currentUserQueryOptions())`.
* На 401 возвращал `null`.
* Предполагалось, что session invalidation и redirect сработают где-то еще глобально.

### В чем была проблема

* Loader сам тянул current user, хотя auth уже лучше решать раньше.
* Возврат `null` на 401 делал поток менее явным.
* Бизнес-логика session invalidation зависела от внешних побочных эффектов.

### Почему это плохо

* Поведение при 401 становилось размытым.
* Loader фактически пытался быть и data loader, и access gate, и участником session recovery.
* Это усложняет reasoning и тестирование.

### Как лучше

* Auth и redirect решать в middleware.
* Loader делать простым и детерминированным.
* Если current user уже подготовлен middleware — loader должен просто вернуть его.

### Как стало

* Файл переименован в `.ts`.
* Новый `userLoader` просто читает current user из router context:

  * `context.get(currentUserContext)`

---

## 5. `src/app/providers/router/routes/routes.tsx`

### Как было

* `index` route был задан как:

  * `index: true`
  * `path: '/'`
* Dashboard routes были абсолютными:

  * `/settings`
  * `/meetings`
  * `/projects/:projectId`
    и т.д.
* Была попытка глобально зарегистрировать params через:

  * `declare module 'react-router-dom' { interface Register { params: Record<string, never> } }`

### В чем была проблема

* `index route` не должен иметь `path`.
* Абсолютные child paths во вложенной ветке делают конфиг хрупким.
* Глобальный `params: Record<string, never>` противоречил наличию динамических сегментов (`:id`, `:projectId`).

### Почему это плохо

* `index + path` — семантически неверная конфигурация.
* Абсолютные пути ломают масштабируемость дерева маршрутов при добавлении prefix/layout nesting.
* Глобальное отключение params создает риск некорректной типизации.

### Как лучше

* Оставить index route без `path`.
* Использовать relative child paths.
* Выделить layout route id в отдельную константу.
* Убрать ошибочную глобальную регистрацию params.

### Как стало

* Добавлен `DASHBOARD_LAYOUT_ROUTE_ID`.
* `index` route теперь:

  * только `index: true`
  * без `path`
* Все dashboard child routes стали relative:

  * `settings`
  * `meetings`
  * `projects/:projectId`
    и т.д.
* Глобальная ошибочная registration часть убрана.

---

## 6. `src/app/providers/router/components/DashboardAccessBoundary.tsx` (новый файл)

### Как было

* Такого файла не было.
* Его роль частично выполнял `CompanyGuard`.

### В чем была проблема старого подхода

* Business-boundary был смешан с auth-boundary.
* Для отображения состояния “пользователь без компании” использовался guard, который одновременно управлял загрузкой и ошибками.

### Почему это плохо

* Компонент становился слишком тяжелым и неоднозначным по ответственности.
* Сложнее понимать, где auth, а где просто продуктовая бизнес-логика доступа.

### Как лучше

* Сделать отдельный boundary-компонент, который:

  * знает только про текущего пользователя
  * проверяет `company_id`
  * показывает `Outlet` или fallback UI

### Как стало

* Добавлен `DashboardAccessBoundary.tsx`.
* Он:

  * берет `loaderUser` через `useRouteLoaderData`
  * использует `useQuery(..., { initialData })`
  * при наличии компании рендерит `<Outlet />`
  * иначе показывает экран ограниченного доступа
  * умеет сделать `refetch`
  * умеет вызвать `appSessionManager.logout()`

---

## 7. `src/app/providers/router/context/current-user-context.ts` (новый файл)

### Как было

* Такого файла не было.
* Current user не передавался через router context.

### В чем была проблема

* Middleware и loader не имели общего явного канала передачи данных.
* Приходилось заново тянуть user в loader или компоненте.

### Почему это плохо

* Возникает дублирование.
* Нарушается чистота data pipeline.

### Как лучше

* Использовать router context для передачи current user из middleware в loader.

### Как стало

* Добавлен `currentUserContext`.
* Middleware пишет current user в context.
* Loader читает его оттуда.

---

## 8. `src/app/providers/router/middleware/auth-middleware.ts` (новый файл)

### Как было

* Middleware не было.
* Auth/public gating делался через `AccessRoute`.

### В чем была проблема

* Router не контролировал доступ на своей собственной стадии навигации.
* Auth logic жила в компонентах, а не в data pipeline.

### Почему это плохо

* Это нестрого для Data Mode.
* Child loaders могут стартовать до render-time redirect.

### Как лучше

* Вынести доступ в route middleware:

  * `guestOnlyMiddleware`
  * `authenticatedMiddleware`

### Как стало

* `guestOnlyMiddleware`

  * если токен есть — делает `replace('/')`
* `authenticatedMiddleware`

  * если токена нет — `replace('/auth/login')`
  * если токен есть — заранее `ensureQueryData(currentUserQueryOptions())`
  * кладет current user в router context
  * на 401 редиректит на login
  * остальные ошибки пробрасывает дальше

---

## 9. `src/react-router.d.ts` (новый файл)

### Как было

* Была неверная augmentation в `routes.tsx`.
* Контекст роутера для middleware/loader явно не типизировался.

### В чем была проблема

* Неправильное место и неправильная форма augmentation.
* Типизация params была сломана.

### Почему это плохо

* TypeScript получает ложную картину приложения.
* Возможны ошибки типов или ложное чувство безопасности.

### Как лучше

* Отдельно расширять `react-router` под router context.
* Не ломать глобальные params.

### Как стало

* Добавлен `src/react-router.d.ts` для корректной типизации router context.
* Ошибочная params-registration убрана.

---

## 10. `src/features/auth/model/store/authStore.ts`

### Как было

* Zustand store использовал `persist`.
* `access_token` сохранялся между перезагрузками.

### В чем была проблема

* Access token лежал в persisted storage (по сути localStorage).
* При наличии refresh bootstrap это уже не обязательно.

### Почему это плохо

* Это слабее с точки зрения безопасности.
* Persisted token легче утечет при XSS.
* Появляется риск рассинхронизации:

  * stale access token в storage
  * отдельно реальное состояние refresh session

### Как лучше

* Хранить access token только в памяти.
* Долгоживущую сессию держать на refresh cookie / refresh endpoint bootstrap.

### Как стало

* `persist` удален.
* Store теперь memory-only.
* Содержит только:

  * `access_token`
  * `setAccessToken`
  * `clearAccessToken`

---

## 11. `src/features/auth/model/session/use-auth-initialization.ts`

### Как было

* Hook выполнял refresh на старте.
* Ожидал гидрацию persisted store.
* Использовал более сложную связку состояния bootstrap.

### В чем была проблема

* Логика опиралась на persisted access token.
* Становилось непонятно, что является истинным источником сессии:

  * persisted access token
  * refresh endpoint

### Почему это плохо

* Сессия становится менее прозрачной.
* Риск stale token/state mismatch.

### Как лучше

* Источник долгоживущей сессии — refresh endpoint.
* На старте:

  * попробовать refresh
  * если access token получен — установить его в memory store
  * если нет — перевести приложение в guest-state
* Hook должен лишь сигнализировать, завершена ли инициализация.

### Как стало

* `useAuthInitialization`:

  * вызывает refresh endpoint
  * при успехе делает `appSessionManager.establishSession(...)`
  * при неуспехе инвалидирует сессию без немедленного forced redirect
  * возвращает простой `boolean isInitialized`

---

## 12. `src/features/auth/model/session/app-session-manager.ts`

### Как было

* Session manager:

  * хранил `navigateToLogin`
  * инвалидировал session
  * очищал token
  * работал вокруг глобального redirect
* Но логика session establishment/invalidation была менее формализована.

### В чем была проблема

* Не было четкого разделения:

  * установить сессию
  * инвалидировать сессию
  * manual logout
* Логика очистки query/cache и auth state была не полностью централизована.

### Почему это плохо

* Session lifecycle сложнее сопровождать.
* Разные части приложения могут начать по-разному сбрасывать auth.

### Как лучше

* Сделать manager единым входом в lifecycle:

  * `establishSession`
  * `invalidateSession`
  * `logout`
  * `setNavigateToLogin`

### Как стало

* `establishSession(accessToken)` централизованно сохраняет access token.
* `invalidateSession(...)`:

  * очищает token
  * очищает query cache
  * опционально редиректит на login
* `logout()` теперь просто специализированный случай invalidate.
* Session flow стал единым и читаемым.

---

## 13. `src/features/auth/model/api/users/current-user-query-options.ts`

### Как было

* Query options строились через generated Kubb query options.
* Использовался `select`, который нормализовал ответ.
* Отдельный query key не был явно выделен как основной app-level контракт.

### В чем была проблема

* Query contract current user был недостаточно явным.
* Сложнее централизованно использовать один и тот же query key в router/session/query местах.

### Почему это плохо

* Возрастает риск, что разные места приложения будут ссылаться на current user по-разному.
* Труднее делать invalidate/remove/set initial data консистентно.

### Как лучше

* Явно выделить:

  * `CurrentUser`
  * `currentUserQueryKey`
  * `fetchCurrentUser`
  * `currentUserQueryOptions`

### Как стало

* Добавлены:

  * `CurrentUser`
  * `currentUserQueryKey`
  * `fetchCurrentUser`
* `currentUserQueryOptions()` теперь описывает единый источник current user для приложения.

---

## 14. `src/features/auth/model/api/users/use-current-user.ts`

### Как было

* Хук просто вызывал `useQuery(currentUserQueryOptions())`.
* Использовался и внутри старого `CompanyGuard`.

### В чем была проблема

* Хук не был согласован с новым route-level data flow.
* Он мог использоваться как второй competing source of truth.

### Почему это плохо

* Риск лишнего refetch.
* Менее очевидно, откуда у dashboard уже есть user.

### Как лучше

* Сохранить хук, но сделать его совместимым с route/query архитектурой.
* Он должен использовать тот же query contract, а не свой собственный.

### Как стало

* Хук оставлен, но теперь опирается на обновленный `currentUserQueryOptions`.
* Его можно безопасно использовать вне route boundary, не ломая единый contract current user.

---

## 15. `src/features/auth/model/api/login/use-login.ts`

### Как было

* Login mutation логинила пользователя и устанавливала access token локально по прежней схеме.

### В чем была проблема

* Установка сессии была размазана.
* Session manager не был единым местом входа.

### Почему это плохо

* Разные auth entrypoints могут начать устанавливать session по-разному.
* Это мешает унификации auth lifecycle.

### Как лучше

* После успешного login использовать `appSessionManager.establishSession(...)`.
* При необходимости обновлять/сбрасывать relevant query cache консистентно.

### Как стало

* Login flow использует session manager как единый способ установить session.
* Поведение становится таким же, как у bootstrap и других auth-сценариев.

---

## 16. `src/features/auth/model/api/register/use-register.ts`

### Как было

* Register flow имел свою независимую логику post-auth поведения.

### В чем была проблема

* После регистрации session establishment мог отличаться от login flow.

### Почему это плохо

* Несогласованность между login/register.
* Больше шансов на расхождение логики авторизации.

### Как лучше

* Использовать тот же session manager и тот же auth contract.

### Как стало

* Register flow приведен к тому же session pattern, что и login.

---

## 17. `src/features/auth/index.ts`

### Как было

* Barrel export не включал новые сущности unified auth/session/router contract.

### В чем была проблема

* Новые session/auth primitives не были централизованно экспортированы.

### Почему это плохо

* Импорты расползаются по проекту.
* Сложнее поддерживать единый публичный API модуля auth.

### Как лучше

* Экспортировать:

  * `CurrentUser`
  * `currentUserQueryKey`
  * `currentUserQueryOptions`
  * `appSessionManager`
  * `useAuthInitialization`
    и т.д.

### Как стало

* Auth barrel обновлен под новый единый контракт.

---

## 18. `src/shared/hooks/useProfileUser/useProfileUser.ts`

### Как было

* Хук профиля пользователя жил поверх старой структуры получения current user.

### В чем была проблема

* Он мог опираться на старый shape/контракт current user data.

### Почему это плохо

* Риск отрыва shared hook от нового источника истины.

### Как лучше

* Перевести его на новый `currentUserQueryOptions` / `useCurrentUser`.

### Как стало

* Хук подстроен под новый current user contract.

---

## 19. `src/shared/api/query-client.ts`

### Как было

* Query client уже содержал retry/ошибки.
* Но session lifecycle не был полностью увязан с централизованной invalidation логикой.

### В чем была проблема

* Query cache участвовал в session flow неявно.

### Почему это плохо

* На logout/session invalidation можно было оставить устаревшие приватные данные в кеше.

### Как лучше

* При invalidation session централизованно очищать query cache.

### Как стало

* Query client сам по себе не обязан сильно меняться, но теперь он встроен в более строгий session lifecycle:

  * очистка cache делается в `appSessionManager.invalidateSession()`

---

## 20. `src/shared/api/kubb-client-config.ts`

### Как было

* Были `kubbAuthClientConfig` и `kubbPublicClientConfig`.
* Но общая auth/session схема была не до конца выстроена вокруг них.

### В чем была проблема

* Конфиги были, но отсутствие единой session архитектуры делало их просто инфраструктурной деталью.

### Почему это плохо

* Хорошие низкоуровневые инструменты не дают эффекта, если верхнеуровневый auth flow не согласован.

### Как лучше

* Оставить эти конфиги как стандартные входные точки:

  * `public` для refresh/bootstrap/login
  * `auth` для protected endpoints
* Но использовать их уже внутри единой session architecture.

### Как стало

* Конфиги остались.
* Их роль стала понятнее:

  * `public client` — bootstrap/login/register/refresh
  * `auth client` — current user и protected API

---

## 21. Что в итоге изменилось концептуально

### Было

* Render-time guards
* Дублирование current user между loader и query hook
* Persisted access token
* Не до конца явный session lifecycle
* Смешение auth access и business access

### Стало

* Route middleware для auth/public access
* Current user как единый route/query contract
* Memory-only access token
* Session lifecycle через `appSessionManager`
* Business-boundary отдельно от auth-boundary
* Router config в каноничной Data Router форме

---

## 22. Главный принцип рефактора

Этот рефактор не просто “переписал роуты”, а разделил ответственность по слоям:

* **router middleware** — кто вообще имеет право идти в ветку маршрутов
* **loader/context** — какие данные уже подготовлены к моменту рендера
* **boundary component** — какой UI показывать при бизнес-ограничениях
* **session manager** — как устанавливается/сбрасывается auth session
* **query contract** — единый current user для всего приложения

Из-за этого код становится:

* строже
* понятнее
* безопаснее
* легче для масштабирования
