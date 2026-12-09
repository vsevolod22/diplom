# План для Сола: рефакторинг фронтенда OCI / VISION

**Цель:** сделать так, чтобы поиск образа можно было менять внутри фичи создания, чтение HTTP — по одному проверенному контракту, а экран отчёта — без одновременного изменения сессии, пагинации и чата. При этом пользователь должен видеть те же данные, в тот же момент, на тех же маршрутах. Результат — не новое дерево каталогов само по себе, а проверяемая замена конкретных зависимостей.

**Первый сетевой перенос — отдельно от UI: только `GET /api/v1/browser/scans` внутри `listPage`.** На чистом `ecd7687` `imageSelection` и reader сохранённого отчёта уже выделены; локальная схема и SDK уже в дереве. Переключение `listPage` — `planned` на чистой базе и `current` в просмотренном рабочем diff; это статус подключения, а не приёмки.

### Как пользоваться планом

Для одного шага выбери локальный скилл Zed: [diplom-refactor-ui](../../.agents/skills/diplom-refactor-ui/SKILL.md) — перенести код без смены поведения; [diplom-kubb-contract](../../.agents/skills/diplom-kubb-contract/SKILL.md) — проверить или заменить один браузерный HTTP-вызов; [diplom-refactor-session](../../.agents/skills/diplom-refactor-session/SKILL.md) — выделить чтение сессии или guard без изменения доступа. Например: «Используй `diplom-refactor-ui` для шага 1; сетевые вызовы и выбор транспорта не меняй».

| Если берёшь в работу… | Открой рабочую карту | Что в ней проверять перед переносом |
|---|---|---|
| Историю, создание, detail, отчёт, сравнение или чат | [Экраны: текущий символ → новый владелец, 4 пары «до/после»](sol-frontend-features.md) | Фокус, URL, срок жизни запроса, чтение одной страницы против полного набора; какие модули **не** делить. |
| Генерацию, транспорт или кеш | [API: инвентарь операций, сквозной GET, текущий конфиг Kubb и откат](sol-frontend-api.md) | Кто формирует реальный ответ, что проверяет parser, что допускается в кеш, почему generated hook не заменяет каждый `fetch`. |
| Вход, выход, аккаунт, настройки, маршруты или второй HTML-вход | [Сессия: карта режимов, два примера и матрица гонок](sol-frontend-session.md) | Где нужен свежий `/me`, чем смена пользователя отличается от нового входа того же пользователя и почему у admin нет API. |

Эти главы — части одного плана. Ниже — общая архитектура, порядок интеграции, примеры для остальных областей и приёмка. Пути в тексте — от `diplom/`, если явно не указан каталог примера. Предложенные файлы и команды не выдаются за существующие.

## 1. Исходная точка: что уже работает и что мешает

Сверено статически: чистая база `ecd7687` и рабочий diff шага 4 в `src/shared/api/scans/httpScanTransport.ts` с отдельным тестом `tests-vite/ui/scans/refactor/listPageWireParity.test.ts`. Перед реализацией повторить инвентаризацию и не откатывать параллельные изменения. Наличие тестов и команд не означает, что они были запущены или прошли.

| Наблюдение в дипломе | Вывод для реализации |
|---|---|
| [Манифест](../../package.json), [workspace](../../pnpm-workspace.yaml), [TS](../../tsconfig.json): React 19, TS 5.9 strict, Vite 7/SWC, Router 7, TanStack Query 5, RHF 7, Zod 4, Tailwind 4; pnpm workspace содержит `.` и `server/api`. | Оставить этот стек и lockfile. Не переходить на Next, другой роутер, axios, отдельный frontend-пакет или глобальный store ради сходства с примером. Зависимость в манифесте не равна её использованию в runtime. |
| [main](../../src/main.tsx), [провайдеры](../../src/app/providers/AppProviders.tsx), [роутер](../../src/app/routes/ScanRoutes.tsx): слои уже существуют. [ScanCreatePage](../../src/pages/scans/ScanCreatePage.tsx) собирает [useScanCreate(demo)](../../src/features/scan-create/useScanCreate.ts) и [ScanCreateView](../../src/features/scan-create/ui/ScanCreateView/ScanCreateView.tsx) для `/scans/new` и `/demo/scans/new`. [ScanSelect](../../src/shared/ui/fields/ScanSelect.tsx) и [общие UI-примитивы](../../src/shared/ui/README.md) уже есть. | Не начинать со scaffold и новой дизайн-системы. Тонкую страницу и специализированные примитивы использовать как положительный пример самого диплома. |
| **Обновление на `02f35a3`:** UI поиска — [ScanImageDiscovery](../../src/features/scan-create/ui/ScanImageDiscovery/ScanImageDiscovery.tsx); состояние, GET, курсор и фокус поиска — [model/useImageDiscovery](../../src/features/scan-create/model/useImageDiscovery.ts), проверка страницы ответа — [model/parseImageDiscoveryPage](../../src/features/scan-create/model/parseImageDiscoveryPage.ts). | Поиск только читает каталог. `useScanCreate` владеет выбором цели, записью в RHF и явной отправкой; он же подключает проверку допуска. |
| `src/pages/scans/ScanDetailPage.tsx` компонует экран, в том числе вынесенный `detail/ReportPanel.tsx`; сводка живёт в `src/features/report-summary/ui/ScanSummaryPanel/ScanSummaryPanel.tsx`. | Detail всё ещё объединяет guard снимка, подписку, cancel и навигацию. Делить по ответственности, не переносить весь контроллер в один новый hook. |
| `imageSelection` — `src/features/scan-create/model/imageSelection.ts`; `useSummarySourceCheck` — `src/features/report-summary/model/useSummarySourceCheck.ts`, читает через публичный вход `src/features/saved-report/index.ts`. Прежних обратных импортов в этих production-модулях нет. | Эти переносы не повторять в шаге 4. Прямые импорты браузерного `runtimeTransport.ts` из двух модулей `server/runtime/src` — отдельное ручное исключение, не часть Kubb. |
| В дипломе есть [корневой конфиг Kubb](../../kubb.config.ts), [локальный OpenAPI](../../contracts/browser/openapi.json) для одного GET, generated-дерево и корневые `api:generate` / `api:check`. `api:snapshot` в манифесте нет. | JSON редактируется как единственный источник; `api:generate` обновляет SDK, `api:check` проверяет воспроизводимость и дрейф. Наличие схемы и SDK не доказывает подключение клиента или эквивалентность поведения. |
| [Сборка main](../../vite.config.ts) включает `index.html` **и** `admin.html`; [сборка admin](../../vite.admin.config.ts) отдельно пишет `dist-admin`. [AdminApp](../../src/admin-app/app/AdminApp.tsx) — статический каркас. | Не вводить `/admin` в main-router, login администратора или fallback чужого приложения. Проверять оба входа; не подключать редактор чата, `/me` или API сканов к admin. |

