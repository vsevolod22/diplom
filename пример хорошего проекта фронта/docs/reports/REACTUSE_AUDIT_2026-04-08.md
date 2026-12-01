# Аудит применимости `reactuse` в проекте `autobrief`

Дата: 2026-04-08

## Короткий вывод

- В проекте **нет** зависимости `@siberiacancode/reactuse` в [`package.json`](../../package.json), но это **не значит, что `reactuse` не используется**.
- В `src/shared/hooks` есть **23** общих хука, из них **16** уже помечены `// reactuse cli initialized`, то есть были внесены через CLI как исходный код прямо в репозиторий.
- Поэтому корректнее делить картину на три группы:
  - уже внесённые исходники `reactuse`
  - локальные форки этих исходников
  - ещё неохваченные места, куда `reactuse` можно добавить дальше
- Самая выгодная стратегия теперь: **не мигрировать повторно то, что уже внесено через CLI**, а точечно расширять покрытие там, где библиотека ещё не используется.
- Самые быстрые и безопасные зоны дальнейшего внедрения:
  - `useMediaQuery` / `usePreferredDark`
  - `useClickOutside`
  - `useCopy`
  - `useTimer` / `useStopwatch` / `useTimeout`
  - `useTextareaAutosize`
  - `useHotkeys` / `useEventListener`
  - `useLocalStorage`
  - `useResizeObserver`
- То, что **не стоит** переносить на `reactuse` в этом проекте:
  - `useQuery` / `useMutation` из `reactuse`
  - `useField`
  - `createStore`

Причина простая: в репозитории уже зафиксирован контракт на `TanStack Query` + `React Hook Form` + `Zustand`, и `reactuse` не должен ломать эту границу владения состоянием.

## Как я смотрел проект

Проверил `src/**` и выделил повторяющиеся шаблоны:

- собственные общие хуки в `src/shared/hooks`
- маркеры `// reactuse cli initialized`
- ручные `addEventListener` / `removeEventListener`
- ручные `setTimeout` / `setInterval`
- `matchMedia`
- копирование в буфер обмена
- авто-рост `textarea`
- `ResizeObserver` / `MutationObserver`
- чтение и запись в `localStorage`
- работу с параметрами адресной строки

Быстрые цифры по проекту:

- общих хуков в `src/shared/hooks`: **23**
- хуков, уже внесённых через `reactuse` CLI: **16**
- действительно локальных хуков в `src/shared/hooks`: **7**
- файлов с ручными таймерами: **26**
- файлов с ручными подписками на события: **17**
- файлов с ручной работой с `matchMedia`: **4**
- файлов с копированием в буфер обмена: **3**
- файлов с `ResizeObserver`: **2**
- файлов с `MutationObserver`: **3**
- файлов с работой с параметрами адреса: **9**
- строк с простыми булевыми `useState(true/false)`: **81**
- мест использования `useIsMobile(...)`: **24**

## Что уже внесено через `reactuse` CLI

По маркеру `// reactuse cli initialized` в проект уже добавлены как исходники:

- `useDebounceCallback`
- `useDebounceValue`
- `useDidUpdate`
- `useDisplayMedia`
- `useEvent`
- `useImage`
- `useIntersectionObserver`
- `useIsomorphicLayoutEffect`
- `useKeyPress`
- `useMount`
- `useOrientation`
- `useQuery`
- `useRefState`
- `useRerender`
- `useTextSelection`
- `useWebSocket`

Это меняет выводы аудита:

- эти хуки уже нельзя считать просто самописными дублями
- для них вопрос теперь не "переносить ли на `reactuse`", а "считать ли локальную копию исходником библиотеки или уже локальным форком"
- дальше имеет смысл в первую очередь искать **неохваченные** места, а не повторно планировать уже сделанную работу

## Приоритет 1. Почти механическая замена с максимальной выгодой

### 1. `useMediaQuery` внутри `useIsMobile`

**Текущие места**

- `src/shared/hooks/useMobile/useMobile.ts:6`
- `src/features/projects/modules/create-project/project-participants.ts:29`
- `src/features/meetings/review/model/hooks/use-blocknote-theme.ts:10`
- `src/app/providers/theme/model/theme-dom.ts:17`

**Что сейчас не так**

- В проекте есть несколько ручных реализаций одного и того же шаблона: `matchMedia` + `change` + очистка слушателя.
- При этом `useIsMobile(...)` уже стал фактической точкой входа для адаптивного поведения и используется в 24 местах.

