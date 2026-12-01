# План Сола: типизированный API фронтенда без потери браузерного контракта

**Первый переход — только чтение страницы истории: `GET /api/v1/browser/scans` внутри `ScanTransport.listPage`.** Kubb может владеть методом, путём, параметрами и типом ответа. Допуск к данным, проверка фактического JSON, преобразование в модель экрана, ключи кеша и решение о следующем запросе остаются у диплома. Пользователь должен получить ту же страницу с теми же состояниями и тем же числом запросов. Перенос всех `fetch` в один клиент не является критерием успеха.

**Состояние шага 3:** [OpenAPI](../../contracts/browser/openapi.json), [конфиг Kubb](../../kubb.config.ts), `pnpm api:generate`, `pnpm api:check` и generated-клиент для одного GET добавлены. Схема проверяется против ответов [браузерного HTTP-теста](../../server/api/src/scans/browser-scans.list.http.test.ts); `listPage` всё ещё использует старый транспорт. Ниже описаны исходный контракт и следующий этап переключения. Все пути, кроме явно помеченного примера, даны от корня `diplom`. Внутренний API, обработка образов и инфраструктура в SDK не входят.

## 1. Где сегодня находится контракт

| Вопрос | Источник в дипломе | Что из него нельзя заключить |
|---|---|---|
| Какой HTTP-запрос принимает приложение? | `server/api/src/app.module.ts`, регистрация обоих контроллеров в `scans/scans.module.ts`, декораторы в `scans/browser-scans.controller.ts` и обработка в `scans/scans.service.ts` (здесь и далее серверные модули — под `server/api/src/`). Для доступа — `llm/browser-identity.ts`. | `@Get()` и `@Query('limit') limit?: string` не описывают формат ответа, предел `limit`, авторизацию или все варианты ошибки. Наличие соседнего маршрута не делает его браузерным. |
| Что действительно выдаётся наружу? | Возвращаемый объект сервиса/проекции и HTTP-тесты **конкретного** контроллера. Например, `ledger/ledger.ts:1468–1487` формирует страницу, `scans/browser-scans.http.test.ts` проверяет доступ по cookie. | `ledger/schema.ts` — модель таблиц Drizzle/SQLite. Столбцы `subject`, `idempotencyKey` и внутренние последовательности не становятся полями ответа. TS-тип возвращаемого объекта тоже не валидирует сеть. |
| Что принимает браузер и что видит экран? | `src/shared/api/scans/scanTransport.ts`: Zod-схемы входного JSON, дополнительные проверки и проекции. `httpScanTransport.ts`: HTTP и классификация ошибок. `src/features/scan-history/model/useScanListPages.ts`: правила объединения страниц. | Схема Zod здесь действительно есть, но она на стороне потребителя. Она не доказывает, что сервер возвращает все допустимые ею значения. `ScanSummary` — не HTTP DTO. |
| Есть ли вход для генератора? | В `package.json` и `pnpm-lock.yaml` есть Kubb 4.x (CLI/core разрешены в `4.36.2`), плагины TS/client/OAS/React Query/Zod, уже есть React Query и `openapi-fetch`. В пилоте один локальный `kubb.config.ts` и один браузерный OpenAPI-документ; остальная поверхность API не описана. В `server/api/package.json` нет `@nestjs/swagger`. | Установленный генератор не равен спецификации. `docs/TZ.md`, раздел «Предлагаемый контракт реализации», — требования; `server/api/README.md` — описание, отчасти про JWT API. Ни один из них не является OpenAPI. Схемы и generated-код из примера — от другого продукта. |

При расхождении нужно назвать обе стороны и добавить узкую проверку. Не надо достраивать «полную схему сервера» из имен экранов, тестовой фикстуры, снимка одного ответа или колонок БД.

## 2. Инвентарь браузерных операций и решение о генерации

В таблице `A` = `/api/v1/auth`, `S` = `/api/v1/browser/scans`, `L` = `S/:scanId/llm`, `R` = `/api/v1/browser/runtime`. Это сокращения в тексте, не переменные окружения. Решение относится к указанному слою операции: даже у подходящего GET генерация клиента не означает генерацию поведения экрана.

