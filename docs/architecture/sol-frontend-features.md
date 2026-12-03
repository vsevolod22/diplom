# План: границы экранов проверок и чата в основном фронтенде

**Первый перенос — не деление `ScanDetailPage` и не замена транспорта.** Сначала вернуть выбор образа его потребителю (`create`) и отделить чтение сохранённого отчёта от сравнения двух отчётов. Это устраняет зависимости `features → pages` и даёт устойчивые входы для последующего деления экранов. Проверка успеха — прежний URL, тот же видимый результат, тот же владелец фокуса и те же обращения к клиенту при том же действии, а не число новых каталогов.

Это план изменений, не описание уже выполненного рефакторинга. Область — `src/main.tsx` → `AppProviders` → `ScanRoutes`, без отдельного `admin-app`, серверной реализации и изменений API. Источники — код main, исходники тестов и локальный проект-пример; ни результаты прежних прогонов, ни данные пользователей не используются. Ниже пути отсчитываются от корня `diplom/`.

## 1. Что сегодня является экраном

| Путь в браузере | Действительная точка входа | Граница, которую нельзя потерять |
|---|---|---|
| `/scans` | `src/pages/scans/ScanListPage.tsx` → `ScanListSession` | Это и есть «Мои проверки» (история). Страницы списка, ручной повтор, обновление активных строк, переход на detail. Здесь же компонуются сводка сбоев, проверка релиза, поиск пакета, список наблюдения и передача черновика в бюллетень. |
| `/scans/timeline` | `src/pages/scans/ScanTimelinePage.tsx` → `TimelineSession` | Другая проекция загруженной истории: репозиторий, платформа, сборки и повторные проверки. Ссылки на упорядоченную пару A/B. Это не второй владелец фонового опроса. |
| `/scans/new` | `src/pages/scans/ScanCreatePage.tsx` → `useScanCreate` + `ScanCreateView` | Страница **уже** тонкая. Разделять нужно поиск, допуск и подтверждённую отправку внутри feature, а не создавать новый мастер с иными шагами. |
| `/scans/:scanId` | `src/pages/scans/ScanDetailPage.tsx` → `ScanDetailContent` **или** `ScanReportEvidencePage` | Ход проверки, итог, вкладки отчёта, запись по ссылке и чат — варианты одного маршрута. Режим выбирается статусом и фрагментом URL; отдельные `/report` и `/chat` не нужны. |
| `/scans/compare` | `src/pages/scans/ScanComparePage.tsx` → `CompareSession` | Черновой выбор и применённая пара различаются. Загрузка и отображение сравнения привязаны к применённым `a`, `b`, а не к каждому выбору в форме. |

У всех пяти маршрутов в `src/app/routes/ScanRoutes.tsx` есть `/demo`-вариант без `LiveScanSession`. Демо списка использует `fixtureScanTransport`; timeline и compare подставляют в чтение истории `compareDemoScans()` и имеют **разные** ключи fixture. Не вводить `/history`, не показывать демо вместо ошибки доступа. Сохранить раздельные `lazy`-импорты страниц, `RouteErrorBoundary key={pathname}`, `Suspense` с `RouteLoading`. `src/widgets/layout/SiteLayout.tsx` отвечает за заголовок документа, skip-link и фокус при смене `pathname`, а не при смене фильтра, hash или приходе данных. `src/widgets/scan-shell/` — отдельный публичный вход для `<main>`, навигации раздела, пометки демо и выхода из аккаунта; он не заменяет `LiveScanSession`. `scanWorkspacePaths(demo)` из `src/features/scans/navigation.ts` — общий источник статических ссылок для оболочки и экранов, не таблица router.

## 2. Какие решения брать из примера

Префикс файлов в таблице — `пример хорошего проекта фронта/src/`. Заимствуем **границу ответственности**, а не зависимости, модель авторизации или сетевой код другого продукта.

| Проверенный пример | Как применить здесь | Что не переносить |
|---|---|---|
| `pages/dashboard/meeting/create/CreateMeetingsPage.tsx`: `CreateMeetingPage` читает `location.state`, соединяет форму, `MeetingEditorProvider` и `CreateMeetingFeature`. `features/meetings/form/ui/MeetingFormPage/MeetingFormPage.tsx` принимает `children`, `onBack`, `headerActions`. | Страница собирает окружение, тело формы получает данные и обработчики. Оставить один экземпляр формы и прежний DOM, не дублировать провайдер внутри вынесенных шагов. | Предзаполнение встречи из `location.state`, новый провайдер или новый источник согласия. |
| `pages/dashboard/meeting/list/MeetingsPage.tsx` отдельно импортирует `MeetingsPageHeader`, `useMeetingsInfiniteScroll`, `MeetingsCard` и `mapMeeting`; варианты карточки живут в `features/meetings/list/modules/MeetingsCard/`. | Отделить представление строки и заголовка от координации загрузки, использовать одну модель истории для списка, timeline и выбора пары. | `useInfiniteQuery` с `keepPreviousData` и автоматическую подгрузку при прокрутке: в main продолжение явно запрашивает пользователь, а предыдущий владелец недопустим даже на один кадр. |
| `features/ai-chat/index.ts` экспортирует `AskAiWidget` и `AskAiButton`; `modules/AskAiWidget/AskAiWidgetSession.tsx` связывает `useAskAiWidgetView`, `MessagesPane`, `ChatInput`, `HeaderBar`. Внутри feature есть отдельные `model/conversation` и `model/transport`. | Ограничить вход в чат панелью и контрактом открытия; окно, редактор и подтверждение ответа разделить. Странице не нужен парсер ответа, редактору — клиент. | Сокет, список тредов, токены и повтор отправки из чужой модели. У main собственные чтения, согласие и протокол доставки. |

