# ТЗ: Чистка Границ Подмодулей `features/meetings/*`

## Назначение

Документ описывает подробное ТЗ на рефакторинг границ ответственности внутри `src/features/meetings/*`.

Главная цель: убрать неверные направления зависимостей, глубокие импорты и размытые зоны ответственности без изменения пользовательских сценариев.

Рефакторинг должен быть поэтапным и минимальным: каждый пункт фиксится отдельной задачей или маленькой серией патчей, чтобы не смешивать переносы, изменение контрактов и поведенческие правки.

## Общие Ограничения

- Не добавлять новые зависимости.
- Не менять тесты в рамках этого рефакторинга, если нет отдельной задачи.
- Не выполнять массовое форматирование.
- Не смешивать архитектурный перенос и изменение бизнес-логики в одном патче.
- Сохранять публичные контракты подмодулей, если они используются вне подмодуля.
- Удалять совместимость только если есть уверенность, что старый путь не используется в `src/**` и не является внешним контрактом.
- После каждого этапа запускать только допустимые проверки: typecheck/build по договорённости. Линт/формат/тесты не запускать, если это отдельно запрещено.
- Если файл уже содержит чужие изменения, не откатывать их и не переписывать без необходимости.

## Целевые Правила Границ

Нижние уровни не зависят от верхних:

- `core` не импортирует `form`, `editor`, `settings`, `review`, `list`, `media`, `comments`, `todo`.
- `form` может импортировать `core`, потому что форма строит payload для meeting API.
- `editor` может импортировать `core`, `form`, `review`, `media`, потому что это orchestration сценариев создания и загрузки.
- `settings` может импортировать `core`, `form`, `members`, потому что это orchestration диалога настроек.
- `list` желательно держать ближе к отображению списка, а диалоги действий поднимать в composition-level, если это не ломает текущий API.
- `review` может импортировать `core`, `comments`, `todo`, но `todo` не должен импортировать `review`.
- `comments` может импортировать `mentions`, но только через публичный `mentions/index.ts`.
- `media` не должен зависеть от `editor`; наоборот, `editor` должен использовать `media`, если upload относится к media boundary.

## Текущее Состояние: Главные Проблемы

1. `core -> form`: `core/model/hooks/use-submit-meeting-mutation.ts` импортирует `@/features/meetings/form`.
2. `review <-> todo`: bidirectional dependency между review и todo.
3. `media -> editor`: `media` реэкспортит upload hook из `editor`.
4. `comments -> mentions`: используются deep imports вместо public barrel.
5. `autorecord -> core/model/api`: deep import query-key helpers из внутреннего пути core.
6. `list` совмещает список и action-dialog composition.

---

# Задача 1. Убрать Зависимость `core -> form`

## Проблема

Файл:

- `src/features/meetings/core/model/hooks/use-submit-meeting-mutation.ts`

Сейчас `core` импортирует:

- `parseCreateMeetingPayload`
- `parseUpdateMeetingPayload`
- `CreateMeetingFormValues`
- `MeetingFormParticipant`

из `@/features/meetings/form`.

Это неправильное направление зависимости. `core` должен быть нижним meeting data/API слоем: query keys, CRUD hooks, summary helpers. Он не должен знать про RHF-форму и form-boundary.

## Целевое Состояние

`useSubmitMeetingMutation` должен жить в `form` или `editor`, а не в `core`.

Рекомендуемый вариант: перенести в `form`, потому что хук работает с form values и form payload parsers.

Целевая структура:

```text
src/features/meetings/form/model/hooks/use-submit-meeting-mutation.ts
```

или, если команда считает submit-flow частью сценариев создания/загрузки:

```text
src/features/meetings/editor/model/hooks/use-submit-meeting-mutation.ts
```

Предпочтительнее `form`, потому что хук также используется в `settings`, а `settings` не должен тянуть `editor`.

## Детальный План

### Шаг 1. Проверить текущих потребителей

Найти все импорты:

```text
useSubmitMeetingMutation
SubmitMeetingOptions
```

Ожидаемые потребители:

- `editor/model/hooks/create/use-create-meeting-review-flow.ts`
- `editor/model/hooks/upload/use-upload-meeting-review-flow.ts`
- `settings/model/hooks/use-meeting-settings-dialog-model.ts`

Важно: если появились новые потребители, обновить план миграции.

### Шаг 2. Перенести реализацию в `form`

