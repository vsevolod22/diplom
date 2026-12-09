# План Сола: сессия браузера, маршруты и транспорт фронтенда

**Решение:** оставить серверную cookie-сессию и один ключ чтения `/me`. Выделить общий код проверки владельца, но **не** вводить один `isAuthenticated` для всех экранов. Аккаунт, список проверок и публичное демо по-разному ведут себя во время повторного чтения. Цель переноса — сделать это различие явным и проверяемым, не менять права, URL и поведение кнопок.

Это план, а не описание уже сделанного рефакторинга. «Сейчас» ниже — статический срез исходников и конфигураций `diplom`; пути указаны от корня. «Цель» — предлагаемые модули. Пример для сравнения — только вложенный каталог `пример хорошего проекта фронта`. Наличие обработчика или теста не доказывает доступность сервиса или прохождение теста на стенде.

## 1. Как прочитать систему от точки входа до данных

1. **Основной вход.** `index.html` → `src/main.tsx` → `AppProviders` → `ScanRoutes`. `src/app/providers/AppProviders.tsx` создаёт один `QueryClient` на модуль, включает `requireServerReportPreferences()` до рендера, оборачивает дерево в `QueryClientProvider` и `BrowserRouter`. Глобального запроса `/me` перед запуском роутера нет. `ReportPreferencesSync` подписывается в layout effect на `/account` или при совпадении `/scans/:scanId`, кроме `new`. Это именно проверка строки параметра, не UUID: **`compare` и `timeline` тоже совпадают**. Без subject подписка не читает настройки с сервера. Не «исправлять» охват попутно.
2. **Маршрут и экран.** `src/app/routes/ScanRoutes.tsx#ScanRoutes` помещает `Routes` в `SiteLayout` → `RouteErrorBoundary key={pathname}` → `Suspense`. Это декларативный роутер, не data router с loaders. Большинство страниц lazy; `PasswordResetPage` импортирована сразу. `SiteLayout` отвечает за заголовок, skip-link и фокус при смене *pathname*, не при каждом refetch. Ошибка загрузки чанка/рендера — экран восстановления, не сигнал о выходе и не повод повторить мутацию.
3. **Установление владельца.** `DemoAuthPage` (также login/register) и `LiveScanSession` наблюдают один ключ `['demo-auth', 'me']`. Несмотря на историческое имя, `src/shared/api/auth/demoAuth.ts#currentDemoUser` делает настоящий cookie-only `GET /api/v1/auth/me`: 401 → `null`, успешное тело → проверенный `{id, email}`, прочие ошибки HTTP, сети или разбора → ошибка, а не гость. После чтения неотменённый запрос публикует `id` в `transitionScanSession`. Серверные ориентиры: `server/api/src/auth/auth.controller.ts#AuthController.me` определяет пользователя по сессии; `server/api/src/scans/browser-scans.controller.ts#BrowserScansController.list` передаёт серверную identity в сервис. `subject` в JS не выдаёт право на список, объект или действие.
4. **Чтение конкретной истории.** `/scans` → `LiveScanSession` сравнивает `session.data?.id` со значением реактивного `useScanSession()` → `LiveScanContext` с `scope = ['live-scans', generation, userId]` и привязанным транспортом → `ScanListPage` → `useScanListPages` → `listPage(cursor, signal)` → `GET /api/v1/browser/scans` → `parseCurrentList` → снимок списка. Ключ запроса содержит также экземпляр списка, поколение загрузки страниц и курсор. Это **не** поколение входа. На ответе проверяются последовательность страниц и идентичность строк; при отказе в доступе UI скрывает прежний список. Пустая история — успешный пустой результат, не синоним 401/403/ошибки чтения.
5. **Чтение отчёта.** `/scans/:scanId` → тот же guard → `ScanDetailPage` с ключом экрана из режима, scope и id → статус из `transport.get`. Страницы результатов, SBOM и другие проекции проверяют свои DTO; адреса строятся от `BROWSER_SCANS_PATH`, не из ссылки в квитанции. SSE сообщает лишь «проверь ещё раз»: `subscribeEvents` проверяет текущую сессию и id события, вызывает `onHint`, а не пишет event payload в кэш. Владелец эффекта снимает подписку; GET остаётся источником статуса, в том числе при polling. Остановка потока не означает завершения проверки.

### Режимы: не смешивать entry, маршрут, сессию и разрешение

