# Аудит `ports` / `adapters` / `mappers` с точки зрения `kubb-first`

Дата: 2026-03-24

## Scope

Проверены:

- файлы в `src/**/ports/**`
- файлы в `src/**/adapters/**`
- файлы в `src/**/mappers/**`
- плоские файлы с `adapter` / `port` / `mapper` в имени, если они выполняют ту же роль

Важно:

- оценка сделана относительно текущего Kubb codegen в `src/shared/api/kubb`
- текущий паттерн работы `@kubb/plugin-react-query` считается целевым и не оспаривается
- фокус отчета: где слой реально нужен, а где он дублирует уже существующие generated contracts или прячет проблему слабой OpenAPI-схемы

## Короткий вывод

В проекте есть две разные ситуации, которые сейчас смешаны:

1. Реально полезные мапперы и адаптеры:
   те, что делают domain/UI transformation, нормализуют слабые API-ответы или связывают внешнюю инфраструктуру с TanStack Query/UI.
2. Служебный boilerplate:
   тонкие `ports/adapters`, которые только переименовывают 1-2 поля, прокидывают `useCurrentUser`, `useAuthStore`, `i18n`, компонент или функцию без новой семантики.

В текущем состоянии:

- `adapters`: 33 файла в стандартных adapter-paths, плюс несколько плоских `*adapter*.ts`
- `ports`: 16 файлов
- `mappers`: 6 файлов
- импортов `@/shared/api/schema-compat`: 55
- импортов `@/shared/api/kubb/zod` вне generated-дерева: 0

Главный архитектурный факт:

- Kubb уже генерирует `types`, `client`, `react-query` hooks и `zod` schemas через [kubb.config.ts](./kubb.config.ts).
- Но приложение по-прежнему живет через compatibility membrane в [src/shared/api/schema-compat.ts](./src/shared/api/schema-compat.ts).
- Это дополнительно закреплено тестом [tests/shared/task-120-shared-api-boundary.test.ts](./tests/shared/task-120-shared-api-boundary.test.ts), который изолирует прямые импорты Kubb в manual shared/api.

Итог:

- проблема не в самом наличии `ports/adapters/mappers`
- проблема в том, что многие из них сейчас компенсируют либо слабую OpenAPI-схему, либо избыточную page/feature orchestration
- `kubb-first` здесь должен означать не “удалить все слои”, а:
  - доверять generated contract там, где он уже строгий
  - держать один явный boundary-parser там, где generated contract слабый
  - не плодить поверх этого еще `port + adapter + mapper + local DTO clone`

## Критерии оценки

### `Оправдан`

Слой остается, если выполняется хотя бы одно из условий:

- есть реальное преобразование `transport -> domain/form/ui`
- есть нормализация слабого или грязного API-ответа
- есть внешняя инфраструктурная граница:
  - websocket
  - request client
  - i18n
  - auth storage
  - shared UI primitive
- без слоя код на вызывающей стороне реально становится хуже и менее локализованным

### `Частично оправдан`

Слой сейчас нужен, но в текущем виде все равно плох как конечный дизайн:

- защищает слабый Kubb/OpenAPI contract, но разносит permissive `unknown`-типы глубоко по feature
- дублирует generated contracts вместо того, чтобы локализовать нормализацию рядом с API boundary
- смешивает UI/domain mapping с transport-healing

### `Не оправдан`

Слой нужно упрощать или убирать, если он:

- просто переименовывает одно поле
- только прокидывает `useCurrentUser`, `useAuthStore`, `i18n`, `cn`, компонент или функцию
- создает локальный DTO/port поверх уже строгого generated Kubb type
- добавляет indirection без новой семантики

### `Нейтральный boundary shim`

Слой не является проблемой `kubb-first`, но и большой ценности не дает:

- re-export/barrel boundary между `app/pages/features/shared`
- import-shim ради слоистой архитектуры

## Что показывает Kubb прямо сейчас

### Сильные generated contracts, которым уже можно доверять

Примеры:

- [src/shared/api/kubb/types/GetApiV1CompanyUserCompanyId.ts](./src/shared/api/kubb/types/GetApiV1CompanyUserCompanyId.ts)
  `GetApiV1CompanyUserCompanyIdQueryResponse = CompanyUserDTO[]`