## 2. Что перенести из примера, а что оставить в примере

| Основание | Решение для диплома |
|---|---|
| [RULES.md примера](../../пример%20хорошего%20проекта%20фронта/RULES.md) и [публичный модуль формы встречи](../../пример%20хорошего%20проекта%20фронта/src/features/meetings/form/index.ts): различаются поля, схема, преобразование при отправке и UI. | В `src/features/scan-create/` оставить одну RHF-форму. `imageReference` и `checks` — поля; выбор подсказки, ожидание допуска и восстановление попытки — сценарий вокруг формы. Не создавать `store.ts` и `mappers.ts` для каждой фичи: маленькой форме входа не нужен глобальный Zustand, одинаковым DTO — mapper. |
| [Конфиг Kubb](../../пример%20хорошего%20проекта%20фронта/kubb.config.ts), [реальный `useCurrentUser`](../../пример%20хорошего%20проекта%20фронта/src/features/auth/model/api/users/use-current-user.ts): generated HTTP-функция и query options отделены от feature hook. | Забрать разделение `types/client/hooks` и подставной HTTP-клиент, а не URL, Bearer, чтение `.env`, `refresh` или сервер AutoBrief. Для диплома `generated/browser` — только сгенерированный код; в первой итерации нужны `types/client`, каталог `hooks` появляется при первом подходящем query. См. §5. |
| У примера `features/ai-chat` отделяет представление виджета от conversation/transport; `pages/dashboard/meeting` собирает фичи. Точные файлы — [в карте экранов, §2](sol-frontend-features.md). | Страница владеет маршрутом; виджет — открытием и фокусом; фича — редактором, черновиком и ходом отправки. Не переносить сокет, API встреч, роли или список диалогов. |
| [Vitest примера](../../пример%20хорошего%20проекта%20фронта/vitest.config.ts) разделяет `node` и `ui`. У диплома [один проект `jsdom`](../../vitest.config.ts): `tests-vite/**` **и** `src/**`. | Пока оставить существующий запуск. Если чистые модели замедляют полный прогон — в отдельной работе завести `node` только для доказанно чистых тестов. До/после сравнить список test files и общее число случаев: colocated-тесты с DOM не должны незаметно стать node-тестами. |
| `juniors-best-practice`: простые условия, понятные props, алиасы, один пакетный менеджер. `vercel-react-best-practices`: сначала устранять лишний I/O и eager imports, потом оптимизировать render. | Именовать эффекты по действию (`readSavedReport`, не `useData`). Не применять `??` вместо `||` механически: пустая строка ошибки и отсутствующее значение различны. Сохранять `import type` и полные CSS-классы. Не добавлять `memo`, Zustand, `Promise.all` или новые точки `lazy` без измерения/доказательства независимости. |
| `opora-workspace-guide` / `platform-web-feature` — определить настоящий entry; `metaopora-feature` — от маршрута к команде и отказу; `platform-session-contract` — кто подтверждает identity; `autobrief-api-contract` и `gateway-route` — от caller до зарегистрированного handler и теста. | Применить **метод**, а не пути и команды OPORA. В дипломе сервер браузерного API на NestJS, нет основания внедрять FastAPI Gateway, центральный launcher, SSO или второй источник схем. `opora-behavior-refactor` и локальный `oci-ux-pro-max` задают приёмку: то же действие, отказ, время, фокус и реальный локальный браузер на синтетике. |

## 3. Целевая структура и правила импортов

Это **карта владельцев**, не команда «создать все папки». Пример конечного среза; остальные экраны могут оставаться по старым путям до своего шага:

```text
src/
  main.tsx                         # только сборка дерева main
  app/{providers,routes,styles}/   # singleton QueryClient, route table, глобальный CSS
  admin-app/{main.tsx,app/}        # отдельный entry; существующие пустые каталоги не заполнять
  pages/
    home/                          # секции лендинга, связанные только с этой страницей
    auth/                          # композиция account/login/register/reset
    scans/                         # прежние route entry; detail/ и comparison/ для их композиции
  widgets/{layout,scan-shell,report-chat}/   # законченные блоки, которые собирают фичи
  features/
    auth/model/                    # наблюдение сессии, жизненный цикл auth-команд
    scan-create/                   # текущая фича создания и model/imageSelection.ts
    scan-history/{model,ui}/       # useScanListPages и useHistoryContinuation
    saved-report/model/            # reader одиночного отчёта и подтверждение полноты
    report-summary/{model,ui}/     # сводка и проверка источников
    report-sources/                # источники и навигация по ним
    report-chat/{model,ui}/        # редактор, отправка и её подтверждение
    advisory-translation/         # панель перевода
    scans/                         # LiveScanSession, чистая навигация и ещё не выделенные сценарии
  shared/
    api/{auth,preferences,scans}/   # действующие парсеры, клиенты и политики; не удалить массово
    api/browser/request-client.ts  # ручной порт Kubb; default отклоняет вызов без сети
    api/generated/browser/         # текущий выход Kubb; clean касается только его
    ui/                            # Button, Alert, ScanSelect, RouteLoading, не бизнес-команды
contracts/browser/openapi.json     # единственный редактируемый источник схемы пилота
```