| Группа и фактический HTTP | Владельцы сегодня: браузер ↔ сервер | Что генерировать / что оставить и почему |
|---|---|---|
| История и состояние: `GET S`, `GET S/:scanId` | `httpScanTransport.ts`, `useScanListPages.ts`, `ScanListPage.tsx`, `ScanDetailPage.tsx` ↔ `BrowserScansController` → `ScansService` | **Сейчас:** только спецификация и клиент GET списка для `listPage`. Совместимый `list()` с обходом страниц по 100, статусы и обновление активных строк не переписывать. **Позже:** DTO статуса после фиксации вариантов `result`, `perCheck`, progress; согласование снимков оставить ручным. |
| Отчёты: `GET S/:scanId/results`, `/sbom`, `/vuln`, `/sbom/dependencies` (последние три — также относительно `S/:scanId`) | `httpScanTransport.ts`, `scanTransport.ts`, `reportView.ts`, `scanDependencies.ts`, `ScanReportSections.tsx`, `CursorReportPager.tsx` ↔ браузерный контроллер, `scans/report-query.ts`, `scans/report-page.ts`; `scans.report.http.test.ts`, `scans.sbom-dependencies.http.test.ts` | Позже — параметры и DTO **по одному виду/версии**, после сверки legacy и report view. Оставить проекцию безопасных полей, различие «не проверено / проверено с нулём», согласованность графа, сброс устаревшего курсора. Сравнение и экспорт SBOM используют чтение сохранённых данных, а не новый серверный endpoint по имени кнопки. |
| Поиск и проверка выбора в форме: `GET S/images`, `POST S/images/eligibility` | Прямой `fetch` в `features/scans/create/useScanCreate.ts`; `shared/api/scans/eligibilityClient.ts` ↔ `BrowserScansController.searchImages/eligibility` | После пилота можно описать query/body/response. Поисковое поколение, курсор, отмена, объединение одинаковых запросов, свежая проверка и пауза по 429 остаются в контроллере формы. Подсказка в кеше не является разрешением на действие. |
| Изменение состояния: `POST S`, `POST S/:scanId/cancel` | `httpScanTransport.ts`, `pendingCreateIntent.ts` ↔ `BrowserScansController.create/cancel` | Пока вручную. Даже типизированная квитанция 202 не даёт нового адреса для последующего GET браузера. Сохранить привязку ключа идемпотентности к намерению, проверку квитанции, обработку неопределённого результата; никаких автоматических повторов записи. |
| События: `GET S/:scanId/events` | `httpScanTransport.ts` (`subscribeEvents`), `ScanDetailPage.tsx` ↔ `BrowserScansController.events` | Оставить native `EventSource`: открытие, `Last-Event-ID`, ограниченное переподключение, закрытие при смене владельца. Событие — повод перечитать снимок, не JSON-ответ для `useQuery` и не новое значение статуса. |
| Аккаунт: `GET A/me`, `GET A/password-reset/status`; `POST A/register`, `/login`, `/logout`, `/change-password`, `/revoke-all`, `/password-reset/request`, `/password-reset/confirm` (относительно `A`) | `shared/api/auth/demoAuth.ts`, `accountSecurity.ts`, `revalidateBrowserSession.ts` ↔ `auth/auth.controller.ts`, `auth/auth.http.test.ts` | Небольшие GET — следующие кандидаты, но не менять общий gate сессии вместе со списком. Например, `currentDemoUser` трактует **только** 401 как гостя; сетевой сбой не означает выход. Записи, смену сессии, 202/204 и сообщения формы пока оставить ручными; пароли и токены не попадают в ключи и диагностику. |
| Предпочтения, согласие, бюджет: `GET/PUT A/report-preferences`, `GET/PUT A/chat-consent`, `GET A/ai-usage` | `shared/api/preferences/reportPreferences.ts`, `shared/api/auth/chatConsent.ts`, `features/auth/accountBudget.ts` ↔ `auth/auth.controller.ts`, `auth/account-llm-usage.controller.ts`; HTTP-тесты `report-preferences` и `chat-consent` | В дальнейшем — wire DTO и простое чтение. Ревизия, проверка subject, конфликт записи согласия, уведомление между вкладками и локальные разрешения устройства остаются отдельно. Локальные разрешения не добавлять в общий PUT. Бюджет имеет варианты `available`, собственные проверки и ограничения чтения. |
| Сводка и использование: `GET L/context`, `/readiness`, `/usage`, `/summary`; `POST L/summary` | `llmSummaryClient.ts`, `llmUsageClient.ts` ↔ `llm/llm.controller.ts`, в т. ч. `existingSummary/writeSummaryResponse` | Сначала документировать; DTO чтений — после проверки вариантов доступности, данных и заголовков. GET сохранённой сводки и POST получения сводки **не взаимозаменяемы**. Сроки ожидания, привязку к отчёту, разрешение на действие и проверку признака хранения не заменять обычным query-хуком. |
| Чат и перевод: `GET L/history`, `/chat/context`, `/chat/usage`; `POST L/chat`, `/history/decision`; `GET L/translation/context`, `/translation/readiness`; `POST L/translation` | `llmChatClient.ts`, `llmChatContract.ts`, `advisoryTranslationClient.ts` ↔ `llm/llm.controller.ts`, `llm/translation.controller.ts`; напр. `llm/tests/history-passivity.http.test.ts` | Не генерировать потоковый транспорт: в чате возможен `application/x-ndjson`, есть лимиты байтов, отмена и проверка формата. Пассивное чтение истории не отправляет сообщение или решение. Позже — проверенные структуры JSON; согласие, дедлайны и показ безопасной ошибки остаются предметными. |
| Runtime UI: `GET R/capabilities`, `/targets`, `/captures`, `/captures/:id`; группы POST для согласия/отзыва, импорта, capture/отмены и связи с образом | `runtimeTransport.ts`, `RuntimeScanPanel.tsx` ↔ `runtime/browser-runtime.controller.ts`. Контроллер также объявляет `GET captures/:id/results` и `GET captures/:id/events`; это само по себе не доказывает, что панель их вызывает. | Отдельная область, **не включать в первый snapshot**. Даже чтение проверяет владельца, размер и целостность через `server/runtime/src/contract` и `runtime-json`; специальный ввод сохраняет исходные байты. Не заменять на общий `response.json()` или generated mutation. |
| Демо, недоступный транспорт, локальные модели экрана, admin-заглушка; отдельно JWT `/api/v1/scans` | `fixtureScanTransport.ts`, `scanComparisonFixture.ts`, `src/admin-app/app/AdminApp.tsx`; JWT — другой `scans/scans.controller.ts` | Не генерировать. У фикстуры нет HTTP-метода и cookie; совпадение TS-интерфейса не должно включать сеть. Не создавать admin API «на будущее» и не выдавать браузеру клиент внутреннего маршрута. |