| Вход / условие | Кто выбирает транспорт и что видит пользователь |
|---|---|
| `/`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `*` | Публичные маршруты. Login/register — реальные формы со своим `/me`, не `guestOnly`-redirect. Восстановление отдельно читает готовность доставки; запрос с ответом 202 подтверждает принятие, не доставку. Не задерживать лендинг или reset общим auth-bootstrap. |
| `/account` | Ветвление внутри `AuthPageScope`, не `LiveScanSession`. Начальное ожидание, fetching **или paused** скрывают приватные панели; затем ошибка/повтор, несовпадение subject/ожидание, подтверждённый аккаунт либо предложение войти. Режим аккаунта читает бюджет аккаунта, не запрашивая отчёт и не предоставляя ИИ-согласие. |
| `/scans`, `/scans/new`, `/scans/compare`, `/scans/timeline`, `/scans/:scanId` | Каждая ветка явно обёрнута в `LiveScanSession`. Гостю показывается экран с действием входа, не принудительный переход. Подтверждённый владелец получает `createAuthorizedScanTransport`. Его `capabilities` описывают реализованные операции клиента, **не грант сервера**. `ScanAccessError(401)` и `(403)` различаются: недействительная сессия на запросе против отсутствия допуска. 404 детали означает «недоступно», не раскрывает владельца. |
| `/demo/scans` и те же четыре дочерних варианта | Страницы получают `demo`; нет live-guard. `fixtureScanTransport`: чтение фикстур, без create/cancel/events; compare и timeline переопределяют список фикстур и ключ кэша. Демо создания показывает интерфейс, а не отправляет запуск. Ошибка live никогда не переключает маршрут или источник на demo. |
| Страница сканов без live-контекста и без `demo` | Для чтения — `unavailableScanTransport`, `kind: 'live'`, **все** capabilities false; в создании проверяется наличие `live`. Это закрытое состояние интерфейса при отсутствии зависимости, а не гостевой API, не третий сетевой драйвер и не пустой успешный список. |
| `admin.html` (самостоятельный entry) | `src/admin-app/main.tsx` → `AdminApp`: только статический заголовок и пояснение. Нет `AppProviders`, auth-bootstrap, `QueryClient`, роутера, `/admin` в `ScanRoutes` или admin HTTP-клиента. `vite.config.ts` собирает оба HTML; `vite.admin.config.ts` только `admin.html` в `dist-admin`. Отдельный bundle сам по себе не даёт прав и не изолирует cookie. |
| `standalone` в API настроек | Это ещё один, **другой** смысл слова: локальный режим `reportPreferences` для изолированных потребителей/тестов, пока не вызван `requireServerReportPreferences`. В main серверный режим включён необратимо для экземпляра модуля; остановка sync даёт `inactive`, а не локальный fallback. Не подключать standalone как запасной транспорт при 503. |

Обычный Vite не поставляет защищённый scan API. Опциональный dev-proxy в `vite.config.ts` ограничен auth-префиксом и loopback; отдельная admin-конфигурация такого proxy не задаёт. Это конфигурация разработки, а не выбор пользователя/прав. Аналогично, профиль данных отчёта и специальная совместимость чата (`llmChatClient.ts#allowsLegacyChat`) не являются режимами входа.

## 2. Состояние, его владелец и срок жизни