**Что отдать `reactuse`**

- Базовую реализацию `useIsMobile` перевести на `reactuse.useMediaQuery`.
- Для `useBlockNoteTheme` использовать `reactuse.usePreferredDark`, когда тема приложения стоит в `system`.
- Локальный `useDialogViewportMatch` в `project-participants.ts` тоже заменить на `useMediaQuery`.

**Почему это выгодно**

- Сокращается собственный код.
- Исчезает дублирование ручной подписки на `MediaQueryList`.
- Все 24 текущих места использования `useIsMobile(...)` выигрывают автоматически, если сохранить старое имя хука и заменить только внутреннюю реализацию.

**Оценка**

- Выгода: высокая
- Сложность: низкая
- Риск: низкий

### 2. `useEvent` уже внесён через CLI

**Текущие места**

- `src/shared/hooks/useEvent/useEvent.ts:17`
- `src/features/meetings/comments/model/hooks/use-meeting-chat-socket.ts`
- `src/features/notifications/model/modules/notification-dialog/use-notification-dialog-socket.ts`
- `src/features/ai-chat/model/transport/use-ai-chat-socket-runtime.ts`
- `src/features/ai-chat/model/transport/use-ai-chat-transport-control.ts`

**Что меняется после уточнения**

- Это уже не просто локальная реализация "по мотивам библиотеки".
- Хук уже внесён в репозиторий через `reactuse` CLI.
- Повторная миграция не нужна.

**Что делать дальше**

- Считать `useEvent` уже внедрённым.
- При желании только явно отметить его в документации как внесённый исходник `reactuse`.

**Почему это важно**

- Это уже самый чистый случай "функционал отдан библиотеке", просто через локальный исходник, а не через импорт из пакета.

**Оценка**

- Статус: уже внедрено
- Дополнительная работа: не требуется
- Риск: низкий

### 3. `useDebounceValue` и `useDebounceCallback` уже внесены через CLI

**Текущие места**

- `src/shared/hooks/useDebounceCallback/useDebounceCallback.ts:22`
- `src/shared/hooks/useDebounceValue/useDebounceValue.ts:19`
- `src/pages/dashboard/meeting/list/MeetingsPage.tsx:20`
- `src/features/projects/model/hooks/use-project-about-tab.ts:159`

**Что меняется после уточнения**

- Оба хука уже внесены через `reactuse` CLI.
- Их не нужно планировать как отдельную миграцию.

**Что делать дальше**

- Считать эту зону уже покрытой `reactuse`.
- В следующих шагах смотреть только на реальные места использования и на возможные расхождения с исходником библиотеки.

**Почему это важно**

- Это уже сделанная работа, а не будущий фронт внедрения.

**Оценка**

- Статус: уже внедрено
- Дополнительная работа: не требуется
- Риск: низкий

### 4. `useClickOutside`

**Текущие места**

- `src/shared/hooks/useOnClickOutside/useOnClickOutside.ts:15`
- `src/features/projects/ui/ProjectCard.tsx:49`
- `src/features/meetings/list/modules/MeetingsCard/MobileMeetingCard.tsx:26`

**Что сейчас не так**

- Локальный `useOnClickOutside` держит ручные подписки на `mousedown` и `touchstart`.
- Это типичный инфраструктурный код, который лучше не поддерживать самим.

**Что отдать `reactuse`**

- Перевести `useOnClickOutside` на `reactuse.useClickOutside`, сохранив текущее локальное имя хука.

**Почему это выгодно**

- Компоненты станут проще без переписывания их внешнего кода.
- Уберётся ещё одна ручная работа с событиями документа и элементов.

**Оценка**

- Выгода: высокая
- Сложность: низкая
- Риск: низкий

### 5. `useIntersectionObserver` уже внесён через CLI

**Текущие места**

- `src/shared/hooks/useIntersectionObserver/useIntersectionObserver.tsx:92`
- `src/pages/dashboard/meeting/list/model/hooks/useMeetingsInfiniteScroll.ts:38`
- `src/pages/dashboard/project-details/model/hooks/useProjectMeetingsInfiniteScroll.ts:48`

**Что меняется после уточнения**

- Базовый `useIntersectionObserver` уже внесён через `reactuse` CLI.
- Реальный следующий кандидат здесь не сам наблюдатель, а более высокий уровень логики бесконечной подгрузки.

**Что отдать `reactuse`**

- Сам `useIntersectionObserver` считать уже внедрённым.
- Отдельно рассмотреть замену двух хуков уровня страницы на `reactuse.useInfiniteScroll`, если устроит поведение с контейнером и порогом срабатывания.