Имена файлов клиентов без префикса в строках про отчёты, runtime и ИИ относятся к `src/shared/api/scans/`. Граница расширения: **доказаны метод, адрес, доступ, success/error и реальный потребитель — тогда добавляем операцию**, а не наоборот.

## 3. Что взять из «примера хорошего проекта фронта»

Пути в этом разделе — внутри `пример хорошего проекта фронта/`. Это пример устройства кода, не поставщик спецификации или настроек диплома.

1. `kubb.config.ts`: `defineConfig` читает `VITE_OPEN_API_SCHEMA_PATH` через `loadEnv`; `output.clean: true` применяется к `src/shared/api/kubb`. `pluginOas({ validate: true })`; TS — типы, даты как строки, неизвестное как `unknown`; `pluginClient` — функции, объект параметров, `dataReturnType: 'full'` и `importPath: '@/shared/api/request-client'`. `pluginReactQuery` выпускает запросы для GET и мутации для записей, без suspense/infinite; `pluginZod` выпускает схемы. **Наличие** Zod-файлов не означает, что каждый generated GET их вызывает.
2. Реальный вызывающий код: `src/features/auth/model/api/users/use-current-user.ts` → `useAuthenticationReadUserMeApiV1AuthUsersMe<CurrentUser>({ client: kubbAuthClientConfig, query: { meta: { authScope: 'private' }, select: response => response.data } })`. Фича задаёт выбор данных, перевод ошибки и внешний интерфейс `useCurrentUser`.
3. `src/shared/api/kubb/hooks/useAuthenticationReadUserMeApiV1AuthUsersMe.ts` → `queryOptions` с ключом `[{ url: '/api/v1/auth/users/me/' }]` → `queryFn` передаёт `signal` функции `authenticationReadUserMeApiV1AuthUsersMe`. В `kubb/client/authenticationReadUserMeApiV1AuthUsersMe.ts` она действительно вызывает подставленный `client` с `method: 'GET'` и этим URL; `kubb/types/AuthenticationReadUserMeApiV1AuthUsersMe.ts` задаёт `200 = UserPublicDTO`. Это вызов через generated hook, а не только импорт типа.
4. `src/shared/api/kubb-client-config.ts` подставляет `kubbAuthRequestClient` из `request-client.ts`. Тот собирает URL, query и тело, передаёт signal в `fetch`, на успехе возвращает `{ data, status, statusText, headers }`, на неуспехе строит ошибку. В auth-режиме использует Bearer и обработчик 401. В диплом переносится **порт для подмены HTTP-клиента**, но не Bearer, не refresh, не внешний base URL, не превращение `null` в строку `'null'` в query и не показ серверного `detail`. Даже похожий GET пользователя в дипломе имеет другой путь: `/api/v1/auth/me`.