- [src/shared/api/kubb/zod/getApiV1CompanyUserCompanyIdSchema.ts](./src/shared/api/kubb/zod/getApiV1CompanyUserCompanyIdSchema.ts)
  response schema = `z.array(companyUserDTOSchema)`

Следствие:

- поверх таких endpoint-ов дополнительные runtime-guards вида `Array.isArray(value)` или permissive `Record<string, unknown>` чаще всего лишние

### Слабые generated contracts, которые честно отражают проблемы схемы

Примеры:

- [src/shared/api/kubb/types/GetApiV1AuthUsers.ts](./src/shared/api/kubb/types/GetApiV1AuthUsers.ts)
  response = `unknown`
- [src/shared/api/kubb/zod/getApiV1AuthUsersSchema.ts](./src/shared/api/kubb/zod/getApiV1AuthUsersSchema.ts)
  response schema = `z.any()`
- [src/shared/api/kubb/types/GetApiV1Notifications.ts](./src/shared/api/kubb/types/GetApiV1Notifications.ts)
  response = `unknown`
- [src/shared/api/kubb/types/GetApiV1ProjectUserProjectId.ts](./src/shared/api/kubb/types/GetApiV1ProjectUserProjectId.ts)
  response = `{ [key: string]: unknown }[]`
- [src/shared/api/kubb/types/GetApiV1MeetingUserMeetingId.ts](./src/shared/api/kubb/types/GetApiV1MeetingUserMeetingId.ts)
  response = `{ [key: string]: unknown }[]`
- [src/shared/api/kubb/types/CompanyDTO.ts](./src/shared/api/kubb/types/CompanyDTO.ts)
  `members?: { [key: string]: unknown }[] | null`
- [src/shared/api/kubb/types/MeetingDTO.ts](./src/shared/api/kubb/types/MeetingDTO.ts)
  `members?: { [key: string]: unknown }[] | string[] | null`
- [src/shared/api/kubb/zod/companyDTOSchema.ts](./src/shared/api/kubb/zod/companyDTOSchema.ts)
  `members` = `z.array(z.object({}).catchall(z.any())) | null`

Следствие:

- в этих местах локальный parser/mapper действительно может быть оправдан
- но он должен жить как один явный boundary, а не расползаться по хелперам, port-типам, hook-адаптерам и page logic

## Классификация по проекту

### 1. Явно не оправдано

Эти слои не помогают ни Kubb, ни архитектуре, ни UI-модели.

| Файлы | Вердикт | Почему | Что делать |
| --- | --- | --- | --- |
| `src/features/notifications/model/ports/notifications-access-token.port.ts`<br>`src/features/notifications/model/adapters/notifications-access-token.auth-adapter.ts` | Не оправдано | Порт хранит один `accessToken`, adapter только читает `useAuthStore((s) => s.access_token)` | Убрать port/adapter, оставить прямой selector/helper |
| `src/features/ai-chat/model/ports/ai-chat-user-context.port.ts`<br>`src/features/ai-chat/model/adapters/ai-chat-user-context.auth-adapter.ts` | Не оправдано | Тонкая проекция `userId` / `tenantId` из `useCurrentUser` | Либо прямой вызов `useCurrentUser`, либо один feature-local selector |
| `src/features/projects/model/ports/projects-user-context.port.ts`<br>`src/features/projects/model/adapters/projects-user-context.auth-adapter.ts` | Не оправдано | Та же проблема: просто `userId` / `companyId` projection | Убрать слой |
| `src/features/help-center/model/ports/help-center-current-user.ts`<br>`src/features/help-center/model/adapters/help-center-current-user.mapper.ts`<br>`src/pages/dashboard/help-center/model/adapters/help-center-current-user.auth-adapter.ts` | Не оправдано | Дважды решается одна и та же tiny-проекция `spec` | Оставить один локальный selector или прямое чтение пользователя |
| `src/features/auth/model/ports/auth-page-forms.port.ts`<br>`src/features/auth/model/adapters/auth-page-forms.adapter.ts` | Не оправдано | Реестр form-компонентов без новой семантики, фактически сложный re-export | Заменить на обычный public barrel |
| `src/features/integrations/model/ports/integrations-current-user-role.port.ts`<br>`src/features/integrations/model/adapters/integrations-current-user-role.auth-adapter.ts` | Не оправдано | Только `role ?? null` | Убрать слой |
| `src/features/integrations/model/ports/integrations-auth-error.port.ts`<br>`src/features/integrations/model/adapters/integrations-auth-error.auth-adapter.ts` | Не оправдано | Обертка над `formatErrorMessage` плюс type cast | Импортировать исходную функцию напрямую |
| `src/features/upload-meeting/model/ports/upload-meeting-current-user.port.ts`<br>`src/features/upload-meeting/model/adapters/upload-meeting-current-user.auth-adapter.ts` | Не оправдано | Adapter лишь возвращает `useCurrentUser()` | Упростить до прямого использования |
| `src/features/projects/model/ports/projects-company-users.port.ts`<br>`src/features/projects/model/adapters/projects-company-users.company-adapter.ts` | Не оправдано | Port уже зависит от generated Kubb types, adapter лишь переупаковывает `useListCompanyUsers` | Экспортировать сам hook или узкий selector без port-layer |
| `src/features/meetings/model/adapters/meeting-chat-access-token.auth-adapter.ts`<br>`src/features/meetings/hooks/meeting-recorder-access-token.port.ts`<br>`src/features/meetings/hooks/meeting-recorder-access-token.auth-adapter.ts` | Не оправдано | Один и тот же доступ к auth token завернут в несколько tiny-слоев | Оставить один общий helper/selectors |

