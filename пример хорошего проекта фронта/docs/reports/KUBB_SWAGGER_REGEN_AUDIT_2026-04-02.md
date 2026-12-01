# Аудит регенерации Kubb по обновлённому Swagger

Дата: 2026-04-02

## Контекст

- Источник схемы для `kubb`: `KUBB_OPENAPI_URL=http://localhost:8001/api/v1/openapi.json`
- Локальный `src/shared/api/schema/main.yaml` в этом сценарии не использовался
- Исходная рабочая копия перед началом аудита была чистой
- После генерации рабочая копия изменилась в `src/shared/api/kubb/**`

## Что было сделано

1. Изучены проектные документы в `docs/*`, включая:
   - `docs/reports/KUBB_GENERATED_CONTRACTS_SWAGGER_AUDIT.md`
   - `docs/kubb/manual-api-audit.md`
   - `docs/reports/BACKEND_ROUTE_CONTRACT_GAPS_REPORT.md`
   - `docs/kubb/post-migration-contract.md`
   - `docs/kubb/generated-query-usage-rules.md`
   - `docs/architecture/architecture-and-decisions.md`
2. Выполнена регенерация `kubb` по актуальному Swagger
3. Выполнена сборка проекта
4. Снят и разобран полный журнал ошибок TypeScript
5. Проверены реальные ответы локального стенда через `curl`
6. Проверены проблемные фрагменты непосредственно в `openapi.json`

## Команды воспроизведения

```bash
pnpm api
pnpm run build
```

Дополнительно использовались точечные `curl`-запросы к локальному стенду и разбор `/tmp/autobrief-openapi.json`.

## Короткий итог

- `pnpm api` завершился успешно и пересоздал `802` файлов
- `pnpm run build` упал на этапе `tsc -b`, до `vite build` сборка не дошла
- Зафиксировано `201` ошибок TypeScript в `90` файлах
- Главная причина падения: массовая смена имён сгенерированных сущностей из-за новых `operationId` и тегов в Swagger
- При этом часть backend-изменений действительно корректна и frontend должен под них адаптироваться
- Но в Swagger всё ещё есть несколько жёстких дефектов, которые генерируют некорректный код или слишком слабые DTO

## Результат генерации

`pnpm api`:

- успешно завершился
- пересоздал `src/shared/api/kubb/**`
- показал два предупреждения валидации схемы

Оставшиеся предупреждения `plugin-oas`:

1. `/paths/api/v1/utils/health/{name}//get` не содержит path-параметр `{name}`
2. `/paths/api/v1/auth/users/avatar/{user_id}//patch` не содержит path-параметр `{user_id}`

Это уже сигнал, что Swagger всё ещё содержит структурные ошибки.

## Результат сборки

### Сводка по кодам ошибок

| Код | Количество | Что означает |
| --- | ---: | --- |
| `TS2305` | 103 | отсутствуют ожидаемые экспорты из `@/shared/api/kubb` и `@/shared/api/kubb/types` |
| `TS7006` | 46 | неявный `any`, в основном каскад от сломанных типов |
| `TS2339` | 35 | обращение к полям у `{}` или слишком широкого типа |
| `TS2724` | 5 | экспорт переименован, TypeScript предлагает новое имя |
| `TS18046` | 4 | `response` стал `unknown` |
| `TS2322` | 3 | конфликт ожидаемых и фактических типов |
| `TS2769` | 3 | некорректные значения по умолчанию в Zod-схемах, сгенерированных из Swagger |
| `TS2345` | 1 | несовместимый аргумент в обёртке пользователей |
| `TS2304` | 1 | в сгенерированном клиенте используется необъявленный `user_id` |

### Основные зоны по количеству ошибок

| Зона | Ошибок |
| --- | ---: |
| `src/features/projects/model` | 33 |
| `src/features/auth/model` | 28 |
| `src/features/company/model` | 20 |
| `src/features/notifications/*` | 21 |
| `src/features/meetings/members` | 16 |
| `src/features/ai-chat/model` | 14 |

## Группа 1. Массовая смена имён generated exports

Это главный источник падения сборки.

Суть проблемы:

- backend поменял `operationId` и/или теги в Swagger
- `kubb` сохранил те же маршруты, но радикально переименовал функции, хуки, типы и фабрики ключей запросов
- frontend по-прежнему импортирует старые `getApiV1...`, `useGetApiV1...`, `usePostApiV1...`, `AllRoles`, `NotificationSettingDTO` и т.д.

Это не всегда ошибка формы ответа. Во многих местах это именно разрыв имён generated API-поверхности.

### Подтверждённые примеры переименований