## 4. Первый GET, от кнопки «Загрузить ещё» до модели строки

**Единица миграции — один метод live-транспорта, не замена хука страницы.** История читает уже сохранённые сведения; ей не нужны ни команды, ни поток, ни обращения к внешнему сервису. У `listPage` есть и другие потребители: `ScanComparePage.tsx` и `ScanTimelinePage.tsx` используют `useScanListPages` без активного обновления, `features/scans/create/findActiveScan.ts` читает первую страницу. Это граница регрессии даже при неизменном JSX.

**Вызов.** В `src/features/scans/LiveScanSession.tsx:42–71` подтверждённая сессия создаёт live-транспорт с проверкой поколения. В `src/pages/scans/ScanListPage.tsx:75–106` выбран live/fixture/unavailable, дочерний компонент перемонтируется при изменении scope. В `useScanListPages.ts:48–71` запрос идёт в `transport.listPage(cursor, signal)`; только для транспорта без этого метода есть fallback к `list`. Функция `list()` в live-клиенте — *другой сценарий*: читает страницы по 100, с пределом на обход; историю так загружать нельзя.

**На проводе и на сервере.** Для первой страницы запрос в точности `GET /api/v1/browser/scans?limit=50`; для следующей, например, `?limit=50&cursor=100%3A90`. Ни тела, ни `subject`, ни Bearer. Сессионную cookie `demo_session` с `HttpOnly` отправляет браузер. `BrowserScansController.list` (`scans/browser-scans.controller.ts:64–68`) ставит `Cache-Control: no-store`, получает `cursor`, `limit` как строки и делегирует `scans.list(this.identity(req), cursor, limit)`. `browserIdentity` проверяет допустимость браузерного запроса и пользователя; `ScansService.list` требует `scan:list`, принимает десятичный limit 1…100 без ведущего нуля (по умолчанию 50). Курсор — две положительные десятичные части до 15 цифр, `bound:last`; помимо формата проверяются безопасные целые и `last <= bound + 1`. Ошибка пагинации — 400 с `{ errorCode: 'INVALID_PAGINATION' }`; отсутствие ledger — 503 `SCANNER_UNAVAILABLE`. Владелец берётся из сессии, не из query.

**Форма успеха.** `ScanLedger.list` выбирает только строки владельца, ограничивает выборку границей первой страницы, упорядочивает по последовательности создания, возвращает публичные поля и обязательный `nextCursor`. Дату, которой нет после преобразования в UTC, сервер **не включает**. На стороне браузера это проходит через `assertPlainWire` → `wireList.parse` → `parseCurrentList` → дополнительные проверки `listPage` → `ScanListPage` (тип данных, не React-компонент).

| Поле | По фактической проекции и проверкам | Что получает UI |
|---|---|---|
| `scans` | Обязательный массив; `[]` с `nextCursor: null` — успешная пустая история. `parseCurrentList` отклоняет более 100 строк, `listPage` — более 50. | Подтверждённая страница. Не подставлять `[]` при 401, 503 или сломанном JSON. |
| `scanId`, `state` | UUID и wire enum `queued`, `running`, `completed`, `partial`, `failed`, `cancelled` (`wireStatus.shape.state`). Проверяется уникальность ID. `cancelling` есть в модели интерфейса, но **не** в этом wire enum. | Идентичность строки и подпись состояния. Неизвестный статус не заменять ближайшим известным. |
| `digest`, `platform`, `targetLabel` | Обязательные: `sha256:` + 64 строчных hex, литерал `linux/amd64`, строка подписи. Проверки в `wireList` используют non-optional схемы digest/platform из `wireStatus`. | Только публичные поля. Подпись не служит URL, по которому клиент делает запрос. |
| `createdAt` | Необязательная строка UTC (`z.iso.datetime().optional()`), не nullable. Невалидная дата не становится «сейчас». | Ключ либо отсутствует, либо содержит строку. Не конвертировать автоматически в `Date`. |
| `nextCursor` | **Обязательный**, `string \| null`; `null` завершает обход. Пустая страница с продолжением, другой `bound` или неуменьшающийся `last` недопустимы. В **запросе** первой страницы параметр, наоборот, отсутствует. | Кнопка следующей страницы работает только с подтверждённым курсором. Не посылать `cursor=null`, `cursor=` или двойное кодирование `%253A`. |
| `percent` | Такого поля нет в проекции сервера. `parseCurrentList` явно добавляет `percent: null`; внутренние/лишние свойства не копируются. | «Прогресс неизвестен», не `0` и не `100`. Сырой JSON, включая лишние поля, не попадает в кеш. |

