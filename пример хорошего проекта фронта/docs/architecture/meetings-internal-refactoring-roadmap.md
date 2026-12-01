# Roadmap: Внутренний Рефакторинг `features/meetings/*`

## Назначение

Документ описывает следующую серию задач по внутренней чистке подмодулей `src/features/meetings/*` после выравнивания межмодульных границ.

Цель: последовательно убрать внутренние layer-smells, god-файлы, лишние абстракции, дубли, неудачные типовые зависимости и шумный код без изменения пользовательских сценариев.

Работа рассчитана на формат:

1. Выдаётся одна задача агенту-исполнителю.
2. Агент меняет код и присылает отчёт.
3. Ревьюер проверяет отчёт и дифф.
4. При необходимости выдаётся микрофикс.
5. Только после зачёта выдаётся следующая задача.

## Общие Ограничения Для Всех Задач

- Не добавлять зависимости.
- Не запускать lint/format/tests, если это отдельно не разрешено.
- Не менять тесты.
- Не запускать массовое форматирование.
- Не менять UX, тексты, i18n keys, стили и DOM-структуру без необходимости.
- Не менять публичные контракты без явной причины.
- Если публичный контракт нужно менять, сначала остановиться и запросить подтверждение.
- Не трогать соседние проблемы вне текущей задачи.
- Не смешивать перенос типов, перенос логики и изменение поведения в одном патче.
- Не удалять compatibility export, если он используется в `src/**` или является root public API.
- Если задача начинает разрастаться, остановиться и предложить smaller-scope вариант.
- После изменений запускать только:

```text
pnpm exec tsc --noEmit --pretty false
```

- Если typecheck падает из-за не связанных изменений в worktree, это нужно явно указать в отчёте и не исправлять чужие файлы.

## Общие Критерии Приёмки

- Задача решает ровно заявленную проблему.
- Дифф минимален.
- TypeScript проходит или причина внешней ошибки чётко зафиксирована.
- Нет новых межмодульных циклов.
- Нет новых deep imports через `model/*`, `modules/*`, `ui/*`, если есть public barrel.
- `model` не импортирует из `ui` или `modules`, кроме осознанных локальных исключений, описанных в задаче.
- Поведение пользовательских сценариев не изменено.

## Общая Очередность

Рекомендуемый порядок:

1. `form`: вынести `MeetingProjectOption` из UI в model types.
2. `todo`: вынести prop types из `TodoTab` в model types.
3. `todo`: вынести assignee/toggle helpers из `TodoTab`.
4. `list`: вынести meeting list types из `MeetingsCard` в model types.
5. `review`: вынести review tab/quote types из UI/module в model types.
6. `review`: убрать `any` из edit-review snapshots.
7. `core`: проверить и удалить устаревшие compatibility wrappers, если безопасно.
8. `core`: разделить `meeting-summary.ts` на меньшие cohesive utils.
9. `comments`: вынести mention/caret/popover логику из `CommentComposer`.
10. `comments`: разделить `chat-tree.ts` на parser/mapper/tree mutation helpers.
11. `media`: audit WebRTC recorder path.
12. `media`: вынести modal state types из UI/module в model types.
13. `media`: ограничить/убрать diagnostic console noise.
14. `members`: убрать dead-code smell и выделить простые helpers из participants adapter.
15. `settings`: разделить dialog shell/body/delete flow.

---

# Задача 1. `form`: Вынести `MeetingProjectOption` Из UI В `model/types`

## Проблема

В `form` есть неправильная зависимость нижнего слоя от UI.

Файлы-кандидаты:

- `src/features/meetings/form/model/hooks/use-meeting-project-field.ts`
- `src/features/meetings/form/model/utils/meeting-form-entities-state.ts`
- `src/features/meetings/form/ui/MeetingForm/MeetingBasicInfo.tsx`

Сейчас model-слой импортирует тип `MeetingProjectOption` из UI-компонента `MeetingBasicInfo`.

Это нарушает направление слоёв:

```text
model -> ui  // плохо
ui -> model  // хорошо
```

## Целевое Состояние

Тип `MeetingProjectOption` живёт в:

```text
src/features/meetings/form/model/types/meeting-project-option.ts
```

или в существующем файле:

```text
src/features/meetings/form/model/types/schema.ts
```

Предпочтительнее отдельный файл `meeting-project-option.ts`, потому что это не zod schema и не transport boundary.

Целевая зависимость:

```text
model/hooks -> model/types
model/utils -> model/types
ui/MeetingBasicInfo -> model/types
form/index.ts -> model/types
```

## Детальный План

### Шаг 1. Найти все использования типа

Искать:

```text
MeetingProjectOption
```

Зафиксировать все импорты и экспорты.

### Шаг 2. Создать model type

Создать файл:

```text
src/features/meetings/form/model/types/meeting-project-option.ts
```

Перенести туда интерфейс без изменения полей.

Пример:

```ts
export interface MeetingProjectOption {
  id: string;
  title: string;
}
```

Важно: реальную структуру взять из текущего `MeetingBasicInfo.tsx`, не придумывать поля.

### Шаг 3. Обновить UI-компонент

В `MeetingBasicInfo.tsx` удалить локальное объявление типа и импортировать:

```ts
import type { MeetingProjectOption } from '../../model/types/meeting-project-option';
```

или через public model barrel, если он уже есть.

### Шаг 4. Обновить model imports

В `model/hooks` и `model/utils` заменить импорт из UI на импорт из `model/types`.

Не импортировать из `form/index.ts` внутри самого `form`, чтобы не создавать barrel-cycle.

### Шаг 5. Обновить public export

В `src/features/meetings/form/index.ts` экспортировать тип из model types:

```ts
export type { MeetingProjectOption } from './model/types/meeting-project-option';
```

И убрать export type `MeetingProjectOption` из UI export, если он там был.

## Нюансы

- Не менять `MeetingBasicInfo` props.
- Не менять shape project option.
- Не переименовывать тип.
- Не переносить form schemas.
- Не менять project select поведение.

## Критерии Приёмки

- В `src/features/meetings/form/model/**` нет импортов из `../../ui` или `@/features/meetings/form/ui`.
- `MeetingProjectOption` экспортируется из `@/features/meetings/form` как раньше.
- TypeScript проходит.

## Ручные Сценарии Проверки

- `/meetings/create`: выбрать проект.
- `/meetings/upload`: выбрать проект.
- Настройки встречи: открыть проектное поле, выбрать другой проект.
- Создание проекта прямо из выбора проекта.

---

# Задача 2. `todo`: Вынести Prop Types Из `TodoTab` В `model/types`

## Проблема

После разрыва `review <-> todo` внутри `todo` осталась обратная зависимость слоя:

```text
todo/ui -> todo/modules/TodoTab
```

Файлы:

- `src/features/meetings/todo/ui/TodoReadonlyList/TodoReadonlyList.tsx`
- `src/features/meetings/todo/ui/TodoItem/TodoItem.tsx`
- `src/features/meetings/todo/ui/TodoItemAssigneesField/TodoItemAssigneesField.tsx`

Они импортируют props-типы из:

```text
src/features/meetings/todo/modules/TodoTab/TodoTab.tsx
```

Это плохо: атомарный UI слой не должен зависеть от orchestration module.

## Целевое Состояние

Props-типы живут в:

```text
src/features/meetings/todo/model/types/todo-tab.ts
```

или в существующем `model/types` index, если он есть.

Целевая зависимость:

```text
modules/TodoTab -> model/types
ui/TodoItem -> model/types
ui/TodoReadonlyList -> model/types
ui/TodoItemAssigneesField -> model/types
```

## Детальный План

### Шаг 1. Найти текущие props-типы

В `TodoTab.tsx` найти интерфейсы:

- `TodoTabProps`
- `TodoItemProps`
- `TodoItemAssigneesFieldProps`
- `TodoReadonlyListProps`
- `TodoAssigneeLabelRenderer`
- `TodoAssigneeToggleHandler`

### Шаг 2. Создать файл типов

Создать:

```text
src/features/meetings/todo/model/types/todo-tab.ts
```

Перенести туда только type/interface declarations.

### Шаг 3. Обновить imports

В `TodoTab.tsx` импортировать props-типы из `../../model/types/todo-tab` или через `../../model`.

В UI-компонентах заменить импорт из `../../modules/TodoTab/TodoTab` на импорт из `../../model/types/todo-tab` или `../../model`.

### Шаг 4. Обновить model barrel

В `todo/model/index.ts` экспортировать типы.

В `todo/index.ts` экспортировать только публично нужные типы. Если child props не нужны внешним потребителям, не экспортировать их наружу из `todo/index.ts`.

## Нюансы

- Не менять JSX.
- Не менять RHF generics.
- Не менять `MeetingTodoFormValues`.
- Не выносить assignee logic в этой задаче.
- Не менять поведение add/remove/scroll.

## Критерии Приёмки

- В `todo/ui/**` нет импортов из `todo/modules/**`.
- `TodoTab.tsx` больше не владеет props-типами child UI компонентов.
- TypeScript проходит.

## Ручные Сценарии Проверки

- `/meetings/:id`: вкладка задач readonly.
- Edit review: добавить задачу, удалить задачу.
- Проверить назначение исполнителя.

---

# Задача 3. `todo`: Вынести Assignee Label/Toggle Helpers Из `TodoTab`

## Проблема

`TodoTab.tsx` остаётся крупным и смешивает orchestration + небольшую бизнес-логику:

- построение карты assignees;
- `handleToggleAssignee`;
- `renderAssigneeButtonLabel`;
- fallback label logic;
- scroll behavior after adding item;
- remove toast.

Не всё нужно выносить сразу. Самое безопасное: вынести чистую assignee-логику.

## Целевое Состояние

Чистые функции находятся в:

```text
src/features/meetings/todo/model/modules/todo-assignees.ts
```

или дополняют существующий:

```text
src/features/meetings/todo/model/modules/todo-tab-utils.ts
```

Предпочтительно использовать уже существующий `todo-tab-utils.ts`, если он подходит по назначению.

## Детальный План

### Шаг 1. Изучить `todo-tab-utils.ts`

Понять, есть ли там уже related helpers. Если есть, расширить его.

### Шаг 2. Вынести чистые helpers

Кандидаты:

```ts
createProjectAssigneeMap(projectAssignees)
toggleTodoAssignee(selectedIds, assigneeId)
getTodoAssigneeButtonLabel(params)
```

Функции не должны импортировать React, i18n hook или UI.

Для переводов лучше передать функцию `translate` параметром:

```ts
translate: (key: string) => string
```

или оставить label-функцию в компоненте, если вынос делает код хуже.

### Шаг 3. Упростить `TodoTab`

В компоненте оставить:

- `useMemo` для карты assignees, если нужно;
- `useCallback`, который вызывает чистый helper;
- JSX branches.

## Нюансы

- Не менять текстовые ключи i18n.
- Не менять fallback order labels.
- Не менять selectedIds порядок.
- Не менять поведение при `projectId` отсутствует.
- Не менять поведение при пустом `projectAssignees`.

## Критерии Приёмки

- `TodoTab.tsx` стал короче и проще.
- Чистая assignee-логика находится в `model/modules`.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Назначить исполнителя задаче.
- Снять исполнителя.
- Проверить label при старых assignee_users.
- Проверить label без проекта.
- Проверить label при пустом списке участников проекта.