| Состояние | Источник и граница |
|---|---|
| Кто вошёл | Серверная HttpOnly cookie; фронт не читает её, не сохраняет пароль/токен и не конструирует Bearer. DTO `/me` и состояние его загрузки — React Query. Значение DTO из кэша само по себе **не** разрешает показать данные. |
| `subject`, `generation` | `src/shared/api/auth/scanSession.ts` — память JS текущей вкладки, `useSyncExternalStore` через `useScanSession`. Поколение увеличивается при смене subject или `force`, не при каждом успешном GET того же id. Выход и повторный вход A — не продолжение прежнего A. Пара нужна даже клиентам, которые не используют React Query. |
| Приватное чтение | Префикс `['live-scans']` отменяется и удаляется при переходе identity; провайдер меняет `key`, дочерние снимки, таймеры и стримы заканчивают жизнь. Это **не** очистка всего QueryClient. Прочие считыватели (бюджет, настройки, согласие, чат) имеют собственные отмену и проверку актуальности. Переход identity сам по себе не должен удалять кэш демо. Это не гарантия его сохранения при **явном выходе через `ScanShell`**: там отдельно вызывается `queryClient.clear()`. |
| Операция формы | `DemoAuthPage` ключует `AuthPageScope` по `[mode, location.key]`. `mounted` и уникальный `operation` блокируют двойную отправку и эффекты старого экрана. Черновики security-формы находятся выше временного экрана ожидания, привязаны к владельцу; при подтверждённом госте/новом владельце сбрасываются. Временное восстановление фокуса дополнительно ограничено поколением и действиями пользователя. Не переносить черновики или reset-фрагмент в общий store, URL, логи или query key. |
| Незавершённое создание | `pendingCreateIntent.ts` хранит в памяти вкладки до 8 намерений (цель + набор проверок → прежний ключ). При `unverified` доступ закрыт, ключ сохраняется до подтверждения того же владельца. При подтверждённом `null` или другом владельце — очистка, **даже если subject уже был null**. Квитанцию принимает только текущая операция. Сохранённая в `sessionStorage` подсказка о цели в `useScanCreate` — отдельно; ни подсказка, ни ключ не заменяют свежий допуск и явное подтверждение. |
| Параметры отчёта | В main язык и авторазбор читаются/пишутся через `/api/v1/auth/report-preferences`. `requestCurrent` сверяет экземпляр операции, пару subject/generation и abort; `requestPreferences` проверяет также subject и поля ответа. Локальные разрешения для конкретного провайдера дополняют подтверждённую запись, не заменяют её; без применимой записи — безопасные defaults. В standalone `saveReportPreferences` работает с версионированным ключом владельца; в main возвращает false. |
| Другие данные устройства | `chatConsent.ts` хранит само согласие на сервере; storage-событие — сигнал перечитать его для своей сессии, не перенос согласия. `ScanPairNote` разделяет локальные заметки по владельцу **и направленной паре**, `scanSbomWatch` — список по владельцу; `reportAutomation` хранит в `sessionStorage` хеши попыток против повторов. Это не хранилища идентичности. Не обещать физического стирания всех локальных данных при выходе, не делать `storage.clear()` и не переносить заметку A в B. |

### Переходы, которые нельзя упростить до «успех/ошибка»

- **Обычный refetch `/me`.** У аккаунта `staleTime: 30_000`, refetch при фокусе, интервал 30 с только в режиме account. У live — `staleTime: 0`, `refetchOnMount` и `refetchOnWindowFocus: 'always'`, интервал 30 с. Оба без retry. Live показывает loading при `isPending` и закрывает детей при ошибке или несовпадении identity, но не имеет безусловного барьера `isFetching` для ранее совпавшего владельца. У аккаунта этот барьер есть. Не путать штатную фоновую проверку с явной ревалидацией после записи.
- **Явная ревалидация.** `revalidateBrowserSession(client)` повышает ревизию в `WeakMap<QueryClient, number>`, синхронно переводит subject в `null/unverified`, отменяет точный запрос `/me` и делает свежий GET (`networkMode: 'always'`). Поэтому **оба** приватных экрана закрыты, даже если в кэше ещё A. Проверки ревизии и `signal` отбрасывают запоздавший ответ. Новый 401 подтверждает гостя; недоступность `/me` не доказывает logout. Показываем повтор проверки, не отправляем logout/исходный POST автоматически.
- **Login/register/logout.** `AuthPageScope.authenticate` ждёт POST; для login/register запоминает ожидаемый id, для logout ожидает `null`. Даже после ошибки POST или ухода с формы вызывает ревалидацию: сервер мог изменить cookie. Только текущая операция без ошибки с ожидаемым результатом GET может очистить поле и перейти с `replace`. `undefined` от вытесненной проверки — не `null`. Logout закрывает открытые панели/восстановление фокуса; сама отправка logout **не** равна немедленному `setQueryData(null)` или факту отзыва всех сессий. Серверный `AuthController.logout` возвращает 204, но `logoutDemoUser` проверяет `response.ok`; итог для UI всё равно устанавливает `/me`.
- **Выход из оболочки сканов — отдельный сценарий.** `src/widgets/scan-shell/ui/ScanShell/ScanShell.tsx#logout`: после успешного `logoutDemoUser()` сохранить признак `mounted`, вызвать `transitionScanSession(null, queryClient, true)`, при прежнем mount выполнить `navigate('/login')`, затем `cancelQueries()` без фильтра и `clear()`. При отказе — сообщение на исходном экране, без успешного перехода. В этом обработчике нет подтверждающего GET `/me` и нет `{ replace: true }`. Не переносить сюда протокол выхода формы аккаунта и не отменять здесь полную очистку кеша. `scanShellLogout.test.tsx` проверяет последовательность, включая unmount до завершения POST; браузерный сценарий выхода с `/scans` проверяет, что Back не восстанавливает приватную историю.
- **Смена пароля, отзыв всех сессий, подтверждение reset.** Другой контракт: `accountSecurity.ts#postEmpty` требует именно 204. Только для инициировавшего экрана с прежним поколением применяется `invalidateConfirmedBrowserSession`: force-переход в null, ожидание отмены `/me`, повторная проверка поколения и ревизии, затем запись `null` в кэш. Поздний результат ведёт к перепроверке, а не к выходу нового владельца. `INVALID_CREDENTIALS` при неверном текущем пароле не означает потерю сессии; неоднозначный результат обрабатывается через `shouldRecheckSession`. Reset-страница в layout effect удаляет query/fragment через `replace`, допустимое transient-значение держит в ref, не передаёт его в `returnTo`.
- **Устарел статус отчёта, а не авторизация.** `ScanDetailPage#recoverableStatusError` и `StatusSnapshotGuard` могут оставить ранее проверенный снимок **того же scope и объекта** при ограниченном классе временных ошибок GET, с предупреждением и без действий, требующих свежего статуса. Отказ доступа, ошибка идентичности или неизвестный код не получают такой fallback. Поздний poll не возвращает terminal-состояние в running. Эту политику нельзя распространять на `/me`, разрешение запуска, бюджет или согласие.
- **Навигация.** `safeAuthReturnTo` принимает только `/account`, `/scans`, `/scans/new`, `/scans/compare`, `/scans/timeline` и точный путь детали с допустимым UUID; иначе `/account`. Состояние ссылки передаёт только проверенный путь, не поисковую строку, фрагмент или произвольный адрес. Auth guard отвечает за представление и ссылки, не за выдачу серверного доступа.