Создать:

```text
src/features/meetings/form/model/hooks/use-submit-meeting-mutation.ts
```

Внутри оставить текущую реализацию, но изменить импорты:

- `parseCreateMeetingPayload`, `parseUpdateMeetingPayload` импортировать локально из `../utils/submit` или через текущий локальный путь.
- `CreateMeetingFormValues`, `MeetingFormParticipant` импортировать из локальных model-файлов, не через barrel `@/features/meetings/form`, чтобы избежать циклов barrel -> hook -> barrel.
- `useCreateMeeting`, `useUpdateMeeting` импортировать из `@/features/meetings/core`.

Важно не импортировать из `form/index.ts` внутри `form/model/hooks/*`. Это может создать barrel-cycle.

### Шаг 3. Обновить public API `form`

В `src/features/meetings/form/index.ts` экспортировать:

```ts
export {
  useSubmitMeetingMutation,
  type SubmitMeetingOptions,
} from './model/hooks/use-submit-meeting-mutation';
```

### Шаг 4. Обновить потребителей

Заменить импорты:

```ts
import { useSubmitMeetingMutation } from '@/features/meetings/core';
```

на:

```ts
import { useSubmitMeetingMutation } from '@/features/meetings/form';
```

Для `settings` это нормально: он уже импортирует form controller и form UI.

### Шаг 5. Убрать экспорт из `core`

После обновления всех source-потребителей убрать из `src/features/meetings/core/index.ts`:

```ts
export { useSubmitMeetingMutation, type SubmitMeetingOptions } from ...
```

Вариант с временной совместимостью: оставить re-export в `core` только если есть внешние consumer'ы вне `src/features/meetings/*` или contract tests требуют старый экспорт. Если таких нет, лучше удалить, чтобы не закреплять неправильную границу.

### Шаг 6. Удалить старый файл в `core`

Удалить:

```text
src/features/meetings/core/model/hooks/use-submit-meeting-mutation.ts
src/features/meetings/core/model/api/use-submit-meeting-mutation.ts
```

Только после проверки, что на эти пути нет source-импортов.

## Нюансы

- Не переносить `useCreateMeeting`/`useUpdateMeeting` из `core`. Они остаются API/data-layer.
- Не менять поведение rollback/followUp в `useSubmitMeetingMutation`.
- Не менять сигнатуру `submitMeeting(data, options)`.
- Не менять обработку `skipOnSuccess`.
- Не менять тип `SubmitMeetingOptions`, если он используется в upload flow.
- Следить за dependency array в `useCallback`: после переноса зависимости должны остаться корректными.

## Критерии Приёмки

- `core` не импортирует `@/features/meetings/form`.
- Все текущие сценарии create/upload/settings продолжают использовать тот же submit-flow.
- Публичный импорт `useSubmitMeetingMutation` идёт из `@/features/meetings/form`.
- TypeScript не показывает ошибок.

## Риски Регрессии

- Create meeting flow может потерять вызов `onSuccess`.
- Upload flow может потерять followUp upload step или rollback.
- Settings dialog может перестать сохранять встречу.

## Ручные Сценарии Проверки

Из `manual-site-checklist.md`:

- `/meetings/create`: заполнить форму, перейти дальше, сохранить после review.
- `/meetings/upload`: загрузить файл, заполнить форму, дождаться processing dialog, перейти в review.
- `Настройки встречи`: изменить основные поля и сохранить.

---

# Задача 2. Разорвать Цикл `review <-> todo`

## Проблема

Сейчас зависимости идут в обе стороны:

- `review -> todo`:
  - `TodoTab`
  - `summaryTodoSchema`
  - `todoPrioritySchema`
  - `useTodoProjectAssignees`
- `todo -> review`:
  - `TodoTab` импортирует `EditReviewFormValues` из `review/model/form/edit-review-form.control`.

Это делает `todo` не переиспользуемым. Подмодуль `todo` должен описывать todo UI/model, а не знать, что он используется внутри `review`.

## Целевое Состояние

Односторонняя зависимость:

```text
review -> todo
todo -> core/shared only
```

`todo` экспортирует собственные типы/схемы/props, а `review` адаптирует свои form values под эти типы.

## Детальный План

### Шаг 1. Проанализировать текущий `TodoTab`

Файл:

```text
src/features/meetings/todo/modules/TodoTab/TodoTab.tsx
```

