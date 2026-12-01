# Backend Route Contract Gaps Report

## Зачем этот файл

Этот файл нужен как backend-facing список проблемных route-ов и DTO, чтобы:

- быстро понять, где OpenAPI недостаточно описывает реальный контракт
- увидеть, чего конкретно не хватает в Swagger
- понять, какой DTO или response shape нужно добавить
- убрать на frontend локальные parser-ы, adapter-ы, casts и compat-слои

## Как читать

- `P0` — критично, ломает `kubb-first` и уже заставляет frontend жить через local parser / cast
- `P1` — заметная слабость контракта, но impact ниже
- `P2` — желательно подтянуть, но не главный блокер

Колонка `Что не хватает от бэкенда` формулирует ожидаемую правку в OpenAPI.

---

## 1. Auth

| Приоритет | Route | Что сейчас не так в OpenAPI | Что не хватает от бэкенда |
| --- | --- | --- | --- |
| P0 | `GET /api/v1/auth/users/` | Ответ не описан как нормальная модель списка пользователей | Явная `UserListResponseDTO` с типизированным массивом пользователей |
| P0 | `POST /api/v1/auth/users/` | Ответ после создания пользователя не описан явной моделью | Явная `UserDTO` или `CurrentUserDTO`, если route возвращает созданного пользователя |
| P0 | `GET /api/v1/auth/users/me/` | Ответ текущего пользователя не описан явной схемой | Явная `CurrentUserDTO` |
| P0 | `PATCH /api/v1/auth/users/me/` | Ответ после обновления слабый, а request DTO не совпадает с тем, что реально шлет frontend | Типизированный ответ (`CurrentUserDTO` или `UserDTO`) и поле `spec` в request DTO, если оно реально поддерживается |
| P0 | `DELETE /api/v1/auth/users/me/` | Успешный ответ не описан | Явная `OkDTO`, если тело ответа не нужно |
| P0 | `GET /api/v1/auth/users/{user_id}/` | Ответ пользователя по id не описан явной схемой | Явная `UserDTO` |
| P0 | `PATCH /api/v1/auth/users/{user_id}/` | Ответ после обновления пользователя описан слишком слабо | Типизированная `UserDTO` после обновления |
| P0 | `DELETE /api/v1/auth/users/{user_id}/` | Успешный ответ не описан | Явная `OkDTO`, если тело ответа не нужно |
| P0 | `POST /api/v1/auth/login/access-token/` | Успешный ответ есть, но его структура в OpenAPI не описана | Явная `AuthTokenDTO` |
| P0 | `POST /api/v1/auth/token/refresh/` | Успешный ответ есть, но его структура в OpenAPI не описана | Явная `AuthTokenDTO` |
| P0 | `POST /api/v1/auth/users/signup/` | Успешный ответ описан как произвольный объект без фиксированных полей | Либо `AuthTokenDTO`, если signup сразу логинит пользователя, либо отдельная типизированная модель ответа signup |
| P1 | `POST /api/v1/auth/password-recovery/` | Успешный ответ не описан содержательно | `OkDTO`, если фронтенд не должен читать тело ответа |
| P1 | `POST /api/v1/auth/reset-password-with-code/{token}/` | Успешный ответ не описан содержательно | `OkDTO`, если фронтенд не должен читать тело ответа |
| P1 | `PATCH /api/v1/auth/users/me/password/` | Успешный ответ не описан содержательно | `OkDTO`, если фронтенд не должен читать тело ответа |
| P1 | `POST /api/v1/auth/users/me/avatar/` | Успешный ответ не описан содержательно | `UserDTO` с новым URL аватара или `OkDTO` |
| P1 | `DELETE /api/v1/auth/users/me/avatar/` | Успешный ответ не описан содержательно | `UserDTO` с пустым аватаром или `OkDTO` |
| P1 | `PATCH /api/v1/auth/users/avatar/{user_id}/` | Успешный ответ не описан содержательно | `UserDTO` с новым URL аватара или `OkDTO` |

### Комментарий для бэкенда

- Для сценариев с токенами фронтенд уже ожидает как минимум:
  - `access_token`
  - `refresh_token`
  - `access_ttl`
  - `refresh_ttl`
  - `role`
  - `user_id`
- `POST /api/v1/auth/verify-password-recovery-code/` сюда не входит: там контракт уже хороший.

---

## 2. Notifications