**Чем эта цепочка подтверждена, а чем — нет.** `scans/browser-scans.http.test.ts` проверяет на браузерном пути 401 без сессии, 403 при запрете, 200 для допущенного владельца с пустым списком, в том числе отказы при смене доступа. `scans/scans.list.http.test.ts` проверяет поля непустой строки, ISO-дату, две страницы, изоляцию и `INVALID_PAGINATION`, но делает это на **`/api/v1/scans` с JWT**, через тот же `ScansService.list`. Это свидетельство поведения общей проекции, не полный тест cookie-маршрута. Фронтовые `tests-vite/ui/scans/scanTransport.test.ts`, `websiteBList.test.tsx`, `scanListReloadRetry.test.tsx` закрепляют отбрасывание лишних полей, URL продолжения, несогласованные курсоры, ошибку дозагрузки, поздний ответ и фокус. **Связка перед переключением:** `browser-scans.list.http.test.ts` теперь сверяет пустую, непустую и последнюю страницы, заголовок, диапазон limit, ошибку 400 и изоляцию владельцев непосредственно на браузерном маршруте относительно локального OpenAPI. Вариант без `createdAt` проверен на проекции фикстуры, не на сохранённом снимке; тела 401/403/503 не зафиксированы в OpenAPI.

### Изменение в коде: сохранить границу `listPage`

Сейчас — дословное ядро `src/shared/api/scans/httpScanTransport.ts:110–119`, внутри `createAuthorizedScanTransport`:

```ts
async listPage(cursor, signal) {
  const previous = cursor === undefined ? undefined : parseScanListCursor(cursor);
  const path = `${BROWSER_SCANS_PATH}?limit=50${cursor === undefined ? '' : `&cursor=${encodeURIComponent(cursor)}`}`;
  const page = parseCurrentList(await request(path, signal));
  if (page.scans.length > 50) throw new ScanListIdentityError();
  if (page.nextCursor !== null) {
    const next = parseScanListCursor(page.nextCursor);
    if (previous && (next.bound !== previous.bound || next.last >= previous.last)) throw new ScanListIdentityError();
  }
  return page;
},
```

Цель — **предлагаемый** `operationId: listBrowserScans`, Kubb с `paramsType: 'object'` и полным ответом. Функция `listBrowserScans` уже сгенерирована; `sessionBoundClient` — следующий шаг, адаптер текущей политики `request`, замкнутый на ту же сессию. Сам generated-клиент проверяется с подставным портом без сети. В том же методе заменить **только** создание `path` и строку чтения:

```ts
const response = await listBrowserScans(
  { params: { limit: 50, ...(cursor === undefined ? {} : { cursor }) } },
  { client: sessionBoundClient, signal },
);
const page = parseCurrentList(response.data);
```

Проверка `previous` остаётся *до* вызова; лимит 50 и обе проверки продолжения — *после* него, без изменений. В запрос передаётся исходная строка курсора, кодирование делает только адаптер. Generated DTO — обещание компилятора о wire-форме; `parseCurrentList(unknown)` остаётся границей недоверенного ввода и адаптером в `ScanListPage`. Ни `response as ScanListPage`, ни `select: r => r.data` вместо парсера здесь не эквивалентны исходному коду. Так сравниваются две реализации **одного** запроса, не два запроса при каждом открытии.

### Транспорт, ошибки и кеш — критерии эквивалентности