Нужно понять, зачем ему `EditReviewFormValues`:

- только для типа `control`/`name`?
- для доступа к `to_do` field array?
- для конкретной формы RHF review?

Если импорт нужен только для generic RHF-типа, его можно заменить generic props.

### Шаг 2. Ввести локальный todo form contract

В `todo/model/types` или `todo/model/schema.ts` определить тип, который описывает только todo-часть формы.

Пример целевого типа:

```ts
export type MeetingTodoFormValues = {
  to_do: MeetingTodoFormItem[];
};
```

Где `MeetingTodoFormItem` должен выводиться из существующей `summaryTodoSchema`, если это возможно:

```ts
export type MeetingTodoFormItem = z.infer<typeof summaryTodoSchema>;
```

Важно: тип должен принадлежать `todo`, не `review`.

### Шаг 3. Сделать `TodoTab` независимым от review

Вариант A: generic RHF component.

```ts
type TodoTabProps<TFormValues extends FieldValues = MeetingTodoFormValues> = {
  control: Control<TFormValues>;
  ...
};
```

Но здесь есть нюанс: RHF generics с `useFieldArray` часто требуют точного `Path<TFormValues>` / `ArrayPath<TFormValues>`. Если generic сильно усложняет типы, лучше выбрать вариант B.

Вариант B: фиксированный todo contract.

`TodoTab` принимает `control: Control<MeetingTodoFormValues>` и `review` приводит свой form controller к этому contract на границе. Этот вариант проще, но может потребовать аккуратного type narrowing/cast.

Предпочтительный вариант: B, если текущие RHF типы начинают разрастаться.

### Шаг 4. Обновить review form type

В `review/model/form/edit-review-form.control.ts` оставить:

```ts
export type EditReviewFormValues = z.infer<typeof editReviewFormSchema>;
```

Но схема должна использовать schema из `todo`, а не наоборот.

Это нормальная зависимость: `review -> todo`.

### Шаг 5. Экспортировать schema/types из `todo/index.ts`

Сейчас `todo/index.ts` не экспортирует `summaryTodoSchema` и `todoPrioritySchema`, поэтому review лезет в `@/features/meetings/todo/model`.

Нужно экспортировать публично:

```ts
export {
  summaryTodoSchema,
  todoPrioritySchema,
  type MeetingTodoFormItem,
  type MeetingTodoFormValues,
} from './model';
```

Если `todo/model/index.ts` уже есть, добавить экспорты туда.

### Шаг 6. Убрать deep import из `review`

Заменить:

```ts
import { summaryTodoSchema, todoPrioritySchema } from '@/features/meetings/todo/model';
```

на:

```ts
import { summaryTodoSchema, todoPrioritySchema } from '@/features/meetings/todo';
```

### Шаг 7. Убедиться, что `todo` не импортирует `review`

После изменений поиск по `src/features/meetings/todo` не должен находить:

```text
@/features/meetings/review
../../../review
../../review
```

## Нюансы

- Не выносить весь todo в `review`, иначе потеряется смысл отдельного подмодуля `todo`.
- Не делать `todo` зависимым от конкретной review form implementation.
- Не вводить чрезмерно сложные generic-типы, если они ухудшают читаемость.
- Если RHF типы требуют cast, держать cast на границе `review -> todo`, а не внутри `todo`.
- `todo` может знать про project assignees, потому что это часть todo assignment logic.

## Критерии Приёмки

- Нет импортов из `review` внутри `src/features/meetings/todo/**`.
- `review` импортирует todo schema/UI только через `@/features/meetings/todo`.
- `TodoTab` можно понять как todo UI, не как review-specific UI.
- TypeScript проходит.

## Риски Регрессии

- На вкладке задач может сломаться `useFieldArray`.
- Могут сломаться назначения исполнителей.
- Могут сломаться default values/reset формы review.

## Ручные Сценарии Проверки

- `/meetings/:id`: вкладка задач, просмотр списка задач.
- Edit review dialog: добавить задачу, изменить текст, назначить исполнителя, удалить задачу, сохранить.
- Create/upload review dialog: проверить вкладку задач после создания/загрузки.

---

# Задача 3. Исправить Зависимость `media -> editor`

## Проблема

Файл:

```text
src/features/meetings/media/model/hooks/use-upload-meeting-file.ts
```

Сейчас `media` реэкспортит upload hook из `editor`:

```ts
export { useUploadMeetingFile, ... } from '@/features/meetings/editor';
```

Это переворачивает ответственность. `media` должен быть владельцем медиа/recording/upload primitives. `editor` должен orchestrate create/upload flow.

## Целевое Состояние

Каноническая реализация upload file должна жить в одном месте.

Рекомендуемый вариант:

```text
src/features/meetings/media/model/api/use-upload-meeting-file.ts
src/features/meetings/media/model/modules/upload-meeting-file-pipeline.ts
```

`editor` импортирует upload hook из `media`.

Если upload pipeline сильно завязан на editor flow, допустим альтернативный вариант: оставить реализацию в `editor`, но убрать re-export из `media` и не считать upload частью `media`. Однако по домену upload meeting file ближе к `media`.

## Детальный План

### Шаг 1. Найти все импорты upload hook/types

Искать:

```text
useUploadMeetingFile
UploadMeetingFileInput
UploadMeetingFileMutationData
UploadMeetingFileOptions
```

Важно понять, кто импортирует из:

- `@/features/meetings/media`
- `@/features/meetings/editor`
- `@/features/meetings`

### Шаг 2. Изучить текущий editor upload hook

Файл:

```text
src/features/meetings/editor/model/api/use-upload-meeting-file.ts
```

Нужно определить, есть ли внутри зависимости на editor state/context.

Если hook:

- получает input
- делает presign request
- загружает в storage
- finish request
- возвращает mutation state

то это media/data-layer и его можно переносить.

Если hook использует editor stores/context/navigation, переносить нужно не весь hook, а выделить lower-level upload pipeline в `media`, а editor orchestration оставить в `editor`.

### Шаг 3. Перенести pipeline в `media`

Если текущий pipeline уже лежит в:

```text
editor/model/modules/upload-meeting-file-pipeline.ts
```

перенести или скопировать с последующим удалением в:

```text
media/model/modules/upload-meeting-file-pipeline.ts
```

Важно сохранить:

- типы input/output
- error normalization
- progress handling, если есть
- abort/cancel behavior, если есть
- content-type/file metadata

### Шаг 4. Перенести hook в `media`

Создать:

```text
src/features/meetings/media/model/api/use-upload-meeting-file.ts
```

или оставить в `model/hooks`, если в модуле уже так принято. Для API mutation предпочтительнее `model/api`.

### Шаг 5. Обновить `media/index.ts`

Экспортировать канонический hook/types из нового места:

```ts
export {
  useUploadMeetingFile,
  type UploadMeetingFileInput,
  type UploadMeetingFileMutationData,
} from './model/api/use-upload-meeting-file';
```

### Шаг 6. Обновить `editor`

В `editor` заменить локальные импорты upload hook/pipeline на импорт из `media`.

Если root `meetings/index.ts` экспортирует upload hook из `media`, оставить это как public API.

### Шаг 7. Удалить неправильный re-export

Удалить или заменить файл:

```text
src/features/meetings/media/model/hooks/use-upload-meeting-file.ts
```

Если нужно сохранить путь временно, сделать thin re-export из нового `media/model/api`, а не из `editor`.

## Нюансы

- Не смешивать перенос upload hook с изменением create/upload UX.
- Не менять названия типов, если они экспортируются из root `@/features/meetings`.
- Проверить, не зависит ли hook от editor flow stores.
- Если hook делает API-вызовы, они должны оставаться Kubb-first или текущим approved transport способом.
- Если в upload flow есть rollback удаления встречи, он должен остаться в `editor`, потому что это orchestration, не media.

## Критерии Приёмки

- `media` не импортирует `@/features/meetings/editor`.
- `editor` импортирует upload primitive из `media`, если ему нужен upload.
- Есть один канонический public export для `useUploadMeetingFile`.
- TypeScript проходит.

## Риски Регрессии

- Upload meeting file может перестать стартовать.
- Может сломаться finish step после загрузки файла.
- Может потеряться тип `UploadMeetingFileOptions` в public API.

## Ручные Сценарии Проверки

- `/meetings/upload`: выбрать файл, drag-and-drop, заменить файл, подтвердить прикрепление.
- Проверить ошибку неподдерживаемого/слишком большого файла.
- Проверить переход к processing после submit.

---

# Задача 4. Заменить Deep Imports `comments -> mentions` На Public Boundary

## Проблема

`comments` импортирует внутренние файлы `mentions`:

- `@/features/meetings/mentions/model/modules/meeting-mention-input`
- `@/features/meetings/mentions/model/modules/meeting-mention-text`
- `@/features/meetings/mentions/model/types`
- `@/features/meetings/mentions/ui/MeetingMentionSuggestions`

Но `mentions/index.ts` уже экспортирует нужный public API.

## Целевое Состояние

Все импорты из `comments` в `mentions` должны идти через:

```ts
import { ... } from '@/features/meetings/mentions';
```

## Детальный План

### Шаг 1. Проверить public exports `mentions/index.ts`

Уже есть экспорты:

- `filterMeetingMentionCandidates`
- `findMeetingMentionMatch`
- `insertMeetingMentionToken`
- `normalizeMeetingMentionIds`
- `syncMeetingMentionIdsWithText`
- `buildMeetingMentionTextFragments`
- mention types
- `MeetingMentionSuggestions`

Если в `comments` используется что-то ещё, сначала добавить это в `mentions/index.ts` осознанно.

### Шаг 2. Обновить импорты в comments

Файлы-кандидаты:

- `comments/ui/CommentComposer.tsx`
- `comments/ui/CommentItem.tsx`
- `comments/model/types/comments-sidebar-ui.types.ts`
- `comments/model/services/meeting-chat-commands.ts`
- `comments/model/services/comment-item-interactions.ts`
- `comments/model/mappers/chat-tree.ts`

Пример замены:

```ts
import { normalizeMeetingMentionIds } from '@/features/meetings/mentions';
```

вместо:

```ts
import { normalizeMeetingMentionIds } from '@/features/meetings/mentions/model/modules/meeting-mention-input';
```

### Шаг 3. Проверить, что deep imports исчезли

Поиск по `src/features/meetings/comments` не должен находить:

```text
meetings/mentions/model
meetings/mentions/ui
```

## Нюансы

- Это чисто boundary-refactor, поведение не должно меняться.
- Не переносить mention utilities в comments: mentions — правильный владелец этой логики.
- Не экспортировать из mentions весь `model/modules/*` без разбора. Экспортировать только реально публичные функции.

## Критерии Приёмки

- `comments` импортирует `mentions` только через public barrel.
- `mentions/index.ts` остаётся осознанным публичным API, а не свалкой всех внутренних файлов.
- TypeScript проходит.

## Риски Регрессии

- Может ошибочно не экспортироваться type-only символ.
- Может появиться value import вместо type import и увеличить bundle, если неправильно разделить `import type`.

## Ручные Сценарии Проверки

- `/meetings/:id`: открыть комментарии.
- Написать комментарий с mention.
- Проверить suggestions.
- Проверить отображение mention в отправленном комментарии.
- Проверить quote + mention совместно.

---

# Задача 5. Заменить Deep Import `autorecord -> core/model/api`

## Проблема

Файл:

```text
src/features/meetings/autorecord/MeetingAutorecordController.tsx
```

Импортирует query-key helpers из внутреннего пути:

```ts
../core/model/api/meeting-query-keys
```

Но `core/index.ts` уже экспортирует эти helpers.

## Целевое Состояние

Импорт должен идти через public boundary:

```ts
import { ... } from '@/features/meetings/core';
```

или, если используется relative style внутри feature:

```ts
import { ... } from '../core';
```

Предпочтительнее alias `@/features/meetings/core` для единообразия с другими подмодулями.

## Детальный План

### Шаг 1. Проверить используемые symbols

В `MeetingAutorecordController.tsx` определить, какие именно helpers нужны:

- `isMeetingListQueryKey`
- `isProjectMeetingsQueryKey`
- `meetingQueryKeys`
- другие query-key helpers

### Шаг 2. Убедиться, что они экспортируются из `core/index.ts`

Если чего-то не хватает, добавить экспорт в `core/index.ts`.

Не экспортировать приватные детали без необходимости.

### Шаг 3. Заменить импорт

Заменить deep relative path на public import.

### Шаг 4. Проверить поиск

Поиск по `src/features/meetings` не должен находить:

```text
core/model/api/meeting-query-keys
../core/model/api/meeting-query-keys
```

## Нюансы

- Не менять cache invalidation behavior autorecord flow.
- Не переносить query-key helpers из `core`, они там на своём месте.
- Если autorecord использует слишком много query-key details, отдельно подумать, нужна ли в `core` более специализированная функция invalidation. Но в рамках этой задачи только import boundary.