| Приоритет | Route | Что сейчас не так в OpenAPI | Что не хватает от бэкенда |
| --- | --- | --- | --- |
| P0 | `GET /api/v1/notifications/` | Ответ списка уведомлений вообще не описан явной моделью | `NotificationListResponseDTO` |
| P0 | `GET /api/v1/notifications/archive/` | Ответ архива уведомлений вообще не описан явной моделью | `NotificationListResponseDTO` или отдельная `NotificationArchiveResponseDTO`, если форма ответа другая |
| P0 | `GET /api/v1/notifications/counters/` | Ответ счетчиков уведомлений вообще не описан явной моделью | `NotificationCountersDTO` |
| P0 | `PATCH /api/v1/notifications/{notification_id}/read/` | Успешный ответ после изменения статуса не описан | `NotificationDTO` или `OkDTO` |
| P0 | `PATCH /api/v1/notifications/{notification_id}/ack/` | Успешный ответ после изменения статуса не описан | `NotificationDTO` или `OkDTO` |
| P0 | `POST /api/v1/notifications/clear/` | Успешный ответ после очистки не описан | `OkDTO` или типизированная модель результата массовой очистки |
| P0 | `POST /api/v1/notifications/clear-group/{group}` | Успешный ответ после очистки не описан | `OkDTO` или типизированная модель результата массовой очистки |
| P0 | `POST /api/v1/notifications/clear-all/` | Успешный ответ после очистки не описан | `OkDTO` или типизированная модель результата массовой очистки |
| P0 | `DELETE /api/v1/notifications/{notification_id}/` | Успешный ответ после удаления не описан | `OkDTO` |

### Комментарий для бэкенда

Сейчас фронтенд держит тяжелый адаптер, потому что не знает единую форму ответа и поддерживает много вариантов имен:

- список: `items`, `data`, `results`
- счетчики: `counters`, `counts`, `byType`, `by_type`
- поля сущности: `id` / `notification_id`, `body` / `message` / `text`, `createdAt` / `created_at` / `created`

Нужна одна каноническая форма ответа и явные DTO.

---

## 3. Participants

| Приоритет | Route | Что сейчас не так в OpenAPI | Что не хватает от бэкенда |
| --- | --- | --- | --- |
| P0 | `GET /api/v1/project-user/{project_id}/` | Ответ со списком участников проекта описан как массив произвольных объектов | Стабильный `ProjectParticipantDTO[]` |
| P0 | `GET /api/v1/meeting-user/{meeting_id}/` | Ответ со списком участников встречи описан как массив произвольных объектов | Стабильный `MeetingParticipantDTO[]` |
| P0 | `POST /api/v1/meeting-user/{meeting_id}/add-users/` | Ответ после добавления участников описан как массив произвольных объектов, хотя соседние routes уже типизированы | `MeetingUserDTO[]` или `MeetingParticipantDTO[]` |
| P0 | `POST /api/v1/project-user/{project_id}/add-users/` | Схема запроса не совпадает с тем, что реально шлет frontend: Swagger ждет `ProjectUserNoteDTO[]`, frontend отправляет `string[]` | Зафиксировать одну реальную модель запроса: либо `string[]`, либо типизированный `ProjectUserNoteDTO[]` |
| P0 | `POST /api/v1/company-user/{company_id}/add-users/` | Схема запроса не совпадает с тем, что реально шлет frontend: Swagger ждет `user_ids: uuid[]`, frontend использует email/spec | Зафиксировать реальную модель запроса: по email или по uuid, но не смешанный вариант |
| P0 | `PATCH /api/v1/company-user/{company_id}/{user_id}/` | Модель запроса не отражает поле `spec`, которое шлет frontend | Либо добавить `spec` в модель обновления, либо явно запретить его |

### Комментарий для бэкенда

Для маршрутов участников сейчас на фронтенде приходится поддерживать зоопарк вариантов полей:

- `id`, `user_id`, `userId`, `uuid`, `email`
- nested `user`
- `role`, `role_name`
- `image_url`, `avatar`
- `post`, `position`, `spec`

Нужна одна плоская DTO-модель без дублей и без вложенных вариантов там, где они не обязательны.

---

## 4. Entity DTO Responses With Weak Nested Fields

### 4.1 Company routes

| Приоритет | Route | Что сейчас не так в OpenAPI | Что не хватает от бэкенда |
| --- | --- | --- | --- |
| P1 | `GET /api/v1/company/` | В `CompanyDTO` поле `members` описано как массив произвольных объектов | Вынести `members` в типизированный массив вложенных DTO |
| P1 | `GET /api/v1/company/{company_id}/` | В `CompanyDTO` поле `members` описано как массив произвольных объектов | Вынести `members` в типизированный массив вложенных DTO |
| P1 | `POST /api/v1/company/` | Route возвращает `CompanyDTO` со слабым полем `members` | То же типизированное поле `members` в `CompanyDTO` |
| P1 | `PATCH /api/v1/company/{company_id}/` | Route возвращает `CompanyDTO` со слабым полем `members` | То же типизированное поле `members` в `CompanyDTO` |

