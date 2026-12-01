# План для Сола: рефакторинг фронтенда OCI / VISION

**Цель:** сделать так, чтобы поиск образа можно было менять внутри фичи создания, чтение HTTP — по одному проверенному контракту, а экран отчёта — без одновременного изменения сессии, пагинации и чата. При этом пользователь должен видеть те же данные, в тот же момент, на тех же маршрутах. Результат — не новое дерево каталогов само по себе, а проверяемая замена конкретных зависимостей.

**Начни с `imageSelection`, а не с установки Kubb или разрезания `ScanDetailPage`.** У первого изменения есть четыре известных production-потребителя, нет причин менять сеть и есть тесты формы. Первый сетевой перенос — отдельно: `GET /api/v1/browser/scans` внутри `listPage`, **после** появления проверенного локального OpenAPI. Если подготовка схемы задержится, перенос UI не блокируется.

### Как пользоваться планом

Для одного шага выбери локальный скилл Zed: [diplom-refactor-ui](../../.agents/skills/diplom-refactor-ui/SKILL.md) — перенести код без смены поведения; [diplom-kubb-contract](../../.agents/skills/diplom-kubb-contract/SKILL.md) — проверить или заменить один браузерный HTTP-вызов; [diplom-refactor-session](../../.agents/skills/diplom-refactor-session/SKILL.md) — выделить чтение сессии или guard без изменения доступа. Например: «Используй `diplom-refactor-ui` для шага 1; сетевые вызовы и выбор транспорта не меняй».

| Если берёшь в работу… | Открой рабочую карту | Что в ней проверять перед переносом |
|---|---|---|
| Историю, создание, detail, отчёт, сравнение или чат | [Экраны: текущий символ → новый владелец, 4 пары «до/после»](sol-frontend-features.md) | Фокус, URL, срок жизни запроса, чтение одной страницы против полного набора; какие модули **не** делить. |
| Генерацию, транспорт или кеш | [API: инвентарь операций, сквозной GET, целевой конфиг Kubb и откат](sol-frontend-api.md) | Кто формирует реальный ответ, что проверяет parser, что допускается в кеш, почему generated hook не заменяет каждый `fetch`. |
| Вход, выход, аккаунт, настройки, маршруты или второй HTML-вход | [Сессия: карта режимов, два примера и матрица гонок](sol-frontend-session.md) | Где нужен свежий `/me`, чем смена пользователя отличается от нового входа того же пользователя и почему у admin нет API. |

Эти главы — части одного плана. Ниже — общая архитектура, порядок интеграции, примеры для остальных областей и приёмка. Пути в тексте — от `diplom/`, если явно не указан каталог примера. Предложенные файлы и команды не выдаются за существующие.

## 1. Исходная точка: что уже работает и что мешает

Статический срез рабочего дерева **01.12.2026**; HEAD на момент осмотра — `e8f7ecfe6b400aec354b341684ff55e8135b084b`. Рабочее дерево **не равно HEAD**: среди прочего уже изменены `package.json`, `ScanSummaryPanel.tsx`, создание, detail и сравнение. Каталог примера виден Git как untracked. План учитывает код на диске; перед реализацией повторить инвентаризацию, не откатывать чужие изменения. Ни одна приведённая далее команда продукта не была запущена для подготовки плана.

