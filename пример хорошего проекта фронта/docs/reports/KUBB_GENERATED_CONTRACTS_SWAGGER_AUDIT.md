# Аудит generated Kubb contracts с привязкой к Swagger routes

Дата: 2026-03-24

## Зачем этот файл

Этот отчет нужен, чтобы:

- быстро находить нужный endpoint в Swagger по реальному `route`, а не по имени generated-файла
- отделить уже хорошие generated-контракты от слабых
- зафиксировать места, где OpenAPI уже расходится с тем, как frontend реально работает
- сформировать понятный список правок для backend перед следующей генерацией Kubb

## Scope

Проверены:

- `src/shared/api/kubb/types/**`
- `src/shared/api/kubb/zod/**`
- `src/shared/api/schema/main.yaml`
- frontend-использование generated-контрактов там, где видны ручные parsers, casts и обходы schema

Осознанно не детализируются как приоритетные:

- `root`
- `metrics`
- `health`
- `logs`
- `files`

Они тоже местами weak, но не являются главными блокерами для текущего прикладного frontend-кода.

## Как читать вердикты

### `Хороший`

Контракт уже можно использовать почти напрямую:

- нет `unknown`
- нет `Record<string, unknown>` на основном response
- request/response завязаны на конкретный DTO
- вложенные поля в основном типизированы

### `Хороший, но с оговоркой`

Верхний уровень уже нормальный, но внутри DTO есть слабое поле или слишком широкий тип.

### `Плохой`

Контракт сгенерирован с существенной потерей смысла:

- `unknown`
- `additionalProperties: true`
- `object<any>`
- несовместимые union-ы на read-model
- blank response schema без `$ref`

### `Расхождение`

Это уже не просто слабый контракт, а реальная divergence между OpenAPI и frontend:

- frontend ожидает другую форму данных
- frontend отправляет payload, которого нет в schema
- route/method в schema не совпадает с реальным вызовом

## Короткий итог

Главные выводы:

1. Уже хорошие контракты в проекте есть. Особенно это заметно в `company-user`, `notification-settings`, части `meeting-user` / `project-user`, `password recovery verify code` и базовых enum/DTO.
2. Самые слабые зоны сейчас:
   - `auth users` и `auth token` responses
   - `notifications`
   - participant list endpoints для `project-user` и `meeting-user`
   - `members` внутри `CompanyDTO`, `ProjectDTO`, `MeetingDTO`
   - `summary`, `tasks`, `share/export`
3. Самые опасные места не только weak, но уже расходятся с frontend:
   - `auth/users/me`
   - `auth/login/access-token`
   - `auth/token/refresh`
   - `company-user add/update`
   - `project-user add-users`
   - `share email`
   - `project created_at`
   - `meeting summary`

---

## 1. Хорошие контракты

### 1.1 OK Company users list

- Route: `GET /api/v1/company-user/{company_id}/`
- Swagger path: `src/shared/api/schema/main.yaml`
- Generated contract:
  - [`GetApiV1CompanyUserCompanyId.ts`](./src/shared/api/kubb/types/GetApiV1CompanyUserCompanyId.ts)
  - [`getApiV1CompanyUserCompanyIdSchema.ts`](./src/shared/api/kubb/zod/getApiV1CompanyUserCompanyIdSchema.ts)
  - [`CompanyUserDTO.ts`](./src/shared/api/kubb/types/CompanyUserDTO.ts)
- Вердикт: `Хороший`
- Почему:
  - response = `CompanyUserDTO[]`
  - query params типизированы
  - zod-схема тоже конкретная: `z.array(companyUserDTOSchema)`
  - нет локального DTO-clone на уровне transport
- Нюанс:
  - текущий frontend все еще держит лишний runtime-guard в [`use-list-company-users.ts`](./src/features/company/model/api/use-list-company-users.ts), но это проблема frontend, а не контракта

### 1.2 OK Company user patch/delete

- Routes:
  - `PATCH /api/v1/company-user/{company_id}/{user_id}/`
  - `DELETE /api/v1/company-user/{company_id}/{user_id}/`
- Generated contract:
  - [`PatchApiV1CompanyUserCompanyIdUserId.ts`](./src/shared/api/kubb/types/PatchApiV1CompanyUserCompanyIdUserId.ts)
  - [`DeleteApiV1CompanyUserCompanyIdUserId.ts`](./src/shared/api/kubb/types/DeleteApiV1CompanyUserCompanyIdUserId.ts)
  - [`CompanyUserDTO.ts`](./src/shared/api/kubb/types/CompanyUserDTO.ts)
- Вердикт: `Хороший`
- Почему:
  - patch/delete возвращают конкретный `CompanyUserDTO`
  - path params типизированы
  - response shape не размазан в `unknown`
- Нюанс:
  - сам patch request DTO неполон относительно frontend-использования, это уже вынесено ниже в `Расхождения`

### 1.3 OK Notification settings

- Routes:
  - `GET /api/v1/notification-settings/`
  - `PUT /api/v1/notification-settings/`
- Generated contract:
  - [`GetApiV1NotificationSettings.ts`](./src/shared/api/kubb/types/GetApiV1NotificationSettings.ts)
  - [`PutApiV1NotificationSettings.ts`](./src/shared/api/kubb/types/PutApiV1NotificationSettings.ts)
  - [`NotificationSettingDTO.ts`](./src/shared/api/kubb/types/NotificationSettingDTO.ts)