### 4.2 Project routes

| Приоритет | Route | Что сейчас не так в OpenAPI | Что не хватает от бэкенда |
| --- | --- | --- | --- |
| P1 | `GET /api/v1/project/` | В `ProjectDTO` поле `members` описано слишком широко, а поле `created_at` вообще отсутствует | Типизированный массив `members` и поле `created_at`, если оно реально приходит |
| P1 | `GET /api/v1/project/{project_id}/` | В `ProjectDTO` поле `members` описано слишком широко, а поле `created_at` вообще отсутствует | Типизированный массив `members` и поле `created_at`, если оно реально приходит |

### 4.3 Meeting routes

| Приоритет | Route | Что сейчас не так в OpenAPI | Что не хватает от бэкенда |
| --- | --- | --- | --- |
| P1 | `GET /api/v1/meeting/{meeting_id}/` | В `MeetingDTO.members` разрешены сразу две несовместимые формы данных | Одна стабильная типизированная форма `members` |
| P1 | `GET /api/v1/project/{project_id}/meeting/` | В `MeetingDTO.members` разрешены сразу две несовместимые формы данных | Одна стабильная типизированная форма `members` |
| P1 | `POST /api/v1/meeting/` | Route возвращает `MeetingDTO` со слабым полем `members` | То же типизированное поле `members` в `MeetingDTO` |
| P1 | `PATCH /api/v1/meeting/{meeting_id}/` | Route возвращает `MeetingDTO` со слабым полем `members` | То же типизированное поле `members` в `MeetingDTO` |

### Комментарий для бэкенда

Здесь проблема не всегда в отдельном маршруте, а в общей DTO-модели чтения. Пока `CompanyDTO`, `ProjectDTO`, `MeetingDTO` содержат слабые вложенные поля, фронтенд не может доверять ответам деталей и списков целиком и вынужден держать отдельные преобразователи участников.

---

## 5. Summary, Chunks, Tasks

### 5.1 Meeting summary

| Приоритет | Route | Что сейчас не так в OpenAPI | Что не хватает от бэкенда |
| --- | --- | --- | --- |
| P0 | `GET /api/v1/meetings/{meeting_id}/summary/` | `MeetingSummaryDTO` описывает только малую часть реального ответа | Расширить `MeetingSummaryDTO` до реального содержимого summary |
| P1 | `POST /api/v1/meetings/{meeting_id}/summary/` | Ответ привязан к слишком слабой summary-модели | Типизированный ответ summary или `OkDTO`, если route только запускает процесс |
| P1 | `PATCH /api/v1/meetings/{meeting_id}/summary/` | Ответ привязан к слишком слабой summary-модели | Типизированный ответ summary |
| P1 | `DELETE /api/v1/meetings/{meeting_id}/summary/` | Успешный ответ не описан явно | `OkDTO` |

### Что должен покрывать summary DTO

Если frontend должен продолжать работать как сейчас, DTO должен типизировать как минимум:

- `summary`
- `contain`
- `to_do`
- `transcribe`
- `progress_stage`
- `progress_stages`
- `summary_status`
- `overall_progress`
- `is_finish`
- при необходимости служебные поля progress/counters

### 5.2 Chunk routes

| Приоритет | Route | Что сейчас не так в OpenAPI | Что не хватает от бэкенда |
| --- | --- | --- | --- |
| P1 | `GET /api/v1/meetings/{meeting_id}/summary/chunk/all/` | В `ChunkDTO.texts` описан массив произвольных объектов вместо строк transcript | Типизированный `TranscriptTextDTO[]` внутри `ChunkDTO` |
| P1 | `GET /api/v1/meetings/{meeting_id}/summary/chunk/last/` | В `ChunkDTO.texts` описан массив произвольных объектов вместо строк transcript | Типизированный `TranscriptTextDTO[]` внутри `ChunkDTO` |
| P1 | `GET /api/v1/meetings/{meeting_id}/summary/chunk/{number}/` | В `ChunkDTO.texts` описан массив произвольных объектов вместо строк transcript | Типизированный `TranscriptTextDTO[]` внутри `ChunkDTO` |
| P1 | `PATCH /api/v1/meetings/{meeting_id}/summary/chunk/` | В `ChunkPatchDTO.texts` описан массив произвольных объектов вместо строк transcript | Типизированный `TranscriptTextPatchDTO[]` или повторное использование той же DTO-модели строки |

### Что должен покрывать transcript row DTO

Как минимум:

- `speaker`
- `start`
- `end`
- `text`

### 5.3 Task routes