## Критерии Приёмки

- В `autorecord` нет deep imports в `core/model/*`.
- Public API `core` покрывает реально используемые query-key helpers.
- TypeScript проходит.

## Риски Регрессии

- Минимальные: задача меняет только import path.

## Ручные Сценарии Проверки

- Главная `/`: нажать `Начать запись`.
- Проверить запуск/остановку записи.
- Проверить сохранение результата после записи.
- Проверить обновление списка встреч после autorecord flow.

---

# Задача 6. Разделить `list` И Action Dialog Composition

## Проблема

`list` сейчас отвечает не только за отображение списка/карточек встреч, но и за composition action dialogs:

- settings dialog
- participants dialog
- delete/share action handling

Файлы:

- `list/modules/MeetingsCard/MeetingsCard.tsx`
- `list/modules/MeetingsCard/MeetingActionDialogs.tsx`
- `list/model/hooks/use-meeting-card-actions.ts`

Импорты:

- `list -> settings`
- `list -> members`
- `list -> core`

Это допустимо для feature-widget, но если цель — чистые зоны ответственности, список должен быть ближе к presentational/data table layer, а сценарии действий должны жить уровнем выше.

## Целевое Состояние

Есть два возможных целевых варианта.

### Вариант A. Мягкий: оставить `MeetingsCard` feature-widget

Оставить текущую composition в `list`, но явно признать `MeetingsCard` не UI-list, а feature-level widget.

Тогда нужно:

- назвать/структурировать его как `MeetingsListFeature` или `MeetingsCardFeature`
- не пытаться делать `list` полностью presentational
- оставить зависимости на `settings/members/core` допустимыми

Это минимальный вариант.

### Вариант B. Чистый: поднять dialogs composition выше

`list` экспортирует presentational list/card/table:

- строки
- mobile cards
- callbacks: `onOpenSettings`, `onOpenParticipants`, `onDelete`, `onShare`

Composition module/page хранит:

- selected meeting id
- open dialog state
- `MeetingSettingsDialog`
- `MeetingParticipantsDialog`
- delete/share dialogs

Возможные места для composition:

```text
src/features/meetings/list/modules/MeetingsListFeature/
```

или page-level:

```text
src/pages/dashboard/meeting/list/MeetingsPage.tsx
```

Предпочтительнее feature-level `MeetingsListFeature`, чтобы page оставалась тонкой.

## Рекомендуемый Подход

Делать в 2 этапа.

### Этап 6.1. Явно разделить presentational и feature composition внутри `list`

Не трогать страницы сразу.

Сделать:

```text
list/modules/MeetingsCard/          // presentational/table/card internals
list/modules/MeetingsListFeature/   // selected state + dialogs + actions
```

`MeetingsCard` получает callbacks и не импортирует `settings/members`.

`MeetingsListFeature` импортирует `MeetingsCard`, `MeetingSettingsDialog`, `MeetingParticipantsDialog`, `useDeleteMeeting`.

### Этап 6.2. Обновить потребителей

Если сейчас pages импортируют `MeetingsCard`, решить:

- если им нужна полная интерактивность, заменить на `MeetingsListFeature`
- если им нужен только список, оставить `MeetingsCard` с callbacks

## Детальный План

### Шаг 1. Разобрать текущий props contract `MeetingsCard`

Нужно понять:

- кто передаёт meetings
- где хранится sorting/infinite loading
- где открываются dialogs
- где вызывается delete/share
- какие callbacks уже есть

### Шаг 2. Выделить dialog state

Если внутри `MeetingsCard` есть state:

- selectedMeeting
- settings dialog open
- participants dialog open
- delete confirm open

перенести его в `MeetingsListFeature`.

### Шаг 3. Сделать action callbacks explicit

В `MeetingsCard` оставить props вида:

```ts
type MeetingsCardProps = {
  meetings: Meeting[];
  onOpenSettings?: (meeting: Meeting) => void;
  onOpenParticipants?: (meeting: Meeting) => void;
  onDelete?: (meeting: Meeting) => void;
  onShare?: (meeting: Meeting) => void;
};
```

Не обязательно именно так, но направление такое: card сообщает о намерении, а не открывает чужой dialog сама.

### Шаг 4. Перенести imports `settings/members`

Из `MeetingsCard` и его прямых presentational children убрать imports:

```ts
@/features/meetings/settings
@/features/meetings/members
```

Они должны жить в `MeetingsListFeature` или page-level.

### Шаг 5. Оставить mapping в `list`

`mapMeeting`, `normalizeMeetingAccess`, columns/mobile rendering остаются в `list`.

Это ответственность списка.

### Шаг 6. Не ломать responsive rendering

Особенно проверить:

- `MeetingsCardDesktopView`
- `MeetingsCardMobileView`
- `MobileMeetingCard`
- action cells

Передача callbacks должна работать одинаково на desktop/mobile.

## Нюансы

- Это самый рискованный пункт из 6, потому что затрагивает UI composition.
- Не делать его первым. Сначала лучше закрыть import-boundary задачи 1-5.
- Если дифф становится большим, остановиться на варианте A: переименовать/документировать `MeetingsCard` как feature-widget и не тащить dialogs выше.
- Если в проекте уже есть page-level feature wrappers, использовать их как эталон.
- Не менять внешний вид таблицы/карточек.
- Не менять сортировку/пагинацию вместе с переносом dialogs.

## Критерии Приёмки Для Варианта B

- Presentational `MeetingsCard` не импортирует `settings` и `members`.
- Dialog composition находится в отдельном feature-level wrapper или page-level.
- Desktop/mobile action menus вызывают те же сценарии.
- TypeScript проходит.

## Риски Регрессии

- Могут перестать открываться настройки встречи из списка.
- Может перестать открываться participants dialog.
- Может сломаться delete action.
- Может разъехаться mobile action panel.

## Ручные Сценарии Проверки

- `/meetings`: открыть меню действий строки.
- Проверить `Поделиться`.
- Проверить `Настройки`.
- Проверить `Участники`.
- Проверить `Удалить`, если доступно по правам.
- Проверить те же действия на мобильном.
- `/projects/:projectId`: проверить список встреч проекта, если он использует тот же card/list module.

---

# Рекомендуемый Порядок Выполнения

## Волна 1. Безопасные Boundary Imports

1. Задача 5: `autorecord -> core` public import.
2. Задача 4: `comments -> mentions` public imports.

Почему сначала: это почти чистые import-only изменения, низкий риск.

## Волна 2. Убрать Неверные Направления Зависимостей

3. Задача 1: убрать `core -> form`.
4. Задача 3: убрать `media -> editor`.

Почему после import-only: эти задачи меняют ownership, но не должны менять UX.

## Волна 3. Разорвать Циклы И UI Composition

5. Задача 2: разорвать `review <-> todo`.
6. Задача 6: отделить list от action dialog composition.

Почему последними: больше риск типовых и UI-регрессий.

---

# Общая Проверка После Всех Задач

## Static Checks

Минимально:

```text
pnpm exec tsc --noEmit --pretty false
```

Если разрешено отдельно:

```text
pnpm run build
```

Не запускать lint/format/tests, если ограничение остаётся активным.

## Dependency Checks

После всех задач проверить поиском:

```text
src/features/meetings/core -> @/features/meetings/form
src/features/meetings/todo -> @/features/meetings/review
src/features/meetings/media -> @/features/meetings/editor
src/features/meetings/comments -> @/features/meetings/mentions/model
src/features/meetings/comments -> @/features/meetings/mentions/ui
src/features/meetings/autorecord -> core/model
```

Ожидаемый результат: совпадений нет.

## Manual Regression Checklist

Обязательно пройти сценарии:

- `/meetings`: список, действия строки, settings, participants, delete, mobile actions.
- `/meetings/create`: форма, участники, переход дальше, review dialog, save.
- `/meetings/upload`: файл, submit, processing, review dialog.
- `/meetings/:id`: overview/transcript/todo tabs, edit/save, comments with mentions/quotes.
- Главная `/`: start recording, stop recording, save recording.
- `/projects/:projectId`: список встреч проекта и actions, если использует общий meetings list module.

---

# Definition Of Done

- Нет неправильных направлений зависимостей из списка 6 проблем.
- Public barrels используются вместо deep imports там, где есть публичный API.
- `core` остаётся lower-level meeting data/API layer.
- `form` владеет form submit boundary.
- `todo` не знает про `review`.
- `media` не знает про `editor`.
- `list` либо явно признан feature-widget, либо разделён на presentational list + composition wrapper.
- TypeScript проходит.
- Пользовательские сценарии из checklist не изменились.