- Вердикт: `Хороший`
- Почему:
  - request и response типизированы как `NotificationSettingDTO[]`
  - enum-поля тоже строго описаны:
    - [`NotificationSettingChannel.ts`](./src/shared/api/kubb/types/NotificationSettingChannel.ts)
    - [`NotificationSettingMode.ts`](./src/shared/api/kubb/types/NotificationSettingMode.ts)
    - [`NotificationSettingGroupKey.ts`](./src/shared/api/kubb/types/NotificationSettingGroupKey.ts)

### 1.4 OK Verify password recovery code

- Route: `POST /api/v1/auth/verify-password-recovery-code/`
- Generated contract:
  - [`PostApiV1AuthVerifyPasswordRecoveryCode.ts`](./src/shared/api/kubb/types/PostApiV1AuthVerifyPasswordRecoveryCode.ts)
  - [`PasswordRecoveryVerifyCodeRequestDTO.ts`](./src/shared/api/kubb/types/PasswordRecoveryVerifyCodeRequestDTO.ts)
  - [`PasswordRecoveryVerifyCodeResponseDTO.ts`](./src/shared/api/kubb/types/PasswordRecoveryVerifyCodeResponseDTO.ts)
- Вердикт: `Хороший`
- Почему:
  - request DTO и response DTO оба конкретные
  - response = `{ token: string }`
  - здесь codegen уже отражает реальный контракт без ручного parser

### 1.5 OK Meeting user patch/delete

- Routes:
  - `PATCH /api/v1/meeting-user/{meeting_id}/{user_id}/`
  - `DELETE /api/v1/meeting-user/{meeting_id}/{user_id}/`
- Generated contract:
  - [`PatchApiV1MeetingUserMeetingIdUserId.ts`](./src/shared/api/kubb/types/PatchApiV1MeetingUserMeetingIdUserId.ts)
  - [`DeleteApiV1MeetingUserMeetingIdUserId.ts`](./src/shared/api/kubb/types/DeleteApiV1MeetingUserMeetingIdUserId.ts)
  - [`MeetingUserDTO.ts`](./src/shared/api/kubb/types/MeetingUserDTO.ts)
- Вердикт: `Хороший`
- Почему:
  - patch/delete работают через конкретный `MeetingUserDTO`
  - `role` типизирован как `AllRoles`
  - `permissions` тоже имеют свой enum-слой

### 1.6 Project user role patch/delete

- Routes:
  - `PATCH /api/v1/project-user/{project_id}/{user_id}/role/`
  - `DELETE /api/v1/project-user/{project_id}/{user_id}/`
- Generated contract:
  - [`PatchApiV1ProjectUserProjectIdUserIdRole.ts`](./src/shared/api/kubb/types/PatchApiV1ProjectUserProjectIdUserIdRole.ts)
  - [`DeleteApiV1ProjectUserProjectIdUserId.ts`](./src/shared/api/kubb/types/DeleteApiV1ProjectUserProjectIdUserId.ts)
  - [`ProjectUserDTO.ts`](./src/shared/api/kubb/types/ProjectUserDTO.ts)
- Вердикт: `Хороший`
- Почему:
  - response конкретный
  - path params конкретные
  - request patch типизирован через `ProjectUserRolePatchDTO`
- Нюанс:
  - `ProjectUserDTO` местами слишком optional, но это уже не деградация до `unknown`

### 1.7 Базовые enum / scalar contracts

- Основные хорошие типы:
  - [`AllRoles.ts`](./src/shared/api/kubb/types/AllRoles.ts)
  - [`CompanyStatus.ts`](./src/shared/api/kubb/types/CompanyStatus.ts)
  - [`ProjectStatus.ts`](./src/shared/api/kubb/types/ProjectStatus.ts)
  - [`MeetingStatus.ts`](./src/shared/api/kubb/types/MeetingStatus.ts)
  - [`NotificationClearGroup.ts`](./src/shared/api/kubb/types/NotificationClearGroup.ts)
- Вердикт: `Хороший`
- Почему:
  - это уже реальный полезный strict layer, на который frontend можно спокойно опираться

### 1.8 Request DTO для create/update core entities

- Routes:
  - `POST /api/v1/company/`
  - `PATCH /api/v1/company/{company_id}/`
  - `POST /api/v1/project/`
  - `PATCH /api/v1/project/{project_id}/`
  - `POST /api/v1/meeting/`
  - `PATCH /api/v1/meeting/{meeting_id}/`
- Generated DTO:
  - [`CompanyCreateDTO.ts`](./src/shared/api/kubb/types/CompanyCreateDTO.ts)
  - [`CompanyUpdateDTO.ts`](./src/shared/api/kubb/types/CompanyUpdateDTO.ts)
  - [`ProjectCreateDTO.ts`](./src/shared/api/kubb/types/ProjectCreateDTO.ts)
  - [`ProjectUpdateDTO.ts`](./src/shared/api/kubb/types/ProjectUpdateDTO.ts)
  - [`MeetingCreateDTO.ts`](./src/shared/api/kubb/types/MeetingCreateDTO.ts)
  - [`MeetingUpdateDTO.ts`](./src/shared/api/kubb/types/MeetingUpdateDTO.ts)
- Вердикт: `Хороший`
- Почему:
  - request-модели уже не сводятся к `unknown`
  - основные поля хорошо описаны
  - именно request side в этих route уже пригоден для kubb-first подхода

---

## 2. Хорошие, но с оговоркой

### 2.1 AI chat routes