Отдельный показательный кейс:

- [src/features/company/model/api/use-list-company-users.ts](./src/features/company/model/api/use-list-company-users.ts)
  содержит `isCompanyUsersResponse`, хотя Kubb уже дает строгий `CompanyUserDTO[]`.
  Это хороший пример избыточного runtime-guard поверх strong generated contract.

### 2. Частично оправдано, но это schema-gap shield, а не нормальный конечный дизайн

Эти слои существуют не “потому что abstraction хорошая”, а потому что OpenAPI/Kubb сейчас местами слишком слабые.

| Файлы | Вердикт | Почему | Что делать |
| --- | --- | --- | --- |
| `src/features/company/model/mappers/company-member.mappers.ts` | Частично оправдано | Реально лечит слабый `CompanyDTO.members`, но в одном месте смешаны transport-healing, domain mapping и fallback-эвристики | Сохранить boundary, но после исправления схемы сузить mapper до чистого `dto -> domain` |
| `src/features/meetings/model/ports/meeting-form-dialog-dependencies.port.ts`<br>`src/features/meetings/model/adapters/meeting-form-dialog-dependencies.features-adapter.ts` | Частично оправдано | Shield над слабыми project/meeting user responses, но port закрепляет permissive `unknown`-поверхность как контракт feature | После фикса OpenAPI заменить на narrow generated/domain types, parser оставить только на boundary |
| `src/features/meetings/model/ports/edit-review-project-users.port.ts`<br>`src/features/meetings/model/adapters/edit-review-project-users.projects-adapter.ts` | Частично оправдано | Есть реальная нормализация в `ProjectAssignee`, но исходный port снова размазывает weak record-shape | Сохранить только нормальный mapper, удалить permissive record contract после усиления схемы |
| `src/features/share/model/ports/share-api.port.ts`<br>`src/features/share/model/adapters/share-api.shared-adapter.ts` | Частично оправдано | В OpenAPI endpoint описан крайне неудобно: `GET` с `requestBody` и path params для email-share; ручной слой здесь частично компенсирует странный transport contract | Лечить схему endpoint-а, затем переводить request/response типы на generated contracts |

Сюда же относятся соседние ручные boundary-слои вне каталогов `ports/adapters/mappers`:

- [src/features/auth/model/api/users/list-users-response.ts](./src/features/auth/model/api/users/list-users-response.ts)
  оправдан как parser, потому что `/api/v1/auth/users/` в Kubb сейчас `unknown`
- [src/features/projects/model/types/index.ts](./src/features/projects/model/types/index.ts) + [src/features/projects/model/api/use-project-users.ts](./src/features/projects/model/api/use-project-users.ts)
  компенсируют слабый `GetApiV1ProjectUserProjectIdQueryResponse`