| Было во frontend | Стало после регенерации |
| --- | --- |
| `getApiV1AuthUsersMeQueryKey` | `authenticationReadUserMeApiV1AuthUsersMeQueryKey` |
| `getApiV1AuthUsersMeQueryOptions` | `authenticationReadUserMeApiV1AuthUsersMeQueryOptions` |
| `usePostApiV1AuthLoginAccessToken` | `useAuthenticationLoginAccessTokenApiV1AuthLoginAccessToken` |
| `postApiV1AuthTokenRefresh` | `authenticationRouterRefreshTokenApiV1AuthTokenRefresh` |
| `useGetApiV1CompanyUserCompanyId` | `useCompanyMembersGetListCompanyUserApiV1CompanyUserCompanyId` |
| `useDeleteApiV1CompanyUserCompanyIdUserId` | `useCompanyMembersDeleteCompanyUserApiV1CompanyUserCompanyIdUserId` |
| `getApiV1NotificationsQueryOptions` | `notificationsListNotificationsApiV1NotificationsQueryOptions` |
| `usePutApiV1NotificationSettings` | `useNotificationSettingsUpdateSettingsApiV1NotificationSettings` |
| `getApiV1ProjectQueryKey` | `projectsGetListProjectsApiV1ProjectQueryKey` |
| `getApiV1ProjectProjectIdQueryKey` | `projectsGetOneProjectApiV1ProjectProjectIdQueryKey` |
| `useGetApiV1ThreadsThreadId` | `useRootGetThreadHistoryApiV1ThreadsThreadId` |
| `getApiV1MeetingsMeetingIdSummaryQueryKey` | `summaryGetSummaryApiV1MeetingMeetingIdSummaryQueryKey` |

### Переименования/замены типов

| Было | Стало / состояние |
| --- | --- |
| `AiChatThreadResponse` | `ThreadHistoryResponse` |
| `AiChatLatestThreadResponse` | `ThreadIdResponse` |
| `AiChatThreadsResponse` | `ThreadIdsResponse` |
| `AllRoles` | разнесено на `SrcApiV1CompaniesCoreRbacAllRoles` и `SrcApiV1MeetingsCoreRbacAllRoles` |
| `NotificationSettingDTO` | `SettingItemDTO` |
| `NotificationSettingChannel` | отдельный enum больше не генерируется |
| `NotificationSettingMode` | отдельный enum больше не генерируется |
| `FileType` | больше не генерируется |

### Вывод по группе

- Это основной массив ошибок сборки
- Здесь фронтенд действительно надо обновлять
- Но делать это без фикса оставшихся Swagger-дефектов опасно: после следующей регенерации часть работы может снова поехать

## Группа 2. Backend-изменения, которые выглядят корректными и которые frontend должен принять

Ниже перечислены маршруты, где новая схема стала ближе к реальным данным.

### `GET /api/v1/auth/users/me/`

- Новый контракт: `UserPublicDTO`
- Живой ответ: содержит `id`, `email`, `company_id`, `image_url`, `spec`, `lang`, `role`, `permissions`
- Вердикт: изменение корректное

Что это значит для frontend:

- старые импорты надо переименовать
- локальный парсер ответа можно упростить
- это не backend-баг

### `GET /api/v1/auth/users/`

- Старое состояние: generated response был `unknown`
- Новое состояние: `UsersPublicDTO` c формой `{ data, count }`
- Живой ответ: полностью соответствует `{ data: UserPublicDTO[], count: number }`
- Вердикт: backend действительно улучшил контракт

### `GET /api/v1/project/`

- Новый `ProjectDTO` теперь содержит:
  - `created_at`
  - `status`
  - `members: UserBaseDTO[]`
- Живой ответ: содержит именно эти поля
- Вердикт: это корректное улучшение Swagger

### `GET /api/v1/meeting/{meeting_id}/summary/`

- Старый слой был слишком слабым (`MeetingSummaryDTO` только с `summary`)
- Новый DTO: `SummaryToFrontDTO`
- Живой ответ содержит:
  - `to_do`
  - `contain`
  - `summary`
  - `transcribe`
  - `analysis`
  - `is_finish`
  - `status`
  - `summary_status`
  - `overall_progress`
- Вердикт: backend заметно улучшил контракт

Оговорка:

- `analysis` всё ещё типизирован как объект с произвольными ключами, то есть контракт стал лучше, но ещё не полностью строгий

### `GET /api/v1/notifications/`

- Новый DTO: `NotificationListResponseDTO`
- Живой ответ: совпадает по верхнему уровню
  - `items`
  - `nextCursor`
- Вердикт: это корректное улучшение схемы

Оговорка:

- поля `context`, `actorInfo`, `payload` остаются типом вида `object`, а не строго расписанными DTO

### `GET /api/v1/notifications/counters/`

- Новый DTO: `CountersResponseDTO`
- Живой ответ: `{"unread":34,"system":2,"action":36,"info":20}`
- Вердикт: контракт корректный