## 3. Карта переноса: от символа к владельцу

Для компактности ниже `P/` = `src/pages/scans/`, `F/` = `src/features/scans/`, `W/` = `src/widgets/`. Справа — **предлагаемые** пути. Страницы по старым путям удобно оставить именованными точками входа для router и тестов. Направление: страница компонует виджеты и features; виджет может использовать feature; внутри `features/scans` общая предметная модель не знает об экранах, которые её вызывают. Существующие браузерные клиенты и декодеры остаются в `src/shared/api/`; это не повод переносить туда всю предметную логику.

| Сейчас: путь и символ | Цель и смысл разделения |
|---|---|
| `W/layout/SiteLayout.tsx#SiteLayout`; `F/LiveScanSession.tsx#LiveScanSession`, `F/liveScanContext.ts#LiveScanContext` | Оставить на месте. Первый — общий каркас сайта, второй — проверка сессии **до** приватного дерева, третий — тот же объект контекста для страниц и тестов. Не создавать общий провайдер для demo/live. |
| Старая граница: `F/ScanShell.tsx#ScanShell` и `#controlClass` | `W/scan-shell/index.ts` — именованный вход виджета. Оболочку монтирует `ScanCreatePage`, не `ScanCreateView`. Класс фильтра локален в `F/ScanFilterSheet.tsx`; stylesheet `scan-a1.css` остался по прежнему пути. Сохранены место единственного `<main>`, `compact` и проверка `mounted` перед редиректом после выхода. |
| `P/useScanListPages.ts#useScanListPages`, `P/ScanListPage.tsx#ScanListSession`, `#HistoryAction` и JSX строк | `F/history/model/useScanListPages.ts` — чтение и подтверждённые страницы; `P/history/ScanListSession.tsx` — доступ, ручной повтор и передача `bulletinDraft`; `F/history/ui/HistoryAction.tsx`, `F/history/ui/HistoryRow.tsx` — кнопка с прежним ref и строка с одним `Link`. Передавать строке уже полученный `ScanSummary`, не заводить запрос на строку. |
| `P/ScanTimelinePage.tsx#TimelineSession`, `P/scanTimeline.ts#groupTimeline`, `#timelineEntries`, `P/ScanPackageHistory.tsx#ScanPackageHistory` | `P/timeline/TimelineSession.tsx`, `F/history/model/scanTimeline.ts`, `F/history/modules/ScanPackageHistory.tsx`. Один pager на экземпляр экрана; группировка и ссылки работают по загруженным строкам, не дочитывают всю историю. |
| `P/imageSelection.ts#normalizeDockerHubReference`, `#validDiscoveryQuery`, `#lookupExampleDigest`, пресеты и разбор reference; `F/create/scanCreateSchema.ts#deriveScanCreateSelection` | `F/create/model/imageSelection.ts`, `F/create/model/scanCreateSchema.ts`. Переключить все четыре production-потребителя `imageSelection`: schema, `useScanCreate`, `ScanImageDiscovery`, `ScanCreateView`. Не дублировать проверку reference в JSX. |
| `F/create/useScanCreate.ts#useScanCreate`: эффект поиска, `restartSearch`, эффект допуска, `create`; `F/create/ScanCreateView.tsx#ScanCreateViewProps` | Оставить `F/create/useScanCreate.ts` координатором **одной** RHF-формы. Извлекать последовательно `F/create/model/useImageDiscovery.ts` (поколение, курсор, abort), `useCreateEligibility.ts` (один существующий `EligibilityClient`, ожидания), `useCreateSubmission.ts` (версия формы, ключ попытки, подтверждение квитанции). Общие типы view/discovery — `F/create/model/viewTypes.ts`, не импорт из UI в модель даже ради типа. Фокус шага, combobox и сообщения оставить у `ScanImageDiscovery`/`ScanCreateView`; `ActiveScanHint` и `findActiveScan` уже отдельны. |
| `P/ScanDetailPage.tsx#ScanDetailPage`, `#ScanDetailContent`, `#StatusSnapshotGuard`, `#recoverableStatusError`, эффект с `subscribeEvents`, мутация `cancellation` | Оставить развилку по `scanId`/hash и `pageKey` в entry. `F/detail/model/useScanStatus.ts` — GET, guard и stale; `F/detail/model/useStatusHints.ts` — подписка, таймеры и их cleanup; `F/detail/model/useScanCancellation.ts` — явная мутация с перепроверкой текущего query state. `F/detail/ui/ScanCancelDialog.tsx` — только подтверждение. `P/detail/ScanDetailContent.tsx` компонует один набор этих хуков; прогресс и `ScanStatusAnnouncement` не заводят второй запрос. |
| `P/ScanDetailPage.tsx#reportAnchor`, `#ReportPanel`, `navigateSource` и обработка POP; `F/reportSourceNavigation.tsx#ReportSourceNavigate` | `P/detail/useReportNavigation.ts` для URL, проверки актуальности и передачи фокуса; `P/detail/ReportPanel.tsx` для семантики вкладки. Контракт категории/ссылки — `F/report/navigation/reportSourceNavigation.tsx`. Summary/chat получают callback с результатом `boolean`, не импортируют страницу и не управляют роутером вместо неё. |
| `P/ScanReportSections.tsx#ScanReportSections`, `#VulnReport`, `#SbomReport`, `#SecretReport`; `P/CursorReportPager.tsx#CursorReportPager`, `#PagerSession`; `P/ScanReportOverview.tsx#ReportCount` | `F/report/sections/{ScanReportSections,VulnReport,SbomReport,SecretReport}.tsx`: выбор секций отдельно от соответствия страницы статусу, фильтров и отображения конкретной секции. `F/report/paging/CursorReportPager.tsx` сначала переносится целиком, вместе со своей границей remount; `F/report/paging/reportRowFingerprint.ts` — проверка повторного чтения. `F/report/ui/ReportCount.tsx` вместе с `countForms`: секциям больше не нужен весь overview с его `ScanImageVerification`. |
| `P/loadScanComparison.ts#collect`, `#loadVulnRows`, `#loadSbom`, `#loadSavedSbomReport`, `#loadSavedVulnerabilityReport`; `P/scanComparison.ts#pinnedTarget`, `#isSavedScan`; `P/useVulnerabilityReportConfirmation.ts` | `F/saved-report/model/readSavedReport.ts`, `F/saved-report/model/savedTarget.ts`, `F/saved-report/model/useVulnerabilityReportConfirmation.ts`. Типы полного набора и его метаданных — рядом, например `F/saved-report/model/types.ts`; типы **дельт пары** остаются в comparison. Общее чтение принимает `transport`, `status`, `signal`; оно не импортирует `scanComparison` или UI и не вводит второй кэш. Пользователи — сравнение, режим по пакетам, SBOM export, `scanPackageLookup`, проверка источника сводки. |
| `P/loadScanComparison.ts#loadScanReportEvidence`; `P/scanReportEvidence.ts#parseScanReportEvidence`, `#scanReportEvidenceHash`; `P/ScanReportEvidencePage.tsx#ScanReportEvidencePage` | `F/saved-report/evidence.ts` — действующий публичный вход для кодирования/разбора фрагмента и типа записи; обычный hash, битая ссылка и точная запись по-прежнему различаются. Сравнение, пакетные сценарии и detail используют его напрямую, без импорта загрузчика. `loadScanReportEvidence` и `P/ScanReportEvidencePage.tsx` не переносились: отдельная ветка того же detail с собственными loading/retry/focus, не новый маршрут. |
| `P/ScanComparePage.tsx#CompareSession`, `#pairSearch`, `#ScanChoice`; `P/loadScanComparison.ts#loadScanComparison`, `#loadSnapshot`; `P/scanComparison.ts#compareInventories`, `#compareVulnerabilities`, `#compareCveReassessment` | `P/comparison/CompareSession.tsx` — URL, черновик, submit и разрешения; `F/comparison/model/pairSearch.ts`, `F/comparison/ui/ScanChoice.tsx`; `F/comparison/model/loadScanComparison.ts` — координация A/B и отмена соседнего чтения; `F/comparison/model/scanComparison.ts` — правила сравнимости и вычисление дельт. Проекция строки, нужная только для сравнения, остаётся здесь. |
| `P/ScanComparisonResults.tsx#ScanComparisonResults`, `#ScanPassport`, `#CveDelta`, `#SbomDelta`; `P/ScanPairNote.tsx#ScanPairNote` | `F/comparison/ui/{ScanComparisonResults,ScanPassport,CveDelta,SbomDelta}.tsx`, `F/comparison/modules/ScanPairNote.tsx`. Паспорт и дельты получают подтверждённые snapshots; заметка имеет свой owner/pair, демо не пишет её в постоянное хранилище. Не включать текст заметки в URL, ключ запроса или загрузчик пары. |
| `F/ScanChatWidget.tsx#ScanChatWidget`, `#ScanChatWidgetControl`; `F/ScanChatPanel.tsx#ScanChatPanel`, `#ChatScope`; `F/chat/ChatView.tsx#ChatView` | `W/report-chat/ScanChatWidget.tsx` — launcher, portal, open/close, Escape и возврат фокуса; `F/chat/ScanChatPanel.tsx` — прежняя ключевая граница; `F/chat/ui/ChatView.tsx` — представление. `F/ChatMarkdownComposer.tsx` → `F/chat/ui/ChatMarkdownComposer.tsx`, `F/ChatConversation.tsx` → `F/chat/ui/ChatConversation.tsx`. Держать тяжёлые импорты редактора и его стилей в модуле редактора. |
| `F/chat/useScanChat.ts#useScanChat`: `readSnapshot`, `operate`, `acceptConsent`, `mutate`; `F/chat/chatPresentation.ts` | Координатор — `F/chat/model/useScanChat.ts`; проверки снимка/источников — `F/chat/model/readChatSnapshot.ts`; проверки согласия и совпадения ревизии — `F/chat/model/chatConsent.ts`; представление — `F/chat/model/chatPresentation.ts`. Сначала выносить функции с явными аргументами. **Один** `request.current`, счётчик поколения и guarded `publish` для чтения, согласия и отправки: независимые хуки с собственными блокировками разрешили бы гонку. `ChatClient` остаётся подставляемым. |