| Приоритет | Route | Что сейчас не так в OpenAPI | Что не хватает от бэкенда |
| --- | --- | --- | --- |
| P1 | `GET /api/v1/meeting/{meeting_id}/task/` | Ответ со списком задач описан слишком слабо или не описан вовсе | Типизированная модель ответа со списком задач |
| P1 | `PATCH /api/v1/meeting/{meeting_id}/task/` | Ответ после обновления задач описан слишком слабо или не описан вовсе | Типизированная модель ответа после обновления задач |
| P1 | `GET /api/v1/meeting/{meeting_id}/task/{task_id}/` | Ответ с одной задачей описан слишком слабо или не описан вовсе | Типизированная модель детальной задачи |
| P1 | `POST /api/v1/meeting/{meeting_id}/task/{task_id}/` | Ответ после создания или обновления задачи описан слишком слабо | Типизированная модель созданной или обновленной задачи |
| P1 | `DELETE /api/v1/meeting/{meeting_id}/task/{task_id}/` | Успешный ответ после удаления не описан | `OkDTO` или типизированная модель удаленной сущности |

### Дополнительно по task schemas

Нужно отдельно усилить:

- `TaskCreateDTO.task` — не `object<any>`, а ссылка на типизированную DTO-модель
- `TaskBodyDTO.extra` — либо типизированный объект, либо честно документированное `additionalProperties`

---

## 6. Share / Export

| Приоритет | Route | Что сейчас не так в OpenAPI | Что не хватает от бэкенда |
| --- | --- | --- | --- |
| P0 | `GET /api/v1/meeting/{meeting_id}/share/{file_name}/{file_format}/email/` | В Swagger это `GET` с `requestBody`, route не совпадает с реальным route фронтенда, а ответ описан как произвольный объект | Один корректный route, корректный HTTP-метод, типизированная модель запроса, типизированная модель ответа или `OkDTO` |
| P0 | `GET /api/v1/meeting/{meeting_id}/share/{file_name}/{file_format}/download/` | Ответ описан как произвольный объект, а сценарий скачивания не раскрыт явно | Явно описанный файловый ответ или типизированная модель метаданных экспорта |

### Комментарий для бэкенда

Это уже сломанный контракт, а не просто слабая типизация. Нужно не только усилить DTO, но и синхронизировать:

- путь маршрута
- HTTP-метод
- тело запроса
- форму ответа

---

## 7. Lower-Priority Route Gaps

| Приоритет | Route | Что сейчас не так в OpenAPI | Что не хватает от бэкенда |
| --- | --- | --- | --- |
| P2 | `GET /api/v1/threads/{thread_id}/` | `AiChatMessage.role` и `AiChatMessage.status` описаны слишком широко как `string` | Enum или узкий строковый union для `role` и `status` |
| P2 | `GET /api/v1/threads/by-user/{user_id}` | `AiChatMessage.role` и `AiChatMessage.status` описаны слишком широко как `string` | Enum или узкий строковый union для `role` и `status` |
| P2 | `GET /api/v1/threads/by-user/{user_id}/latest` | Верхний уровень route нормальный, но общая DTO-модель сообщений слишком слабая | Если latest route косвенно использует тот же DTO сообщений, подтянуть общий `AiChatMessage` |
| P2 | `GET /api/v1/cred/{provider}/exists/` | Ответ может быть то boolean, то объект, причем объект тоже описан слабо | Одна каноническая `IntegrationCredExistsResponseDTO` |

---

## 8. Минимальный набор DTO, которых не хватает

Если переводить отчет в короткий backend backlog по моделям, не хватает как минимум:

- `CurrentUserDTO`
- `UserDTO`
- `UserListResponseDTO`
- `AuthTokenDTO`
- `NotificationDTO`
- `NotificationListResponseDTO`
- `NotificationCountersDTO`
- `ProjectParticipantDTO`
- `MeetingParticipantDTO`
- typed nested member DTO для `CompanyDTO.members`
- typed nested member DTO для `ProjectDTO.members`
- typed nested member DTO для `MeetingDTO.members`
- расширенный `MeetingSummaryDTO`
- `TranscriptTextDTO`
- typed task read/list/update DTO
- `OkDTO` для mutation route-ов без полезного body

---

## 9. Практическое правило для backend

Для каждого route из этого файла нужно выбрать одно из двух:

1. Route реально возвращает полезный resource body.
Тогда Swagger должен ссылаться на конкретный DTO через `$ref`.

2. Route не должен возвращать полезный body.
Тогда Swagger должен явно возвращать `OkDTO` или корректный empty response contract.

Промежуточный вариант в виде blank schema, `unknown`, `object<any>` и `additionalProperties: true` на UI-критичных route-ах больше не подходит.