---

# Задача 4. `list`: Вынести Meeting Types Из `MeetingsCard` В `model/types`

## Проблема

`list/model/mappers/map-meeting.ts` импортирует типы из module/UI файла `MeetingsCard.tsx`.

Это неправильное направление:

```text
model -> modules  // плохо
modules -> model  // хорошо
```

Типы-кандидаты:

- `MeetingParticipant`
- `Meeting`
- `MeetingsSortBy`
- `MeetingsSortDir`
- возможно `MeetingsHeaderActionType`
- возможно `MeetingsCardClickAction`

## Целевое Состояние

Доменные/list-типы живут в:

```text
src/features/meetings/list/model/types/meeting-list.ts
```

`MeetingsCard.tsx` импортирует их из model.

`map-meeting.ts` импортирует их из model.

Public barrel `list/index.ts` экспортирует типы из model.

## Детальный План

### Шаг 1. Найти все imports этих типов

Искать:

```text
MeetingParticipant
Meeting
MeetingsSortBy
MeetingsSortDir
MeetingsHeaderActionType
MeetingsCardClickAction
```

### Шаг 2. Создать model types файл

Создать:

```text
src/features/meetings/list/model/types/meeting-list.ts
```

Перенести туда типы без изменения shape.

### Шаг 3. Обновить `MeetingsCard.tsx`

Удалить локальные declarations и импортировать types.

### Шаг 4. Обновить `map-meeting.ts`

Импортировать `Meeting`, `MeetingParticipant` из model types.

### Шаг 5. Обновить `list/index.ts`

Экспортировать типы из model types, а не из `MeetingsCard.tsx`.

## Нюансы

- Не менять feature-widget решение по `MeetingsCard`.
- Не трогать action dialogs.
- Не менять `MeetingsCardProps`, кроме imports типов.
- Не менять sorting behavior.
- Не менять mobile/desktop views.

## Критерии Приёмки

- В `list/model/**` нет импортов из `list/modules/**`.
- `Meeting` и related types экспортируются публично как раньше.
- TypeScript проходит.

## Ручные Сценарии Проверки

- `/meetings`: список встреч desktop/mobile.
- Главная `/`: последние встречи.
- `/projects/:projectId`: список встреч проекта.

---

# Задача 5. `review`: Вынести Shared Tab/Quote Types В `model/types`

## Проблема

Некоторые model-файлы `review` импортируют типы из module/UI файла `EditReviewTabs.tsx`.

Файлы-кандидаты:

- `review/model/modules/use-edit-review-selection.ts`
- `review/model/modules/use-edit-review-quote-navigation.ts`
- `review/modules/EditReviewTabs/EditReviewTabs.tsx`

Это нарушает слой:

```text
model -> modules  // плохо
modules -> model  // хорошо
```

## Целевое Состояние

Shared types живут в:

```text
src/features/meetings/review/model/types/edit-review.ts
```

Кандидаты для переноса:

- `EditReviewTabValue` или `TabValue`, если есть;
- `SelectionQuotePayload`;
- selection/quote navigation payload types;
- possibly props contracts, если они используются model-слоем.

## Детальный План

### Шаг 1. Найти все exported types в `EditReviewTabs.tsx`

Посмотреть, какие типы экспортируются и кто их импортирует.

### Шаг 2. Создать `model/types/edit-review.ts`

Перенести только типы, которые нужны нескольким слоям.

Не переносить component props, если они используются только локально внутри modules.

### Шаг 3. Обновить imports

`model/modules/*` должны импортировать из `model/types`, не из `modules/EditReviewTabs`.

`modules/EditReviewTabs/*` также импортируют shared types из `model/types`.

### Шаг 4. Обновить `review/index.ts`

Если `SelectionQuotePayload` публично экспортировался из review, экспортировать его из `model/types` через `review/index.ts`.

## Нюансы

- Не менять tab values.
- Не менять quote payload shape.
- Не менять selection behavior.
- Не менять public exports names.
- Не смешивать с рефакторингом `useEditReviewController`.

## Критерии Приёмки

- В `review/model/**` нет импортов из `review/modules/**`.
- Public type exports сохранены.
- TypeScript проходит.

## Ручные Сценарии Проверки

- `/meetings/:id`: выделить фрагмент overview/transcript/todo и отправить цитату в комментарии.
- Клик по цитате из комментария возвращает к нужному месту.
- Переключение вкладок review.

---

# Задача 6. `review`: Убрать `any` Из `edit-review-snapshots`

## Проблема

Файл:

```text
src/features/meetings/review/model/services/edit-review-snapshots.ts
```

Содержит:

```ts
replaceBlocks: (...args: any[]) => any;
```

Это ослабляет типы и скрывает контракт editor adapter.

## Целевое Состояние

Ввести узкий тип adapter'а, достаточный для текущего использования.

Возможный вариант:

```ts
type SummaryEditorAdapter = {
  document: unknown;
  replaceBlocks: (blocksToRemove: unknown, blocksToInsert: unknown) => void;
  onChange: (listener: () => void) => () => void;
};
```

Но точную сигнатуру нужно взять из фактических вызовов и BlockNote API usage.

## Детальный План

### Шаг 1. Проверить вызовы `replaceBlocks`

Найти все места, где используется adapter.

### Шаг 2. Определить минимальную сигнатуру

Не пытаться полностью типизировать BlockNote editor, если это тянет большой дифф.

Лучше narrow interface для реально используемых методов.

### Шаг 3. Заменить `any`

Использовать `unknown`, `PartialBlock[]` или конкретные BlockNote типы, если они уже импортируются.

