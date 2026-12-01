# Meetings

`meetings` — крупный модуль, который покрывает полный жизненный цикл встречи: от списка и создания до загрузки записи, обсуждения и финальной правки итогов.

Короткое правило чтения: страницы отвечают за вход в сценарий и навигацию, а повторно используемая логика живёт в подмодулях `meetings`.

## Из чего состоит модуль

Общая карта feature:

```mermaid
flowchart TD
    Meetings["meetings"]
    Meetings --> List["list"]
    Meetings --> Form["form"]
    Meetings --> Editor["editor"]
    Meetings --> Media["media"]
    Meetings --> Comments["comments"]
    Meetings --> Review["review"]
    Meetings --> Members["members"]
    Meetings --> Settings["settings"]
    Meetings --> Core["core"]
    Meetings --> Todo["todo"]
    Meetings --> Mentions["mentions"]
```

### `list`

Зона ответственности: рабочий список встреч и быстрые действия по каждой строке.

Из чего состоит подмодуль:

- визуальная часть карточек и строк списка (`MeetingsCard`, `MeetingsCardDesktopView`, `MeetingsCardMobileView`);
- действия над встречей и диалоги подтверждения (`MeetingActionsCell`, `MeetingActionDialogs`);
- управляющий хук действий (`use-meeting-card-actions`).

Базовый поток:

1. список получает данные встреч;
2. `MeetingsCard` собирает представление для настольной и мобильной версий;
3. пользователь запускает действие из ячейки;
4. управляющий хук выполняет нужную операцию и обновляет состояние списка.

```mermaid
flowchart LR
    List["meetings/list"] --> Modules["modules/MeetingsCard"]
    List --> Hooks["model/hooks"]
    List --> Mappers["model/mappers"]
    Modules --> Card["MeetingsCard"]
    Modules --> Desktop["DesktopView"]
    Modules --> Mobile["MobileView"]
    Modules --> Actions["ActionCells + Dialogs"]
    Modules --> Columns["createColumns"]
    Hooks --> CardActions["use-meeting-card-actions"]
    Mappers --> MapMeeting["map-meeting"]
```

### `form`

Зона ответственности: ввод и проверка данных встречи для создания и редактирования.

Из чего состоит подмодуль:

- каркас и экран формы (`MeetingFormPage`, `MeetingFormPageBody`);
- секции формы (`MeetingBasicInfo`, `MeetingFormActions`);
- управление схемой и подготовкой данных (`create-meeting-form.control`, `submit`, `mappers`);
- вспомогательные хуки полей и диалогов (`use-meeting-project-field`, `use-meeting-create-project-dialog`).

Базовый поток:

1. поднимается контроль формы со значениями по умолчанию;
2. пользователь заполняет секции формы;
3. данные проходят проверку и подготовку к отправке;
4. запуск отправки передаёт готовые данные в общий слой операций встречи.

```mermaid
classDiagram
    direction LR

    class Form {
      ui
      model_form
      model_hooks
      model_types
      model_utils
    }

    class Ui {
      MeetingFormPage
      MeetingFormPageBody
      MeetingBasicInfo
      MeetingFormActions
    }

    class FormModel {
      create_meeting_form_control
    }

    class Hooks {
      use_meeting_project_field
      use_meeting_create_project_dialog
    }

    class Types {
      schema
    }

    class Utils {
      submit
      mappers
      meeting_form_entities_state
    }

    Form --> Ui
    Form --> FormModel
    Form --> Hooks
    Form --> Types
    Form --> Utils
```

### `editor`

Зона ответственности: сценарии создания и загрузки встречи как единый управляемый поток.

Из чего состоит подмодуль:

- верхние сценарные компоненты (`CreateMeetingFeature`, `UploadMeetingFeature`, `MeetingEditorPage`);
- диалоги загрузки и обработки (`UploadMeetingDialog`, `ProcessingDialog`);
- хранилища потока и выборки состояния (`meeting-editor-flow-store`, `use-create-meeting-flow-store`, `use-upload-meeting-flow-store`, `selectors`);
- хуки навигации, предзаполнения и защиты от потери изменений (`use-meeting-editor-navigation`, `use-meeting-editor-prefill`, `use-draft-meeting-guard`).

Базовый поток:

1. пользователь входит в сценарий создания или загрузки;
2. хранилище потока фиксирует текущий этап и служебные флаги;
3. хуки оркестрации ведут пользователя по шагам и контролируют переходы;
4. при завершении сценарий передаёт результат в итоговую проверку или на сохранение.