- Routes:
  - `GET /api/v1/threads/{thread_id}/`
  - `GET /api/v1/threads/by-user/{user_id}`
  - `GET /api/v1/threads/by-user/{user_id}/latest`
- Generated contract:
  - [`GetApiV1ThreadsThreadId.ts`](./src/shared/api/kubb/types/GetApiV1ThreadsThreadId.ts)
  - [`GetApiV1ThreadsByUserUserId.ts`](./src/shared/api/kubb/types/GetApiV1ThreadsByUserUserId.ts)
  - [`GetApiV1ThreadsByUserUserIdLatest.ts`](./src/shared/api/kubb/types/GetApiV1ThreadsByUserUserIdLatest.ts)
  - [`AiChatThreadResponse.ts`](./src/shared/api/kubb/types/AiChatThreadResponse.ts)
  - [`AiChatThreadsResponse.ts`](./src/shared/api/kubb/types/AiChatThreadsResponse.ts)
  - [`AiChatLatestThreadResponse.ts`](./src/shared/api/kubb/types/AiChatLatestThreadResponse.ts)
- Вердикт: `Хороший, но с оговоркой`
- Почему:
  - top-level структура уже строгая
  - нет `unknown`
  - frontend уже может идти через generated query hooks
- Оговорка:
  - [`AiChatMessage.ts`](./src/shared/api/kubb/types/AiChatMessage.ts) держит `role` и `status` как просто `string`
  - поэтому frontend все еще делает локальное narrowing в [`use-get-thread-messages.ts`](./src/features/ai-chat/model/api/use-get-thread-messages.ts)

### 2.2 Company detail/list

- Routes:
  - `GET /api/v1/company/`
  - `GET /api/v1/company/{company_id}/`
- Generated contract:
  - [`GetApiV1Company.ts`](./src/shared/api/kubb/types/GetApiV1Company.ts)
  - [`GetApiV1CompanyCompanyId.ts`](./src/shared/api/kubb/types/GetApiV1CompanyCompanyId.ts)
  - [`CompanyDTO.ts`](./src/shared/api/kubb/types/CompanyDTO.ts)
- Вердикт: `Хороший, но с оговоркой`
- Почему:
  - top-level DTO конкретный
  - базовые scalar fields нормальные
- Оговорка:
  - `members` = `object[] | null`
  - именно из-за этого frontend держит тяжелый mapper в [`company-member.mappers.ts`](./src/features/company/model/mappers/company-member.mappers.ts)

### 2.3 Project detail/list

- Routes:
  - `GET /api/v1/project/`
  - `GET /api/v1/project/{project_id}/`
- Generated contract:
  - [`GetApiV1Project.ts`](./src/shared/api/kubb/types/GetApiV1Project.ts)
  - [`GetApiV1ProjectProjectId.ts`](./src/shared/api/kubb/types/GetApiV1ProjectProjectId.ts)
  - [`ProjectDTO.ts`](./src/shared/api/kubb/types/ProjectDTO.ts)
- Вердикт: `Хороший, но с оговоркой`
- Почему:
  - верхний response type конкретный
  - status и основные scalar-поля описаны
- Оговорки:
  - `members` weak
  - в реальном frontend используется `created_at`, которого нет в schema и который добавлен вручную через [`schema-compat.ts`](./src/shared/api/schema-compat.ts)

### 2.4 Meeting detail/list

- Routes:
  - `GET /api/v1/meeting/{meeting_id}/`
  - `GET /api/v1/project/{project_id}/meeting/`
- Generated contract:
  - [`GetApiV1MeetingMeetingId.ts`](./src/shared/api/kubb/types/GetApiV1MeetingMeetingId.ts)
  - [`GetApiV1ProjectProjectIdMeeting.ts`](./src/shared/api/kubb/types/GetApiV1ProjectProjectIdMeeting.ts)
  - [`MeetingDTO.ts`](./src/shared/api/kubb/types/MeetingDTO.ts)
- Вердикт: `Хороший, но с оговоркой`
- Почему:
  - верхний уровень типизирован
  - есть полезные поля вроде `record_url`, `record_duration_sec`, `tags`
- Оговорки:
  - `members` = `object[] | string[] | null`
  - `role` слишком широкий `string | null`
  - из-за этого frontend делает ручные participant mappers

### 2.5 Project add-users response

- Route: `POST /api/v1/project-user/{project_id}/add-users/`
- Generated contract:
  - [`PostApiV1ProjectUserProjectIdAddUsers.ts`](./src/shared/api/kubb/types/PostApiV1ProjectUserProjectIdAddUsers.ts)
- Вердикт: `Хороший, но с оговоркой`
- Почему:
  - response уже хороший: `ProjectUserDTO[]`
- Оговорка:
  - request side расходится с текущим frontend, см. раздел `Расхождения`

### 2.6 Summary chunk routes

- Routes:
  - `GET /api/v1/meetings/{meeting_id}/summary/chunk/all/`
  - `GET /api/v1/meetings/{meeting_id}/summary/chunk/last/`
  - `GET /api/v1/meetings/{meeting_id}/summary/chunk/{number}/`
  - `PATCH /api/v1/meetings/{meeting_id}/summary/chunk/`