`ScanListSession` компонует `scan-package-impact` и `scan-bulletin-checklist` через именованные входы; условие полноты истории и callback передачи `BulletinDraft` остались на странице. Анализ, чек-лист и хронология делят `saved-package-lookup`; сводка сравнения импортирует только `saved-package-lookup/query` и проверяет уже загруженную пару без новых запросов. Парсер списка целевых образов `release-verification/images` используется анализом, проверкой релиза и манифестом покрытия. Композиция `ScanReleaseVerification` пока остаётся у истории. `ScanSummaryPanel` остаётся владельцем асинхронных целей сводки; `SafeMarkdown` с ленивым `SafeMarkdownRenderer` нужен не только окну чата. Не тянуть их через общий `features/scans/index.ts`, не удалять пакеты на основании одного неиспользуемого импорта и не менять `ScanTransport` вместо исправления направлений зависимостей.

## 4. Конкретные изменения: сейчас → цель

Левые фрагменты ниже дословны. Правые — фрагменты будущих модулей, не новая реализация сетевых операций.

**А. Выбор образа не принадлежит странице.** Сейчас — `src/features/scans/create/ScanImageDiscovery.tsx`:

```ts
import { tagFromReference, validDiscoveryQuery } from '@/pages/scans/imageSelection';
```