- **Порт.** Generated функция передаёт `{ method, url, params, signal }` в Kubb-совместимый `Client`; ручной адаптер формирует только разрешённый относительный браузерный URL, сериализует `limit` и необязательный `cursor` один раз. Не принимает другой origin, внутренний `/api/v1/scans`, произвольный base URL или адрес из квитанции. Для пилота: GET без тела, `credentials: 'same-origin'`, `cache: 'no-store'`, `redirect: 'error'`, исходный `AbortSignal`. При успехе сохраняет `data/status/statusText/headers` для вызывающего кода; в Query возвращается лишь проверенная проекция. Не оборачивать старый `request(): Promise<unknown>` фиктивными статусом 200 и пустыми заголовками: взять их из настоящего `Response`.
- **Сессия и отмена.** Проверять актуальность до `fetch`, после заголовков и после асинхронного чтения тела (в том числе тела ошибки); отменённый либо поздний ответ не публиковать. В `LiveScanSession` `currentSubject()` возвращает `null` при смене поколения даже у того же пользователя. Не заменять эту проверку сравнением только `userId`. Сетевую отмену не выдавать за HTTP-отказ; в пилоте нет нового таймера, retry или фонового запроса.
- **Ошибки не унифицируются до строки.** В `httpScanTransport.request` 401/403 → `ScanAccessError`, 404 → `ScanNotFoundError`; 400/409/429/503 проходят через `scanResponseError`, остальные неуспехи → общая безопасная ошибка. Это *общая политика клиента*, не список статусов, которые обещает GET списка. Для 429 в поддерживаемых операциях проверяются и допустимый код, и согласованность `Retry-After` с `retryAfterSeconds` (1…60); при ненадёжном значении не выполнять немедленный retry. Для отчётов отдельно существуют `ReportQueryError`, `ReportCursorResetError`, `ReportViewContractError`. Не показывать `detail`/сырой текст ответа и не заменять ошибку контракта валидным пустым DTO. `204` на записях аккаунта — отсутствие тела, не `{}`; не заводить глобальное правило «любой 401 = null».
- **HTTP-кеш и кеш приложения различны.** `no-store` не изолирует TanStack Query. Нынешний ключ страницы: `[...scope, 'list-pages', instance, generation.current, 'page', cursor ?? null]`, где `scope = ['live-scans', sessionGeneration, userId]`; `instance` — `useId()`, внутреннее поколение страницы увеличивается при загрузке с начала. Сентинел `null` в ключе допустим и **не отправляется в query**. Для обновления строки — тот же префикс, затем `'active', scanId` вместо `'page', cursor`. `fetchQuery`: `staleTime: 0`, `gcTime: 0`, `retry: false`, `networkMode: 'always'`. Не добавлять второй кеш с generated ключом «только URL». `transitionScanSession` отменяет/удаляет префикс `['live-scans']`, не очищает всё приложение; demo использует другой scope.
- **UI владеет цепочкой страниц.** `useScanListPages` проверяет курсор относительно подтверждённого снимка, дубликаты ID между страницами и циклы. При обычном сбое следующей страницы уже подтверждённые строки остаются, повтор — по действию пользователя. При `ScanAccessError` экран скрывает закрытые данные; ошибка не рисуется как пустая история. Активные строки текущего снимка обновляются отдельно (до пяти за такт в 2 с), не через повторный обход истории. Сохранить существующие состояния загрузки, объявления для скринридера и передачу фокуса. Для будущих отчётов ключ также включает вид и нормализованные фильтры, идентичность отчёта, курсор (`ScanReportSections.tsx`, `CursorReportPager.tsx`); у списка и отчёта нет универсального ключа «страница N».

## 5. Как получить собственный локальный OpenAPI snapshot