| Наблюдение в дипломе | Вывод для реализации |
|---|---|
| [Манифест](../../package.json), [workspace](../../pnpm-workspace.yaml), [TS](../../tsconfig.json): React 19, TS 5.9 strict, Vite 7/SWC, Router 7, TanStack Query 5, RHF 7, Zod 4, Tailwind 4; pnpm workspace содержит `.` и `server/api`. | Оставить этот стек и lockfile. Не переходить на Next, другой роутер, axios, отдельный frontend-пакет или глобальный store ради сходства с примером. Зависимость в манифесте не равна её использованию в runtime. |
| [main](../../src/main.tsx), [провайдеры](../../src/app/providers/AppProviders.tsx), [роутер](../../src/app/routes/ScanRoutes.tsx): слои уже существуют. [Страница создания](../../src/pages/scans/ScanCreatePage.tsx) фактически собирает `useScanCreate(demo)` и `ScanCreateView`. [ScanSelect](../../src/shared/ui/ScanSelect.tsx) и [примитивы](../../src/shared/ui/scan-primitives.tsx) уже есть. | Не начинать со scaffold и новой дизайн-системы. Тонкую страницу и специализированные примитивы использовать как положительный пример самого диплома. |
| На момент среза в `src`: 99 `.tsx`, 77 `.ts` (включая colocated-тесты), 48 CSS. В `pages` — 73 TS/TSX и 33 CSS. `ScanDetailPage.tsx` — 1158 строк, `ScanSummaryPanel.tsx` — 1082, `ScanReportSections.tsx` — 825, `DemoAuthPage.tsx` — 732, `useScanCreate.ts` — 582. | Это указатели для чтения, не нормы длины. Например, в detail на одном уровне живут guard снимка, подписка, cancel и навигация. Делить по смене ответственности; не прятать те же 1000 строк в `usePageController`. |
| В production-исходниках `features` найдено **7 прямых импортов `@/pages/` в 5 файлах**: четыре потребителя `imageSelection` и три импорта в `useSummarySourceCheck`. В `runtimeTransport.ts` есть прямые импорты двух серверных модулей. | Первые семь устранить переносом владельца, с тестами. Второе — отдельная межпакетная граница: не копировать валидатор и не менять формат данных. Не превращать механический перенос в рефакторинг сервера. |
| В дипломе есть пакеты Kubb 4 и плагины, но нет рабочего корневого `kubb.config.ts`, скрипта генерации или собственного локального OpenAPI для browser API. В примере есть и конфиг, и generated consumers. | Сначала подтвердить один метод и статус ответа у backend. Чужая OpenAPI, таблицы SQLite и тип `ScanTransport` не являются контрактом браузерного HTTP. |
| [Сборка main](../../vite.config.ts) включает `index.html` **и** `admin.html`; [сборка admin](../../vite.admin.config.ts) отдельно пишет `dist-admin`. [AdminApp](../../src/admin-app/app/AdminApp.tsx) — статический каркас. | Не вводить `/admin` в main-router, login администратора или fallback чужого приложения. Проверять оба входа; не подключать редактор чата, `/me` или API сканов к admin. |

## 2. Что перенести из примера, а что оставить в примере

| Основание | Решение для диплома |
|---|---|
| [RULES.md примера](../../пример%20хорошего%20проекта%20фронта/RULES.md) и [публичный модуль формы встречи](../../пример%20хорошего%20проекта%20фронта/src/features/meetings/form/index.ts): различаются поля, схема, преобразование при отправке и UI. | В `scans/create` оставить одну RHF-форму. `imageReference` и `checks` — поля; выбор подсказки, ожидание допуска и восстановление попытки — сценарий вокруг формы. Не создавать `store.ts` и `mappers.ts` для каждой фичи: маленькой форме входа не нужен глобальный Zustand, одинаковым DTO — mapper. |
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
    scans/
      create/{model,ui}/            # поля/выбор/допуск/submit и их представления
      history/{model,ui}/           # подтверждённые страницы, состояния и строка истории
      detail/{model,ui}/            # status, hints, cancel; запрос не принадлежит кнопке
      saved-report/model/           # чтение полного подтверждённого набора для разных потребителей
      report/{sections,paging,navigation,ui}/
      comparison/{model,ui}/        # упорядоченная пара и дельты; не владелец одиночного отчёта
      chat/{model,ui}/              # редактор и подтверждение доставки, не launcher
  shared/
    api/{auth,preferences,scans}/   # действующие парсеры, клиенты и политики; не удалить массово
    api/browser/request-client.ts  # предлагаемый порт для generated HTTP
    api/generated/browser/         # предлагаемый выход Kubb; clean может касаться только его
    ui/                            # Button, Alert, ScanSelect, RouteLoading, не бизнес-команды