### Шаг 4. Проверить casts

Если `as unknown as never` уже есть в коде, не размножать их. Лучше локализовать в одном месте.

## Нюансы

- Не менять логику snapshot/reset.
- Не менять BlockNote document conversion.
- Не добавлять зависимость.
- Не делать большой типовой refactor вокруг editor.

## Критерии Приёмки

- В `edit-review-snapshots.ts` нет `any`.
- TypeScript проходит.
- Поведение reset/save snapshots не меняется.

## Ручные Сценарии Проверки

- Edit review: изменить overview, сбросить изменения вкладки.
- Изменить transcript, сбросить изменения вкладки.
- Изменить todos, сбросить изменения вкладки.
- Сохранить всё.

---

# Задача 7. `core`: Проверить И Удалить Устаревшие Compatibility Wrappers В `model/modules`

## Проблема

После предыдущего refactor в `core/model/modules/*` остались thin re-export wrappers:

- `meeting-list.ts`
- `meeting-summary-contain.ts`
- `normalize-meeting-access.ts`

Канонические реализации уже лежат в `core/model/utils/*`.

Если wrappers не используются, это лишний код и старый слой `modules`, который противоречит принятой структуре.

## Целевое Состояние

Если wrappers не используются в `src/**` и не нужны tests/contracts, удалить их.

Если используются только tests с legacy deep imports, сначала решить: обновлять tests нельзя в рамках текущего процесса, значит wrappers временно оставить.

## Детальный План

### Шаг 1. Поиск usage

Искать по всему репозиторию:

```text
core/model/modules/meeting-list
core/model/modules/meeting-summary-contain
core/model/modules/normalize-meeting-access
```

Отдельно проверить `tests/**`, потому что tests менять запрещено.

### Шаг 2. Принять решение

Если usage есть в `src/**` — заменить на public barrel `@/features/meetings/core` или `core/model/utils`, если это внутри core.

Если usage есть только в tests — не удалять без отдельного разрешения.

Если usage нет — удалить wrappers.

### Шаг 3. Проверить `core/index.ts`

Public API должен экспортировать канонические utils из `model/utils`.

## Нюансы

- Не менять tests.
- Не удалять wrappers, если это сломает test imports.
- Не переносить сами utils, только удалить старые wrappers при безопасности.

## Критерии Приёмки

- Нет неиспользуемых wrappers, либо явно объяснено, почему они оставлены.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Не требуется, если только удалены неиспользуемые wrappers.

---

# Задача 8. `core`: Разделить `meeting-summary.ts` На Cohesive Utils

## Проблема

Файл:

```text
src/features/meetings/core/model/utils/meeting-summary.ts
```

Содержит несколько разных ответственностей:

- query data wrapping;
- response selection/unwrapping;
- no-audio normalization;
- progress state calculation;
- 425/error parsing;
- current query error extraction;
- error message formatting.

Файл большой и является мини-god-util.

## Целевое Состояние

Разделить на файлы:

```text
core/model/utils/meeting-summary-query-data.ts
core/model/utils/meeting-summary-selectors.ts
core/model/utils/meeting-summary-progress.ts
core/model/utils/meeting-summary-errors.ts
core/model/utils/meeting-summary-no-audio.ts
```

Или менее дробно, если получится проще:

```text
meeting-summary-response.ts
meeting-summary-status.ts
meeting-summary-errors.ts
```

Важно: не ухудшить читабельность чрезмерным дроблением.

## Детальный План

### Шаг 1. Сгруппировать функции по ответственности

Не менять код, сначала составить список функций и групп.

### Шаг 2. Перенести без изменения поведения

Механический перенос функций в новые файлы.

### Шаг 3. Оставить compatibility barrel

`meeting-summary.ts` может остаться как barrel re-export, если на него уже есть импорты.

Так задача будет минимальнее и безопаснее.

### Шаг 4. Проверить API hook

`use-meeting-summary.ts` должен продолжить импортировать те же symbols.

## Нюансы

- Не менять polling 425 behavior.
- Не менять no-audio normalization.
- Не менять error messages.
- Не менять `createMeetingSummaryCacheData` behavior.
- Не менять public exports из `core/index.ts`.

## Критерии Приёмки

- `meeting-summary.ts` больше не содержит всю реализацию или стал маленьким barrel.
- TypeScript проходит.
- Diff преимущественно move-only.

## Ручные Сценарии Проверки

- `/meetings/:id`: summary processing state.
- Review dialog: summary ещё готовится.
- No-audio meeting summary fallback.
- Сохранение edited summary.

---

# Задача 9. `comments`: Вынести Mention/Caret/Popover Logic Из `CommentComposer`

## Проблема

Файл:

```text
src/features/meetings/comments/ui/CommentComposer.tsx
```

Слишком большой и смешивает:

- textarea value handling;
- mention matching;
- mention insert;
- caret restore;
- popover positioning;
- scroll locking;
- submit;
- keyboard handling;
- quote preview.

## Целевое Состояние

`CommentComposer.tsx` остаётся UI component, а interaction logic уходит в model hook(s):

```text
comments/model/hooks/use-comment-mention-composer.ts
comments/model/hooks/use-comment-mention-popover.ts
```

или один hook, если два дают лишнюю абстракцию:

```text
comments/model/hooks/use-comment-composer-mentions.ts
```

## Детальный План

### Шаг 1. Не трогать submit flow

Первый refactor должен касаться только mention/caret/popover logic.

Submit можно оставить в компоненте.

### Шаг 2. Вынести pure/DOM helpers

Кандидаты:

- popover side calculation;
- scroll boundary lookup;
- mention scroll lock dataset logic;
- caret restore helpers;
- mention match state calculation.