1. **Зафиксировать охват.** Владелец серверного контракта сверяет один browser GET с обработчиком, сервисом, сериализатором и отрицательными тестами; владелец UI сверяет `listPage` и парсер. Завести ровно одну запись в allowlist: метод, путь, стабильный `operationId`, доступ по cookie, параметры, success/error, ссылки на тесты. Остальное пометить «не описано», а не подставлять универсальные `object`/`any`. Не скачивать Swagger с окружения и не запускать весь Nest ради `paths`.
2. **Описать проверенное, а не извлечь типы из SQLite.** Предложение: небольшие декларативные фрагменты под `server/api/contracts/browser/` как редактируемый источник; из них чистая локальная сборка без bootstrap/БД/сети выпускает коммитимый `contracts/browser/openapi.json` (OpenAPI 3.0.3). Для пилота также допустим один фрагмент на весь документ; не поддерживать вручную две копии. В `securitySchemes` описать cookie-сессию (`type: apiKey`, `in: cookie`, `name: demo_session`), применить `security` к операции. Это документация браузерного механизма, не предложение читать или выставлять cookie из JS. В `200` указать `application/json`, `Cache-Control`, обязательные `scans/nextCursor`, публичный тип строки списка. Отдельно 400 с проверенным кодом, 401/403 по политике доступа, 503 при недоступности; не навязывать всем ошибкам одно точное тело без подтверждения. Не включать реальные пользовательские данные или внутренние поля в примеры.
3. **Зафиксировать null/omit в исходной декларации.** Ниже иллюстрация двух частей будущего документа, *не* существующая схема и не полный OAS-файл:

   ```yaml
   # parameters у GET /api/v1/browser/scans
   - { name: limit, in: query, required: false, schema: { type: integer, minimum: 1, maximum: 100, default: 50 } }
   - { name: cursor, in: query, required: false, schema: { type: string, pattern: '^[1-9][0-9]{0,14}:[1-9][0-9]{0,14}$' } }
   ```

   ```yaml
   # components.schemas.BrowserScanListPage
   type: object
   required: [scans, nextCursor]
   properties:
     scans: { type: array, maxItems: 100, items: { $ref: '#/components/schemas/BrowserScanListRow' } }
     nextCursor: { type: string, nullable: true, pattern: '^[1-9][0-9]{0,14}:[1-9][0-9]{0,14}$' }
   ```

   У `BrowserScanListRow` обязательны пять полей идентичности/состояния/цели из таблицы выше; `createdAt: {type: string, format: date-time}` вне `required`, без `nullable`. Уточнить допустимый UTC-формат существующей проверкой. Не включать `percent` в wire DTO. OAS описывает допустимые значения параметров; сервер по-прежнему проверяет их текстовое представление. Равенство границ между двумя ответами или запрет публикации данных прежнего владельца одной JSON Schema не доказать. Не вводить строгий отказ на лишние поля в браузере там, где он сейчас их безопасно отбрасывает.
4. **Сначала snapshot и неиспользуемая генерация, затем потребитель.** Предлагаемый минимальный корневой `kubb.config.ts` ниже. Вход — только проверенный локальный файл; в нём физически один путь и один метод. `clean` разрешён лишь в каталоге, целиком принадлежащем генератору. Адаптер, тесты, `scanTransport` и фикстуры — снаружи.

   ```ts
   import { defineConfig } from '@kubb/core';
   import { pluginOas } from '@kubb/plugin-oas';
   import { pluginTs } from '@kubb/plugin-ts';
   import { pluginClient } from '@kubb/plugin-client';

   export default defineConfig({
     name: 'diplom-browser', root: '.',
     input: { path: './contracts/browser/openapi.json' },
     output: { path: './src/shared/api/generated/browser', clean: true },
     plugins: [
       pluginOas({ validate: true }),
       pluginTs({ output: { path: 'types' }, enumType: 'asConst', dateType: 'string',
         syntaxType: 'type', unknownType: 'unknown', emptySchemaType: 'unknown' }),
       pluginClient({ output: { path: 'client' }, clientType: 'function', operations: true,
         paramsType: 'object', pathParamsType: 'object', dataReturnType: 'full',
         importPath: '@/shared/api/browser/request-client' }),
     ],
   });
   ```

   `@/shared/api/browser/request-client` — **предлагаемый** модуль с `Client`, `RequestConfig`, `ResponseConfig`, `ResponseErrorConfig` и совместимым default export, без рабочего транспорта вне разрешённого session scope. Сверить импорты с реально полученным кодом. В пилоте **не нужны** generated React Query и Zod: планировщик запросов и проверенный парсер уже есть. Следующий кандидат на `pluginReactQuery`, разбор существующего cache shape и критерии выбора hook vs client показаны на `GET /api/v1/auth/password-reset/status` в [общем плане, §5](sol-frontend-refactor.md). Подключать плагины отдельно, если для конкретной операции тесты докажут ту же семантику ключа/декодирования. Не добавлять второй HTTP-стек только потому, что `openapi-fetch` уже в зависимостях.

## 6. Команды, проверка расхождений в CI и откат