- [src/features/notifications/model/notification-dialog-adapter.ts](./src/features/notifications/model/notification-dialog-adapter.ts)
  это тяжелый, но сейчас оправданный parser, потому что `/api/v1/notifications/` в Kubb = `unknown`
- [src/pages/dashboard/meeting/view/model/modules/meeting-details-mapper.ts](./src/pages/dashboard/meeting/view/model/modules/meeting-details-mapper.ts)
  частично оправдан из-за слабого `MeetingDTO.members`

Вывод по этой группе:

- оставлять такой слой можно
- но только как один boundary-parser / mapper рядом с API
- нельзя превращать это в каскад из `unknown -> local permissive DTO -> port -> adapter -> hook -> page`

### 3. Оправдано и полезно

Это нормальные мапперы и адаптеры, которые меняют семантику данных или локализуют реальные технические границы.

| Файлы | Вердикт | Почему | Что делать |
| --- | --- | --- | --- |
| `src/features/company/model/mappers/company-page.mappers.ts` | Оправдано | Чистый `domain -> UI cards` mapper, не дублирует transport | Оставить |
| `src/features/meetings/model/mappers/chat-tree.ts` | Оправдано | Нормализует комментарии, HTML-quote payload, tree mutation semantics | Оставить |
| `src/features/meetings/model/mappers/meeting-summary.ts` | Оправдано | Реальное преобразование transcript chunks в UI rows и обратно | Оставить |
| `src/features/meetings/model/mappers/transcript.ts` | Оправдано | Чистые presentation helpers | Оставить |
| `src/features/notifications/modules/settings-notifications/model/notification-settings-adapter.ts` | Оправдано | Адаптирует typed notification settings DTO в UI toggle state и payload semantics | Оставить, но со временем упростить импорты через direct generated Kubb contracts |
| `src/features/meetings/model/api/chat/chat-query-adapter.ts` | Оправдано | Это не boilerplate, а реальный адаптер между websocket event model и TanStack Query cache | Оставить |
| `src/pages/dashboard/settings/model/form/adapter.ts` | Оправдано | Простой, но корректный `entity -> form values` mapper | Оставить |

### 4. Нейтральные boundary shims

Эти файлы не являются основной проблемой `kubb-first`. Они в основном служат import-boundary/re-export слоями.

| Файлы | Вердикт | Почему | Что делать |
| --- | --- | --- | --- |
| `src/app/model/adapters/feature-auth-refresh.ts`<br>`src/app/model/adapters/feature-auth-user-query.ts`<br>`src/app/model/adapters/feature-auth.ts` | Нейтрально | Root-level re-export boundary | Можно оставить, если проекту нужен жесткий import contract |
| `src/app/providers/Router/model/adapters/router-current-user.feature-adapter.ts`<br>`src/app/providers/Router/model/adapters/router-dashboard-pages.pages-adapter.ts`<br>`src/app/providers/Router/model/adapters/router-pages-utils.pages-adapter.ts`<br>`src/app/providers/Router/model/adapters/router-session.app-adapter.ts` | Нейтрально | Router shims, не про Kubb | Оставить или сократить по вкусу |
| `src/app/providers/Theme/model/adapters/theme-provider-context.shared-adapter.ts` | Нейтрально | Shared provider boundary | Оставить |
| `src/app/providers/layout/model/adapters/layout-notifications.feature-adapter.ts`<br>`src/app/providers/layout/model/adapters/layout-session.app-adapter.ts` | Нейтрально | Простые feature/app shims | Оставить |
| `src/pages/utils/auth/model/adapters/feature-auth.ts` | Нейтрально | Pages-layer re-export | Оставить |
| `src/features/dashboard/modules/dashboard-shell-adapter.ts` | Нейтрально | Re-export shared UI shell | Оставить или заменить прямым импортом |
| `src/features/participants/model/ports/participants-i18n.port.ts`<br>`src/features/participants/model/adapters/participants-i18n.shared-adapter.ts`<br>`src/features/participants/model/ports/participants-role-labels.port.ts`<br>`src/features/participants/model/adapters/participants-role-labels.shared-adapter.ts` | Нейтрально | Boundary к i18n/shared role utils, не связана с Kubb | Можно оставить, если есть сознательная feature isolation policy |
| `src/features/upload-meeting/model/ports/upload-meeting-shared.port.ts`<br>`src/features/upload-meeting/model/adapters/upload-meeting-shared.shared-adapter.ts` | Нейтрально | Thin boundary к request client + i18n; архитектурно допустимо, но ценность умеренная | Упростить при следующем рефакторинге, если isolation policy не обязательна |
| `src/features/integrations/model/ports/integrations-project-info-header.port.ts`<br>`src/features/integrations/model/adapters/integrations-project-info-header.projects-adapter.ts` | Нейтрально | UI-level composition boundary, не про transport | Можно оставить |
| `src/shared/ui/Editable/model/adapters/editable-shared.shared-adapter.ts`<br>`src/shared/ui/FileUpload/model/adapters/file-upload-shared.shared-adapter.ts`<br>`src/shared/ui/MediaPlayer/model/adapters/media-player-shared.shared-adapter.ts`<br>`src/shared/ui/animate-ui/primitives/texts/counting-number-in-view-adapter.ts` | Нейтрально | Internal shared-ui shims, не проблема `kubb-first` | Оставить |