- Направление: `app → pages → widgets → features → shared`; пропуск промежуточного слоя допустим. `features` не импортирует `pages`/`widgets`; `model` не импортирует view даже ради типа props. Выделять тип поближе к сценарию; не заводить глобальный `types.ts` для всех DTO, DOM props и бизнес-состояний сразу.
- Внутри модуля — соседние относительные импорты; между областями — алиасы TS. `@/widgets/*` добавлен для именованного входа `@/widgets/scan-shell`; main, admin, Vitest и локальный Playwright используют тот же резолвер.
- Стабильный внешний вход фичи — небольшой именованный экспорт конкретного сценария. Внутренние модули не ходят через собственный `index.ts`; тяжёлый редактор, CSS и весь generated SDK не переэкспортировать в общий barrel. Временный экспорт со старого пути допустим на переходе; в описании изменения указать его потребителей и когда удалить. Реализация и конструкторы ошибок остаются в одном месте, иначе сломается `instanceof`.
- Ключ запроса, DTO по сети и модель экрана — три разных вещи. Query владеет полученным результатом; подтверждённая цепочка страниц, lock активной отправки и `AbortController` живут у одного контроллера операции. URL владеет **применённой** парой/якорем, форма — ещё не применённым выбором, локальная подписка — фокусом. Не делать двустороннюю синхронизацию «Query → Zustand → RHF → Query».
- За пределами фичи остаются публичный HTTP и общие UI. Например, прямые импорты `server/runtime/src/{contract,runtime-json}.js` из `runtimeTransport.ts` — осознанное исключение до отдельного решения. Если потребуется устранить зависимость: выделить **один** browser-safe модуль контракта для двух потребителей, проверить одинаковые байты/декодирование на синтетике, отсутствие Node-only зависимостей в web bundle. Без такого договора — оставить, не писать второй парсер.

## 4. Разборы кода: не просто переложить файлы

### 4.1. Создание: одно и то же условие допуска записано дважды

**Исторический пример до выделения общего условия** в `deriveScanCreateSelection`:

```ts
const selectionEligible = !eligibilityBusy && localEligibility?.imageReference === imageReference && localEligibility.eligible &&
  localEligibility.allowedCheckSets.some(set => set.join(',') === checkIdentity);

const recoveryEligible = !restoredAttempt || recoveryApproval === JSON.stringify([epoch, imageReference, checkIdentity]) &&
  !eligibilityBusy && localEligibility?.imageReference === imageReference && localEligibility.eligible &&
  localEligibility.allowedCheckSets.some(set => set.join(',') === checkIdentity);
```

**На базе `ecd7687`** [deriveScanCreateSelection](../../src/features/scan-create/scanCreateSchema.ts) уже использует общее условие. Это проекция для UI, а не замена проверки при submit:

```ts
const selectionEligible = !eligibilityBusy &&
  localEligibility?.imageReference === imageReference &&
  localEligibility.eligible &&
  localEligibility.allowedCheckSets.some(set => set.join(',') === checkIdentity);

const recoveryEligible = !restoredAttempt || (
  selectionEligible && recoveryApproval === JSON.stringify([epoch, imageReference, checkIdentity])
);
```

Почему менять: если критерий допустимого набора поменяют в одном месте, UI восстановления иначе разойдётся с обычным выбором. Почему **не** заменить на `const recoveryEligible = selectionEligible`: на невосстановленной попытке у этого значения другая семантика. Табличный тест: нет предыдущей попытки; восстановлена, но другое поколение; ожидание допуска; совпало всё. Проверять обе возвращаемые величины, а не только enabled у кнопки.

**Граница следующего среза:** eligibility — проверка допуска для текущих `subject + generation`, образа и канонического набора проверок. Сохранять отсечение поздних ответов, ручную перепроверку при восстановлении и раздельное ожидание eligibility/admission; подсказка поиска и локальный допуск не заменяют свежий preflight при новом или восстановленном запуске. Submit остаётся явным действием в `useScanCreate`: сохранять сброс согласия, блокировку двойной отправки и исходный ключ идемпотентности при ручном повторе. Восстановление и refresh допуска сами не отправляют create.

### 4.2. Настройки: запрос внутри панели не равен обычному `useQuery`

**Сейчас** HTTP выполняет ручной [matchesRemotePreferenceBaseline](../../src/shared/api/preferences/reportPreferenceBaseline.ts), фрагмент:

```ts
const response = await fetch('/api/v1/auth/report-preferences', {
  method: 'GET',
  credentials: 'same-origin',
  cache: 'no-store',
  redirect: 'error',
  signal,
});
if (response.status !== 200) return false;
```

Это проверка перед возвратом приостановленного черновика и фокуса. Helper сверяет **ровно четыре поля**, в том числе владельца и ревизию, при ошибке возвращает `false`. Обычное обновление `reportPreferences` публикует новый snapshot; подстановка его здесь меняет смысл. [ReportPreferencesPanel](../../src/features/auth/ui/ReportPreferencesPanel/ReportPreferencesPanel.tsx) уже делегирует HTTP:

```ts
function freshBaselineMatches({ session, source }: SuspendedView, signal: AbortSignal) {
  return matchesRemotePreferenceBaseline(session.subject, source, signal);
}
```

Это ручное исключение в `src/shared/api/preferences/`: helper не публикует в store/cache и не меняет разрешения устройства. У панели остаются проверка актуальности после ответа и работа с фокусом. Не заменять на обычный query или generated-клиент в шаге 4. Для отдельного изменения нужны `ReportPreferencesRevalidation.test.tsx`, `reportPreferences.remote.test.tsx` и keyboard-проверка `/account` до/после.

### 4.3. Сводка: вынести представление прежде, чем делить асинхронный сценарий

**До шага 10**, [ScanSummaryPanel.tsx, `SummaryScope`](../../src/features/report-summary/ui/ScanSummaryPanel/ScanSummaryPanel.tsx), внутри контроллера чтения/генерации сводки:

```ts
const location = useContext(UNSAFE_LocationContext)?.location;
const initialIntent = useRef<SummaryIntent | undefined>(
  summaryFragmentId(location?.hash ?? '') ? undefined : 'automatic',
);
```