```mermaid
flowchart LR
    Editor["meetings/editor"] --> Modules["modules"]
    Editor --> Store["model/store"]
    Editor --> Hooks["model/hooks"]
    Editor --> Api["model/api"]
    Editor --> Context["model/context"]
    Editor --> Pipeline["model/modules"]
    Editor --> UI["ui"]
    Modules --> Create["CreateMeetingFeature"]
    Modules --> Upload["UploadMeetingFeature"]
    Modules --> Dialog["UploadMeetingDialog"]
    Modules --> Page["MeetingEditorPage"]
    Store --> Flow["flow stores + selectors"]
    Hooks --> Orchestration["navigation + prefill + guard + reset"]
    Api --> UploadApi["use-upload-meeting-file"]
    Context --> Provider["meeting-editor-context"]
    Pipeline --> UploadPipeline["upload-meeting-file-pipeline"]
    UI --> Processing["ProcessingDialog"]
```

### `media`

Зона ответственности: запись, предварительный просмотр и загрузка медиафайлов встречи.

Из чего состоит подмодуль:

- компоненты записи и предпросмотра (`MeetingRecorder`, `ScreenRecorder`, `RecordingVideoPreview`);
- модальные окна старта и сохранения (`StartRecordingModal`, `SaveRecordingModal`);
- хуки для потоков записи и загрузки (`use-web-rtc-recorder`, `use-web-socket-recorder`, `use-upload-meeting-file`).

Базовый поток:

1. пользователь запускает запись или выбирает готовый файл;
2. модуль формирует поток медиа и показывает предварительный результат;
3. после подтверждения файл уходит в загрузку;
4. статус передаётся обратно в сценарий редактора.

```mermaid
flowchart LR
    Media["meetings/media"] --> Modules["modules"]
    Media --> Hooks["model/hooks"]
    Media --> Domain["model/modules"]
    Media --> UI["ui"]
    Modules --> Recorder["MeetingRecorder"]
    Modules --> Screen["ScreenRecorder"]
    Modules --> StartModal["StartRecordingModal"]
    Modules --> SaveModal["SaveRecordingModal"]
    Hooks --> WebRtc["use-web-rtc-recorder"]
    Hooks --> WebSocket["use-web-socket-recorder"]
    Hooks --> Upload["use-upload-meeting-file"]
    Hooks --> Combined["use-combined-media-stream"]
    Domain --> WsUrl["meeting-recorder-ws-url"]
    Domain --> StartState["start-recording-modal-state"]
    Domain --> WebRtcInternals["webrtc-recorder/*"]
    UI --> Preview["RecordingVideoPreview"]
```

### `comments`

Зона ответственности: обсуждение встречи и работа с ветками комментариев.

Из чего состоит подмодуль:

- боковая панель обсуждения (`CommentsSidebar`) и элементы ветки (`CommentsThread`, `CommentItem`, `CommentComposer`);
- управляющие хуки обсуждения (`use-comments-sidebar-controller`, `use-meeting-chat`, `use-meeting-chat-socket`);
- сервисы форматирования и команд для сообщений.

Базовый поток:

1. открывается панель обсуждения встречи;
2. хук контроллера загружает ветки и связывает их с выбранным контекстом;
3. пользователь пишет, редактирует и отправляет комментарии;
4. сокетный хук синхронизирует новые сообщения в реальном времени.

```mermaid
flowchart LR
    Comments["meetings/comments"]
    Comments --> Modules["modules"]
    Comments --> UI["ui"]
    Comments --> Hooks["model/hooks"]
    Comments --> Api["model/api"]
    Comments --> Services["model/services"]
    Comments --> Domain["model/modules"]

    Modules --> Sidebar["CommentsSidebar"]

    UI --> Thread["CommentsThread"]
    UI --> Item["CommentItem"]
    UI --> Composer["CommentComposer"]
    UI --> Status["CommentsSidebarStatus"]

    Hooks --> Controller["use-comments-sidebar-controller"]
    Hooks --> Chat["use-meeting-chat"]
    Hooks --> Socket["use-meeting-chat-socket"]

    Api --> Adapter["chat-query-adapter"]
    Api --> Ws["chat-websocket.service"]

    Services --> Commands["meeting-chat-commands"]
    Services --> Formatting["meeting-chat-formatting"]
    Services --> Interactions["comment-item-interactions"]

    Domain --> ChatState["meeting-chat-state"]
    Domain --> Permissions["comment-permissions"]
    Domain --> Target["comments-sidebar-target"]
```

### `review`

Зона ответственности: финальная правка расшифровки и итогового резюме встречи.

Из чего состоит подмодуль:

- диалог и вкладки проверки (`EditReviewDialog`, `EditReviewTabs`, `TranscriptTab`, `SummaryTab`);
- форма и контроллер редактирования (`edit-review-form.control`, `use-edit-review-controller`, `use-edit-review-form`);
- хуки для работы с текстом и выборками (`use-transcript-rows`, `use-summary-editor`, `use-review-editing`);
- хранилище состояния редактирования (`edit-review.store`).

Базовый поток:

1. открывается диалог финальной проверки;
2. пользователь переключается между вкладками расшифровки и резюме;
3. контроллер фиксирует изменения и проверяет состояние;
4. сохранённый результат возвращается в основную встречу.

```mermaid
classDiagram
    direction LR

    class Review {
      modules
      hooks
      form
      store
      modules_model
      services
      mappers
      constants
    }

    class Modules {
      EditReviewDialog
      EditReviewTabs
      TranscriptTab
      SummaryTab
      TranscriptRows
    }

    class Hooks {
      use_edit_review_controller
      use_edit_review_form
      use_summary_editor
      use_transcript_rows
      use_review_editing
    }

    class FormModel {
      edit_review_form_control
    }

    class Store {
      edit_review_store
    }

    class Domain {
      edit_review_tabs_state
      edit_review_controller_state
      quote_highlight
      quote_navigation
      quote_selection
    }

    Review --> Modules
    Review --> Hooks
    Review --> FormModel
    Review --> Store
    Review --> Domain
```

### `members`

Зона ответственности: состав участников встречи и операции над ними.

Из чего состоит подмодуль:

- диалог управления участниками (`MeetingParticipantsDialog`) и подтверждение удаления (`MeetingParticipantsDeleteConfirmDialog`);
- хуки загрузки и адаптации списка участников (`use-meeting-participants`, `use-meeting-participants-adapter`);
- вспомогательные правила по ролям и состоянию (`use-meeting-user-role`, `meeting-participants-state`).

Базовый поток:

1. открывается диалог участников;
2. модуль получает текущий состав и права на изменения;
3. пользователь добавляет или удаляет участников;
4. изменения применяются и отражаются в карточке встречи.

```mermaid
flowchart LR
    Members["meetings/members"] --> Modules["modules"]
    Members --> Hooks["model/hooks"]
    Members --> Api["model/api"]
    Members --> Mappers["model/mappers"]
    Members --> Domain["model/modules"]
    Modules --> Dialog["MeetingParticipantsDialog"]
    Modules --> DeleteConfirm["DeleteConfirmDialog"]
    Hooks --> Participants["use-meeting-participants"]
    Hooks --> Adapter["use-meeting-participants-adapter"]
    Hooks --> Role["use-meeting-user-role"]
    Api --> QueryOptions["meeting-participants-query-options"]
    Mappers --> ParticipantMap["meeting-participants-mappers"]
    Domain --> State["meeting-participants-state"]
    Domain --> Badge["get-participants-badge-text"]
```

### `settings`

Зона ответственности: параметры встречи и служебные изменения в отдельном окне настроек.

Из чего состоит подмодуль:

- окно настроек (`MeetingSettingsDialog`);
- хук модели окна (`use-meeting-settings-dialog-model`);
- хук предзаполнения текущими данными (`use-meeting-settings-prefill`).

Базовый поток:

1. открывается окно настроек;
2. модуль подставляет актуальные значения встречи;
3. пользователь вносит изменения и подтверждает;
4. обновлённые параметры применяются к встрече.

```mermaid
classDiagram
    direction LR

    class Settings {
      modules
      hooks
      ui
    }

    class Modules {
      MeetingSettingsDialog
    }

    class Hooks {
      use_meeting_settings_dialog_model
      use_meeting_settings_prefill
    }

    class Ui {
      MeetingSettingsSkeleton
    }

    Settings --> Modules
    Settings --> Hooks
    Settings --> Ui
```

### `core`

Зона ответственности: общий слой операций и правил, который используют остальные подмодули.

Из чего состоит подмодуль:

- ключи и параметры запросов (`meeting-query-keys`, `meeting-detail-query-options`);
- базовые операции встречи (`use-create-meeting`, `use-update-meeting`, `use-delete-meeting`, `use-submit-meeting-mutation`);
- операции итоговой сводки (`use-meeting-summary`, `use-update-meeting-summary`);
- общие преобразования доменных данных.

Базовый поток:

1. подмодуль-инициатор вызывает нужную операцию;
2. `core` выполняет запрос и управляет согласованностью данных;
3. результат возвращается в сценарий, который запросил изменение;
4. остальные части модуля видят обновлённое состояние без дублирования логики.