Цель в том же компоненте, после переноса `imageSelection.ts` без изменения его функций:

```ts
import { tagFromReference, validDiscoveryQuery } from './model/imageSelection';
```

Меняется путь, но не критерии поиска и не трактовка ручного ввода. Перенос сразу для всех потребителей исключает расхождение правил между подсказкой и submit.

**Б. Проверке источника нужен один сохранённый отчёт, а не сравнение.** Сейчас — `src/features/scans/useSummarySourceCheck.ts`:

```ts
import { loadSavedVulnerabilityReport } from '@/pages/scans/loadScanComparison';
import { pinnedTarget } from '@/pages/scans/scanComparison';
import { useVulnerabilityReportConfirmation } from '@/pages/scans/useVulnerabilityReportConfirmation';
```

Цель:

```ts
import { loadSavedVulnerabilityReport } from './saved-report/model/readSavedReport';
import { pinnedTarget } from './saved-report/model/savedTarget';
import { useVulnerabilityReportConfirmation } from './saved-report/model/useVulnerabilityReportConfirmation';
```

Выносить реализацию, а не делать реэкспорт из `pages`: иначе обратное ребро останется. Проверка конкретного `QueryState`, повторная проверка `read() === proof` и отмена при отзыве подтверждения остаются в силе. Сравнение получает проекцию нужных ему полей, а проверка источника — полную проверенную строку; не подменять одно другим.

**В. Передача пары в URL — отдельное чистое правило.** Сейчас — `src/pages/scans/ScanComparePage.tsx`, внутри `submit` при изменённой паре:

```ts
      const reversedPair = selection.a === committed.b && selection.b === committed.a;
      const nextFindingId = selection.a === committed.a ? findingId : undefined;
      select(committed);
      setParams(pairSearch(selection, nextFindingId, reassessment && reversedPair));
```