contracts/browser/openapi.json     # предлагаемый проверенный snapshot; не API референса
```

- Направление: `app → pages → widgets → features → shared`; пропуск промежуточного слоя допустим. `features` не импортирует `pages`/`widgets`; `model` не импортирует view даже ради типа props. Выделять тип поближе к сценарию; не заводить глобальный `types.ts` для всех DTO, DOM props и бизнес-состояний сразу.
- Внутри модуля — соседние относительные импорты; между областями — существующие алиасы TS. Сейчас **нет `@/widgets/*`**. При реальном переносе `ScanShell` добавить алиас одним изменением и проверить main, admin, Vitest и Vite Playwright; до этого использовать разрешимый относительный путь. Не добавлять новый Babel resolver.
- Стабильный внешний вход фичи — небольшой именованный экспорт конкретного сценария. Внутренние модули не ходят через собственный `index.ts`; тяжёлый редактор, CSS и весь generated SDK не переэкспортировать в общий barrel. Временный экспорт со старого пути допустим на переходе; в описании изменения указать его потребителей и когда удалить. Реализация и конструкторы ошибок остаются в одном месте, иначе сломается `instanceof`.
- Ключ запроса, DTO по сети и модель экрана — три разных вещи. Query владеет полученным результатом; подтверждённая цепочка страниц, lock активной отправки и `AbortController` живут у одного контроллера операции. URL владеет **применённой** парой/якорем, форма — ещё не применённым выбором, локальная подписка — фокусом. Не делать двустороннюю синхронизацию «Query → Zustand → RHF → Query».
- За пределами фичи остаются публичный HTTP и общие UI. Например, прямые импорты `server/runtime/src/{contract,runtime-json}.js` из `runtimeTransport.ts` — осознанное исключение до отдельного решения. Если потребуется устранить зависимость: выделить **один** browser-safe модуль контракта для двух потребителей, проверить одинаковые байты/декодирование на синтетике, отсутствие Node-only зависимостей в web bundle. Без такого договора — оставить, не писать второй парсер.

## 4. Разборы кода: не просто переложить файлы

### 4.1. Создание: одно и то же условие допуска записано дважды

**Сейчас**, [scanCreateSchema.ts, `deriveScanCreateSelection`](../../src/features/scans/create/scanCreateSchema.ts):

```ts
const selectionEligible = !eligibilityBusy && localEligibility?.imageReference === imageReference && localEligibility.eligible &&
  localEligibility.allowedCheckSets.some(set => set.join(',') === checkIdentity);

const recoveryEligible = !restoredAttempt || recoveryApproval === JSON.stringify([epoch, imageReference, checkIdentity]) &&
  !eligibilityBusy && localEligibility?.imageReference === imageReference && localEligibility.eligible &&
  localEligibility.allowedCheckSets.some(set => set.join(',') === checkIdentity);
```

**Предлагается**, в той же чистой функции; это проекция для UI, а не замена проверки при submit:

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

### 4.2. Настройки: запрос внутри панели не равен обычному `useQuery`

**Сейчас**, [ReportPreferencesPanel.tsx, `freshBaselineMatches`](../../src/features/auth/ReportPreferencesPanel.tsx), фрагмент:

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

Это проверка перед возвратом приостановленного черновика и фокуса. Код ниже сверяет **ровно четыре поля**, в том числе владельца и ревизию, при ошибке возвращает `false`. Обычное обновление `reportPreferences` публикует новый snapshot; подстановка его здесь меняет смысл. **Предлагаемый вызов** вместо HTTP в компоненте:

```ts
function freshBaselineMatches({ session, source }: SuspendedView, signal: AbortSignal) {
  return matchesRemotePreferenceBaseline(session.subject, source, signal);
}
```

`matchesRemotePreferenceBaseline` — новый узкий метод рядом с `shared/api/preferences/reportPreferences.ts`. Перенести туда исходное тело целиком; передать только subject, нужные поля и сигнал, а не DOM ref или `SuspendedView`. Он ничего не публикует в store/cache и не меняет разрешения устройства. В `ReportPreferencesPanel` остаётся проверка актуальности **после** `await` до восстановления; `suspendFocus`/`restoreFocus` остаются в UI. При несовпадении/отказе вернуть прежний результат, а не показывать устаревшие поля. Критерий: `ReportPreferencesRevalidation.test.tsx`, `reportPreferences.remote.test.tsx`, keyboard-проверка `/account` до/после.

### 4.3. Сводка: вынести представление прежде, чем делить асинхронный сценарий

**Сейчас**, [ScanSummaryPanel.tsx, `SummaryScope`](../../src/features/scans/ScanSummaryPanel.tsx), внутри контроллера снятия/генерации сводки:

```ts
const location = useContext(UNSAFE_LocationContext)?.location;
const initialIntent = useRef<SummaryIntent | undefined>(
  summaryFragmentId(location?.hash ?? '') ? undefined : 'automatic',
);
```

Эта зависимость связывает поведение сводки с внутренним API роутера. При открытии сохранённой ссылки нельзя начинать новую генерацию, даже если на неё есть согласие; отдельно панель может рендериться без Router. **Цель**: после переноса `SummaryProgress` и чистого представления передать контекст навигации из route-композиции через `ScanSummaryPanel` в `SummaryScope`:

```tsx
// В месте композиции, где уже прочитан useLocation():
<ScanSummaryPanel status={status} transport={transport} reportLocation={location}
  onNavigateSource={navigateSource} />

// В SummaryScope: reportLocation — необязательная зависимость, не новый useLocation().
const initialIntent = useRef<SummaryIntent | undefined>(
  summaryFragmentId(reportLocation?.hash ?? '') ? undefined : 'automatic',
);
```

Это эскиз границы: передавать существующие значения вызова, не заводить ещё один `navigateSource` и не сохранять route object в ключах кеша. Обновить **все** route-aware callers и тестовые harness; standalone по-прежнему получает отсутствие location. Для эффекта раскрытия сохранять смену location, включая повторную навигацию с прежним hash, `resultReady` и запрет внутри `[hidden], [inert]`. `SummaryScope` остаётся привязан к session/status/preferences; асинхронный запрос и номер поколения **одни**. Далее разделить метаданные, чтение сохранённого ответа и явную команду генерации, **не меняя** порядок проверок `contextFence`, consent, usage, отмены и принятия источников. Простое открытие скопированной ссылки на отсутствующую сводку → ноль POST; `summaryDeepLink.test.tsx`, `summarySourceCheck.test.tsx`, `llmSummaryPage.test.tsx`.

### 4.4. Главная и CSS: оставить рабочее поведение, уменьшить область изменения

[HomePage.tsx](../../src/pages/home/HomePage.tsx) содержит подписку `useSyncExternalStore(subscribeReducedMotion, readReducedMotion, () => true)`, `ScrollBeam`, `HeroVisual`, `HomeExplorer` и композицию страницы; [HomePage.css](../../src/pages/home/HomePage.css) — 1314 строк. `HomeReveal`, `HomeScrollChapters`, `HomeTagSwipe` уже самостоятельны. Выносить `HomeExplorer` вместе с `exploreTabs` в `pages/home/HomeExplorer.tsx`, затем визуал hero и его motion helpers в `pages/home/HomeHeroVisual.tsx`. Подписка остаётся одна у страницы; не создавать отдельный media-query listener для каждой кнопки. Если нет второго потребителя — не делать универсальный `shared/animation`.

В первом PR **не трогать CSS**: те же обёртки, ключи вкладок, ссылки `/scans/new` и `/demo/scans/partial-demo`, названия и reduced-motion fallback до первого эффекта. Отдельно, если разрез CSS нужен: переносить цельный блок с его media/pseudo-правилами, сохранить порядок импортов и специфичность. `@import 'tailwindcss'` в [глобальном CSS](../../src/app/styles/index.css) — не повод конвертировать все BEM-классы в utilities. `clsx` уже есть в `scan-primitives.tsx`; не вводить автоматический `twMerge`, который может выбросить одну из конкурирующих утилит. Проверить один DOM-узел иллюстрации при переключении вкладки, клавиатуру, ширину 320 px и включение/выключение reduced motion на открытой странице. Тесты: `HomePage.test.tsx` и сценарии `landing:` в `scans.accessibility.spec.ts`.

## 5. Kubb: как фронт будет **получать** данные, а не просто импортировать типы

**У пути два независимых решения.** Первое — кто строит HTTP-вызов; второе — кто решает, когда вызывать его и что допустить в кеш. [Глава API, §§3–6](sol-frontend-api.md) даёт рабочий разбор списка, пример функции, конфиг и правила CI.

1. **История (первый срез).** `ScanListPage → useScanListPages → transport.listPage → generated listBrowserScans → session-bound HTTP → BrowserScansController.list`. Название generated функции предлагается через `operationId`. Обратно: envelope → `parseCurrentList` → проверка продолжения → прежний ключ/подтверждённая страница → строки списка. API на первую страницу — один GET с `limit=50` и без cursor; на следующую — тот же путь с курсором, кодированным один раз. Не создавать второй запрос «для сверки». `select` у hook слишком поздно для очистки данных перед кешированием, а ключ из одного URL не изолирует сессии. Поэтому здесь **работает сам generated client**, но запросами продолжает управлять существующий контроллер.
2. **Пример-кандидат под React Query после пилота — публичный `GET /api/v1/auth/password-reset/status`.** В [PasswordResetPage.tsx](../../src/pages/auth/PasswordResetPage.tsx) уже есть query; в [accountSecurity.ts](../../src/shared/api/auth/accountSecurity.ts) — точный `200`, `passwordResetStatusSchema.safeParse` для двух веток `available`, безопасная обработка ошибок; [AuthController.passwordResetStatus](../../server/api/src/auth/auth.controller.ts) возвращает `reset.status()` с `no-store`. Это не запрос пароля или токена. Подтвердить схему по `server/api/src/auth/auth.a3.test.ts`. Отдельно описать в OAS: **не назначать этому публичному GET** cookie-security закрытого списка. Не привязывать его к `LiveScanSession`. POST reset в этот срез не входит.
3. **Изменение у потребителя.** Сейчас в `PasswordResetPage` буквально `queryFn: ({ signal }) => getPasswordResetStatus(signal)`. Целевая страница читает `const readiness = useResetReadiness()` из `features/auth/model/queries`. Внутри: одна Query, с прежним `queryKey: ['auth','password-reset','status']`, `retry: false`, `staleTime: 0`, `gcTime: 0`, refetch на mount `'always'`, на focus/reconnect `false`. `queryFn` вызывает **generated** `getResetReadiness({ client: resetReadinessClient, signal })`, а не второй ручной `fetch`; `resetReadinessClient` сохраняет HTTP- и error-политику операции. До возврата в кеш должен получиться прежний строго проверенный `PasswordResetStatus`, а не `{data,status,headers}`. Имена будущих адаптеров иллюстративны; проверить фактическую сигнатуру после генерации. Оставить раннее очищение fragment в eager route.
4. **Когда использовать generated hook прямо как в примере.** При подключении `pluginReactQuery` сначала сравнить generated key/options и содержимое кеша с таблицей сценария. Если операция допускает полный envelope в кеше, response уже проверен до кеширования, нет scope-коллизий и опции наблюдения совпадают — обернуть leaf-импорт `use<Operation>` в feature hook с `client` и `query` (реальный образец — `useCurrentUser` выше). Если пришлось бы менять форму кеша или пропустить парсер — оставить `useQuery` + generated client, не перезаписывать сгенерированный файл и не менять семантику `select`. Для readiness тестировать не только DOM: `queryClient.getQueryData(key)`, ровно один GET, 200 с неверным телом, не-200, retry, очистку секрета из URL до чтения, ноль POST без действия. Подключать generated Zod лишь после проверки совместимости с `.strict()`/проекциями.
5. **Что не переводить автоматически.** SSE — native `EventSource` и подсказка перечитать статус, чат — поток с отменой и подтверждением доставки, полный экспорт — сбор согласованного набора, demo — без сети, особые команды — с проверкой поколения/квитанции. Для них цель не «всё через hooks», а отсутствие второго транспорта и соответствие фактическому протоколу. Не использовать второй SDK `openapi-fetch` параллельно с Kubb для одного и того же вызова.

## 6. Последовательность работ и границы PR

Один шаг ниже может потребовать нескольких маленьких PR; **не объединять сетевую замену с перемещением экрана**, даже если затронут один сценарий. Сначала старый код проходит новый characterization-тест, затем проходят те же assertions с новым владельцем. Если тест выявил существующий дефект — зафиксировать отдельно, не исправлять UX молча и не объявлять baseline зелёным.

| Шаг / зависит от | Что делать и где остановиться | Результат, по которому принимать |
|---|---|---|
| **0. Зафиксировать исходное состояние** / первым | Записать HEAD + изменённые/новые пути, cwd, Node/pnpm из среды, главные маршруты/entry, версии из lockfile. Для меняемого сценария: метод/путь/options, ключ, число вызовов, DOM, владелец фокуса, что происходит при отказе. Сохранить только синтетические наблюдения. | Одинаковая fixture даёт воспроизводимый исход; неудача запуска описана отдельно. Проверить и изолировать область lint/format (ниже); чужое дерево и архив остаются нетронутыми. |
| **1. Убрать обратные импорты создания** / 0 | Целиком перенести `pages/scans/imageSelection.ts` в `features/scans/create/model/imageSelection.ts`. Переключить `ScanImageDiscovery`, `scanCreateSchema`, `useScanCreate`, `ScanCreateView`, тесты `scanCreateManualDigest` и `task53RepositoryTags`. Не реорганизовывать отправку одновременно. | Четыре импорта из `pages` исчезли. Поведение ручного ввода, поиска и demo без сети прежнее. `createParity` + Playwright demo create. |
| **2. Выделить одиночный сохранённый отчёт** / 0 (удобно после 1) | Из `loadScanComparison`, `scanComparison`, `useVulnerabilityReportConfirmation` выделить reader и типы одного отчёта; переподключить summary, сравнение, экспорт, package lookup. `ReportCount` вынести из overview к представлению. | Оставшиеся три обратных импорта у `useSummarySourceCheck` исчезли. При неполном наборе нет «полного» экспорта/подтверждения источника. Проверять summary, SBOM export и сравнение на одних фикстурах. |
| **3. Контракт и генерация без переключения UI** / 0; отдельно от 1–2 | С владельцем browser API зафиксировать схему `GET /api/v1/browser/scans`, статусы, необязательную дату и nullable cursor; тест непустой и последней страницы именно на cookie-маршруте. Подготовить локальный snapshot, Kubb-конфиг, изолированный output, типы порта, `api:check`. | Чистая повторная генерация идентична по файлам и байтам, серверный тест проверяет контракт, `typecheck` проходит. Ноль изменённых сетевых вызовов в UI. Нет доказанного контракта — сериализацию не переключать. |
| **4. Первая замена HTTP** / 3 | Только `createAuthorizedScanTransport().listPage`, сохранение `AbortSignal`, credentials, класса ошибки, парсера и области кеша. Не менять `list()`/pager/fixtures или `/me`. | До/после совпали первая страница, продолжение, отказ, позднее тело при A→B и A→выход→A. Проверить `/scans`, timeline, compare и подсказку на форме. Порт откатывается одним изменением вызова. |
| **5. История и составные блоки** / 2; не в PR 4 | Перенести `useScanListPages` в `history/model`, выделить `HistoryRow` и `HistoryAction`; сохранить разные режимы refresh списка, timeline и выбора пары. Позднее по одному вынести `ScanReleaseVerification`, `ScanPackageImpact`, `ScanSbomWatchPanel`, `ScanBulletinChecklist` вместе с их чистыми моделями к своим сценариям. Передача `BulletinDraft` остаётся через общую страницу. | Дозагрузка/повтор не теряют подтверждённые строки, история не дочитывается автоматически. Направление передачи черновика и отсутствие записи в demo прежние. См. `ScanReleaseVerification.test.tsx`, `ScanPackageImpact.test.tsx`, `scanSbomWatch.test.tsx`, `ScanBulletinChecklist.test.tsx`. |
| **6. Сессия, формы аккаунта и shell** / 0, после стабилизации 4 если затрагивает те же вызовы | Общее чтение `/me` и сравнение `subject + generation`, разные профили наблюдения. Затем по одной команде формы; `freshBaselineMatches` отдельно. Перенести `ScanShell` в widgets только после того, как его компонует страница вместо фичи создания. | Матрица [сессии](sol-frontend-session.md), включая фоновые чтения, смену той же identity и разные logout. Eager reset, URL, admin и момент очистки приватных данных неизменны. |
| **7. Разделить форму создания** / 1, стабильный контекст из 6 | Отделить read-only discovery, допуск, явную отправку; `viewTypes` не импортирует JSX. Разбиение view по секциям, не по одному input. RHF и память попытки остаются в исходных границах; проверку из §4.1 упростить отдельным коммитоподобным срезом. | Устаревший ответ/отмена не меняют форму, восстановление не отправляет команду, двойная активация не создаёт вторую попытку. Тот же доступный фокус и текст ошибки. |
| **8. Detail и секции отчёта** / 2, 6 | Сначала чистые `reportAnchor`/состояния представления; затем статус со своим guard; затем эффекты SSE/poll/cancel; последними — отдельные виды `ScanReportSections` и pager. `useScanStatus` монтируется строго один раз в ветке. | Подсказка SSE не заменяет GET, нет позднего возврата из terminal; stale не разрешает действия. Смена вкладки, hash, Back и retry сохраняют подтверждённую страницу и фокус; отказ владельцу скрывает старый отчёт. |
| **9. Сравнение** / 2, 5 | Развести draft/применённую пару, правила URL, загрузку A/B и JSX. Не вводить новый endpoint сравнения; граф зависимостей и конфигурацию образа не загружать по клику на несвязанную вкладку вместо прежнего сценария. | `scanComparisonScope`, `scanReassessmentSwap`, `scanDependencyPath` + отдельный browser suite сравнения. Обратная пара изменяет направление дельты, одинаковая сторона не читается дважды. |
| **10. Сводка, перевод, чат** / 2, 6, 8 | Сначала переносить view/launcher, далее согласие и команды по одной. Для сводки — §4.3; для перевода оставить `AdvisoryTranslationScope` и проверку контекста/настроек, пока отдельно не охарактеризованы чтения и явная/разрешённая автоматизация. Для чата сохранить один активный запрос и lazy-редактор. | Закрытие окна не отменяет отправку; открытие/смена вкладки её не повторяют. Якорная ссылка не запускает платную операцию. Consent не отправляет сообщение. Любые обращения к провайдерам заменены фикстурами. |
| **11. Главная, стили, загрузка** / 0; независим от схемы | По §4.4. Измерить main-entry, route chunks, редактор и CSS **до** предложения оптимизации; перемещение стилевого импорта проверять отдельно от TSX. | Оба HTML собираются, тяжёлый модуль не попал в новый entry, те же DOM/брейкпоинты/фокус. Не сообщать об ускорении без измерения. |
| **12. Следующий generated consumer, контроль архитектуры** / 3–4, 6 | Второй GET и query policy по §5; после первых реальных переносов включить запрет обратных импортов в lint/архитектурном тесте. Удалять только проверенные переходные экспорты. Обновить архитектурный индекс и описание схемы по реализованному состоянию. | Нет новых `features → pages` или `shared → feature`, дублей сгенерированного DTO/кеша. Ручные исключения задокументированы по операции. Прошли приёмки обеих сборок и затронутых маршрутов. |

**Параллельная работа:** после 0 можно независимо брать листовой `imageSelection`, серверный контракт списка и Home. Один владелец на общие `httpScanTransport`, `ScanDetailPage`, auth singleton, конфиги и lockfile. Передать работу по `listPage` владельцу истории только **после** фиксации транспортной эквивалентности. Изменять импорты потребителей и `vi.mock` вместе с перемещением реализации; не оставлять два независимых контекста, класса ошибок или таймера под старым и новым именем.

## 7. Как проверять и когда остановиться

Все команды ниже — **для будущей реализации**, cwd — корень `diplom`, не вложенный пример. Использовать текущие установленные зависимости/локальные фикстуры. Browser suites должны блокировать неожиданные origin/method/path и service workers; никаких реальных сессий, внешнего сканирования, платных вызовов или выкладки.

| Срез | Адресная проверка, затем повтор на конечном дереве |
|---|---|
| Шаг 1 и форма | `pnpm exec vitest run tests-vite/ui/scans/scanCreateManualDigest.test.tsx tests-vite/ui/scans/task53RepositoryTags.test.tsx tests-vite/ui/scans/refactor/createParity.test.tsx` → `pnpm exec playwright test -c tests-e2e/playwright.config.ts scans.accessibility.spec.ts -g 'demo history and create'`. |
| HTTP и история | `pnpm exec vitest run tests-vite/ui/scans/scanTransport.test.ts tests-vite/ui/scans/websiteBList.test.tsx tests-vite/ui/scans/scanListReloadRetry.test.tsx` → `pnpm exec playwright test -c tests-e2e/playwright.config.ts auth.demo.spec.ts -g 'confirmed history'`. Дополнить fixture-продолжением/отказом при необходимости: проверка первой страницы не доказывает пагинацию. Для схемы добавить собственную проверку browser GET; весь `pnpm test:api` её не заменяет. |
| Аккаунт, preferences, reset | Команды в [главе про сессию, §5](sol-frontend-session.md); для readiness отдельно `pnpm exec vitest run tests-vite/ui/PasswordResetPage.test.tsx` + `pnpm exec playwright test -c tests-e2e/playwright.config.ts auth.demo.spec.ts -g 'forgot-password keyboard'`. |
| Отчёт и чат | `pnpm exec vitest run tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx tests-vite/ui/scans/reportPaging.test.tsx tests-vite/ui/scans/summaryDeepLink.test.tsx tests-vite/ui/scans/refactor/chatParity.test.tsx` → `pnpm exec playwright test -c tests-e2e/playwright.config.ts report-tabs.mock.spec.ts ordinary-chat-consent.mock.spec.ts`. |
| Сравнение | `pnpm exec vitest run tests-vite/ui/scans/scanComparison.test.ts tests-vite/ui/scans/scanComparisonScope.test.tsx` → `pnpm test:e2e:comparison`. Отдельный конфиг на loopback `4179`; не входит в основной `test:e2e`. |
| Лендинг, доступность, загрузка | `pnpm exec vitest run tests-vite/ui/HomePage.test.tsx tests-vite/ui/RouteLoading.test.tsx` → `pnpm exec playwright test -c tests-e2e/playwright.config.ts scans.accessibility.spec.ts -g 'landing:'`. Сравнить 320 px и desktop, Tab/Enter/Escape, Back, reduced motion и смену предпочтения, горизонтальное переполнение и видимость активного элемента. |
| Финал | `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:admin`; на согласованном чистом окружении `pnpm lint`, `pnpm check` (включает backend/broker, **не** включает Playwright). Отдельно выполнить нужные browser suites. Доказательство UI — локальный Playwright, не `--list`, `typecheck`, скриншот старой версии или успешная сборка. |

**Два нюанса baseline, которые лучше узнать до первого PR:**

1. Корневые `lint: eslint .` и `format: prettier --write .` шире состава workspace и `tsconfig.include`. В `eslint.config.js` нет отдельного ignore для `пример хорошего проекта фронта/`; отдельного `.prettierignore` в корне не найдено. Не запускать blanket format: можно изменить чужой референс и исторические файлы. Сначала проверять конкретные изменённые пути (`pnpm exec eslint src/features/scans/create`, Prettier `--check` только на них). Для постоянного решения предложить узкие excludes для референса/целиком generated и протестировать, что handwritten `src`, tests и их ошибки по-прежнему проверяются; не отключать lint проекта ради зелёного CI. Отдельно проверить состав итогового CSS Tailwind: наличие второго дерева на диске само по себе не доказывает попадание в сборку.
2. [Основной Playwright config](../../tests-e2e/playwright.config.ts) рассчитан на Chromium, loopback `4178`, тестовый Vite с `envDir: false` и без proxy. У `webServer` нет явного `cwd`, а в команде путь `tests-e2e/report-task-39.vite.config.ts` записан **от корня**. В локально установленном Playwright 1.59.1 плагин по умолчанию берёт каталог config; проверить старт на baseline. Если путь резолвится как `tests-e2e/tests-e2e/...`, отдельный fix тестового конфига — явно задать корень, как уже сделано в [конфиге сравнения](../../tests-e2e/scan-comparison.mock.config.ts), затем повторить **ту же** исходную проверку. Не подменять стендом. Если не хватает зависимостей либо Chromium, зафиксировать блокер; согласовать `pnpm install --frozen-lockfile` / `pnpm exec playwright install chromium` вместо молчаливой установки.

**Измерение производительности:** фиксировать одну и ту же версию lockfile, локальные данные, viewport, motion и маршрут. До/после записать размеры JS/CSS в `dist` и `dist-admin` (raw и gzip), цепочку загрузки `/` → `/scans/:scanId` → открытие редактора, число GET/POST и активных подписок, время до интерактивного состояния на одинаковом профиле. Дедупликация запроса на A/B с одинаковым ID — полезна; «ускорение» cached read вместо подтверждения доступа — ошибка. Имя чанка может измениться, а его содержимое и момент загрузки важнее имени. Не вводить произвольный лимит KB/миллисекунд без исходного измерения.

**Шаблон сдачи каждого шага:** `старый путь#символ → новый владелец; режим и действие; HEAD + релевантный diff; один и тот же fixture до/после; cwd и команда; DOM/фокус + число запросов + состояние кеша; совпало / изменилось / не проверено; как отключить именно этот перенос`. Перенос не принят, если поздний ответ видит другой пользователь, повторилась запись, отказ превратился в пустой успех, исчезли строки при retry, изменился hash/фокус или не выполнена релевантная браузерная проверка. Откат — вернуть единственного вызывающего к предыдущей реализации, не чистить данные пользователя, не отправлять повтор и не монтировать обе версии одновременно.