### 5. Отдельно проблемный слой, хотя он не про Kubb напрямую

| Файл | Вердикт | Почему | Что делать |
| --- | --- | --- | --- |
| `src/pages/dashboard/model/adapters/feature-internals.ts` | Архитектурно спорно | Это page-level super-barrel с большим количеством exports; такой файл закрепляет широкую связность и поддерживает god-hook/page orchestration стиль | Разбить на smaller page contracts или импортировать feature public APIs напрямую там, где они реально нужны |

## Общие паттерны проблемы по проекту

### 1. Compatibility-first вместо kubb-first

Сейчас проект в основном опирается на [src/shared/api/schema-compat.ts](./src/shared/api/schema-compat.ts), а не на generated imports напрямую.

Последствия:

- generated Kubb contracts перестают быть очевидным single source of truth
- локальные слои легче начинают дублировать типы и формы данных
- feature-код чаще строится вокруг старых `ApiSchemas` и permissive casting

### 2. Generated `plugin-zod` фактически не используется

Вне generated tree импортов `@/shared/api/kubb/zod` сейчас нет.

Последствия:

- когда runtime validation действительно нужна, проект пишет свой parser вручную
- из-за этого часто появляются local DTO clones и ad hoc guards
- `kubb-first` останавливается на уровне types/hooks и не доходит до runtime boundary

### 3. Weak schema gaps размазываются по feature-слоям

Наиболее заметные зоны:

- `/api/v1/auth/users/`
- `/api/v1/notifications/`
- `/api/v1/project-user/{project_id}/`
- `/api/v1/meeting-user/{meeting_id}/`
- `CompanyDTO.members`
- `MeetingDTO.members`
- share-email endpoint в OpenAPI

Последствия:

- появляются permissive `Record<string, unknown>` interfaces
- один и тот же shape лечится в нескольких местах
- page hooks и feature hooks начинают сами парсить transport

### 4. Trivial adapters часто скрывают не архитектуру, а недостаточную локальность

Часто слой существует только потому, что:

- компонент не хочет импортировать `useCurrentUser`
- feature не хочет импортировать `useAuthStore`
- нужен “минимальный контракт”, но он состоит из одного поля

Последствия:

- больше файлов и indirection
- меньше пользы от public API feature
- выше шанс получить “service layer ради service layer”

### 5. God hooks подталкивают к появлению permissive adapters

Особенно заметно в `meetings`.

Когда page/model hooks хотят вернуть большой orchestration-bundle, вокруг них начинают расти:

- permissive dependency adapters
- weak port contracts
- local helper-типы под “все возможные shape-ы”

Следствие:

- transport-проблема и UI orchestration смешиваются
- вместо одного boundary parser получаем много мелких слоев

## Что именно означает `kubb-first` для этого проекта

С учетом текущего устройства репозитория, `kubb-first` здесь должен означать следующее.

### 1. Если generated contract строгий, ему доверяем

Если Kubb уже дает конкретный type/schema:

- не пишем поверх него `isXResponse`
- не создаем свой permissive DTO
- не создаем `port`, который просто повторяет тот же shape

Пример:

- `use-list-company-users.ts` должен работать от generated `CompanyUserDTO[]` без дополнительного runtime-guard

### 2. Если generated contract слабый, лечим его один раз на boundary