## 3. Карта переноса: откуда читать и куда менять

Первый срез — переиспользовать существующие реализации через совместимые экспорты. Не создавать параллельный singleton сессии, второй `/me` или общий store со всем состоянием приложения. В таблице правая колонка — предложение, включая сознательные решения **оставить на месте**.

| Сейчас: `путь#символ` | Цель и ответственность |
|---|---|
| `src/main.tsx#createRoot`, `src/app/providers/AppProviders.tsx#AppProviders`, `#ReportPreferencesSync` | Оставить корень композиции; вынести только маршрутную подписку в `src/app/providers/ReportPreferencesSync.tsx`. Инициализация server-required до первого чтения остаётся в main-графе. |
| `src/shared/api/auth/demoAuth.ts#currentDemoUser`, `#submitDemoCredentials`, `#logoutDemoUser`; `src/shared/api/auth/accountSecurity.ts#postEmpty` | `src/shared/api/auth/browserAuthApi.ts` для cookie-вызовов аккаунта, совместимый экспорт из `demoAuth.ts`. Строгие схемы, особые статусы и сообщения security API оставить предметному клиенту. Не называть fixture реальным auth и наоборот. |
| `src/shared/api/auth/scanSession.ts#transitionScanSession`, `src/shared/api/auth/useScanSession.ts#useScanSession` | Одна реализация и одна подписка. Выделить рядом `src/shared/api/auth/sessionScope.ts` для сравнения снимков/создания scope; существующие read/subscribe/transition сначала не переносить. Низкоуровневые клиенты не импортируют страницу или роутер. |
| `src/features/scans/ui/LiveScanSession/LiveScanSession.tsx#LiveScanSession`, `src/pages/auth/DemoAuthPage.tsx#AuthPageScope` (два `queryFn`), `src/shared/api/auth/useSessionRecovery.ts#useSessionRecovery` | `src/features/auth/model/useBrowserSession.ts`: ключ и общее чтение с отменой, именованные профили наблюдения `entry/account/live`. Решение *что показывать* остаётся у экранов; эффект потери подтверждения при ошибке не подменяет GET. |
| `src/shared/api/auth/revalidateBrowserSession.ts#revalidateBrowserSession`, `#invalidateConfirmedBrowserSession`; `src/pages/auth/DemoAuthPage.tsx#authenticate`, `#secureAccount`; `src/pages/auth/PasswordResetPage.tsx#PasswordResetPage` | Первые два — единый механизм ревизий, оставить в shared. Оркестрацию POST + проверки вынести в `src/features/auth/model/sessionActions.ts`. Форма владеет жизнью операции, фокусом и navigate; reset сохраняет собственную логику очищения URL. |
| `src/app/routes/ScanRoutes.tsx#ScanRoutes`, `src/shared/api/auth/authReturnTo.ts#safeAuthReturnTo`, `src/widgets/layout/SiteLayout.tsx#SiteLayout` | Выделить группы маршрутов в `src/app/routes/scanRouteElements.tsx` с теми же элементами и ключами. Оставить проверку сырого returnTo в shared и фокус в layout. Не добавлять промежуточный redirect, auth-loader или лишний mount. |
| `src/features/scans/liveScanContext.ts#LiveContext`, `src/features/scans/ui/LiveScanSession/LiveScanSession.tsx#LiveScanSession` | `src/features/scans/model/scanAccess.ts`: собирать scope и scan transport из подтверждённого снимка; `LiveScanSession` оставляет у себя JSX гостя, ожидания и ошибки, remount по scope. |
| `src/shared/api/scans/scanTransport.ts#ScanTransport`, `#sameOriginScanUrl`; `src/shared/api/scans/httpScanTransport.ts#createAuthorizedScanTransport`; `src/shared/api/scans/fixtureScanTransport.ts#fixtureScanTransport`, `#unavailableScanTransport` | Оставить контракт и три реализации на местах. Фабрике в `scanAccess.ts` поручить выбор `live / fixture / unavailable` без глобального флага. Проверки владельца до запроса, после headers **и после чтения тела** остаются в сетевом клиенте, как и проверки receipt и SSE. |
| `src/pages/scans/ScanListPage.tsx#ScanListPage`, `src/pages/scans/ScanDetailPage.tsx#ScanDetailPage`, `src/pages/scans/ScanComparePage.tsx#demoTransport`, `src/pages/scans/ScanTimelinePage.tsx#demoTransport` | Потребители фабрики `scanAccess.ts`; сохранить отдельные fixture-наборы, ключи и ключи remount. В `useScanListPages` остаётся согласованность страниц, в detail — политика stale-снимка. Не заменять их общей обработкой ошибки auth. |
| `src/features/scans/create/useScanCreate.ts#useScanCreate`, `src/shared/api/scans/eligibilityClient.ts#EligibilityClient`, `src/shared/api/scans/pendingCreateIntent.ts#transitionPendingCreateSession` | Отдельный клиент допуска и прямое чтение подсказок в hook, а не только `ScanTransport`. Использовать общий предикат актуальности scope; версии поиска/submit и память намерений оставить у владельцев. Допуск перед действием не выводится из истории или подсказки. |
| `src/features/auth/accountBudget.ts#createAccountBudgetClient`, `src/shared/api/auth/chatConsent.ts#requestConsent`, `src/shared/api/preferences/reportPreferences.ts#requestCurrent` | Самостоятельные cookie-клиенты, не методы scan transport. Использовать `sessionScope.ts` для сравнения поколений; сохранить проверку subject в DTO, отмену, ограничения чтения бюджета, подтверждение PUT и правила устройства. |
| `src/shared/api/scans/llmChatClient.ts#createChatClient`, `src/shared/api/scans/llmSummaryClient.ts#createSummaryClient`, `src/shared/api/scans/llmUsageClient.ts#createUsageClient`, `src/shared/api/scans/advisoryTranslationClient.ts#createAdvisoryTranslationClient` | Клиенты отчёта отдельно от списка сканов: могут разделять проверку scope, но не парсеры, лимиты тела, stream lifecycle, таймауты или согласие. Не вызывать из bootstrap. `src/shared/api/scans/runtimeTransport.ts#RuntimeTransport` также отдельный клиент со своим `current`; `RuntimeScanPanel` определён, но не смонтирован деревом `ScanRoutes`. Не делать из него новый маршрут. |
| `src/admin-app/main.tsx#createRoot`, `src/admin-app/app/AdminApp.tsx#AdminApp` | Оставить статическим самостоятельным входом. Если появится отдельный контракт администрирования — отдельно решить, кто владеет его session/query client и какие операции разрешены. До этого не импортировать main auth, не реализовывать admin login «на будущее». |