**Почему это выгодно**

- Базовый наблюдатель уже вынесен в библиотечный исходник.
- Осталась только возможность дополнительно сократить два почти одинаковых хука уровня страницы.

**Оценка**

- Базовый хук: уже внедрён
- Следующий кандидат: `useInfiniteScroll`
- Риск следующего шага: средний

### 6. `useDisplayMedia` уже внесён через CLI

**Текущие места**

- `src/shared/hooks/useDisplayMedia/useDisplayMedia.ts:68`
- `src/features/meetings/media/modules/ScreenRecorder/ScreenRecorder.tsx:27`

**Что меняется после уточнения**

- Этот хук уже внесён через `reactuse` CLI.
- Повторная миграция не нужна.

**Что делать дальше**

- Считать `ScreenRecorder` уже использующим библиотечный исходник через локальную копию.

**Почему это важно**

- Это уже сделанный перенос, а не будущая задача.

**Оценка**

- Статус: уже внедрено
- Дополнительная работа: не требуется
- Риск: низкий

### 7. `useImage` уже внесён через CLI

**Текущие места**

- `src/shared/hooks/useImage/useImage.ts:76`
- `src/shared/hooks/useProfileUser/useProfileUser.ts:70`

**Что меняется после уточнения**

- Сам `useImage` уже внесён через `reactuse` CLI.
- Но он зависит от локального `useQuery`, который тоже внесён через CLI и требует отдельной архитектурной оценки.

**Что делать дальше**

- Не считать `useImage` отдельным кандидатом на внедрение: он уже внедрён.
- Отдельно решить судьбу локального `useQuery`.

**Почему это важно**

- Здесь основной вопрос теперь не сам `useImage`, а связанный с ним локальный `useQuery`.

**Оценка**

- Статус: уже внедрено
- Зависимость от `useQuery`: требует отдельного решения
- Риск: низкий для `useImage`, средний для связанного `useQuery`

## Приоритет 2. Локальные точечные упрощения в компонентах

### 8. `useCopy` для копирования в буфер обмена

**Текущие места**

- `src/features/ai-chat/modules/AskAiWidget/AskAiWidgetSession.tsx:68`
- `src/pages/dashboard/meeting/view/modules/MeetingInsightsTabs.tsx:63`
- `src/features/meetings/comments/ui/CommentItem.tsx:77`

**Что сейчас не так**

- Один и тот же шаблон повторяется несколько раз:
  - проверка `navigator.clipboard`
  - `try/catch`
  - локальное состояние успешного копирования
  - ручной `setTimeout` для сброса

**Что отдать `reactuse`**

- `reactuse.useCopy` как базовый хук для копирования с автоматическим сбросом признака успеха.
- Поверх него можно сделать свой небольшой `useAppCopy`, если нужно единое всплывающее уведомление.

**Почему это выгодно**

- Сокращает повторение.
- Убирает вручную управляемые таймеры и `ref` под них.
- Компоненты становятся заметно чище.

**Оценка**

- Выгода: высокая
- Сложность: низкая
- Риск: низкий

### 9. `useTimer`, `useStopwatch`, `useTimeout`

**Текущие места**

- `src/features/auth/modules/reset-password/VerifyCodeForm.tsx:49`
- `src/features/meetings/media/ui/RecordingVideoPreview/RecordingVideoPreview.tsx:31`
- `src/features/ai-chat/modules/AskAiWidget/AskAiWidgetSession.tsx:85`
- `src/shared/ui/VoiceButton/VoiceButton.tsx:101`
- `src/features/meetings/list/modules/MeetingsCard/MobileMeetingCard.tsx:84`

**Лучшие соответствия**

| Текущее место | Что заменить | Почему |
| --- | --- | --- |
| `VerifyCodeForm` | `useTimer` | Это настоящий обратный отсчёт, а не просто интервал |
| `RecordingVideoPreview` | `useStopwatch` | Есть старт, пауза, продолжение и форматирование времени |
| `AskAiWidgetSession` | `useCopy` вместо ручного таймера | Таймер нужен только для состояния "скопировано" |
| `VoiceButton` | `useTimeout` | Простое авто-скрытие визуального отклика |
| `MobileMeetingCard` | `useTimeout` | Временная блокировка повторного клика без ручного `setTimeout` |

**Где не надо притягивать `reactuse`**