```mermaid
classDiagram
    direction LR

    class Core {
      model_api
      model_modules
      model_types
    }

    class Api {
      meeting_query_keys
      meeting_detail_query_options
      use_create_meeting
      use_update_meeting
      use_delete_meeting
      use_submit_meeting_mutation
      use_meeting_summary
      use_update_meeting_summary
    }

    class Domain {
      meeting_list
      normalize_meeting_access
    }

    class Types {
      meeting_summary_types
    }

    Core --> Api
    Core --> Domain
    Core --> Types
```

### `todo`

Зона ответственности: список задач встречи, их исполнители и сроки внутри review-сценария.

Из чего состоит подмодуль:

- корневой сценарный таб (`TodoTab`);
- UI для редактирования и чтения задач (`TodoItem`, `TodoReadonlyList`, `TodoDueDatePicker`, `TodoItemAssigneesField`);
- правила сроков, отображения и маппинга исполнителей (`todo-due`, `todo-tab-utils`, `project-assignee`);
- запрос исполнителей проекта (`use-todo-project-assignees`) и схема данных.

Базовый поток:

1. подмодуль получает список todo-элементов и контекст проекта;
2. хук загружает кандидатов в исполнители;
3. UI редактирует текст, срок и назначение;
4. итоговый список возвращается в сценарий review.

```mermaid
flowchart LR
    Todo["meetings/todo"] --> Modules["modules"]
    Todo --> UI["ui"]
    Todo --> Api["model/api"]
    Todo --> Domain["model/modules"]
    Todo --> Types["model/types"]
    Todo --> Schema["model/schema"]
    Modules --> Tab["TodoTab"]
    UI --> Item["TodoItem"]
    UI --> Due["TodoDueDatePicker"]
    UI --> Assignees["TodoItemAssigneesField"]
    UI --> Readonly["TodoReadonlyList"]
    Api --> AssigneeQuery["use-todo-project-assignees"]
    Domain --> DueLogic["todo-due"]
    Domain --> TabUtils["todo-tab-utils"]
    Types --> ProjectAssignee["project-assignee"]
```

### `mentions`

Зона ответственности: разбор, вставка и отображение упоминаний участников встречи.

Из чего состоит подмодуль:

- вычисление контекста кандидатов (`meeting-mention-members`);
- операции над текстом и токенами упоминаний (`meeting-mention-input`, `meeting-mention-text`);
- типы домена упоминаний;
- UI списка подсказок (`MeetingMentionSuggestions`).

Базовый поток:

1. вызывающий модуль формирует контекст участников;
2. helpers находят или вставляют mention-токен;
3. текст и id упоминаний синхронизируются;
4. UI показывает подсказки и форматирует результат.

```mermaid
classDiagram
    direction LR

    class Mentions {
      mappers
      modules
      types
      ui
    }

    class Mappers {
      meeting_mention_members
    }

    class Domain {
      meeting_mention_input
      meeting_mention_text
    }

    class Types {
      meeting_mention_types
    }

    class Ui {
      MeetingMentionSuggestions
    }

    Mentions --> Mappers
    Mentions --> Domain
    Mentions --> Types
    Mentions --> Ui
```

## Когда идти в какой подмодуль

- список и действия по карточке встречи — `list`;
- поля, проверка и отправка данных — `form`;
- сценарий создания или загрузки встречи — `editor`;
- запись, файл и канал загрузки — `media`;
- обсуждение и ветки сообщений — `comments`;
- финальная правка результата — `review`;
- состав участников и роли — `members`;
- параметры встречи — `settings`;
- задачи и сроки внутри review — `todo`;
- упоминания участников в тексте и комментариях — `mentions`;
- общие операции и слой запросов — `core`.

## Что обычно связано с Meetings

`projects`
: задаёт контекст проекта, из которого открывается встреча.

`participants`
: дополняет работу с участниками там, где нужен общий механизм выбора и управления.

`share`
: отвечает за отправку и получение материалов встречи.

`ai-chat`
: отвечает за вопросы к содержимому встречи.

`company` и `auth`
: задают права и ограничения по текущему пользователю.

## Как быстро разобраться в задаче

1. Определи сценарий: список, создание, загрузка, просмотр, обсуждение или настройка.
2. Выбери подмодуль, который владеет этим сценарием.
3. Проверь, нужен ли соседний подмодуль, если задача на стыке потоков.
4. Если затронута общая логика данных, сверяйся с `core`.

Если задача упирается в границы между формой, серверным кэшем и клиентским состоянием сценария, открой страницу [`Кто владеет состоянием: RHF, Query, Zod и Zustand`](/architecture/state-ownership-rhf-query-zod-zustand).