Если helper не использует React state — вынести в `model/modules/comment-composer-mentions.ts`.

Если использует refs/effects — вынести в hook.

### Шаг 3. Сохранить public props

`CommentInputProps` не менять.

### Шаг 4. Ограничить diff

Не выносить весь composer за один проход. Цель первой задачи — уменьшить файл и отделить mention interaction.

## Нюансы

- Не менять behavior Enter/Shift+Enter.
- Не менять mention insertion format.
- Не менять scroll lock cleanup.
- Не ломать mobile drawer comments.
- Корректно cleanup effects.

## Критерии Приёмки

- `CommentComposer.tsx` стал заметно короче.
- Mention/caret/popover logic находится не в UI файле.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Открыть comments sidebar.
- Написать обычный комментарий.
- Ввести `@`, выбрать mention.
- Проверить keyboard selection.
- Проверить popover на mobile/drawer.
- Проверить quote preview + mention.

---

# Задача 10. `comments`: Разделить `chat-tree.ts`

## Проблема

Файл:

```text
comments/model/mappers/chat-tree.ts
```

Содержит много ответственностей:

- HTML text normalization;
- quote attribute parsing;
- DTO -> comment mapping;
- tree insert/update/remove;
- optimistic comment creation;
- count/filter helpers.

## Целевое Состояние

Разделить на cohesive файлы:

```text
comments/model/mappers/comment-dto.ts
comments/model/modules/comment-tree.ts
comments/model/modules/comment-quote-parser.ts
comments/model/modules/comment-html-text.ts
comments/model/services/optimistic-comment.ts
```

Или меньше файлов, если так проще:

```text
chat-tree.mapper.ts
chat-tree.mutations.ts
chat-quote-parser.ts
```

## Детальный План

### Шаг 1. Составить export map

Перед переносом выписать все exports из `chat-tree.ts` и где они используются.

### Шаг 2. Переносить группами

Начать с pure helpers:

- HTML parsing;
- quote parsing.

Затем DTO mapping.

Затем tree mutations.

### Шаг 3. Оставить compatibility re-export

Чтобы минимизировать дифф, можно оставить `chat-tree.ts` как barrel, который переэкспортирует из новых файлов.

## Нюансы

- Не менять optimistic update semantics.
- Не менять quote payload parsing.
- Не менять comment count.
- Не менять order/replies tree structure.
- `console.warn` при parse error можно оставить или заменить отдельной задачей.

## Критерии Приёмки

- `chat-tree.ts` больше не содержит 500 строк смешанной логики.
- Вызовы из services/hooks не требуют большого изменения.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Загрузка comments tree.
- Добавить comment.
- Reply в thread.
- Edit comment.
- Delete comment.
- Comment with quote.
- Comment with mention.

---

# Задача 11. `media`: Audit WebRTC Recorder Path

## Проблема

`media/model/hooks/use-web-rtc-recorder.ts` очень большой и шумный. По текущему коду есть признаки, что WebRTC path может быть legacy или unused.

Нужно сначала провести аудит, не менять код.

## Целевое Состояние

Документированный вывод:

- используется ли `useWebRTCRecorder` в runtime;
- где он экспортируется;
- есть ли только commented usage;
- какие сценарии зависят от него;
- можно ли готовить задачу на удаление/feature flag/разделение.

## Детальный План

### Шаг 1. Найти usage

Искать:

```text
useWebRTCRecorder
useWebSocketRecorder
MeetingRecorder
ScreenRecorder
```

### Шаг 2. Проверить exports

Проверить `media/index.ts` и root `meetings/index.ts`.

### Шаг 3. Проверить commented code

Особенно `ScreenRecorder.tsx`.

### Шаг 4. Сформировать рекомендацию

Варианты:

- удалить WebRTC path;
- оставить public export, но не трогать;
- split hook;
- спрятать diagnostics за debug flag.

## Нюансы

- Эта задача read-only.
- Никаких правок.
- Typecheck не нужен, если код не меняется.

## Критерии Приёмки

- Есть понятный отчёт по usage.
- Есть рекомендация следующего безопасного шага.

---

# Задача 12. `media`: Вынести Types Из `StartRecordingModal` В `model/types`

## Проблема

Файл model layer:

```text
media/model/modules/start-recording-modal-state.ts
```

импортирует типы из module/UI:

```text
media/modules/StartRecordingModal/StartRecordingModal
```

Это нарушение слоя.

## Целевое Состояние

Shared modal state types живут в:

```text
media/model/types/start-recording-modal.ts
```

И module/UI, и model modules импортируют типы оттуда.

## Детальный План

### Шаг 1. Найти типы в `StartRecordingModal.tsx`

Понять, какие типы используются model state.

### Шаг 2. Создать model type файл

Перенести только shared types, не props всего UI компонента, если это не нужно.

### Шаг 3. Обновить imports

`start-recording-modal-state.ts` импортирует из `model/types`.

`StartRecordingModal.tsx` тоже импортирует из `model/types`.

## Нюансы

- Не менять UI modal behavior.
- Не менять Zustand/state logic, если есть.
- Не менять public exports без необходимости.

## Критерии Приёмки

- `media/model/**` не импортирует из `media/modules/**`.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Главная `/`: открыть start recording modal.
- Выбрать project/link.
- Закрыть modal.
- Запустить запись.

---

# Задача 13. `media`: Ограничить Diagnostic Console Noise

## Проблема

В recorder hooks/modules много `console.log/warn/error`, включая verbose WebRTC/audio/video diagnostics.

Кандидаты:

- `use-web-rtc-recorder.ts`
- `use-web-socket-recorder.ts`
- `ScreenRecorder.helpers.ts`
- `ScreenRecorder.tsx`
- `MeetingAutorecordController.tsx` можно оставить отдельной задачей, это `autorecord`, не `media`.