- Generated contract:
  - [`GetApiV1MeetingsMeetingIdSummaryChunkAll.ts`](./src/shared/api/kubb/types/GetApiV1MeetingsMeetingIdSummaryChunkAll.ts)
  - [`PatchApiV1MeetingsMeetingIdSummaryChunk.ts`](./src/shared/api/kubb/types/PatchApiV1MeetingsMeetingIdSummaryChunk.ts)
  - [`ChunkDTO.ts`](./src/shared/api/kubb/types/ChunkDTO.ts)
  - [`ChunkPatchDTO.ts`](./src/shared/api/kubb/types/ChunkPatchDTO.ts)
- Вердикт: `Хороший, но с оговоркой`
- Почему:
  - верхний уровень response уже не `unknown`
- Оговорка:
  - `texts` внутри chunk все равно `object[]`
  - то есть transport shape задан только наполовину

---

## 3. Плохие контракты

## 3.1 Auth users и auth tokens

### 3.1.1 Blank user read models

- Routes:
  - `GET /api/v1/auth/users/`
  - `POST /api/v1/auth/users/`
  - `GET /api/v1/auth/users/me/`
  - `PATCH /api/v1/auth/users/me/`
  - `DELETE /api/v1/auth/users/me/`
  - `GET /api/v1/auth/users/{user_id}/`
  - `PATCH /api/v1/auth/users/{user_id}/`
  - `DELETE /api/v1/auth/users/{user_id}/`
- Generated contract:
  - [`GetApiV1AuthUsers.ts`](./src/shared/api/kubb/types/GetApiV1AuthUsers.ts)
  - [`GetApiV1AuthUsersMe.ts`](./src/shared/api/kubb/types/GetApiV1AuthUsersMe.ts)
  - [`GetApiV1AuthUsersUserId.ts`](./src/shared/api/kubb/types/GetApiV1AuthUsersUserId.ts)
  - [`PatchApiV1AuthUsersMe.ts`](./src/shared/api/kubb/types/PatchApiV1AuthUsersMe.ts)
  - [`PatchApiV1AuthUsersUserId.ts`](./src/shared/api/kubb/types/PatchApiV1AuthUsersUserId.ts)
  - [`DeleteApiV1AuthUsersMe.ts`](./src/shared/api/kubb/types/DeleteApiV1AuthUsersMe.ts)
  - [`DeleteApiV1AuthUsersUserId.ts`](./src/shared/api/kubb/types/DeleteApiV1AuthUsersUserId.ts)
- Вердикт: `Плохой`
- Почему:
  - response models либо `unknown`, либо фактически blank schema
  - frontend вынужден держать ручные parsers:
    - [`list-users-response.ts`](./src/features/auth/model/api/users/list-users-response.ts)
    - [`current-user-response.ts`](./src/features/auth/model/api/users/current-user-response.ts)
- Что просить у backend:
  - явные `UserDTO`, `CurrentUserDTO`, `UserListResponseDTO`
  - чтобы Swagger не отдавал просто `title` без schema

### 3.1.2 Blank auth token responses

- Routes:
  - `POST /api/v1/auth/login/access-token/`
  - `POST /api/v1/auth/token/refresh/`
  - `POST /api/v1/auth/users/signup/`
- Generated contract:
  - [`PostApiV1AuthLoginAccessToken.ts`](./src/shared/api/kubb/types/PostApiV1AuthLoginAccessToken.ts)
  - [`PostApiV1AuthTokenRefresh.ts`](./src/shared/api/kubb/types/PostApiV1AuthTokenRefresh.ts)
  - [`PostApiV1AuthUsersSignup.ts`](./src/shared/api/kubb/types/PostApiV1AuthUsersSignup.ts)
- Вердикт: `Плохой`
- Почему:
  - login/refresh = `unknown`
  - signup = `object<any>`
  - frontend уже кастует в локальный `AuthTokenResponse`
- Evidence:
  - [`use-login.ts`](./src/features/auth/model/api/login/use-login.ts)
  - [`use-register.ts`](./src/features/auth/model/api/register/use-register.ts)
  - [`refresh-token-response.ts`](./src/features/auth/model/api/refresh-token/refresh-token-response.ts)
- Что просить у backend:
  - единый `AuthTokenDTO`
  - однотипный response для login/signup/refresh, если они действительно возвращают токеновый payload

### 3.1.3 Secondary weak auth mutation responses

- Routes:
  - `POST /api/v1/auth/password-recovery/`
  - `POST /api/v1/auth/reset-password-with-code/{token}/`
  - `PATCH /api/v1/auth/users/me/password/`
  - `POST /api/v1/auth/users/me/avatar/`
  - `DELETE /api/v1/auth/users/me/avatar/`
  - `PATCH /api/v1/auth/users/avatar/{user_id}/`
- Generated contract:
  - соответствующие `Post/Patch/Delete...` auth файлы в `src/shared/api/kubb/types`
- Вердикт: `Плохой`, но `ниже приоритет`
- Почему:
  - response снова blank / unknown
  - frontend чаще всего не зависит от body, поэтому боль меньше, но схема все равно слабая
- Что просить у backend:
  - если body реально не нужен, вернуть явный `OkDTO`
  - если нужен ресурс пользователя, вернуть конкретный DTO

## 3.2 Notifications

- Routes:
  - `GET /api/v1/notifications/`
  - `GET /api/v1/notifications/archive/`
  - `GET /api/v1/notifications/counters/`
  - `PATCH /api/v1/notifications/{notification_id}/read/`
  - `PATCH /api/v1/notifications/{notification_id}/ack/`
  - `POST /api/v1/notifications/clear/`
  - `POST /api/v1/notifications/clear-group/{group}`
  - `POST /api/v1/notifications/clear-all/`
  - `DELETE /api/v1/notifications/{notification_id}/`