- `src/features/notifications/model/use-notification-dialog.ts:140`  
  Там не простой таймер, а троттлинг/охлаждение повторной синхронизации. Логику лучше оставить явной.

**Оценка**

- Выгода: высокая
- Сложность: низкая/средняя
- Риск: низкий

### 10. `useTextareaAutosize`

**Текущие места**

- `src/features/ai-chat/modules/ChatComposer/ChatInput.tsx:25`
- `src/features/meetings/comments/ui/CommentComposer.tsx:361`
- `src/features/meetings/review/modules/EditReviewTabs/TranscriptRows.tsx:84`
- `src/shared/ui/Editable/Editable.tsx:451`

**Что сейчас не так**

- В проекте повторяется один и тот же код:
  - `element.style.height = 'auto'` или `0px`
  - чтение `scrollHeight`
  - повторная установка высоты

**Что отдать `reactuse`**

- Для простых контролируемых `textarea` использовать `reactuse.useTextareaAutosize`.

**Где это особенно хорошо зайдёт**

- `ChatInput`
- desktop-редактор транскрипта в `TranscriptRows`

**Где нужно аккуратнее**

- `CommentComposer` и `Editable`: там авто-рост переплетён с поведением курсора, подсказками упоминаний и жизненным циклом редактирования. Здесь лучше делать замену только после локальной проверки поведения.

**Оценка**

- Выгода: средняя/высокая
- Сложность: средняя
- Риск: низкий для простых форм, средний для сложных составных компонентов

### 11. `useEventListener`, `useWindowEvent`, `useDocumentEvent`, `useHotkeys`

**Текущие места**

- `src/shared/ui/Sidebar/Sidebar.tsx:98`
- `src/features/meetings/review/model/modules/use-edit-review-selection.ts:90`
- `src/features/meetings/review/model/hooks/use-blocknote-theme.ts:20`
- `src/features/projects/modules/create-project/project-participants.ts:33`
- `src/app/providers/theme/model/theme-dom.ts:17`

**Что сейчас не так**

- В проекте много ручных подписок на события окна, документа и `MediaQueryList`.

**Что отдать `reactuse`**

- `useHotkeys` для `ctrl/cmd+b` в `Sidebar`
- `useWindowEvent` для `pointerup` / `pointercancel`
- `useDocumentEvent` для `Escape`
- `useEventListener` для `MediaQueryList`

**Почему это выгодно**

- Подписки станут декларативнее.
- Меньше повторений с `addEventListener` / `removeEventListener`.

**Оценка**

- Выгода: средняя
- Сложность: средняя
- Риск: низкий/средний

### 12. `useResizeObserver` / `useSize` / `useMeasure`

**Текущие места**

- `src/shared/ui/VisuallyHiddenInput/VisuallyHiddenInput.tsx:45`
- `src/shared/ui/LiveWaveform/LiveWaveform.tsx:73`

**Что сейчас не так**

- Есть ручная работа с `ResizeObserver`.
- Но мест немного, и оба компонента не самые простые.

**Что отдать `reactuse`**

- `useResizeObserver` как безопасную базовую замену, если цель именно сократить инфраструктурный код.
- `useSize` или `useMeasure` подходят, если нужен только результат измерения, а не полный контроль над наблюдателем.

**Оценка**

- Выгода: средняя
- Сложность: средняя
- Риск: средний

## Приоритет 3. Внедрять выборочно, а не массово

### 13. `useDisclosure`, `useBoolean`, `useToggle`

**Текущие места**

- `src/features/auth/ui/PasswordInput/PasswordInput.tsx:15`
- `src/features/notifications/NotificationDialog.tsx:13`
- `src/features/projects/ui/ProjectCard.tsx:21`
- `src/features/meetings/list/modules/MeetingsCard/MobileMeetingCard.tsx:24`
- плюс ещё много простых булевых локальных состояний

**Что сейчас не так**

- В проекте **81** строка с прямыми булевыми `useState(true/false)`.
- Но не каждую такую строку нужно заменять ради самой замены.

**Рекомендация**

- Использовать `useDisclosure` и `useBoolean` только в листовых компонентах, где это реально уменьшает шум:
  - меню
  - поповеры
  - диалоги
  - переключатели видимости

**Где не надо**

- Не тащить эти хуки в сложные управляющие модели, где поверх булева состояния уже есть дополнительная логика переходов.

**Оценка**

- Выгода: средняя
- Сложность: низкая
- Риск: низкий

### 14. `useLocalStorage` / `useStorage`

**Текущие места**