Эта зависимость связывала поведение сводки с внутренним API роутера. При открытии сохранённой ссылки нельзя начинать новую генерацию, даже если на неё есть согласие; отдельно панель может рендериться без Router. **После переноса** `ScanDetailPage` передаёт объект `useLocation()` в `SummaryScope` через `ScanSummaryPanel`; `SummaryProgress` остаётся отдельным представлением:

```tsx
// В месте композиции, где уже прочитан useLocation():
<ScanSummaryPanel status={status} transport={transport} reportLocation={location}
  onNavigateSource={navigateSource} />

// В SummaryScope: reportLocation — необязательная зависимость, не новый useLocation().
const initialIntent = useRef<SummaryIntent | undefined>(
  summaryFragmentId(reportLocation?.hash ?? '') ? undefined : 'automatic',
);
```

`reportLocation` имеет узкий тип `{ hash: string }`, но передаётся исходный объект — не новый объект из одного поля. Это сохраняет повторную навигацию с прежним hash; standalone не передаёт location. Эффект ждёт `resultReady` и не раскрывает цель внутри `[hidden], [inert]`. Ни объект маршрута, ни `navigateSource` не входят в ключ scope. `SummaryScope` по-прежнему владеет метаданными, чтением результата и генерацией. Если делить команды дальше, сохранить порядок проверок `contextFence`, consent, usage, отмены и принятия источников; открытие скопированной ссылки на отсутствующую сводку → ноль POST. Покрытие: `summaryDeepLink.test.tsx`, `summarySourceCheck.test.tsx`, `llmSummaryPage.test.tsx`.

### 4.4. Главная и CSS: оставить рабочее поведение, уменьшить область изменения

[HomePage.tsx](../../src/pages/home/HomePage.tsx) компонует уже выделенные [HomeExplorer](../../src/pages/home/ui/HomeExplorer/HomeExplorer.tsx) и [HomeHeroVisual](../../src/pages/home/ui/HomeHeroVisual/HomeHeroVisual.tsx) (`HeroVisual`, `ScrollBeam`). У страницы остаётся одна подписка `useSyncExternalStore(subscribeReducedMotion, readReducedMotion, () => true)`. При следующем изменении не заводить media-query listener для каждой кнопки или универсальный `shared/animation` без второго потребителя.

В шаге 11 `HomeActionLinks` используется и в hero, и в outro; те же ссылки `/scans/new` и `/demo/scans/partial-demo`, обёртки и порядок фокуса. `HomeReportGuide` перенесён с текстами, Radix Accordion и `ref` на том же `<ol>`; секция делит адрес демо-отчёта с CTA и использует существующие якоря. `HomeExplorer`, `HomeScrollChapters`, CSS и порядок стилевых импортов не менялись. Проверки: `HomePage.test.tsx` и сценарии `landing:` в `scans.accessibility.spec.ts`, включая тот же DOM-узел иллюстрации, ширину 320 px, клавиатуру, Back и переключение reduced motion.

**Замер шага 11.** После `vite build --manifest` перечитать `dist/.vite/manifest.json`; для полного статического графа обходить только `imports`, без `dynamicImports`, и считать каждый файл один раз. В таблице — байты `raw / gzip` (`zlib.gzipSync` для каждого файла отдельно), не задержка загрузки или исполнения. Admin измерен из `dist-admin/assets` после `pnpm build:admin`.

| Артефакт | До (`c838595`) | После |
|---|---:|---:|
| Main entry JS | 222 603 / 68 232 | 222 603 / 68 231 |
| Main entry + статические JS-импорты | 415 823 / 128 806 | 415 823 / 128 805 |
| `HomePage` JS | 173 266 / 56 471 | 172 978 / 56 646 |
| `HomePage` + статические JS-импорты | 605 916 / 192 887 | 605 628 / 193 070 |
| JS отчёта | 423 545 / 121 794 | 423 545 / 121 787 |
| `ChatMarkdownComposer` JS | 816 213 / 247 498 | 816 213 / 247 502 |
| `HomePage` CSS | 44 929 / 10 011 | 44 929 / 10 011 |
| Main entry CSS | 21 683 / 4 752 | 21 683 / 4 752 |
| Admin JS / CSS | 193 627 / 60 890; 149 246 / 25 388 | без изменений |

Главная остаётся отдельным чанком, редактора нет в статических графах main и landing, имя файла CSS главной с хешем не менялось. Архитектурный тест охраняет статические импорты TS, в том числе прямые CSS-импорты; цепочки `@import` внутри CSS этим тестом не проверяются. Данных для заявления об ускорении нет: сжатый статический граф главной вырос на 183 байта. Если разрез CSS действительно понадобится, переносить цельный блок с media/pseudo-правилами и отдельно измерять каскад. Не конвертировать BEM-классы в utilities и не вводить `twMerge` только ради переноса.

## 5. Kubb: как фронт будет **получать** данные, а не просто импортировать типы

**У пути два независимых решения.** Первое — кто строит HTTP-вызов; второе — кто решает, когда вызывать его и что допустить в кеш. [Глава API, §§3–6](sol-frontend-api.md) даёт рабочий разбор списка, пример функции, конфиг и правила CI.