- Generated contract:
  - [`GetApiV1Notifications.ts`](./src/shared/api/kubb/types/GetApiV1Notifications.ts)
  - [`GetApiV1NotificationsArchive.ts`](./src/shared/api/kubb/types/GetApiV1NotificationsArchive.ts)
  - [`GetApiV1NotificationsCounters.ts`](./src/shared/api/kubb/types/GetApiV1NotificationsCounters.ts)
  - mutation type files для `read/ack/clear/delete`
- Вердикт: `Плохой`
- Почему:
  - list/counters/archive blank
  - mutations тоже blank
  - frontend вынужден иметь тяжелый адаптер:
    - [`notification-dialog-adapter.ts`](./src/features/notifications/model/notification-dialog-adapter.ts)
- Что просить у backend:
  - `NotificationDTO`
  - `NotificationListResponseDTO`
  - `NotificationCountersDTO`
  - для mutation routes либо `OkDTO`, либо typed updated entity

## 3.3 Participant list routes

### 3.3.1 Project participants list

- Route: `GET /api/v1/project-user/{project_id}/`
- Generated contract:
  - [`GetApiV1ProjectUserProjectId.ts`](./src/shared/api/kubb/types/GetApiV1ProjectUserProjectId.ts)
- Вердикт: `Плохой`
- Почему:
  - response = `Record<string, unknown>[]`
  - frontend держит permissive local DTO:
    - [`src/features/projects/model/types/index.ts`](./src/features/projects/model/types/index.ts)
  - и локальную нормализацию:
    - [`use-project-users.ts`](./src/features/projects/model/api/use-project-users.ts)
- Что просить у backend:
  - один явный `ProjectParticipantDTO[]`
  - фиксированные поля вместо зоопарка aliases

### 3.3.2 Meeting participants list

- Route: `GET /api/v1/meeting-user/{meeting_id}/`
- Generated contract:
  - [`GetApiV1MeetingUserMeetingId.ts`](./src/shared/api/kubb/types/GetApiV1MeetingUserMeetingId.ts)
- Вердикт: `Плохой`
- Почему:
  - response = `Record<string, unknown>[]`
  - frontend вынужден держать сложные participant parsers:
    - [`meeting-participants-mappers.ts`](./src/features/meetings/modules/MeetingDialogs/meeting-participants-mappers.ts)
    - [`useMeetingUserRole.ts`](./src/features/meetings/model/hooks/useMeetingUserRole.ts)
- Что просить у backend:
  - один стабильный `MeetingParticipantDTO[]`
  - убрать дублирующиеся alias-поля и nested `user`-варианты, если они не нужны

### 3.3.3 Meeting add-users response

- Route: `POST /api/v1/meeting-user/{meeting_id}/add-users/`
- Generated contract:
  - [`PostApiV1MeetingUserMeetingIdAddUsers.ts`](./src/shared/api/kubb/types/PostApiV1MeetingUserMeetingIdAddUsers.ts)
- Вердикт: `Плохой`
- Почему:
  - response снова `Record<string, unknown>[]`
  - при этом patch/delete для той же сущности уже typed через `MeetingUserDTO`
- Что просить у backend:
  - вернуть либо `MeetingUserDTO[]`, либо `MeetingParticipantDTO[]`, но не `object<any>[]`

## 3.4 Weak nested member fields in entity DTO

### 3.4.1 CompanyDTO.members

- Routes:
  - `GET /api/v1/company/`
  - `GET /api/v1/company/{company_id}/`
  - `POST /api/v1/company/`
  - `PATCH /api/v1/company/{company_id}/`
- Generated contract:
  - [`CompanyDTO.ts`](./src/shared/api/kubb/types/CompanyDTO.ts)
- Вердикт: `Плохой` именно на поле `members`
- Почему:
  - `members?: object[] | null`
  - это ломает trust к detail DTO и вынуждает frontend лечить members отдельно

### 3.4.2 ProjectDTO.members

- Routes:
  - `GET /api/v1/project/`
  - `GET /api/v1/project/{project_id}/`
- Generated contract:
  - [`ProjectDTO.ts`](./src/shared/api/kubb/types/ProjectDTO.ts)
- Вердикт: `Плохой` именно на поле `members`
- Почему:
  - `members?: object[] | null`
  - еще и отсутствует `created_at`, которым frontend реально пользуется

### 3.4.3 MeetingDTO.members

- Routes:
  - `GET /api/v1/meeting/{meeting_id}/`
  - `GET /api/v1/project/{project_id}/meeting/`
  - `POST /api/v1/meeting/`
  - `PATCH /api/v1/meeting/{meeting_id}/`
- Generated contract:
  - [`MeetingDTO.ts`](./src/shared/api/kubb/types/MeetingDTO.ts)
- Вердикт: `Плохой` именно на поле `members`
- Почему:
  - `members?: object[] | string[] | null`
  - read-model допускает сразу два несовместимых shape-а

## 3.5 Summary, chunks, tasks

### 3.5.1 Meeting summary

- Route: `GET /api/v1/meetings/{meeting_id}/summary/`
- Related routes:
  - `POST /api/v1/meetings/{meeting_id}/summary/`
  - `PATCH /api/v1/meetings/{meeting_id}/summary/`
  - `DELETE /api/v1/meetings/{meeting_id}/summary/`