- `src/shared/hooks/useLanguage/useLanguage.ts:29`
- `src/pages/dashboard/project-details/ProjectDetailsPage.tsx:63`
- `src/app/providers/theme/ThemeProvider.tsx:16`
- `src/features/meetings/core/model/api/use-update-meeting.ts:25`

**Что сейчас не так**

- Есть точечные ручные чтения и записи в `localStorage`.

**Где можно применять**

- `useLanguage` можно упростить через `useLocalStorage`, сохранив внешний контракт хука.
- Запоминание последнего проекта можно обернуть в небольшой локальный хук поверх `useLocalStorage`.

**Где не надо**

- Не заменять `zustand/persist` в `src/features/auth/model/store/authStore.ts:23`.  
  Здесь хранилище уже принадлежит `Zustand`, и так и должно оставаться.

**Оценка**

- Выгода: средняя
- Сложность: низкая
- Риск: низкий

### 15. `useUrlSearchParam` / `useUrlSearchParams`

**Текущие места**

- `src/pages/dashboard/meeting/view/MeetingPage.tsx:87`
- `src/pages/dashboard/meeting/view/model/meeting-page-utils.ts:24`
- `src/features/notifications/model/modules/notification-dialog/notification-dialog-navigation.ts`

**Что сейчас не так**

- Есть ручная работа с `URLSearchParams`.

**Но**

- Важная часть логики `MeetingPage` завязана не только на параметры адреса, но и на `location.state`.
- Это уже не "простая синхронизация фильтра с адресом", а смешанная навигационная логика.

**Рекомендация**

- Не брать в первую волну.
- Возвращаться к этим хукам только там, где действительно нужен двусторонний договор "состояние <-> адрес", а не разовый разбор параметров.

**Оценка**

- Выгода: низкая/средняя
- Сложность: средняя
- Риск: средний

## Отдельно про `useWebSocket`

После уточнения это уже не "кандидат на внедрение", а локальная копия исходника, которая выглядит как форк.

**Текущие места**

- `src/shared/hooks/useWebSocket/useWebSocket.ts:71`
- `src/features/notifications/model/modules/notification-dialog/use-notification-dialog-socket.ts:114`
- `src/features/meetings/comments/model/hooks/use-meeting-chat-socket.ts:159`
- `src/features/ai-chat/model/transport/use-ai-chat-socket-runtime.ts:115`

**Что важно**

- Хук уже помечен `// reactuse cli initialized`, то есть был внесён через CLI.
- При этом текущая версия уже отличается от типового библиотечного контракта.
- Но он добавляет поведение, которого **нет в документации навыка**:
  - `enabled`
  - `autoConnect`
  - `retryDelayMs`
  - `onRetry`

**Вывод**

- Я **не рекомендую** считать `useWebSocket` незакрытой задачей внедрения: он уже внесён.
- Я **не рекомендую** также бездумно синхронизировать его с исходником библиотеки, потому что сейчас это уже фактически проектный форк.
- Безопасный вариант:
  - оставить локальный `useWebSocket`
  - явно пометить его в отчёте как форк поверх CLI-версии
  - при желании отдельно сравнить с актуальным исходником `reactuse`, но уже как задачу сопровождения, а не первичного внедрения

**Оценка**

- Выгода: средняя
- Сложность: средняя
- Риск: средний/высокий

## Что надо пересчитать после уточнения

После уточнения больше **нельзя** считать весь `src/shared/hooks` самописной зоной, ожидающей миграции.

Уже внесены через CLI и потому не должны попадать в список "ещё нужно перенести":

- `useEvent`
- `useDebounceCallback`
- `useDebounceValue`
- `useIntersectionObserver`
- `useDisplayMedia`
- `useImage`
- `useMount`
- `useDidUpdate`
- `useIsomorphicLayoutEffect`
- `useRefState`
- `useKeyPress`
- `useTextSelection`
- `useOrientation`
- `useQuery`
- `useRerender`
- `useWebSocket`

Реально локальными кандидатами на дальнейшее сокращение ручного кода остаются в первую очередь:

- `useOnClickOutside`
- `useMobile`
- `useLanguage`
- `useDeferredReset`
- `useIsInView`
- `useProfileUser`
- `useTheme`

Отдельно:

- `src/shared/hooks/useQuery/useQuery.ts` хоть и внесён через CLI, всё равно остаётся архитектурно спорным, потому что в проекте стандартом уже объявлен `TanStack Query`

## Что не надо пытаться "починить reactuse"