Цель в `F/comparison/model/pairSearch.ts` (здесь же старые `Pair` и `pairSearch`):

```ts
export function nextPairSearch(selection: Pair, committed: Pair, findingId: string | undefined, reassessment: boolean) {
  const reversedPair = selection.a === committed.b && selection.b === committed.a;
  const nextFindingId = selection.a === committed.a ? findingId : undefined;
  return pairSearch(selection, nextFindingId, reassessment && reversedPair);
}
```

Цель в той же ветке `submit`: `select(committed); setParams(nextPairSearch(selection, committed, findingId, reassessment));`. Не переносить `setParams` в `onSelect`: swap меняет только черновик, а отправка той же пары без pending по-прежнему делает `result.refetch()`.

**Г. Граница загрузки редактора уже есть.** Сейчас — `src/features/scans/chat/ChatView.tsx`:

```tsx
const ChatMarkdownComposer = lazy(() => import('../ChatMarkdownComposer').then(module => ({ default: module.ChatMarkdownComposer })));
```

Цель в `F/chat/ui/ChatView.tsx`:

```tsx
const ChatMarkdownComposer = lazy(() => import('./ChatMarkdownComposer').then(module => ({ default: module.ChatMarkdownComposer })));
```

`Suspense` остаётся у редактора. Это не оптимизация «загружать историю только при открытии»: у скрытого `ScanChatPanel` уже идёт GET-подготовка. Не импортировать редактор статически через публичный индекс виджета.

## 5. Инварианты при переносе

### Доступ и время жизни

- `LiveScanSession` использует `['demo-auth', 'me']`; только совпадение подтверждённого пользователя с `identity.subject` создаёт контекст со scope `['live-scans', generation, userId]`. Ошибка проверки скрывает дерево, но не равна logout; отсутствие пользователя и отсутствие разрешения на чтение — разные состояния. `safeAuthReturnTo` принимает разрешённый **pathname**, не произвольный URL с query/hash. Не обещать после входа восстановление всей строки сравнения.
- `transitionScanSession` в `src/shared/api/auth/scanSession.ts` уведомляет подписчиков, отменяет и удаляет ветку `['live-scans']` при смене идентичности. Повторный вход того же пользователя отличается поколением. Не путать это с явным logout в `ScanShell`, у которого после серверного выхода есть и очистка клиента. Не заменять `key={JSON.stringify(scope)}` ключом только по `userId`; у detail ещё `demo` и `scanId`, у записи отчёта ещё адрес записи, у панели чата ключ `[session, props.status]`.
- Отменённое чтение и снятие подписки освобождают ресурсы; это **не** команда отмены проверки и **не** доказательство, что мутация не дошла. Проверки после `await` нужны даже с `AbortSignal`: инъецированный клиент может его проигнорировать.

### История, создание, detail

| Сценарий | Что должно остаться наблюдаемым |
|---|---|
| Первая страница, «Показать ещё», повтор | `useScanListPages` использует `listPage` (для реализаций без него есть fallback к `list`). Live-страница — до 50 строк. Не принимать дубли ID, цикл курсора, смену границы или непродвигающийся курсор. Сбой следующей страницы сохраняет уже принятые строки; неудачный reload первой повторяется **с начала**, не по оставшемуся курсору. Неподтверждённая пустота не равна пустой истории. При отказе в доступе строки скрываются. |
| Фоновое обновление | В списке активных — до пяти **уже загруженных** строк за такт в 2 с, по кругу; отдельные контроллеры страницы и refresh. Пагинация прерывает refresh. У timeline и compare четвёртый аргумент `useScanListPages(..., false)` отключает этот цикл. Timeline сохраняет серверный порядок live, группирует по подтверждённым репозиторию/платформе и различает повтор по digest; отсутствие даты не повод пересортировать live. |
| Выбор и допуск | Поиск репозитория и тегов различает локальное и серверное поколения, курсор, явные «ещё»/перезапуск, истечение, квоту; до 12 элементов на страницу, до 5 страниц. Поздний результат другого запроса/владельца игнорируется. Подсказка, сохранённая цель, ручной ввод и совпадение в истории **не дают** разрешение. `ActiveScanHint` читает по кнопке первую страницу и до пяти подходящих статусов, не создаёт и не блокирует новый запуск. |
| Создание и неопределённый исход | `EligibilityClient` сериализует проверки допуска, различает совместное чтение подсказки и свежую проверку перед отправкой. Это проверка по POST, но **не** создание. Не превращать cleanup одного потребителя в abort общего чтения. После 401 требуется вход; ручной путь повторной проверки 403 отдельный. `Retry-After`/ожидание допуска не планируют автоматический запуск. Сохранить `submissionVersion`, канонический порядок checks, явное подтверждение и синхронную защиту от двойного submit. Сохранить intent **до** вызова `transport.create`; после неопределённого исхода не выдавать новый ключ для повтора тех же параметров. После remount восстановить разрешённый intent, не согласие и не допуск; повтор ручной. Открывать `/scans/${encodeURIComponent(receipt.scanId)}` только после проверенной квитанции в актуальной сессии, не использовать URL из ответа. |
| Статус и realtime | В `httpScanTransport.ts#subscribeEvents` — нативный same-origin `EventSource` с cookie и ограниченным окном переподключения (`Last-Event-ID` управляется браузером). Событие — сигнал перечитать, не данные для отрисовки статуса. В detail сигналы объединяются, пересекающийся GET не перезапускается; опрос 2 с для активного статуса сохраняется **даже при подключённом SSE**. Терминальный GET останавливает поток; cleanup закрывает источник и таймеры. Не восстанавливать активный статус из запоздавшего ответа после терминального. |
| Устаревший статус и отмена | `StatusSnapshotGuard` привязан к точному ключу запроса, включая remount в той же сессии. Только предусмотренные временные сбои сохраняют ранее проверенный снимок с предупреждением и без действий; отказ доступа, неподтверждённая идентичность или неизвестная ошибка — не повод показать его. Подтверждение отмены через `AlertDialog` доступно для live с capability `cancel` в `queued/running`, а не в `cancelling`. Мутация перечитывает текущий query state; проверяет ID/статус, принимает только валидную квитанцию и инвалидирует `scan/results/sbom/vuln`. При спорном исходе повторно **читать статус**, не посылать POST автоматически. После отмены показывать только реально сохранённые результаты, отсутствие — не ноль. |