1. **История (шаг 4, `current` в просмотренном diff).** `ScanListPage → src/features/scan-history/model/useScanListPages.ts → createAuthorizedScanTransport().listPage → listBrowserScans → sessionBoundClient → request(..., 'envelope') → BrowserScansController.list`. На чистом `ecd7687` переход `planned`: `listPage` вызывает `request` напрямую. При повторной сверке проверять именно production-вызов с явным `Client`. Обратно: envelope → `parseCurrentList` → проверка курсора → прежний ключ и подтверждённая страница. Один GET с `limit=50`, на первой странице без `cursor`, на следующей — с однократным кодированием. Generated hook и второй кеш не нужны: `select` не очищает ответ до записи в кеш, а ключ только по URL не изолирует сессии.
2. **Второй generated GET (шаг 12) — публичный `GET /api/v1/auth/password-reset/status`.** [AuthController.passwordResetStatus](../../server/api/src/auth/auth.controller.ts) возвращает `reset.status()` с `no-store`. Локальный HTTP-тест `server/api/src/auth/auth.a3.test.ts` проверяет анонимный `200`, обе формы JSON, все три причины недоступности и ноль отправок письма. У операции явно `security: []` в [OpenAPI](../../contracts/browser/openapi.json); cookie-security закрытого списка не менялась. Readiness не привязан к `LiveScanSession`; это не запрос пароля, токена или наличия аккаунта.
3. **Изменение у потребителя.** [Хук `usePasswordResetReadiness`](../../src/features/auth/model/usePasswordResetReadiness.ts) по-прежнему вызывает фасад `getPasswordResetStatus(signal)` из [`accountSecurity.ts`](../../src/shared/api/auth/accountSecurity.ts). Фасад теперь вызывает generated leaf с явным `resetReadinessClient`; в адаптере остаются точный `200`, строгий Zod-парсер и прежние классы ошибок. В кеше только `PasswordResetStatus`, не HTTP-envelope. Одна Query: `['auth','password-reset','status']`, `retry: false`, `staleTime: 0`, `gcTime: 0`, refetch на mount `'always'`, на focus/reconnect `false`. `PasswordResetPage`, раннее очищение URL и POST reset не изменены.
4. **Когда использовать generated hook прямо как в примере.** При подключении `pluginReactQuery` сначала сравнить generated key/options и содержимое кеша с таблицей сценария. Если операция допускает полный envelope в кеше, response уже проверен до кеширования, нет scope-коллизий и опции наблюдения совпадают — обернуть leaf-импорт `use<Operation>` в feature hook с `client` и `query` (реальный образец — `useCurrentUser` выше). Если пришлось бы менять форму кеша или пропустить парсер — оставить `useQuery` + generated client, не перезаписывать сгенерированный файл и не менять семантику `select`. Для readiness тестировать не только DOM: `queryClient.getQueryData(key)`, ровно один GET, 200 с неверным телом, не-200, retry, очистку секрета из URL до чтения, ноль POST без действия. Подключать generated Zod лишь после проверки совместимости с `.strict()`/проекциями.
### Ручные исключения в `shared` (не shell-команды)

- `src/shared/api/browser/request-client.ts` — ручной порт Kubb с отказом без явного клиента. `src/shared/api/scans/httpScanTransport.ts` — ручные доступ, fetch/ошибки и адаптер одного GET; `scanTransport.ts` — runtime-парсер и проекция. `list()`, статусы, отчёты, create/cancel и квитанции, SSE (`EventSource`), потоки чата и runtime остаются отдельными ручными сценариями. Полный экспорт собирает согласованный набор, а не вызывает ещё один GET по имени кнопки.
- В auth на Kubb переведён только readiness GET. `/me`, сессия, согласие, POST reset и `src/shared/api/preferences/` остаются ручными. `fixtureScanTransport` и недоступный транспорт не запускают сетевой fallback; demo и admin вне переноса. Не добавлять второй SDK или generated hook для этих двух GET.

## 6. Последовательность работ и границы PR

Один шаг ниже может потребовать нескольких маленьких PR; **не объединять сетевую замену с перемещением экрана**, даже если затронут один сценарий. Сначала старый код проходит новый characterization-тест, затем проходят те же assertions с новым владельцем. Если тест выявил существующий дефект — зафиксировать отдельно, не исправлять UX молча и не объявлять baseline зелёным.