Есть места, где проблема реальная, но это не задача библиотеки.

### `useProjectsPageModel`

Файл: `src/pages/dashboard/projects/model/useProjectsPageModel.ts:51`

Сейчас после удаления проекта стоит:

- `deleteProject(projectId);`
- `setTimeout(() => refetch(), 500);`

Это потенциально хрупкая логика. Здесь нужен не `reactuse`, а нормальная привязка к успешной мутации:

- `mutateAsync`
- или `onSuccess`
- или корректная инвалидизация `TanStack Query`

### `useNotificationDialog`

Файл: `src/features/notifications/model/use-notification-dialog.ts:140`

Там не просто таймер, а явная логика троттлинга повторной синхронизации. Она лучше читается в явном виде, чем через библиотечный хук.

## Практический план внедрения

### Волна 1. Почти без риска

1. Зафиксировать в документации, что проект уже использует `reactuse` через CLI-исходники, а не через зависимость в `package.json`.
2. Не трогать заново уже внесённые CLI-хуки.
3. Добавлять новые хуки тем же способом, если команда хочет сохранить текущий подход "как `shadcn`".
4. В первую волну добавить только неохваченные хуки:
   - `useMediaQuery`
   - `usePreferredDark`
   - `useClickOutside`
   - `useCopy`
   - `useTimer`
   - `useStopwatch`
   - `useTimeout`
   - `useTextareaAutosize`

### Волна 2. Быстрые победы в компонентах

1. `useCopy`:
   - `AskAiWidgetSession`
   - `MeetingInsightsTabs`
   - `CommentItem`
2. `useTimer` / `useStopwatch` / `useTimeout`:
   - `VerifyCodeForm`
   - `RecordingVideoPreview`
   - `VoiceButton`
   - `MobileMeetingCard`
3. `useTextareaAutosize`:
   - `ChatInput`
   - `TranscriptRows`

### Волна 3. Стандартизация инфраструктуры

1. `useHotkeys` / `useWindowEvent` / `useDocumentEvent`
2. `useResizeObserver`
3. выборочная замена простых булевых состояний на `useDisclosure` / `useBoolean`

## Итоговый рейтинг кандидатов

| Приоритет | Хук `reactuse` | Где применять в первую очередь | Ожидаемый эффект |
| --- | --- | --- | --- |
| 1 | `useMediaQuery` | `useIsMobile`, `useDialogViewportMatch` | убрать ручной `matchMedia`, сократить 24 вызова через существующую обёртку |
| 1 | `useClickOutside` | карточки проектов и встреч | убрать ручные подписки на события элементов |
| 2 | `useCopy` | все действия "скопировать" | убрать повторяющийся код буфера обмена |
| 2 | `useTimer` / `useStopwatch` / `useTimeout` | счётчики, паузы, временные флаги | убрать ручные интервалы и таймеры |
| 2 | `useTextareaAutosize` | `ChatInput`, `TranscriptRows` | убрать повторяющийся код авто-высоты |
| 2 | `useHotkeys` / `useEventListener` | `Sidebar`, выбор текста в редакторе обзора | убрать ручные `addEventListener` |
| 2 | `useInfiniteScroll` | два хука бесконечной подгрузки списков | сократить дублирование поверх уже внесённого `useIntersectionObserver` |
| 3 | `useDisclosure` / `useBoolean` | простые листовые состояния интерфейса | сделать компоненты чище, но без фанатизма |
| 3 | `useLocalStorage` | язык, последний проект | убрать точечный ручной доступ к `localStorage` |
| 3 | `useResizeObserver` / `useSize` | `VisuallyHiddenInput`, `LiveWaveform` | убрать ручную работу с наблюдателем размера |
| 3 | `useUrlSearchParam(s)` | отдельные экраны с простой связью с адресом | отложить до явной потребности |

## Общая рекомендация

Если цель именно "отдать часть функционала библиотеке", то в этом проекте лучший путь теперь не в массовой переписи экранов и не в повторной миграции уже внесённых исходников, а в **продолжении текущего CLI-подхода точечно для неохваченных мест**.

Такой подход сразу даёт четыре эффекта:

- не дублирует уже сделанную работу по CLI-внедрению
- сокращает именно оставшийся объём ручной инфраструктуры
- не ломает внешний контракт существующих компонентов
- вычищает повторяющийся код вокруг событий, таймеров и браузерных возможностей
- оставляет архитектурные границы `RHF` / `Zod` / `TanStack Query` / `Zustand` нетронутыми