### `GET /api/v1/notification-settings/`

- Новый DTO: `SettingItemDTO[]`
- Живой ответ по форме совпадает
- Вердикт: маршрут рабочий

Оговорка:

- типы стали слабее, чем раньше: поля `group_key`, `channel`, `mode` теперь просто `string`

### `GET /api/v1/notification-settings/schema/`

- Новый DTO: `SettingsSchemaGroupDTO[]`
- Живой ответ совпадает
- Вердикт: контракт хороший

### `GET /api/v1/meeting/` и `GET /api/v1/meeting/{meeting_id}/`

- В текущем `MeetingDTO` поля `status` больше нет
- Живой ответ по обоим маршрутам действительно не содержит `status`
- Вердикт: это не баг backend-а, а фронтовой код всё ещё держит устаревшее предположение

Следствие:

- `use-meeting-prefill` и связанный код должны перестать рассчитывать на `meeting.status`

### AI chat маршруты

Новая семантика подтверждена и живыми ответами, и `openapi.json`:

- `GET /api/v1/threads/by-user/{user_id}` -> `ThreadIdsResponse`
- `GET /api/v1/threads/by-user/{user_id}/latest` -> `ThreadIdResponse`
- `GET /api/v1/threads/{thread_id}/` -> `ThreadHistoryResponse`

Живые ответы:

- `/threads/by-user/{user_id}` вернул `{"thread_ids":[]}`
- `/threads/by-user/{user_id}/latest` вернул `404 {"detail":"Thread not found"}`

Вердикт:

- frontend-слой AI chat должен переписываться под новую форму данных
- это уже не переименование одного DTO, а реальная смена read-model

## Группа 3. Swagger всё ещё сломан или ослаблен

Это backend-проблемы, которые надо править до фронтовой адаптации.

### 3.1. Схема генерирует некорректный код

#### `PATCH /api/v1/auth/users/avatar/{user_id}/`

Факт:

- в `openapi.json` у пути `/api/v1/auth/users/avatar/{user_id}/` отсутствуют `parameters`
- из-за этого `kubb` сгенерировал код с необъявленной переменной `user_id`

Подтверждение:

- файл: `src/shared/api/kubb/client/authenticationUpdateUserAvatarApiV1AuthUsersAvatarUserId.ts`
- ошибка сборки: `TS2304 Cannot find name 'user_id'`

Вердикт:

- это чистый backend/Swagger-баг

#### `TokensDTO.user_id.default = 0`

Факт:

- в `openapi.json` у `components.schemas.TokensDTO.properties.user_id.default = 0`
- поле при этом объявлено как `string` с `format: uuid`

Следствие:

- генерируется `z.uuid().default(0)`
- сборка падает с `TS2769`

То же самое повторяется в `UserPasswordDTO.user_id`.

Вердикт:

- это backend/Swagger-баг

#### `media_format.default = ".mp3"` в `/api/v1/meeting/{meeting_id}/record/`

Факт:

- enum содержит `mp3`, `wav`, `ogg`, ...
- default в Swagger указан как `".mp3"`

Следствие:

- генерируется `z.enum([...]).default('.mp3')`
- сборка падает с `TS2769`

Вердикт:

- это backend/Swagger-баг

### 3.2. Списки участников всё ещё типизированы как `object[]`

Подтверждено и по Swagger, и по живым ответам.

| Route | Что в Swagger сейчас | Что реально приходит | Вердикт |
| --- | --- | --- | --- |
| `GET /api/v1/company-user/{company_id}/` | `object[]` с `additionalProperties: true` | структурированный список пользователей компании | backend-ошибка, причём это регресс относительно прошлого хорошего состояния |
| `GET /api/v1/project-user/{project_id}/` | `object[]` | структурированный список участников проекта | backend-ошибка, не исправлено |
| `GET /api/v1/meeting-user/{meeting_id}/` | `object[]` | структурированный список участников встречи | backend-ошибка, не исправлено |

Это важный вывод:

- для company/project/meeting participants backend всё ещё не дал каноническую DTO-модель списка
- из-за этого во frontend каскадом появляются `unknown`, `{}` и ручные адаптеры

### 3.3. Добавление участников исправлено только частично

#### `POST /api/v1/company-user/{company_id}/add-users/`

Что стало лучше:

- request теперь действительно описан как `CompanyUserCreateDTO`
- он содержит `email`, `spec`, `role`

Что осталось плохим:

- `200` response по-прежнему `object[]`

Вердикт:

- запросная модель исправлена правильно
- ответ всё ещё backend-баг

#### `POST /api/v1/project-user/{project_id}/add-users/`

Что стало лучше:

- request теперь описан как `uuid[]`

Что осталось спорным:

- response описан как `ProjectUserDTO[]`
- сам `ProjectUserDTO` слишком слабый: `id`, `project_id`, `user_id`, `role`
- мы этот mutation живым запросом не дергали, чтобы не мутировать дев-данные

Вердикт:

- request-модель выглядит исправленной
- response, вероятно, ещё слабый

#### `POST /api/v1/meeting-user/{meeting_id}/add-users/`

Что стало лучше:

- request теперь описан как `uuid[]`

Что осталось плохим:

- `200` response снова `object[]`

Вердикт:

- request исправлен
- response всё ещё backend-баг

### 3.4. Notification settings потеряли строгие enum-ы

Что было раньше:

- `NotificationSettingDTO`
- `NotificationSettingChannel`
- `NotificationSettingMode`
- `NotificationSettingGroupKey`

Что сейчас:

- `SettingItemDTO`
- `group_key: string`
- `channel: string`
- `mode: string`

Живые значения при этом по-прежнему конечные и хорошо известные:

- `channel`: `ws`, `email`
- `mode`: `center_only`, `immediate`
- `group_key`: фиксированный набор ключей

Вердикт:

- маршрут работает
- но сам Swagger стал слабее и потерял полезную строгую типизацию

### 3.5. `/threads/by-user/{user_id}/latest` не документирует `404`

Факт:

- живой запрос вернул `404 {"detail":"Thread not found"}`
- в OpenAPI для этого маршрута описаны только `200` и `422`

Вердикт:

- контракт неполный
- frontend должен ожидать `404`, а backend должен явно описать этот сценарий в Swagger

## Группа 4. Что точно является фронтовой задачей

Ниже пункты, которые не выглядят backend-багом и должны правиться во frontend-коде после стабилизации схемы.

1. Переименовать импорты generated сущностей или ввести временный compat-слой
2. Удалить ожидание `MeetingDTO.status` из формы/префилла встреч
3. Переписать AI chat adapters под:
   - `ThreadIdsResponse`
   - `ThreadIdResponse`
   - `ThreadHistoryResponse`
4. Переподключить auth/projects/company/notifications wrappers к новым именам query/mutation factories
5. Пересобрать адаптер настроек уведомлений под новые `SettingItemDTO`/`SettingUpdateRequestDTO`

Важно:

- значительная часть `TS7006`, `TS2339` и `TS18046` является каскадной
- они исчезнут после исправления missing exports и weak response contracts

## Что не проверялось живыми запросами

Сознательно не вызывались write-маршруты, которые меняют данные на дев-стенде:

- login/signup/reset/refresh с реальными учётными данными
- add-users/update/delete mutation routes

По ним выводы в этом отчёте основаны на:

- сгенерированных типах
- `openapi.json`
- характере ошибок сборки

## Практический вывод

### Что уже можно считать верным

- backend действительно улучшил:
  - `auth/users/me`
  - `auth/users`
  - `project list`
  - `meeting summary`
  - `notifications`
  - `notifications counters`
  - `notification-settings/schema`

### Что ещё нельзя принимать как стабильную основу

- participants list routes
- `company-user add-users` response
- `meeting-user add-users` response
- строгие enum-ы notification settings
- `latest thread` без описанного `404`
- схема аватара пользователя с отсутствующим path param
- дефолты `uuid = 0` и `media_format = ".mp3"`

## Рекомендуемый порядок действий

1. Сначала попросить backend исправить именно Swagger-блокеры:
   - path param для `/api/v1/auth/users/avatar/{user_id}/`
   - дефолты `uuid = 0`
   - дефолт `media_format = ".mp3"`
   - типизированные list response для:
     - `company-user`
     - `project-user`
     - `meeting-user`
   - типизированные response для `company-user add-users` и `meeting-user add-users`
   - документированный `404` для `/threads/by-user/{user_id}/latest`
   - при возможности вернуть строгие enum-ы в notification settings
2. После этого ещё раз прогнать `pnpm api`
3. Только затем адаптировать frontend к новым именам generated exports
4. Отдельной задачей обновить доменные adapters под реальные semantic changes:
   - AI chat
   - `MeetingDTO` без `status`
   - новые DTO настроек уведомлений

## Финальный вердикт

Обновлённый Swagger не готов к безболезненному переходу frontend-а в текущем виде.

Текущее состояние:

- backend исправил часть действительно важных read-contracts
- одновременно backend поменял `operationId`, что массово сломало generated API surface
- и при этом оставил несколько критичных Swagger-дефектов, которые либо генерируют битый код, либо снова размывают DTO до `object[]`

Итог:

- прямо сейчас фронт чинить можно, но это будет преждевременно и дорого
- сначала нужно закрыть оставшиеся дефекты Swagger
- после этого уже имеет смысл делать фронтовую адаптацию под новый сгенерированный слой