| Где | Существующее или предлагаемое | Назначение |
|---|---|---|
| Корень диплома, сейчас | `pnpm typecheck`, `pnpm test`, `pnpm test:api`, `pnpm build`, `pnpm build:admin`, `pnpm check` | Реальные scripts из `package.json`. `test:api` делегирует пакету `@diplom/scan-api`; `check` шире пилота. Сами по себе не проверяют snapshot или воспроизводимость генерации. |
| Только каталог примера, сейчас | `pnpm api` → `pnpm exec kubb generate --config kubb.config.ts` | Не является командой API диплома; не вызывать в архиве и не брать оттуда схему. |
| Диплом, шаг 3 | `pnpm api:generate`, `pnpm api:check`, `node --test scripts/browser-api-codegen.test.mjs` | `api:generate` обновляет только generated-поддерево; `api:check` дважды генерирует во временных каталогах и сверяет имена и байты с рабочим деревом. `api:snapshot` не нужен: `contracts/browser/openapi.json` — единственный редактируемый источник. Использовать lockfile, не `npx …@latest`. |
| Диплом, для будущей проверки среза | `pnpm exec vitest run tests-vite/ui/scans/scanTransport.test.ts tests-vite/ui/scans/websiteBList.test.tsx tests-vite/ui/scans/scanListReloadRetry.test.tsx` | Узкий запуск существующих тестов. К нему добавить тесты нового порта/сериализации и соответствия ответов браузерного обработчика snapshot; не заменять их сборкой. |

**Предлагаемый порядок CI.** Сравнивать надо три вещи: реализацию сервера с описанием, описание с generated-кодом и поведение клиента до/после. Чистый `git diff` после генерации покрывает только часть второй проверки.

1. В чистом checkout использовать фиксированные Node/pnpm, зависимости из `pnpm-lock.yaml` (`--frozen-lockfile`, подготовленный offline store), одну рабочую директорию, локаль/часовой пояс и фиксированное форматирование/LF. Сборщик разрешает только локальные `$ref` в выделенном дереве; никакой загрузки схемы или плагина из сети, чтения `.env`, временных меток и абсолютных путей в выходе. Стабильно сортировать ключи объектов, **не** переупорядочивать произвольно массивы. Проверить валидность OpenAPI, уникальность `operationId` и точное множество method/path.
2. В двух независимых чистых рабочих деревьях с одинаковыми относительными путями собрать snapshot из фрагментов, затем с пустого generated-каталога выполнить генерацию. Сравнить **имена и байты всех файлов** обоих результатов между собой и с коммитимым snapshot/деревом. Любой добавленный, удалённый либо изменённый файл — ошибка. Если сравнение делается через Git, помимо `git diff --exit-code -- contracts/browser/openapi.json src/shared/api/generated/browser` проверять новые/untracked и игнорируемые выходы, либо сравнивать рекурсивные манифесты `путь → SHA-256` с деревом из `HEAD`. Один повтор поверх грязного каталога или один `git diff` новых файлов не обнаружит. CI печатает путь и расхождение, но не обновляет эталон автоматически.
3. На искусственных данных проверить сериализованный ответ браузерного обработчика относительно OAS: пустая, непустая и последняя страницы, `createdAt` отсутствует/присутствует, владельцы изолированы, 400/401/403/503 по соответствующим условиям. Для клиента — одинаковые URL/опции и число вызовов старого и нового адаптеров на **раздельных моках**; невалидный JSON, `createdAt: null`, пропущенный `nextCursor`, лишнее поле, дубли ID, смена `bound`, отмена во время чтения тела и новый вход того же пользователя. Проверять DTO и публичное состояние ошибки, а не только TS-совместимость. Обновление декларации без соответствующего изменения реализации или обоснования — причина остановить слияние.
4. Проверить `typecheck`, узкие UI-тесты, сборку; отдельно — потребителей `listPage` в сравнении, хронологии и форме. Критерии приёмки: те же состояния пусто/нет доступа/повтор, та же пагинация и фокус, ноль публикаций из предыдущей сессии, ноль дополнительных запросов, отсутствие HTTP в demo, детерминированный результат CI. Расширять allowlist по одной операции после отдельного просмотра wire-доказательств.

**Откат.** Разделить будущие изменения на два независимо проверяемых шага: (1) контракт, воспроизводимая генерация, адаптер и тесты **без переключения UI**; (2) подмена двух строк чтения в `listPage`. При расхождении URL, класса ошибки, кеша, фокуса или защиты владельца вернуть шаг 2 к `request(path, signal)`; парсер, ключи и hook остаются прежними. Можно сохранить неиспользуемый snapshot для разбора либо отдельно отозвать шаг 1. Не делать скрытый fallback «сначала generated, при ошибке старый запрос»: он удваивает трафик и маскирует 403 и ошибки контракта. Миграции БД, изменения cookie или отката серверных данных этот пилот не требует.