### Отчёт и сравнение: три разных чтения

1. **Интерактивная страница отчёта.** `ScanReportSections` включает в идентичность scope, ID, state, digest, platform, reference, updatedAt и сведения о проверках. У CVE, SBOM и Secrets отдельные фильтры, курсоры и подтверждённая страница; CVE live `report-v1` — нумерованные страницы по 7, у SBOM и Secrets исходный `limit: 25`. Нумерованный переход опирается на координаты подтверждённого `report-v1`, не превращает любой курсор в номер. Не смешивать режим с legacy/fixture. Контролы фильтра остаются смонтированными, замена применённого запроса отменяет старый pager, а не набранный, но не применённый черновик. При повторном посещении сверяются идентичность, offset, строки, fingerprint и totals. Обычная ошибка сохраняет подтверждённую страницу; несовпадающий fingerprint при повторном чтении оставляет явно устаревший вид без истории переходов; отказ доступа скрывает строки, ошибка контракта сбрасывает историю. После чтения не оставлять приватную страницу в QueryCache. `matchedCount`, полный итог и неизвестное число — не взаимозаменяемы.
2. **Навигация по отчёту.** Только свежий `completed` получает вкладки; AI-вкладка требует live. У других состояний сохраняется плоское представление. `#scan-tab-findings`, `#scan-tab-coverage`, `#scan-tab-ai`, прежние `#scan-a1-coverage`, ссылки категорий (`reportSourceTargets`) и `#scan-summary-paragraph-N[-sources]` не переименовывать. `#scan-evidence?...` распознаётся *до* обычного detail: `undefined` от парсера означает обычный отчёт, `null` — невалидную ссылку, а не показ произвольной строки. `goToReportHash` сохраняет pathname и search; POP снова раскрывает нужную секцию. `ReportPanel` с `forceMount`, `hidden`, `inert`, `ScanSelectVisibility` не уничтожает pager и не оставляет скрытый dropdown доступным. Ссылка `#scan-report-chat` работает и как внешний opener: обычный клик открывает окно через ref после проверки свежести, а не обязан менять URL. Для скопированного якоря сводки не запускать генерацию вместо чтения.
3. **Полный сохранённый набор, а не видимые строки.** `loadScanComparison.ts#collect` читает по 50, не более 1000 строк на набор; проверяет устойчивость метаданных, точный итог, отсутствие дублей/зацикливания и конец набора. Применённый фильтр экрана сюда не передаётся. Это основа для сравнения, группировки по пакетам, поиска источника и полного SBOM-экспорта, **не** замена интерактивного pager. Экспорт по действию собирает проверенный набор с начала, сверяет его с показанными метаданными, создаёт `Blob` и освобождает object URL; не выгружать неполный файл или только текущую страницу.

В compare читать URL через прежние правила `getAll`: ровно один допустимый ID на сторону, разные проверки ID для live/demo. Сохранить промежуточную ссылку `a` + `finding` без `b`; параметр `finding` относится к A, `mode=db` — явная переоценка, не режим для произвольной новой пары. После submit ключ сравнения содержит scope и **упорядоченные** A/B. Одинаковый ID использует одно чтение статуса и снимка. Две стороны читаются параллельно с общим дочерним контроллером; при недоступности пары не показывать одну сторону, как будто другая просто пуста. Неподтверждённая сопоставимость CVE не аннулирует пригодный SBOM. Не сравнивать сборки только по тегу и не считать неполную выборку отсутствием изменений.