| Шаг / зависит от | Что делать и где остановиться | Результат, по которому принимать |
|---|---|---|
| **0. Зафиксировать исходное состояние** / первым | Записать HEAD + изменённые/новые пути, cwd, Node/pnpm из среды, главные маршруты/entry, версии из lockfile. Для меняемого сценария: метод/путь/options, ключ, число вызовов, DOM, владелец фокуса, что происходит при отказе. Сохранить только синтетические наблюдения. | Одинаковая fixture даёт воспроизводимый исход; неудача запуска описана отдельно. Проверить и изолировать область lint/format (ниже); чужое дерево и архив остаются нетронутыми. |
| **1. Убрать обратные импорты создания** / 0 | На `ecd7687` `imageSelection` в `src/features/scan-create/model/imageSelection.ts`; заново не переносить и не менять отправку. | При дальнейших изменениях сверять ручной ввод, поиск и demo без сети: `createParity` + Playwright demo create. |
| **2. Выделить одиночный сохранённый отчёт** / 0 | На `ecd7687` reader и подтверждение полноты в `src/features/saved-report/`; `ReportCount` в `src/features/scans/report/ui/ReportCount/ReportCount.tsx`. Не переносить заново. | При дальнейших изменениях проверять, что неполный набор не выдаётся за полный экспорт или подтверждённый источник. |
| **3. Контракт и генерация без переключения UI** / 0 | На `ecd7687` есть локальный OpenAPI, клиент Kubb, типы порта, `api:check` и HTTP-тест cookie-маршрута. | Для gate нужны результаты проверки дрейфа, browser HTTP и `typecheck`, а не только наличие файлов. |
| **4. Первая замена HTTP** / 3 | `planned` на чистом `ecd7687`, `current` в просмотренном diff. Только `createAuthorizedScanTransport().listPage` с явным `sessionBoundClient`; общий `request` отдаёт envelope для этого вызова. `list()`/pager/fixtures, `/me`, UI и серверный контракт вне среза. | Gate: сравнить до/после URL, опции, один GET, продолжение, ошибки, кеш и позднее тело при `A → B` / `A → выход → A`; проверить историю, timeline, compare и подсказку формы. Откат — вернуть ручное чтение только в `listPage`, без fallback на ошибке. |
| **5. История и составные блоки** / 2; не в PR 4 | `useScanListPages` используется в списке, хронологии и выборе пары через `src/features/scan-history/`. Общая `shared/ui/actions/GuardedButton` отвечает за `aria-disabled` и блокировку повторной активации без потери фокуса; страницы задают условия видимости, тексты и стили. `useHistoryContinuation` сохраняет кнопку хронологии и выбора пары после явной дозагрузки до конца списка. Хук принадлежит сессии экрана: временное скрытие кнопки не сбрасывает её состояние, смена scope сбрасывает. Обычная история по-прежнему удаляет кнопку и переводит фокус на обновление. Приватные `ScanListRows`, `ScanListNotices` и `ScanListActions` не владеют запросами; сессия списка сохраняет управление фокусом. Хронология использует `scan-history/timeline` для проекции загруженных строк и `scan-history/package-history` для явной сверки сохранённого SBOM. Сохранены разные режимы refresh списка, timeline и выбора пары. `ScanPackageImpact` и `ScanBulletinChecklist` переехали в самостоятельные фичи вместе с моделями и CSS; передача `BulletinDraft` осталась через общую страницу. Общие входы: `saved-package-lookup` для подтверждённого чтения SBOM, `saved-package-lookup/query` для проверки координат без чтения, `saved-report/evidence` для ссылок на запись отчёта, `release-verification/images` для разбора списка образов. Проверка релиза подключена через `release-verification`; истории принадлежит общий признак полноты списка для сверки релиза и анализа пакетов. `scan-sbom-watch` делит модель отметок между отчётом и историей, а `scans/report/outcomeLabel` — формат подписи покрытия между проверкой релиза и сравнением. | Дозагрузка/повтор не теряют подтверждённые строки, история не дочитывается автоматически. Направление передачи черновика и отсутствие записи в demo прежние. См. `ScanReleaseVerification.test.tsx`, `ScanPackageImpact.test.tsx`, `scanSbomWatch.test.tsx`, `ScanBulletinChecklist.test.tsx`. |
| **6. Сессия, формы аккаунта и shell** / 0, после стабилизации 4 если затрагивает те же вызовы | Общее чтение `/me` и сравнение `subject + generation`, разные профили наблюдения. Затем по одной команде формы; существующий ручной `matchesRemotePreferenceBaseline` не подменять обычным query. `ScanShell` вынесен в `widgets/scan-shell`, его компонует `ScanCreatePage`, а не `ScanCreateView`. Оболочка по-прежнему внутри защищённых страниц и делит карту путей demo/live с экранами. Проверки: `scanShellNavigation`, `scanShellLogout`, браузерный выход и Back. | Матрица [сессии](sol-frontend-session.md), включая фоновые чтения, смену той же identity и разные logout. Eager reset, URL, admin и момент очистки приватных данных неизменны. |
| **7. Разделить форму создания** / 1, стабильный контекст из 6 | **Discovery завершён (`02f35a3`)**: вынесены hook и парсер (см. §1). **Eligibility выделен** в `model/useCreateEligibility.ts`: предварительная, ручная и финальная проверки используют один клиент. **Submit выделен** в `model/submitScanCreate.ts`: это одна явная транзакция с финальной проверкой допуска и подтверждением квитанции. RHF, согласие и ссылки на состояние попытки остаются у координатора. `viewTypes` не импортирует JSX. Представление разделено на закрытые `ScanCreateImageSection`, `ScanCreateChecksSection` и `ScanCreateConfirmationSection`; у `ScanCreateView` остались единственная форма, переход фокуса к подтверждению и снимок ожидания на момент submit. Ключ репозитория по-прежнему перемонтирует только поиск, не ручной ввод. | Существующие проверки discovery: `createParity.test.tsx` (поздний ответ от предыдущего репозитория не меняет теги и фокус; смена владельца; demo без запросов) и `imageDiscoveryPage.test.ts` (валидация страницы и соответствия репозиторию). Для допуска и отправки: старый ответ не разрешает новую цель, восстановление не отправляет команду, двойная активация не создаёт вторую попытку, а поздняя квитанция после ухода не ведёт на отчёт и не теряет исходный ключ. |
| **8. Detail и секции отчёта** / 2, 6 | Чистая карта `reportAnchor` вынесена в `src/features/scans/report/navigation.ts`, а покрытие и конфигурация образа — в компоненты без запросов. Лёгкие входы `report/navigation` и `report-sources/navigation` связывают ссылки лендинга, сравнения и обзора с DOM отчёта; прямые ссылки и переходы из AI используют один расчёт цели фокуса. Страница оставляет условия показа и получение статуса; локальный `useReportNavigation` владеет фрагментом, фокусом, раскрытием, Back/Forward и перепроверкой текущего снимка перед переходом из источника. Заголовок, технические детали и секция находок — отдельные представления в `pages/scans/detail/`. Общая форма фильтра и контроль фокуса живут за `features/scans/report/controls`, с отдельными контролами CVE, SBOM и секретов. Модель `scan-status/state` задаёт активные и итоговые статусы для истории, прогресса, отчёта и сравнения. `useScanStatusHints` владеет единственной SSE-подпиской; polling и guard остаются в настройках status query. У отмены отдельный контроллер и диалог в `pages/scans/detail`, без оптимистического завершения. Именованный вход `features/scans/report/sections` компонует три независимые секции (CVE, SBOM, секреты) с общими проверками снимка и жизненным циклом чтения. Отдельный вход `report/advisory` переиспользует карточку CVE в списке находок и на точной ссылке, не подключая весь набор секций. Они используют `CursorReportPager` через публичный `report/pagination`; навигация сверху и снизу делит один контроллер, сохраняя различия cursor и numbered. `saved-report/sbom-row` задаёт точную идентичность `(ecosystem, name, version)` для проверки дублей в пагинации и полном чтении, ключей подсказок и поиска точной записи. Это не ключ группы пакетов и не правило пользовательского поиска. Чтение статуса монтируется строго один раз в ветке. | Подсказка SSE не заменяет GET, нет позднего возврата из terminal; stale не разрешает действия. Смена вкладки, hash, Back и retry сохраняют подтверждённую страницу и фокус; отказ владельцу скрывает старый отчёт. |
| **9. Сравнение** / 2, 5 | Сравнение и хронология строят URL пары через лёгкий публичный вход `features/scans/comparison/navigation`; ссылка на проверку находки по-прежнему намеренно не содержит `b`. Внутри экрана `readCompareLocation` разбирает URL, `useComparePair` владеет черновиком и применением пары, `useCompareReports` — scoped query A/B и допуском снимков к показу, `ComparePairForm` — селекторами и ошибками формы. Страница оставляет фокус при неполном выборе, условие повтора и слот существующей `GuardedButton`. Загрузчик пары и `ScanPairUnavailable` доступны через `features/scans/comparison/reports`, расчёты — через чистый `features/scans/comparison/analysis`, а представление — через `features/scans/comparison/presentation` без публичного доступа к отдельным таблицам и карточкам. Точная запись читается через `features/saved-report/record`, отдельно от URL-кодека `evidence`. Transport, endpoints и запросы графа/конфигурации не менялись. | `compareLocation`, `scanComparisonScope`, `scanReassessmentSwap`, `scanDependencyPath` + отдельный browser suite сравнения. Черновик не меняет URL или показанный отчёт; Back/Forward восстанавливает применённую пару. Обратная пара меняет направление дельты, одинаковая сторона не читается дважды. |
| **10. Сводка, перевод, чат** / 2, 6, 8 | `ScanSummaryPanel` получает контекст маршрута явно (§4.3). Сводка и настройки аккаунта используют один `PaidProviderDisclosure`; узкий вход `report-summary/disclosure` не тянет панель сводки в аккаунт. Цена и хранение в чате форматируются одинаково в подсказке согласия, подробных условиях и уведомлении у поля. Приватный `useChatWidgetFocus` отвечает за фокус/Escape; окно сохраняет `hidden`/`inert` и lazy-редактор. `AdvisoryTranslationPanelView` отвечает за отображение, область панели по-прежнему определяется сессией и оценкой, а единый `useAdvisoryTranslation` владеет допуском, чтением, переводом и отменой. Из панели сводки выделены представления результата, согласия и диагностики, но проверка доступа, фокус и команды остались у панели. Модель чата выделяет чистые проверки согласия, контекста и сохранённого снимка; `useScanChat` по-прежнему единственный владелец текущей операции и её отмены. | Сворачивание не отменяет отправку; открытие/смена вкладки её не повторяют. Якорь не запускает генерацию; повторный переход с тем же hash не повторяет чтение. Consent не отправляет сообщение. Отказ в переводе оставляет оригинал; обновление условий — только GET. Проверки на локальных моках, без провайдеров. |
| **11. Главная, стили, загрузка** / 0; независим от схемы | Общий `HomeActionLinks` для hero/outro и приватный `HomeReportGuide`. Hero, вступление, интерактивный пример и финальный блок — отдельные секции; страница передаёт им одну подписку reduced motion. Архитектурный тест проверяет, что main и admin не импортируют главную статически и что редактор не тянется в главную. Стили, маршруты и границы lazy-загрузки не менялись; замер до/после — §4.4. | Обе сборки проходят, тяжёлый редактор остаётся за отдельным lazy-входом. На 320 px и desktop сохранены клавиатура, фокус, якоря, reduced motion и адаптивность. |
| **12. Второй generated consumer, контроль архитектуры** / 3–4, 6 | Публичный GET готовности сброса пароля документирован в OpenAPI и подключён через Kubb, без смены query policy (§5). `featurePublicImports.test.ts` запрещает `features → pages` и `shared → features` для разрешённых TS-импортов. POST и правила сессии не менялись. | `api:check`, анонимный Nest HTTP-тест на временной БД, parity кеша и отмены, Playwright `/forgot-password` и `/reset-password`, обе сборки. |