## Целевое Состояние

Диагностика либо:

- удалена, если очевидно debug-only;
- спрятана за локальный debug flag;
- централизована в маленький logger helper.

Предпочтительно без новой зависимости.

## Детальный План

### Шаг 1. Не трогать error user-facing flow

`console.error` рядом с toast/error state можно оставить, если это реально полезно.

### Шаг 2. Убрать/ограничить verbose logs

Особенно:

- audio level logs;
- SDP dumps;
- ICE stats periodic logs;
- track settings logs.

### Шаг 3. Если нужен debug flag

Создать локально:

```ts
const MEDIA_RECORDER_DEBUG = false;

const debugRecorderLog = (...args: unknown[]) => {
  if (MEDIA_RECORDER_DEBUG) {
    console.info(...args);
  }
};
```

Но не добавлять много abstraction ради пары логов.

## Нюансы

- Не менять recorder protocol.
- Не менять error handling.
- Не менять timing.
- Не удалять logs, которые помогают пользователю через toast или fallback.

## Критерии Приёмки

- Количество console calls в media заметно снижено.
- Поведение recorder не меняется.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Start screen recording.
- Stop recording.
- Save recording.
- Upload meeting file still works.

---

# Задача 14. `members`: Убрать Dead-Code Smell И Выделить Простые Helpers

## Проблема

В `members` есть признаки перегруза:

- `MeetingParticipantsDialog.tsx` около 226 строк.
- `use-meeting-participants-adapter.ts` около 196 строк.
- Есть `void meetingTitle;`, что выглядит как заглушка против unused.

## Целевое Состояние

Малый безопасный cleanup:

- убрать `void meetingTitle`, если параметр реально не нужен;
- если `meetingTitle` должен отображаться, использовать его явно;
- вынести чистые permission/search/invalidation helpers из adapter, если это можно сделать маленьким диффом.

## Детальный План

### Шаг 1. Проверить `meetingTitle`

Понять, почему он есть и должен ли отображаться в dialog title.

Если не нужен — удалить prop из internal contract, но осторожно: это может менять public API.

Если prop публичный и используется потребителями, оставить prop, но не делать `void`? Тогда это не cleanup. Лучше спросить.

### Шаг 2. Посмотреть adapter

Выделить только pure helpers, если есть obvious блоки:

- normalize search query;
- build selected ids;
- permissions flags.

Если выделение не очевидно — не делать.

## Нюансы

- Не менять participants add/remove behavior.
- Не менять permissions.
- Не менять dialog open state map.
- Не менять public props без подтверждения.

## Критерии Приёмки

- Нет очевидного dead-code smell или он объяснён.
- Малый дифф.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Открыть participants dialog.
- Поиск сотрудников.
- Добавить участника.
- Удалить участника с confirm.
- Проверить запрет действий без прав.

---

# Задача 15. `settings`: Разделить Dialog Shell / Form Body / Delete Flow

## Проблема

Файлы:

- `settings/model/hooks/use-meeting-settings-dialog-model.ts`
- `settings/modules/MeetingSettingsDialog/MeetingSettingsDialog.tsx`

Они крупные и смешивают:

- data loading;
- form prefill;
- role permissions;
- create project dialog;
- delete confirmation;
- navigation after delete;
- desktop/mobile layout;
- form body rendering.

## Целевое Состояние

Разделить без изменения API:

```text
settings/modules/MeetingSettingsDialog/MeetingSettingsDialog.tsx
settings/modules/MeetingSettingsDialog/MeetingSettingsDialogBody.tsx
settings/modules/MeetingSettingsDialog/MeetingSettingsDeleteFlow.tsx
```

или вынести только body/delete sections, если это меньше.

## Детальный План

### Шаг 1. Не менять hook сначала

Начать с UI split, потому что hook возвращает готовые props.

### Шаг 2. Вынести body

Body должен получать уже подготовленные props:

- skeleton/loading;
- form fields props;
- actions props;
- read-only flags.

### Шаг 3. Вынести delete confirmation/result section

Если delete flow занимает существенный JSX блок, вынести в отдельный компонент.

### Шаг 4. Оставить public component unchanged

`MeetingSettingsDialog` остаётся public API.

## Нюансы

- Не менять dialog open/close behavior.
- Не менять redirect after delete.
- Не менять read-only permissions.
- Не менять create project dialog integration.
- Не менять form validation.

## Критерии Приёмки

- `MeetingSettingsDialog.tsx` стал короче.
- Public props не изменились.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Открыть settings из `/meetings`.
- Изменить поля и сохранить.
- Создать проект из project select.
- Удалить встречу.
- Проверить read-only mode без прав.

---

# Задача 16. `comments`: Убрать Hook Type Coupling Из `comments-sidebar-ui.types.ts`

## Проблема

Файл:

```text
comments/model/types/comments-sidebar-ui.types.ts
```

импортирует `UseMeetingChatResult` из hook:

```text
comments/model/hooks/use-meeting-chat
```

Типы UI props не должны зависеть от concrete hook result, если можно описать neutral contract.

## Целевое Состояние

Создать нейтральный тип sidebar chat view model в `model/types`, например:

```ts
export interface CommentsSidebarChatModel { ... }
```

или заменить зависимость на Pick только нужных полей, если это сохраняет простоту.

## Детальный План

### Шаг 1. Найти, где используется `UseMeetingChatResult`

Определить, какие поля реально нужны UI props.

### Шаг 2. Создать neutral interface

Не импортировать hook type в types-файл.

### Шаг 3. Убедиться, что hook result structurally compatible