### Чат: открытие окна, чтение истории и отправка — три разных события

- На свежем неактивном live-отчёте панель может быть уже смонтирована **в закрытом окне**. Первичная подготовка — чтения: readiness по условиям, context → history/usage/проверенные источники → повторный context. Отображать только согласованный снимок. Сворачивание не отменяет отправку, не теряет черновик и не повторяет чтения при открытии. Смена владельца/сессии или отчёта — другая граница; старый ответ не публикуется. Изменение preferences инвалидирует операцию, но не должно размонтировать редактор только из-за получения фоновых настроек.
- Принять согласие и отправить вопрос — разные действия. При требуемом сохранённом согласии проверить subject, версию политики и ревизию grant перед отправкой; конфликт ревизии не разрешает повторить запись автоматически. Readiness «неизвестно» не даёт разрешения. Проверять ввод по прежнему контракту UTF-8 (2048 **байт**, а не символов), не обрезать черновик. `Enter` — одна явная отправка, `Shift+Enter` — перенос строки; IME, удерживаемая клавиша и события меню не должны случайно отправлять или закрывать окно.
- `src/shared/api/scans/llmChatClient.ts` читает ограниченный по байтам поток `application/x-ndjson` для ответа на отправку, не WebSocket и не SSE статуса. JSON-чтения и сохранение решения — другие ветки. Сохранить проверку content type, границ кадров и UTF-8, связь с `mutationId`/контекстом, терминальный кадр **и чистый EOF**, дедлайны и `reader.cancel()` при abort. Не показывать фрагменты как подтверждённый ответ. Локальная фаза отправки не меняет историю ассистента. При неоднозначной доставке — предусмотренная сверка GET с той же попыткой, эпохой и ревизией, **без второго платного POST**; подтверждённый сбой не становится успехом.
- Окно — немодальный portal с `hidden`/`inert`. Возвращать фокус видимому opener либо launcher; не перехватывать Escape у IME, меню редактора или диалога в другом portal. Если пользователь уже переместил фокус, поздний mount редактора его не возвращает. При успешном `onNavigateSource` фокусом владеет отчёт, при отказе окно остаётся открытым. Не менять существующую политику безопасного Markdown и не добавлять автоматический перевод/генерацию по клику на источник.

## 6. Порядок внедрения и приёмка

Выполнять переносы небольшими независимыми изменениями. Сначала механический перенос с прежней сигнатурой и ключами, затем разделение ответственности внутри этого же сценария. Ниже перечислены **существующие исходники тестов**, а не результаты их запуска. Префикс тестов в средней колонке — `tests-vite/ui/scans/`, если не указан полный путь. В будущей реализации сравнивать исходное и новое дерево с одинаковыми синтетическими ответами и таймерами, без обращения к сервисам.

| Шаг и граница изменения | На что опереться | Признак эквивалентности / причина остановиться |
|---|---|---|
| 1. Листовые модули: `imageSelection`, `ReportCount`, затем чтение saved-report и типы | `refactor/createParity.test.tsx`, `summarySourceCheck.test.tsx`, `scanComparison.test.ts`, `sbomExport.test.tsx` | Та же нормализация и demo без запросов; полный набор до последней страницы, фильтр UI не попал в export, отказ не породил файл. Ни summary, ни export не импортируют реализацию сравнения. |
| 2. Общий reader истории → список, timeline и выбор пары | `websiteBList.test.tsx`, `scanListReloadRetry.test.tsx`, `ScanTimelinePage.test.tsx`, `scanComparisonScope.test.tsx` | Сбой второй страницы → прежние строки → ручной повтор прежнего курсора; reload первой не продолжает старую цепочку. Не более пяти refresh за такт, без обхода истории. При смене владельца сразу исчезают старые строки/паспорта. Кнопка не теряет фокус во время повтора и передаёт его только при своём удалении. |
| 3. Разделить discovery, допуск и submit; перенести `ScanShell` как композицию | `refactor/createParity.test.tsx`, `pendingCreateRemount.test.tsx`, `eligibilityClient.test.ts`, `createCountdownAnnouncement.test.tsx`, `src/features/scans/create/ActiveScanHint.test.tsx`, `scanShellNavigation.test.tsx` | Устаревший поиск игнорируется даже без поддержки abort; StrictMode/remount не повторяет отправку. Допуск перед новым запуском, исходный ключ при ручном восстановлении. Отсчёт обновляется визуально, а не объявляет каждую секунду; поиск совпадения не влияет на согласие. |
| 4. Извлечь detail status, SSE и отмену, затем навигацию и report-секции | `liveScans.test.tsx` (группы realtime и durable cancellation), `scanDetailStaleSnapshot.test.tsx`, `terminalAnnouncement.test.tsx`, `reportPaging.test.tsx`, `numberedCvePages.test.tsx`, `summaryDeepLink.test.tsx` | Серия hints при медленном GET не создаёт шторм; закрытие потока не подтверждает итог. Stale не разрешает cancel. Объявление терминального перехода одно; retry не уводит фокус. Назад/вперёд, смена категории и вкладки сохраняют независимые курсоры; новая query/scope отменяет чтение и отвергает поздние строки. |
| 5. Отделить URL пары, загрузчик и представление результатов | `scanComparison.test.ts`, `scanReassessmentSwap.test.tsx`, `scanComparisonScope.test.tsx`, `tests-e2e/scan-comparison.mock.spec.ts` | Swap + submit меняют направление дельты и сохраняют `mode=db` для перевёрнутой пары, но не для другой. Одинаковая сторона не читается дважды; при потере доступа скрывается вся пара. В mock-сценарии есть reload ссылки и выбор при ширине 320 px. |
| 6. Перенести окно/редактор, затем разделить модель чата | `refactor/chatParity.test.tsx`, `refactor/questionLinkOpensChat.test.tsx`, `ScanChatWidget.test.tsx`, `chatPreload.test.tsx`, `chatSavedConsent.test.tsx`, `chatFailureHistoryRecovery.test.tsx`, `llmChatClient.test.ts` | Закрытый preload — только GET; вопрос, сворачивание, открытие — один POST, тот же редактор. Stale owner не публикует даже при игнорировании abort; отказ согласия сохраняет черновик, не отправляет повторно. Границы байтовых частей и незакрытый поток не дают частичного ответа. |