### Два примера границы изменения

**1. Чтение `/me`. До — `src/features/scans/ui/LiveScanSession/LiveScanSession.tsx#LiveScanSession`, точный фрагмент:**

```ts
    queryFn: async ({ signal }) => {
      try {
        const user = await currentDemoUser(signal);
        if (signal.aborted) throw new Error('Проверка сессии отменена');
        transitionScanSession(user?.id ?? null, client);
        return user;
      } catch (error) {
        if (!signal.aborted) transitionScanSession(null, client, false, 'unverified');
        throw error;
      }
    },
```

**После, иллюстрация двух мест вызова, не существующий API:**

```tsx
// LiveScanSession
const session = useBrowserSession('live');
const { subject, generation } = useScanSession();
const userId = session.data?.id;
const access = useMemo(() => bindConfirmedScanAccess(userId, { subject, generation }),
  [userId, subject, generation]);
// AuthPageScope
const accountSession = useBrowserSession(mode === 'account' ? 'account' : 'entry');
const checking = accountSession.isPending || accountSession.isFetching || accountSession.isPaused;
```

Hook использует прежний ключ, тот же код обработки отмены/перехода и прежние опции для каждого профиля. `bindConfirmedScanAccess` не выполняет запрос и не подставляет transport при несовпадении владельца. В реализации мемоизировать по **id и поколению**, а не по смене ссылки на DTO при том же владельце; иначе фоновые проверки могут перезапускать эффекты транспорта. Этот hook не заменяет специальную ревалидацию с проверкой ревизий после POST.