TypeScript structural typing позволит передавать hook result, если поля совпадают.

## Нюансы

- Не менять `useMeetingChat` API.
- Не менять comments sidebar behavior.
- Не делать большой refactor controller.

## Критерии Приёмки

- `comments-sidebar-ui.types.ts` не импортирует из `model/hooks`.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Открыть comments sidebar.
- Добавить/редактировать/удалить comment.

---

# Задача 17. `autorecord`: Ограничить Console Noise В Controller

## Проблема

`MeetingAutorecordController.tsx` содержит много `console.info/warn/error` на каждый lifecycle шаг.

Это шумит в production console и усложняет чтение.

## Целевое Состояние

Оставить только meaningful errors или спрятать debug logs за local flag.

## Детальный План

### Шаг 1. Классифицировать logs

- user-impacting error;
- debug lifecycle;
- duplicate/ignore info;
- success info.

### Шаг 2. Убрать или спрятать debug logs

Например:

```ts
const AUTORECORD_DEBUG = false;
```

и helper:

```ts
const debugAutorecord = (...args: unknown[]) => {
  if (AUTORECORD_DEBUG) console.info(...args);
};
```

Но если проще удалить — удалить.

### Шаг 3. Не менять state machine

Только logging.

## Нюансы

- Не менять websocket commands handling.
- Не менять prompt behavior.
- Не менять capture start/stop.

## Критерии Приёмки

- Console noise уменьшен.
- Поведение не меняется.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Autorecord prompt появляется.
- Confirm запускает запись.
- Cancel откладывает запись.
- Stop/reset работает.

---

# Задача 18. `editor`: Разделить Upload Review Flow На Follow-Up И Rollback Helpers

## Проблема

Файл:

```text
editor/model/hooks/upload/use-upload-meeting-review-flow.ts
```

Содержит несколько ответственностей:

- submit meeting;
- upload follow-up;
- update meeting after upload;
- rollback draft;
- unsaved prompt flags;
- review dialog state.

Сейчас это не самый срочный долг, но если upload flow снова будет меняться, файл станет сложным.

## Целевое Состояние

Выделить pure/flow helpers:

```text
editor/model/hooks/upload/use-upload-meeting-follow-up.ts
editor/model/modules/upload-meeting-rollback.ts
```

или только helper внутри `model/modules`, если hook split избыточен.

## Детальный План

### Шаг 1. Не менять публичный hook API

`useUploadMeetingReviewFlow` должен возвращать то же самое.

### Шаг 2. Вынести upload followUp object creation

Если внутри создаётся объект `followUp`, вынести построение в отдельный hook/helper.

### Шаг 3. Вынести rollback helper

Rollback должен явно получать dependencies:

- `deleteMeetingAsync`
- `updateMeetingAsync`
- stores setters

Если становится сложнее — не выносить.

## Нюансы

- Не менять upload rollback behavior.
- Не менять `skipOnSuccess` handling.
- Не менять draft cleanup.
- Не менять review dialog close behavior.

## Критерии Приёмки

- Основной hook стал короче.
- Поведение upload/create review flow не изменилось.
- TypeScript проходит.

## Ручные Сценарии Проверки

- `/meetings/upload`: успешный upload.
- Ошибка upload вызывает rollback/правильное сообщение.
- Продолжить без ожидания review.

---

# Задача 19. `core`: Вынести Cache Helpers Из `use-delete-meeting`

## Проблема

Файл:

```text
core/model/api/use-delete-meeting.ts
```

Содержит:

- mutation hook;
- resolve project id;
- fetch detail fallback;
- optimistic list update;
- detail remove;
- rollback snapshots;
- invalidation.

Это всё связано, но часть логики можно сделать pure cache helpers.

## Целевое Состояние

Создать:

```text
core/model/utils/delete-meeting-cache.ts
```

Кандидаты:

- `extractProjectIdFromMeetingData`
- `optimisticallyRemoveMeetingFromCache`
- `restoreMeetingSnapshots`
- `invalidateDeletedMeetingQueries`

Осторожно: helpers могут требовать `queryClient`.

## Детальный План

### Шаг 1. Вынести только pure/simple helpers

Не пытаться одним патчем переписать весь hook.

### Шаг 2. Сохранить optimistic behavior

Snapshot shape должен остаться прежним.

### Шаг 3. Не менять invalidate predicates

Использовать те же `isMeetingListQueryKey`, `isMeetingDetailQueryKey`, `isProjectMeetingsQueryKey`.

## Нюансы

- Это поведенчески чувствительный код.
- Не менять order operations: resolve projectId promise, optimistic remove, mutate, rollback, invalidate.
- Не менять fire-and-forget invalidation semantics.

## Критерии Приёмки

- `use-delete-meeting.ts` стал короче.
- Cache helpers отдельно читаемы.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Удалить встречу из списка.
- Удалить встречу из settings.
- Ошибка удаления восстанавливает список.
- Список проекта обновляется.

---

# Задача 20. `review`: Разделить `useEditReviewController`

## Проблема

`review/model/hooks/use-edit-review-controller.ts` крупный и объединяет:

- data loading;
- form state;
- baseline snapshots;
- dirty state;
- save flow;
- cache update;
- quote navigation;
- tab state;
- toasts.

## Целевое Состояние

Разделить на small hooks/services:

```text
use-edit-review-save.ts
use-edit-review-baseline.ts
use-edit-review-dirty-state.ts
use-edit-review-cache-sync.ts
```

Но не обязательно все сразу. Это большая серия задач.

## Детальный План

### Шаг 1. Сначала выделить save flow

Это наиболее самостоятельный блок:

- build payload;
- call updateSummary;
- update cache;
- apply baseline;
- toast success/error.

### Шаг 2. Не менять public controller result