**Общие UI-примитивы.** `Button` и `ButtonLink` используют один набор вариантов, но сохраняют нативное различие команды и навигации. `GuardedButton` — только `type="button"`: `aria-disabled` оставляет контрол в Tab-порядке, а обработчик не вызывается; для форм с нативным `disabled` использовать `Button`. `WorkbenchLink` сохраняет CSS рабочей области и props Router Link. `InlineStatus` объявляет обновления без смены узла, `TextLoadingSkeleton` делит полосы загрузки отчёта и сводки без общей обёртки. `EmailField` и `NewPasswordField` переиспользуют связку label + input, оставляя управление фокусом и валидацией форме. Для выбора обязательной экосистемы в истории версий и анализе пакетов используется `saved-package-lookup/ecosystem-select`; сбрасываемый выбор в сводке сравнения остаётся отдельным. `useFocusAfterRemoval` запоминает владельца фокуса до удаления кнопки и восстанавливает фокус после удаления; история и detail задают разные условия и цель. `scanSessionKey` централизует строковый снимок `subject + generation`, но не правила доступа или ключи панелей.

**Переиспользование:** вынос в публичный API оправдан, когда есть конкретные потребители с одинаковым контрактом. Секции, которые нужны только одному экрану, можно держать внутренними: не добавлять варианты и параметры ради будущих сценариев.

**Параллельная работа:** не смешивать шаг 4 с переносами истории, формы, detail или сессии. Один владелец на общие `httpScanTransport`, `ScanDetailPage`, auth singleton, конфиги и lockfile. Передавать срез на приёмку после подтверждения эквивалентности на синтетике. Изменять импорты потребителей и `vi.mock` вместе с перемещением реализации; не оставлять два независимых контекста, класса ошибок или таймера под старым и новым именем.

## 7. Реальные shell-команды и условия остановки

Команды ниже — локальные проверки, не результаты прогонов; cwd — корень `diplom`, не вложенный пример. Использовать установленные зависимости и синтетические фикстуры. Browser suites должны блокировать неожиданные origin/method/path и service workers. Без внешних endpoint, live, `.env`, секретов или выкладки.