Если Kubb генерирует `unknown` или `catchall(z.any())`:

- допускается один parser/mapper рядом с API или transport boundary
- этот parser не должен разносить permissive shape дальше по feature

Правильный стиль:

- `query -> select/parser -> narrow domain/form/ui model`

Неправильный стиль:

- `query -> unknown DTO clone -> port -> adapter -> helper -> hook`

### 3. `plugin-zod` использовать там, где runtime validation реально нужна

Сейчас generated zod не используется вообще.

Нормальный сценарий:

- если endpoint уже хорошо описан в OpenAPI, использовать generated `zod` schema как runtime boundary
- если schema weak, generated `zod` покажет это честно; тогда:
  - либо чинить OpenAPI
  - либо писать один feature-local parser поверх generated weak boundary

### 4. `ports` должны жить только на реальной границе

Оправданные случаи:

- websocket
- request client
- storage
- i18n
- shared platform/UI primitive

Неоправданные случаи:

- “получить access token”
- “получить current user id”
- “превратить `user.company_id` в `companyId`”

### 5. `mappers` должны менять смысл данных, а не просто форму ради формы

Оставляем:

- `dto -> domain`
- `domain -> form`
- `domain -> ui cards`
- transport event -> query cache state

Убираем:

- mapper, который просто копирует поля 1:1 без narrowing или новой семантики

### 6. Текущий `plugin-react-query` стиль остается как есть

Этот аудит не предлагает менять текущий паттерн интеграции generated query/mutation primitives.

Фокус только на том, чтобы:

- формы, zod-boundaries и локальные transport-healing слои строились поверх текущего codegen
- новые feature-слои не дублировали уже существующие generated contracts

### 7. Zustand здесь не решение transport-типов

Zustand может помочь убрать часть orchestration из god hooks, но:

- он не должен хранить server state вместо TanStack Query
- он не должен подменять RHF form state
- он не должен становиться местом для еще одного слоя “ручных DTO”

Его нормальная роль:

- client-only flow state
- wizard/dialog state
- transient orchestration state

## Практические шаги по упрощению

### Short term

1. Удалить trivial adapters/ports из группы `Не оправдано`.
2. Убрать `isCompanyUsersResponse` из `use-list-company-users.ts`.
3. Перестать создавать новые local DTO/port clones там, где generated Kubb type уже конкретный.
4. Для новых runtime-boundary случаев сначала смотреть на `src/shared/api/kubb/zod`, а не писать parser с нуля.

### Mid term

1. Локализовать schema-gap shields рядом с API hooks:
   - `auth users`
   - `notifications`
   - `project users`
   - `meeting users`
2. Начать вытеснять permissive contracts из `meetings` adapters в narrow domain types.
3. Разбить `src/pages/dashboard/model/adapters/feature-internals.ts`.

### Long term

1. Усилить OpenAPI для слабых endpoint-ов и полей:
   - `CompanyDTO.members`
   - `MeetingDTO.members`
   - `/api/v1/auth/users/`
   - `/api/v1/notifications/`
   - `/api/v1/project-user/{project_id}/`
   - `/api/v1/meeting-user/{meeting_id}/`
   - share-email endpoint semantics
2. После этого:
   - удалять boundary parsers, которые были лишь schema-gap shield
   - постепенно уменьшать зависимость от `schema-compat`
3. Когда проект будет готов к следующему шагу:
   - разрешать больше direct generated imports в feature-local code вместо legacy compat aliases

## Итог

В проекте есть и полезные `mappers/adapters`, и заметный слой лишней сервисной абстракции.

Главное наблюдение:

- лишние слои чаще всего не создают новую бизнес-ценность
- они появляются там, где либо:
  - Kubb уже достаточно строгий, но ему не доверяют
  - OpenAPI слабый, и проблема лечится не в одном boundary, а размазывается по feature
  - page/god-hook orchestration требует слишком permissive dependency surfaces

Поэтому для этого репозитория правильный `kubb-first` подход выглядит так:

- доверять generated contracts там, где они уже сильные
- использовать generated `zod` или один parser на boundary там, где schema слабая
- убирать trivial `ports/adapters`
- сохранять только те `mappers/adapters`, которые реально меняют semantics данных или локализуют настоящую внешнюю границу