`useEditReviewController` должен вернуть тот же shape.

### Шаг 3. После save flow отдельно выделять baseline/dirty

Не делать всё одним патчем.

## Нюансы

- Высокий риск регрессии.
- Перед задачей желательно прочитать весь controller.
- Не менять save semantics.
- Не менять cache key usage.
- Не менять continue-without-wait behavior.

## Критерии Приёмки

- Один конкретный блок вынесен.
- Controller стал короче.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Edit overview/transcript/todo.
- Save.
- Reset active tab.
- Processing summary continue.
- Comment quote navigation после edits.

---

# Задача 21. `form`: Разделить `MeetingBasicInfo`

## Проблема

`form/ui/MeetingForm/MeetingBasicInfo.tsx` около 231 строк.

Вероятно смешивает:

- title field;
- date field;
- time field;
- project select;
- create project dialog trigger;
- loading/error states;
- tags/participants related controls, если есть.

## Целевое Состояние

Разбить на маленькие UI components внутри той же папки:

```text
MeetingTitleField.tsx
MeetingDateTimeFields.tsx
MeetingProjectField.tsx
```

или только вынести project field, если это самый большой блок.

## Детальный План

### Шаг 1. Прочитать компонент и определить независимые JSX blocks

Не менять props.

### Шаг 2. Вынести один блок

Начать с самого крупного/самостоятельного: project field.

### Шаг 3. Не менять RHF bindings

Передавать уже существующие props.

## Нюансы

- Не менять form validation.
- Не менять labels/placeholders.
- Не менять create project behavior.
- Не менять responsive layout.

## Критерии Приёмки

- `MeetingBasicInfo.tsx` стал короче.
- Public props не изменились.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Create/upload/settings meeting form fields.
- Project select.
- Date/time input.
- Create project from select.

---

# Задача 22. `comments`: Split `useMeetingChat` Orchestration

## Проблема

`comments/model/hooks/use-meeting-chat.ts` около 205 строк и может совмещать:

- query adapter;
- socket setup;
- command factories;
- optimistic updates;
- permissions/current user;
- sidebar state.

## Целевое Состояние

Выделить command setup или query adapter binding в отдельный hook/helper.

## Детальный План

### Шаг 1. Не менять public hook return

`useMeetingChat` — публичный API comments.

### Шаг 2. Вынести только один cohesive блок

Например:

```text
use-meeting-chat-commands.ts
```

если команды занимают большой блок.

### Шаг 3. Не трогать socket hook в той же задаче

## Нюансы

- Не менять optimistic update order.
- Не менять websocket reconnect behavior.
- Не менять query keys.

## Критерии Приёмки

- `useMeetingChat` стал короче.
- Public API не изменился.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Load comments.
- Add/edit/delete/reply.
- Socket update from another user if возможно.

---

# Задача 23. `media`: Split `useCombinedMediaStream`

## Проблема

`media/model/hooks/use-combined-media-stream.ts` около 293 строк.

Вероятно смешивает:

- screen capture;
- microphone capture;
- stream combining;
- cleanup;
- permissions errors;
- fallback behavior.

## Целевое Состояние

Чистые helpers:

```text
media/model/modules/media-stream-cleanup.ts
media/model/modules/media-stream-combine.ts
media/model/modules/media-capture-errors.ts
```

Hook остаётся orchestration.

## Детальный План

### Шаг 1. Вынести cleanup helpers

Самый безопасный блок: остановка tracks/stream cleanup.

### Шаг 2. Вынести combine helpers

Если есть pure function создания combined stream, вынести.

### Шаг 3. Не менять permission flow

## Нюансы

- Media stream cleanup очень чувствителен.
- Не менять order stop tracks.
- Не менять fallback without microphone.

## Критерии Приёмки

- Hook короче.
- Cleanup helpers отдельно читаемы.
- TypeScript проходит.

## Ручные Сценарии Проверки

- Start screen recording with mic.
- Start screen recording without mic permission.
- Stop recording.
- Повторный старт записи.

---

# Задача 24. `mentions`: Мелкий Audit, Без Рефакторинга По Умолчанию

## Проблема

`mentions` выглядит здоровым. Но после того, как `comments` стал использовать public barrel, стоит убедиться, что public API не раздут.

## Целевое Состояние

Read-only audit:

- какие symbols экспортируются;
- все ли используются;
- нет ли лишних public exports.

## Детальный План

Только поиск usage. Никаких правок без отдельного подтверждения.

## Критерии Приёмки

- Есть отчёт: оставить как есть или предложить конкретный cleanup.

---

# Definition Of Done Для Всей Серии

Серия считается завершённой, когда:

- `form/model` не зависит от `form/ui`.
- `todo/ui` не зависит от `todo/modules`.
- `list/model` не зависит от `list/modules`.
- `review/model` не зависит от `review/modules`.
- В ключевых review services нет `any`.
- `comments` composer/tree логика разбита на cohesive блоки.
- `media` recorder debt подтверждён audit'ом и вынесены самые безопасные типы/diagnostics.
- Все задачи прошли typecheck.
- Все изменения были маленькими и проверяемыми.

## Финальный Manual Checklist

После серии задач пройти ключевые сценарии:

- `/meetings`: список, actions, mobile actions.
- `/projects/:projectId`: список встреч проекта и actions.
- `/meetings/create`: форма, проект, участники, review save.
- `/meetings/upload`: файл, attach/replace/submit, processing, review.
- `/meetings/:id`: overview/transcript/todo tabs, edit/save/reset.
- Comments: add/edit/delete/reply, quote, mention suggestions.
- Recording: start/stop/save, no-mic fallback.
- Settings meeting: edit fields, delete, read-only mode.