- Generated contract:
  - [`GetApiV1MeetingsMeetingIdSummary.ts`](./src/shared/api/kubb/types/GetApiV1MeetingsMeetingIdSummary.ts)
  - [`PostApiV1MeetingsMeetingIdSummary.ts`](./src/shared/api/kubb/types/PostApiV1MeetingsMeetingIdSummary.ts)
  - [`PatchApiV1MeetingsMeetingIdSummary.ts`](./src/shared/api/kubb/types/PatchApiV1MeetingsMeetingIdSummary.ts)
  - [`MeetingSummaryDTO.ts`](./src/shared/api/kubb/types/MeetingSummaryDTO.ts)
- Вердикт: `Плохой`
- Почему:
  - `MeetingSummaryDTO` описывает только `summary`
  - frontend реально работает с richer payload:
    - `contain`
    - `to_do`
    - `transcribe`
    - `progress_stage`
    - `progress_stages`
    - `summary_status`
    - `overall_progress`
    - `is_finish`
- Evidence:
  - [`use-meeting-summary.ts`](./src/features/meetings/model/api/use-meeting-summary.ts)
  - [`meeting-summary.ts`](./src/features/meetings/model/types/meeting-summary.ts)

### 3.5.2 Chunk DTO

- Routes:
  - `GET /api/v1/meetings/{meeting_id}/summary/chunk/all/`
  - `GET /api/v1/meetings/{meeting_id}/summary/chunk/last/`
  - `GET /api/v1/meetings/{meeting_id}/summary/chunk/{number}/`
  - `PATCH /api/v1/meetings/{meeting_id}/summary/chunk/`
- Generated contract:
  - [`ChunkDTO.ts`](./src/shared/api/kubb/types/ChunkDTO.ts)
  - [`ChunkPatchDTO.ts`](./src/shared/api/kubb/types/ChunkPatchDTO.ts)
- Вердикт: `Плохой`
- Почему:
  - `texts` = `object[]`
  - теряется структура transcript text row

### 3.5.3 Tasks

- Routes:
  - `GET /api/v1/meeting/{meeting_id}/task/`
  - `PATCH /api/v1/meeting/{meeting_id}/task/`
  - `GET /api/v1/meeting/{meeting_id}/task/{task_id}/`
  - `POST /api/v1/meeting/{meeting_id}/task/{task_id}/`
  - `DELETE /api/v1/meeting/{meeting_id}/task/{task_id}/`
- Generated contract:
  - [`GetApiV1MeetingMeetingIdTask.ts`](./src/shared/api/kubb/types/GetApiV1MeetingMeetingIdTask.ts)
  - [`PatchApiV1MeetingMeetingIdTask.ts`](./src/shared/api/kubb/types/PatchApiV1MeetingMeetingIdTask.ts)
  - [`GetApiV1MeetingMeetingIdTaskTaskId.ts`](./src/shared/api/kubb/types/GetApiV1MeetingMeetingIdTaskTaskId.ts)
  - [`DeleteApiV1MeetingMeetingIdTaskTaskId.ts`](./src/shared/api/kubb/types/DeleteApiV1MeetingMeetingIdTaskTaskId.ts)
  - [`PostApiV1MeetingMeetingIdTaskTaskId.ts`](./src/shared/api/kubb/types/PostApiV1MeetingMeetingIdTaskTaskId.ts)
  - [`TaskCreateDTO.ts`](./src/shared/api/kubb/types/TaskCreateDTO.ts)
  - [`TaskBodyDTO.ts`](./src/shared/api/kubb/types/TaskBodyDTO.ts)
- Вердикт: `Плохой`
- Почему:
  - several task routes возвращают `unknown`
  - `TaskCreateDTO.task` = arbitrary object
  - `TaskBodyDTO.extra` = arbitrary object
- Что просить у backend:
  - строгие task read/list/update response DTO
  - если `task` shape фиксирован, он должен ссылаться на `TaskBodyDTO`, а не на `object<any>`

## 3.6 Share / export

- Routes:
  - `GET /api/v1/meeting/{meeting_id}/share/{file_name}/{file_format}/email/`
  - `GET /api/v1/meeting/{meeting_id}/share/{file_name}/{file_format}/download/`
- Generated contract:
  - [`GetApiV1MeetingMeetingIdShareFileNameFileFormatEmail.ts`](./src/shared/api/kubb/types/GetApiV1MeetingMeetingIdShareFileNameFileFormatEmail.ts)
  - [`GetApiV1MeetingMeetingIdShareFileNameFileFormatDownload.ts`](./src/shared/api/kubb/types/GetApiV1MeetingMeetingIdShareFileNameFileFormatDownload.ts)
  - [`BodyRoutingRouterGetChunkAll.ts`](./src/shared/api/kubb/types/BodyRoutingRouterGetChunkAll.ts)
- Вердикт: `Плохой`
- Почему:
  - email-route описан как `GET` с `requestBody`
  - response в обоих routes = `object<any>`
  - семантика endpoint-а в Swagger выглядит сломанной

## 3.7 Integration exists

- Route: `GET /api/v1/cred/{provider}/exists/`
- Generated contract:
  - [`GetApiV1CredProviderExists.ts`](./src/shared/api/kubb/types/GetApiV1CredProviderExists.ts)
  - [`IntegrationCredExistsResponse.ts`](./src/shared/api/kubb/types/IntegrationCredExistsResponse.ts)
  - [`IntegrationCredExistsObject.ts`](./src/shared/api/kubb/types/IntegrationCredExistsObject.ts)