| Срез | Адресная проверка, затем повтор на конечном дереве |
|---|---|
| Шаг 1 и форма | `pnpm exec vitest run tests-vite/ui/scans/scanCreateManualDigest.test.tsx tests-vite/ui/scans/task53RepositoryTags.test.tsx tests-vite/ui/scans/refactor/createParity.test.tsx` → `pnpm exec playwright test -c tests-e2e/playwright.config.ts scans.accessibility.spec.ts -g 'demo history and create'`. |
| Шаг 7, будущая проверка eligibility/submit | `pnpm exec playwright test -c tests-e2e/scan-create-long-reference.config.ts scan-create-long-reference.spec.ts` — только сценарий длинного ручного reference на `127.0.0.1:4197`: синтетические ответы eligibility и create, не живой запуск. Перед запуском сверить `webServer.cwd`: у этого конфига та же оговорка о пути к Vite, что в п. 2 ниже. Если мок не стартует, зафиксировать блокер, не переключаться на стенд. |
| Kubb, шаги 3–4 | `pnpm api:check` и узкий browser HTTP: `pnpm --filter @diplom/scan-api exec tsx --test src/scans/browser-scans.list.http.test.ts`. `pnpm api:generate` — только для намеренного обновления SDK; `api:snapshot` отсутствует. |
| HTTP и история | В рабочем diff: `pnpm exec vitest run tests-vite/ui/scans/refactor/listPageWireParity.test.ts`. Остальные команды для истории, timeline, compare и подсказки формы — в [главе API, §6](sol-frontend-api.md); `pnpm exec playwright test -c tests-e2e/playwright.config.ts auth.demo.spec.ts -g 'confirmed history'` использует перехваченный HTTP и не заменяет проверку всех веток курсора. |
| Аккаунт, preferences, reset | Команды в [главе про сессию, §5](sol-frontend-session.md); для readiness отдельно `pnpm exec vitest run tests-vite/ui/PasswordResetPage.test.tsx` + `pnpm exec playwright test -c tests-e2e/playwright.config.ts auth.demo.spec.ts -g 'forgot-password keyboard'`. |
| Отчёт и чат | `pnpm exec vitest run tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx tests-vite/ui/scans/reportPaging.test.tsx tests-vite/ui/scans/summaryDeepLink.test.tsx tests-vite/ui/scans/refactor/chatParity.test.tsx` → `pnpm exec playwright test -c tests-e2e/playwright.config.ts report-tabs.mock.spec.ts ordinary-chat-consent.mock.spec.ts`. |
| Сравнение | `pnpm exec vitest run tests-vite/ui/scans/scanComparison.test.ts tests-vite/ui/scans/scanComparisonScope.test.tsx` → `pnpm test:e2e:comparison`. Отдельный конфиг на loopback `4179`; не входит в основной `test:e2e`. |
| Лендинг, доступность, загрузка | `pnpm exec vitest run tests-vite/ui/HomePage.test.tsx tests-vite/ui/RouteLoading.test.tsx` → `pnpm exec playwright test -c tests-e2e/playwright.config.ts scans.accessibility.spec.ts -g 'landing:'`. Сравнить 320 px и desktop, Tab/Enter/Escape, Back, reduced motion и смену предпочтения, горизонтальное переполнение и видимость активного элемента. |
| Финал | `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:admin`; на согласованном чистом окружении `pnpm lint`, `pnpm check` (включает backend/broker, **не** включает Playwright). Отдельно выполнить нужные browser suites. Доказательство UI — локальный Playwright, не `--list`, `typecheck`, скриншот старой версии или успешная сборка. |

**Два нюанса baseline, которые лучше узнать до первого PR:**

1. Корневые `lint: eslint .` и `format: prettier --write .` шире состава workspace и `tsconfig.include`. В `eslint.config.js` нет отдельного ignore для `пример хорошего проекта фронта/`; ESLint и корневой `.prettierignore` уже исключают `src/shared/api/generated/browser/`. Не запускать blanket format: можно изменить чужой референс и исторические файлы. Сначала проверять конкретные изменённые пути (`pnpm exec eslint src/features/scan-create`, Prettier `--check` только на них). Если нужны дополнительные исключения для референса, проверять, что ручные `src` и тесты по-прежнему проверяются; не отключать lint проекта ради зелёного CI. Отдельно проверить состав итогового CSS Tailwind: наличие второго дерева на диске само по себе не доказывает попадание в сборку.
2. [Основной Playwright config](../../tests-e2e/playwright.config.ts) рассчитан на Chromium, loopback `4178`, тестовый Vite с `envDir: false` и без proxy. У `webServer` нет явного `cwd`, а в команде путь `tests-e2e/report-task-39.vite.config.ts` записан **от корня**. В локально установленном Playwright 1.59.1 плагин по умолчанию берёт каталог config; проверить старт на baseline. Если путь резолвится как `tests-e2e/tests-e2e/...`, отдельный fix тестового конфига — явно задать корень, как уже сделано в [конфиге сравнения](../../tests-e2e/scan-comparison.mock.config.ts), затем повторить **ту же** исходную проверку. Не подменять стендом. Если не хватает зависимостей либо Chromium, зафиксировать блокер; согласовать `pnpm install --frozen-lockfile` / `pnpm exec playwright install chromium` вместо молчаливой установки.

**Измерение производительности:** фиксировать одну и ту же версию lockfile, локальные данные, viewport, motion и маршрут. До/после записать размеры JS/CSS в `dist` и `dist-admin` (raw и gzip), цепочку загрузки `/` → `/scans/:scanId` → открытие редактора, число GET/POST и активных подписок, время до интерактивного состояния на одинаковом профиле. Дедупликация запроса на A/B с одинаковым ID — полезна; «ускорение» cached read вместо подтверждения доступа — ошибка. Имя чанка может измениться, а его содержимое и момент загрузки важнее имени. Не вводить произвольный лимит KB/миллисекунд без исходного измерения.

**Шаблон сдачи каждого шага:** `старый путь#символ → новый владелец; режим и действие; HEAD + релевантный diff; один и тот же fixture до/после; cwd и команда; DOM/фокус + число запросов + состояние кеша; совпало / изменилось / не проверено; как отключить именно этот перенос`. Перенос не принят, если поздний ответ видит другой пользователь, повторилась запись, отказ превратился в пустой успех, исчезли строки при retry, изменился hash/фокус или не выполнена релевантная браузерная проверка. Откат — вернуть единственного вызывающего к предыдущей реализации, не чистить данные пользователя, не отправлять повтор и не монтировать обе версии одновременно.