**2. Logout. До — `src/pages/auth/DemoAuthPage.tsx#authenticate`, точный фрагмент после завершения POST:**

```ts
      const verified = await revalidateBrowserSession(queryClient);
      if (!current()) return;
      if (failure) setError(failure);
      else if (verified === undefined || (verified?.id ?? null) !== expectedSubject)
        setError('Сессия изменилась. Проверьте текущий аккаунт; автоматический переход отменён.');
      else {
        setPassword('');
        navigate(action === 'logout' ? '/login' : returnTo, { replace: true });
      }
```

**После, иллюстрация разделения команды и экрана:**

```ts
const result = await settleCookieAction(queryClient, { kind: 'logout' });
// Команда уже выполнила один POST и попытку свежего GET, даже если форма исчезла.
if (!current()) return;
if (result.kind !== 'verified-anonymous') return showActionFeedback(result);
setPassword('');
navigate('/login', { replace: true });
```

`verified-anonymous` здесь означает одновременно «POST без ошибки» и «текущий GET подтвердил null». Остальные исходы — ошибка POST, недоступная проверка, другой владелец или вытесненная операция; ни один не инициирует второй POST или переход. Переносить **оба** шага вместе. Навигацию нельзя зашивать в HTTP-клиент: тот не знает, существует ли ещё исходная форма.

## 4. Что взять из «примера хорошего проекта фронта»

Пути в этой таблице относительны к `пример хорошего проекта фронта/`. Сравниваем места вызова, а не установленные библиотеки или имена каталогов.

| Прочитанный пример | Полезно для диплома | Почему не копировать реализацию |
|---|---|---|
| `src/main.tsx` и `src/admin-app/main.tsx` → `src/shared/api/request-client.ts#configureApiAuth`; `#requestWithMode` | Точка входа явно назначает владельца транспорта; HTTP не знает о React-экране. Режимы **самого клиента примера** — `public` и `auth`, а не `main/admin`. | Обе точки входа подключают свой store/callback; `auth` добавляет Bearer, реагирует на 401, по умолчанию запросы с `include`. В дипломе browser auth и scans — относительные same-origin cookie-вызовы, а сбой `/me`, неверный пароль и scan 403 требуют разных решений. Не переносить заголовки, refresh URL, Kubb-клиент или глобальный logout-interceptor. |
| `src/features/auth/model/session/app-session-manager.ts#appSessionManager`, `use-auth-initialization.ts#useAuthInitialization` | Именованные действия сессии и одно место очистки — вместо ручного обновления кэша в каждой форме. | В примере persisted access token, ожидание hydration/refresh, локальный logout с очисткой всего query cache. Здесь cookie отзывает сервер; у формы аккаунта есть свежий `/me`, при переходе identity — точечная очистка и особые правила для неопределённого create intent. Выход из `ScanShell` отдельно чистит весь кеш. Не заводить Zustand-источник истины рядом с React Query. |
| `src/app/providers/router/RouterProvider.tsx#createAppRouter`, `middleware/auth-middleware.ts#authenticatedMiddleware`, `loader/userLoader.ts#userLoader`, `guard/DashboardAccessBoundary.tsx#DashboardAccessBoundary` (последние три под `src/app/providers/router/`) | Разделить получение пользователя, политику доступа и UI отказа. У loader примера пользователь уже подготовлен middleware. | Диплом не ждёт токен перед созданием роутера; вместо dashboard с `company_id` есть гостевой CTA, demo и проверка доступа к конкретному скану. Не копировать `/auth/*`, `guestOnly`, компанию/роль, redirect по одному кешированному признаку или миграцию всего роутера. |
| `src/admin-app/app/providers/router/AdminAppRouterProvider.tsx#AdminAppRouterProvider`, `src/admin-app/features/auth/model/session/admin-session-manager.ts#adminSessionManager` | У **реального admin примера** свой query client, граница маршрута и удаление приватных запросов. Это образец изоляции на случай будущего контракта. | Standalone admin примера делает свою инициализацию; наличие также `AdminWorkspaceProvider` в каталоге основного роутера само по себе не означает смонтированную ветку. В дипломе нет ни одного из этих сценариев: `admin.html` — каркас. Не переносить роли, refresh без access token или доступ основного пользователя в admin. |