- Вердикт: `Плохой`, но `умеренный приоритет`
- Почему:
  - response = `boolean | object`
  - object еще и с `additionalProperties: true`
  - frontend поэтому нормализует несколько вариантов ответа

---

## 4. Расхождения schema ↔ frontend

### 4.1 Current user read/update

- Routes:
  - `GET /api/v1/auth/users/me/`
  - `PATCH /api/v1/auth/users/me/`
- Сейчас в OpenAPI:
  - read response blank / unknown
  - `UserUpdateMeDTO` не содержит `spec`
- Сейчас во frontend:
  - [`current-user-response.ts`](./src/features/auth/model/api/users/current-user-response.ts) читает `spec`, `post`, `access`, `avatar`, `permissions`, `company_id`, `role`
  - [`useUpdateUser.tsx`](./src/pages/dashboard/settings/model/hooks/useUpdateUser.tsx) отправляет `spec`
- Что это значит:
  - schema уже не отражает реальный frontend contract ни на чтении, ни на записи
- Что просить у backend:
  - `CurrentUserDTO`
  - при необходимости расширить `UserUpdateMeDTO` полем `spec`

### 4.2 Auth token flows

- Routes:
  - `POST /api/v1/auth/login/access-token/`
  - `POST /api/v1/auth/users/signup/`
  - `POST /api/v1/auth/token/refresh/`
- Сейчас в OpenAPI:
  - login/refresh unknown
  - signup = `object<any>`
- Сейчас во frontend:
  - [`use-login.ts`](./src/features/auth/model/api/login/use-login.ts)
  - [`use-register.ts`](./src/features/auth/model/api/register/use-register.ts)
  - [`refresh-token-response.ts`](./src/features/auth/model/api/refresh-token/refresh-token-response.ts)
  - frontend ожидает как минимум:
    - `access_token`
    - `refresh_token`
    - `access_ttl`
    - `refresh_ttl`
    - `role`
    - `user_id`
- Что просить у backend:
  - единый `AuthTokenDTO` и явный `$ref` на него в Swagger

### 4.3 Company add-user request

- Route: `POST /api/v1/company-user/{company_id}/add-users/`
- Сейчас в OpenAPI:
  - request = `CompanyUserCreateDTO`
  - `user_ids: uuid[]`
  - `role: AllRoles`
- Сейчас во frontend:
  - [`company-member.service.ts`](./src/features/company/model/services/company-member.service.ts)
  - отправляется:
    - `user_ids: [email]`
    - `email`
    - `spec`
- Что это значит:
  - либо backend реально принимает email и schema устарела
  - либо frontend сейчас живет на невалидном payload
- Что просить у backend:
  - привести OpenAPI к реальному payload
  - если добавление идет по email, это должно быть честно отражено в request DTO

### 4.4 Company patch request

- Route: `PATCH /api/v1/company-user/{company_id}/{user_id}/`
- Сейчас в OpenAPI:
  - request = `CompanyUserStatusDTO`
- Сейчас во frontend:
  - [`company-member.service.ts`](./src/features/company/model/services/company-member.service.ts)
  - кроме `status` и `role` уходит еще `spec`
- Что просить у backend:
  - либо добавить `spec` в update DTO
  - либо убрать это поле из frontend, если backend его фактически не принимает

### 4.5 Project add-users request

- Route: `POST /api/v1/project-user/{project_id}/add-users/`
- Сейчас в OpenAPI:
  - request = `ProjectUserNoteDTO[]`
- Сейчас во frontend:
  - [`use-add-project-users.ts`](./src/features/projects/model/api/use-add-project-users.ts)
  - отправляется `string[]` через cast
- Что это значит:
  - либо backend реально принимает просто массив user id
  - либо frontend сейчас обходит schema
- Что просить у backend:
  - выбрать один реальный request contract и зафиксировать его в Swagger

### 4.6 Share email route

- Swagger route:
  - `GET /api/v1/meeting/{meeting_id}/share/{file_name}/{file_format}/email/`
- Реальный frontend route:
  - [`share-api.shared-adapter.ts`](./src/features/share/model/adapters/share-api.shared-adapter.ts)
  - `POST /api/v1/meeting/{meeting_id}/share/email/`
- Сейчас в OpenAPI request body:
  - [`BodyRoutingRouterGetChunkAll.ts`](./src/shared/api/kubb/types/BodyRoutingRouterGetChunkAll.ts)
  - только `emails` и `user_ids`
- Сейчас во frontend request body:
  - [`use-send-meeting-share-email.ts`](./src/features/share/model/api/use-send-meeting-share-email.ts)
  - `file_name`
  - `file_format`
  - `emails`
  - `user_ids`
- Что это значит:
  - тут уже broken contract, а не просто weak typing
- Что просить у backend:
  - один корректный route
  - корректный HTTP method
  - честный request DTO
  - понятный response DTO или `OkDTO`

### 4.7 ProjectDTO.created_at

- Routes:
  - `GET /api/v1/project/`
  - `GET /api/v1/project/{project_id}/`
- Сейчас в OpenAPI:
  - `ProjectDTO` не содержит `created_at`
- Сейчас во frontend:
  - [`schema-compat.ts`](./src/shared/api/schema-compat.ts) вручную расширяет `ProjectDTO`
  - [`transformProject.ts`](./src/pages/dashboard/projects/model/transformProject.ts) опирается на `created_at`
- Что просить у backend:
  - если поле реально приходит, добавить его в `ProjectDTO`

### 4.8 Meeting summary payload