**Сквозная проверка интерфейса.** `tests-e2e/report-tabs.mock.spec.ts` описывает ручную активацию вкладок, Back/Forward, фокус после dropdown и сохранение чата/пагинации. `tests-e2e/scans.accessibility.spec.ts` — один tab-stop на строку, видимый фокус, узкий экран, недоступная сессия; `scanJourneyMotion.test.tsx` и `ScanChatWidgetMotion.test.tsx` — отсутствие лишних чтений от раскрытия, reduced motion и немедленная доступность/недоступность окна. Сохранить прежние id, `aria-labelledby`/`aria-describedby`, `aria-current`, стабильные live regions и клавиатурные обработчики. Для pending-контрола, который сейчас остаётся фокусируемым, не заменять `aria-disabled` + защиту обработчика на нативное `disabled` повсюду. Не вводить дополнительные обёртки, меняющие CSS, подмену скрытого дерева размонтированием или преждевременный импорт BlockNote.

### Откат и пробелы

- **Единица отката — одна строка плана внедрения, не продуктовые данные.** При расхождении отложить следующий перенос. Вернуть импорт и единственного владельца эффекта/состояния предыдущего шага вместе с соответствующими CSS и путями моков. Не держать рядом два смонтированных дерева «для сравнения»: это удваивает подписки и может повторить отправку. Временный именованный реэкспорт допустим для совместимости старого входа, но только *из старого модуля в новый*, не обратно. Удалять после поиска потребителей в main и тестах. Ни миграция хранилища, ни сброс ключей попыток, ни очистка пользовательских данных для отката не требуются.
- **Импорты тестов тоже часть переноса.** Например, `tests-vite/ui/scans/scanJourneyMotion.test.tsx` мокает `@/widgets/scan-shell` и читает `src/features/scans/scan-journey-motion.css` по строковому пути. Реэкспорт сам по себе не перехватывает обращение к новому модулю. Проверять `vi.mock`, ленивые импорты и прямые чтения CSS, не ослабляя assertions ради нового пути. После переключения проверить, что production-модули `F/` больше не импортируют `P/`, а маршруты всё ещё загружаются отдельно.
- **Что дополнительно зафиксировать на синтетических данных.** Для нового `nextPairSearch` — таблицу «та же A / другая A / перевёрнутая пара» одновременно с `finding` и `mode`; для вынесенного reader — один и тот же отказ доступа при использовании из summary, сравнения и экспорта с разными допустимыми результатами у вызывающих; для общего pager — отсутствие подписки на refresh одновременно у timeline и compare. Это предложения к приёмке, не утверждение, что таких проверок нигде нет.
- **Чего этот анализ не доказывает.** Наличие теста не подтверждает его прохождение на текущей машине. Из `lazy` и ограничения batch нельзя вывести фактический размер чанка, время открытия окна или отзывчивость на слабом устройстве. После реализации отдельно сравнить состав entry/чанка редактора и число запросов/смонтированных редакторов до и после на одинаковых mock-сценариях. Изменения UX, ускорение за счёт другого порядка запросов и исправление возможных расхождений backend — отдельные решения, не критерии успеха этого переноса.