## 5. Приёмка на синтетических данных

Использовать два вымышленных subject A/B, новый `QueryClient` на случай, `MemoryRouter`, управляемые Promise для `/me` и тела ответа, подставные `fetch`/`EventSource`. Для одного теста намеренно завершить старый Promise после abort. Проверять **DOM, scope, кэш и количество вызовов**; «перешли на другую страницу» недостаточно. Ловить любой неожиданный запрос, после каждого случая снимать подписки/таймеры, очищать тестовый кэш и изолировать модульное состояние. Никаких реальных cookie, ключей, писем, сканов или обращений к ИИ.

| Фикстура/порядок завершения | Обязательное наблюдение | Где закреплять |
|---|---|---|
| `/me` pending → 401; отдельно сеть/503 → ручной GET → A | До подтверждения нет email/истории/приватных чтений; 401 даёт приглашение войти, сбой даёт retry, ни одного logout POST. Account скрывается и при обычном фоновом GET. | `tests-vite/ui/AccountSessionPending.test.tsx`, `tests-vite/ui/scans/sessionLaunchRecovery.test.tsx`. Отдельно закрепить отсутствие remount у live при **обычном** refetch того же A. |
| Явная ревалидация A → B; первый GET приходит до/после второго вопреки abort | Пока кэш `/me` ещё хранит A, приватные дети уже скрыты. Ни DOM, ни subject, ни ключ `/me` не возвращаются к A; публичный контрольный ключ не удалён. | `tests-vite/ui/authRevalidationGate.test.tsx` проверяет обе реальные границы. |
| Поздний login/register/logout после перехода на другую форму; POST успешен, `/me` не совпал | Один POST, cookie перепроверяется; нет перехода/ошибки старого экрана на новом, `undefined` не выдаётся за гостя. Текущий logout с подтверждённым null ведёт на `/login`. | `tests-vite/ui/DemoAuthPage.test.tsx`, браузерная фикстура `tests-e2e/auth.demo.spec.ts`. |
| Security: неверный текущий пароль; отдельно 204; отдельно неясный результат reset | Детерминированная ошибка сохраняет форму; актуальный 204 гасит старую сессию; неоднозначность ведёт к проверке, не повтору записи. Ссылка сброса очищена; `returnTo` вне allowlist даёт `/account`. | `tests-vite/ui/task54AuthSecurity.test.tsx`, `tests-vite/ui/scans/sessionLaunchRecovery.test.tsx`. |
| Старые тело GET / подсказка SSE / результат чтения бюджета приходят после A → B или A → выход → A | Поздние данные и ошибки не попадают в новый scope; старый поток закрывается, подсказка не заменяет статус, бюджет не превращается в «полный» при сбое. | `tests-vite/ui/scans/scanTransport.test.ts`, `tests-vite/ui/accountBudget.test.tsx`, `tests-vite/ui/scans/scanComparisonScope.test.tsx`. Добавить сквозной случай с fake SSE для повторного A у guard. |
| `/me` A, список 403; отдельно временная ошибка уже проверенного статуса | Отказ — не пустой список и не logout; временно устаревший отчёт помечен, cancel недоступна, ответ другого id/владельца не удерживается. | `tests-e2e/auth.demo.spec.ts`, `tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx`. |
| Намерение создания → потеря подтверждения → A / B / подтверждённый гость | В первом случае только ручное продолжение с прежним ключом и новым подтверждением, в остальных намерение недоступно/удалено. Нет второго автоматического запуска. | `tests-vite/ui/scans/sessionLaunchRecovery.test.tsx`. |
| Настройки: поздний PUT A; storage недоступен; main без активной sync; отдельно standalone | Никакого разрешения из старого ответа, неподтверждённой локальной записи или пересланного storage-события. Остановка sync не включает standalone; PUT согласия не повторяется. | `src/shared/api/preferences/reportPreferences.remote.test.tsx`, `src/shared/api/preferences/reportPreferences.test.tsx`, `src/shared/api/auth/chatConsent.test.ts`. |
| Публичное demo, изолированная страница без context, статический admin | В demo — fixture-данные без приватного API/SSE; без context — недоступно, не demo; в admin нет `/me`, scan API или приватного DOM. | В `auth.demo.spec.ts` есть гостевой сценарий. **Добавить** компактный fixture-тест матрицы режимов и smoke для `AdminApp`; такой единый test target в конфиге не задан. |