- Route: `GET /api/v1/meetings/{meeting_id}/summary/`
- Сейчас в OpenAPI:
  - `MeetingSummaryDTO = { summary, meeting_id?, created_at?, updated_at? }`
- Сейчас во frontend:
  - [`use-meeting-summary.ts`](./src/features/meetings/model/api/use-meeting-summary.ts)
  - [`meeting-summary.ts`](./src/features/meetings/model/types/meeting-summary.ts)
  - ожидается большой payload со статусами, transcript, todo, progress
- Что просить у backend:
  - либо расширить `MeetingSummaryDTO` до реального payload
  - либо разделить summary text и processing status в разные endpoints, но тогда и Swagger, и frontend должны опираться на это явно

### 4.9 Participant list shapes

- Routes:
  - `GET /api/v1/project-user/{project_id}/`
  - `GET /api/v1/meeting-user/{meeting_id}/`
- Сейчас в OpenAPI:
  - оба response = `object[]`
- Сейчас во frontend:
  - участник может приходить как:
    - `id`
    - `user_id`
    - `userId`
    - `uuid`
    - `email`
    - nested `user`
    - `role`, `role_name`
    - `image_url`, `avatar`
    - `post`, `position`, `spec`
- Что просить у backend:
  - выбрать один flat DTO и держать его стабильным

### 4.10 Notifications list/counters shape

- Routes:
  - `GET /api/v1/notifications/`
  - `GET /api/v1/notifications/archive/`
  - `GET /api/v1/notifications/counters/`
- Сейчас в OpenAPI:
  - schema blank
- Сейчас во frontend:
  - [`notification-dialog-adapter.ts`](./src/features/notifications/model/notification-dialog-adapter.ts)
  - поддерживаются разные alias-и:
    - `items`, `data`, `results`
    - `next_cursor`, `cursor`, etc.
    - `counters`, `counts`, `byType`, `by_type`
- Что просить у backend:
  - один canonical response shape и явный DTO в Swagger

---

## 5. Рекомендуемый backlog для backend

## P0. Починить в первую очередь

1. `GET /api/v1/auth/users/`, `GET /api/v1/auth/users/me/`, `GET /api/v1/auth/users/{user_id}/`
2. `POST /api/v1/auth/login/access-token/`, `POST /api/v1/auth/users/signup/`, `POST /api/v1/auth/token/refresh/`
3. `GET /api/v1/notifications/`, `GET /api/v1/notifications/archive/`, `GET /api/v1/notifications/counters/`
4. `GET /api/v1/project-user/{project_id}/`
5. `GET /api/v1/meeting-user/{meeting_id}/`
6. `POST /api/v1/meeting-user/{meeting_id}/add-users/`
7. `GET /api/v1/meetings/{meeting_id}/summary/`
8. `GET /api/v1/meeting/{meeting_id}/share/{file_name}/{file_format}/email/` и `GET /api/v1/meeting/{meeting_id}/share/{file_name}/{file_format}/download/`

## P1. Следующий слой

1. `CompanyDTO.members`
2. `ProjectDTO.members`
3. `MeetingDTO.members`
4. `ProjectDTO.created_at`
5. `TaskCreateDTO.task`
6. task read/update routes
7. `ChunkDTO.texts`

## P2. Хорошо бы подтянуть

1. `AiChatMessage.role`
2. `AiChatMessage.status`
3. `IntegrationCredExistsResponse`
4. optional tightening полей в `ProjectUserDTO`
5. blank auth mutation responses, где frontend пока не зависит от body

---

## 6. Что можно делать на frontend уже сейчас

Без особого риска можно доверять generated contracts на routes:

- `GET /api/v1/company-user/{company_id}/`
- `PATCH /api/v1/company-user/{company_id}/{user_id}/`
- `DELETE /api/v1/company-user/{company_id}/{user_id}/`
- `GET /api/v1/notification-settings/`
- `PUT /api/v1/notification-settings/`
- `POST /api/v1/auth/verify-password-recovery-code/`
- `PATCH /api/v1/meeting-user/{meeting_id}/{user_id}/`
- `DELETE /api/v1/meeting-user/{meeting_id}/{user_id}/`
- `PATCH /api/v1/project-user/{project_id}/{user_id}/role/`
- `DELETE /api/v1/project-user/{project_id}/{user_id}/`

С осторожностью, но уже ближе к `kubb-first`, можно использовать:

- `GET /api/v1/threads/{thread_id}/`
- `GET /api/v1/threads/by-user/{user_id}`
- `GET /api/v1/threads/by-user/{user_id}/latest`
- request DTO для `company/project/meeting create/update`

Нельзя опираться без local parser / adapter:

- auth user surfaces
- notifications
- project-user GET
- meeting-user GET
- meeting-user add-users POST
- summary
- tasks
- share/export
- `members` внутри `CompanyDTO`, `ProjectDTO`, `MeetingDTO`

---

## 7. Практическая формула для backend

Если переводить весь отчет в один принцип, то для backend он звучит так:

1. Каждый продуктовый endpoint должен иметь явный `response_model` в Swagger.
2. `additionalProperties: true` и blank schemas должны исчезнуть из пользовательских и UI-критичных route-ов.
3. Один route = один стабильный response shape.
4. Если frontend реально шлет поле, которого нет в schema, это надо либо узаконить в OpenAPI, либо убрать из frontend.
5. Read DTO и write DTO должны описывать реальные payload-ы, а не приблизительные догадки.