**Команды для последующей реализации**, из корня `diplom`, с уже установленными зависимостями. В рамках этой главы не выполнялись. `vitest.config.ts` задаёт `jsdom` и включает как `tests-vite`, так и colocated-тесты в `src`; не нужно передавать браузерные `.spec.ts` в Vitest.

```sh
pnpm exec vitest run tests-vite/ui/authRevalidationGate.test.tsx tests-vite/ui/AccountSessionPending.test.tsx tests-vite/ui/DemoAuthPage.test.tsx tests-vite/ui/task54AuthSecurity.test.tsx
pnpm exec vitest run tests-vite/ui/scans/sessionLaunchRecovery.test.tsx tests-vite/ui/scans/scanTransport.test.ts tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx tests-vite/ui/scans/scanComparisonScope.test.tsx
pnpm exec vitest run tests-vite/ui/accountBudget.test.tsx tests-vite/ui/ReportPreferencesRevalidation.test.tsx src/shared/api/preferences/reportPreferences.remote.test.tsx src/shared/api/preferences/reportPreferences.test.tsx src/shared/api/auth/chatConsent.test.ts
pnpm typecheck
```

Для будущего отдельного браузерного прогона на фикстурах: `pnpm exec playwright test --config tests-e2e/playwright.config.ts auth.demo.spec.ts`. Файл явно входит в `testMatch`; в конфиге задан запуск локального Vite на `127.0.0.1:4178` без переиспользования сервера. Перед первым прогоном проверить `webServer.cwd` и путь к тестовому конфигу Vite (нюанс в [общем плане, §7](sol-frontend-refactor.md)). `tests-e2e/report-task-39.vite.config.ts` отключает envDir и proxy; fixture в `auth.demo.spec.ts` перехватывает API, блокирует неожиданные маршруты и WebSocket. **Это запуск UI, не статическая проверка**; не выполнять при запрете на запуск. Сборочные команды `pnpm build` и `pnpm build:admin` проверяют разные входы, но не доказывают авторизацию. Интеграция реальной cookie, межвкладочная серверная ревокация и серверный доступ к объекту здесь не квалифицируются.

## 6. Порядок работ и откат

| Шаг | Что сделать и когда двигаться дальше | Что откатывать при расхождении |
|---|---|---|
| 1. Зафиксировать поведение | Начать с матрицы выше: фон против явной ревалидации, A → A нового входа, поздняя мутация, demo/unavailable/admin. Записать ожидаемые последовательности GET/POST и видимость панелей; не использовать снимки реальных данных. | Только новые фикстуры, если ошибочна сама спецификация; расхождение обсуждать до изменения приложения. |
| 2. Объединить чтение | Ввести общий ключ и hook, переключить `LiveScanSession`, затем `AuthPageScope` с отдельными опциями. Сохранить экспорт старых модулей, один экземпляр поколения и один query key. Критерий — прежние ритм запросов, фокус и моменты закрытия UI. | Вернуть конкретному наблюдателю его прежний `queryFn`/опции. Не держать два наблюдателя как «страховку». |
| 3. Отделить команды cookie | Перенести login/register/logout; отдельно security/reset, не меняя правила 204 и ранней очистки URL. Проверить обе очередности старого ответа, двойной submit, уход со страницы, неуспешный `/me`. | Вернуть оркестрацию соответствующему экрану; сохранять cancel-before-cache-write и проверки ревизии. Не откатывать данные пользователя и не повторять POST. |
| 4. Выделить выбор доступа к сканам | Вынести привязку scope/transport, затем по одному перевести list/detail/compare/timeline. Сохранить текущие query keys, ключи remount, наборы демо и cleanup. Отдельно проверить create/eligibility и считыватели аккаунта на тот же предикат актуальности. | Переключить один потребитель обратно на прежнюю фабрику/контекст; при изменении прав, SSE или stale-поведения остановить перенос. Не лечить расхождение подстановкой fixture. |
| 5. Упростить композицию | Только после эквивалентности чтений вынести группу route elements и `ReportPreferencesSync`. Проверить прямой вход, not-found, reset, фокус/ошибку загрузки, обе сборки. Admin оставить без зависимости от приватной инициализации main. | Вернуть прежнюю разметку `ScanRoutes` и подписку в `AppProviders`; не менять URL, proxy, cookie, storage-формат или backend. |

**Критерий завершения:** для каждой строки матрицы известны владелец результата, условие его отображения и событие, после которого он больше не применим. Если после замены маршрута, поколения или формы нельзя доказать, кому принадлежит ответ, UI не показывает его и не совершает действие от имени нового владельца.
