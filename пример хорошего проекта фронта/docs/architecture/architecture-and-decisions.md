# Архитектура И Решения По Kubb

Обновлено: 2026-03-24
Исходный план: `docs/rpd.refactoring.md`
Связанные документы:

- `docs/kubb/migration-register.md`
- `docs/kubb/generated-query-usage-rules.md`
- `docs/kubb/post-migration-contract.md`

## Назначение

Этот документ фиксирует основные концепции, решения, компромиссы и правила реализации, лежащие в основе рефакторинга API-слоя на базе Kubb.

Он намеренно написан не как короткий статус-отчет, а как подробный журнал архитектурных решений, чтобы его потом можно было почти без переписывания адаптировать для документации в VitePress.

Задача документа:

- объяснить, какие архитектурные идеи были приняты;
- зафиксировать, какие конкретные решения были реализованы в коде;
- показать, почему именно эти решения были выбраны;
- описать, какие проблемы они решают;
- отдельно перечислить, от каких идей сознательно отказались;
- зафиксировать, что осталось отложенным.

## Модель Верхнего Уровня

После рефакторинга API-слой устроен как набор явных уровней ответственности:

1. `src/shared/api/schema/main.yaml` является источником API-контракта.
2. `kubb.config.ts` определяет, как из этого контракта генерируется код.
3. `src/shared/api/kubb/**` является сгенерированным инфраструктурным слоем, а не продуктовым кодом.
4. `src/shared/api/request-client.ts` является единой runtime-прослойкой transport-уровня.
5. `src/shared/api/query-key-utils.ts` и feature-level фабрики query keys определяют правила совместимости кеша.
6. Feature-level wrappers остаются там, где приложению по-прежнему нужны доменная семантика, парсинг, orchestration или явный cache contract.

Это означает, что проект не рассматривает Kubb как полную замену feature API-модулей. Вместо этого Kubb используется как основа для transport- и query-примитивов, а доменное поведение остается в feature-коде там, где оно действительно нужно.

## Основные Концепции И Решения

### 1. OpenAPI является источником правды для transport-контрактов

Решение:

- OpenAPI-схема в `src/shared/api/schema/main.yaml` считается основным источником правды для request shape, response shape, path params, query params и generated API surface.

Почему:

- Контракты запросов и ответов не должны вручную дублироваться по feature-хукам.
- Ручные сигнатуры endpoint-ов со временем расходятся с backend-контрактом.
- При изменении backend generated artifacts должны обновляться автоматически и предсказуемо.

Что изменилось:

- Новые и измененные маршруты сначала описываются в схеме.
- После этого Kubb генерирует:
  - transport client functions;
  - TanStack Query hooks и query options;
  - transport types;
  - Zod schemas.

Показательные примеры:

- `src/shared/api/schema/main.yaml`
- `src/shared/api/kubb/client/getApiV1ThreadsByUserUserId.ts`
- `src/shared/api/kubb/client/getApiV1CredProviderExists.ts`

Практический эффект:

- Теперь transport API surface выводится из контракта, а не накапливается как набор вручную написанных endpoint-оберток.

### 2. Сгенерированный код является инфраструктурой, а не продуктовым API

Решение:

- `src/shared/api/kubb/**` рассматривается как generated infrastructure.
- UI-код не должен напрямую зависеть от generated operation names, если в проекте уже существует доменный feature-wrapper.

Почему:

- Generated names ориентированы на transport-уровень и часто хуже читаются в продуктовом коде.
- UI не должен быть жестко привязан к именам OpenAPI-операций, если feature уже предоставляет стабильный доменный API.

Что изменилось:

- Generated code стал базовым строительным блоком под feature-wrapper-ами.
- При этом feature-модули продолжают экспортировать доменно понятные API, например:
  - `useCurrentUser`
  - `useListCompanyUsers`
  - `useDeleteMeeting`

Показательные примеры:

- `src/features/auth/model/api/users/use-current-user.ts`
- `src/features/company/model/api/use-list-company-users.ts`
- `src/features/meetings/model/api/use-delete-meeting.ts`

Практический эффект:

- Generated surface повысил корректность и согласованность, но продуктовый код по-прежнему читается в доменных терминах.

### 3. Единая runtime-прослойка transport-уровня должна существовать вне generated output

Решение:

- `src/shared/api/request-client.ts` является единой runtime-границей transport-уровня.
- Этот файл расположен вне `src/shared/api/kubb/**`.

Почему:

- Generated output очищается и пересоздается Kubb.
- Runtime-код не должен исчезать при каждой генерации.
- Приложению нужна одна консистентная точка для обработки auth headers, cookie behavior, body encoding, error normalization и unauthorized flow.

Что изменилось:

- Legacy runtime-логика, ранее разбросанная по generated и соседнему коду, была собрана в `request-client.ts`.
- Эта transport boundary теперь отвечает за:
  - `baseURL`;
  - сериализацию query params;
  - работу с JSON и form body;
  - добавление `Authorization` для защищенных маршрутов;
  - cookie-based credentials;
  - нормализацию transport errors;
  - обработку 401 и unauthorized notifications.

Показательный пример:

- `src/shared/api/request-client.ts`

Определение:

В рамках этого проекта под transport-кодом понимается низкоуровневая HTTP-механика:

- сборка request URL;
- сериализация `params`;
- выбор и нормализация headers;
- подстановка токена;
- выбор режима credentials;
- сериализация request body;
- отправка HTTP-запроса;
- разбор ответа;
- нормализация transport errors.

Практический эффект:

- Feature-хуки больше не обязаны заново собирать transport-детали вокруг каждого endpoint-а.

### 4. Public и auth transport должны быть отдельными runtime-понятиями

Решение:

- Runtime-слой хранит два явных клиента:
  - `kubbPublicRequestClient`
  - `kubbAuthRequestClient`

Почему:

- Защищенные и публичные маршруты ведут себя по-разному.
- Public flow, такие как login, signup, password recovery и refresh, не должны требовать access token.
- Защищенные маршруты, наоборот, должны добавлять `Authorization` и участвовать в unauthorized handling.

Что изменилось:

- `request-client.ts` экспортирует отдельные public и auth clients.
- Default generated client резолвится в public client.
- Feature-wrapper-ы явно передают auth client для защищенных запросов.

Показательный пример:

- `src/shared/api/request-client.ts`

Практический эффект:

- Public flow остаются публичными.
- Защищенные запросы оформлены явно.
- Проект не использует скрытые эвристики, которые пытаются угадывать security-модель маршрута во время выполнения.

### 5. Generated clients и hooks должны использовать кастомный runtime client

Решение:

- В `kubb.config.ts` и `pluginClient`, и `pluginReactQuery` настроены на использование `src/shared/api/request-client.ts` через `importPath`.

Почему:

- Generated artifacts должны работать через ту же transport-логику, что и остальная часть приложения.
- Если generated и handwritten код используют разные transport-подходы, проект быстро снова станет несогласованным.

Что изменилось:

- Generated client functions теперь импортируют кастомный request client.
- Generated hooks и query options используют ту же модель request config.

Показательные примеры:

- `kubb.config.ts`
- `src/shared/api/kubb/client/postApiV1AuthLoginAccessToken.ts`

Практический эффект:

- Transport behavior централизован и работает одинаково и в codegen-слое, и в ручном коде.

### 6. Default generated transport по умолчанию должен оставаться public

Решение:

- `default export` из `src/shared/api/request-client.ts` — это `kubbPublicRequestClient`.

Почему:

- Generated Kubb clients используют default imported client, если явный override не передан.
- Если сделать default auth-based, public routes станут неудобными или потенциально некорректными.

Что изменилось:

- Защищенные wrappers теперь явно передают auth config.
- Public flow могут использовать generated functions без access token по умолчанию.

Показательные примеры:

- `src/shared/api/request-client.ts`
- `src/features/auth/model/api/login/use-login.ts`
- `src/features/auth/model/api/register/use-register.ts`

Практический эффект:

- Generated layer имеет безопасный default для public routes, а protected routes остаются явными.

### 7. Feature-wrapper-ы классифицируются по ответственности, а не по факту генерации

Решение:

- Feature-wrapper-ы были разделены на три класса:
  - класс A: direct или near-direct generated usage;
  - класс B: thin feature wrapper поверх generated primitives;
  - класс C: manual orchestration должна остаться.

Почему:

- Часть wrappers содержала только transport boilerplate и могла быть безопасно упрощена.
- Часть wrappers все еще владела доменным именованием, парсингом или query policy.
- Часть wrappers управляла настоящей cache choreography и не могла быть заменена raw generated hooks без риска регрессии.

Что изменилось:

- В проекте были явно задокументированы правила, когда wrapper должен остаться, а когда может сократиться.

Показательные документы:

- `docs/kubb/generated-query-usage-rules.md`
- `docs/kubb/migration-register.md`

Практический эффект:

- Рефакторинг стал воспроизводимым и проверяемым, а не субъективным.

### 8. Generated query primitives стали default-подходом для простых reads

Решение:

- Low-risk и medium-risk read-модули теперь по умолчанию строятся на generated `queryOptions` или generated hooks под тонкими wrappers.

Почему:

- Ручные `queryFn`-обертки дублировали один и тот же transport/query boilerplate.
- Generated query options уже знают:
  - путь endpoint-а;
  - params;
  - response shape;
  - работу с AbortSignal.

Что изменилось:

- Многие wrappers теперь используют generated query primitives, а вручную оставляют только:
  - доменные имена;
  - `enabled`;
  - `select`;
  - parsing;
  - `staleTime`;
  - feature-local error formatting.

Показательные примеры:

- `src/features/auth/model/api/users/current-user-query-options.ts`
- `src/features/company/model/api/use-list-company-users.ts`
- `src/features/ai-chat/model/api/use-get-thread-messages.ts`
- `src/features/notifications/model/api/use-notifications-query.ts`

Как было:

- ручной `queryKey`;
- ручной `queryFn`;
- явный вызов endpoint-а;
- явный `response.data` unwrap.

Как стало:

- generated `get...QueryKey(...)` или `get...QueryOptions(...)`;
- wrapper оставляет только feature-поведение.

Практический эффект:

- Read-hooks стали короче и согласованнее, не потеряв доменной семантики.

### 9. Простые writes должны использовать generated mutation primitives

Решение:

- Simple mutation flows переведены на generated mutation hooks там, где нет сложной cache choreography.

Почему:

- Ручные `useMutation({ mutationFn })` нередко существовали только ради вызова generated client function и unwrap-а `response.data`.
- Такой шаблон повторял transport boilerplate без добавления реального feature-поведения.

Что изменилось:

- Mutation-wrapper-ы теперь оставляют только:
  - доменно понятные названия функций;
  - `onSuccess` и `onError` side effects;
  - UI error formatting;
  - query invalidation там, где она нужна.

Показательные примеры:

- `src/features/auth/model/api/login/use-login.ts`
- `src/features/projects/model/api/use-create-project.ts`
- `src/features/projects/model/api/use-update-project.ts`
- `src/features/notifications/model/api/use-archive-notification.ts`

Практический эффект:

- Проект теперь различает mutation transport и mutation behavior, и вручную сохраняет только второе там, где это действительно нужно.

### 10. Сложное cache behavior должно оставаться manual по замыслу

Решение:

- Модули, которые владеют optimistic updates, rollback snapshots, predicate-based invalidation или multi-query orchestration, остаются manual.

Почему:

- Generated hooks не могут безопасно заменить сложную cache-логику без риска поведенческой регрессии.
- В таких модулях coordination кеша является не incidental boilerplate, а реальным продуктовым поведением.

Что изменилось:

- Transport-фрагменты внутри таких модулей были упрощены там, где это возможно.
- Слой orchestration остался явным и ручным.

Показательные примеры:

- `src/features/meetings/model/api/use-delete-meeting.ts`
- `src/features/meetings/model/api/use-update-meeting.ts`
- `src/features/projects/model/api/use-delete-project.ts`

Практический эффект:

- Миграция убрала шум, не “сплющив” важное поведение приложения.

### 11. Совместимость query keys является частью application contract

Решение:

- Совместимость query keys принадлежит приложению и не делегируется полностью generated defaults.

Почему:

- В проекте уже существовали manual predicates и invalidate-утилиты.
- Во время миграции generated key format и legacy key format должны были безопасно сосуществовать.

Что изменилось:

- `src/shared/api/query-key-utils.ts` теперь понимает и generated-style, и legacy-style query keys.
- Feature-level query key factories продолжают определять cache contract.

Показательные примеры:

- `src/shared/api/query-key-utils.ts`
- `src/features/meetings/model/api/meeting-query-keys.ts`
- `src/features/projects/model/api/project-query-keys.ts`

Практический эффект:

- `invalidateQueries`, `setQueryData` и predicate matching продолжили корректно работать и во время миграции, и после нее.

### 12. Ручные типы должны описывать доменные формы, а не дублировать transport-контракты

Решение:

- Transport types по возможности должны приходить из generated Kubb output.
- Handwritten types должны оставаться только там, где приложение намеренно преобразует transport data в другую domain- или UI-shape.

Почему:

- Ручное дублирование transport-контрактов повышает риск дрейфа и стоимость поддержки.
- При этом domain mapping остается легитимным ручным кодом, если он действительно выражает feature-модель.

Что изменилось:

- Path/query/request/response DTO types теперь в большей степени берутся из `src/shared/api/kubb/types`.
- Parsing и mapping остаются там, где DTO преобразуются в приложение-дружественные структуры.

Показательные примеры:

- `src/features/company/model/mappers/company-member.mappers.ts`
- `src/features/company/model/mappers/company-page.mappers.ts`
- `src/features/ai-chat/model/api/use-get-thread-messages.ts`

Практический эффект:

- Приложение стало писать меньше transport-типов вручную, не теряя legitimate domain mapping code.

### 13. Domain adapters сохраняют ценность даже при generated transport

Решение:

- Adapters и mappers не удалялись только потому, что transport moved to codegen.

Почему:

- Mapper или adapter — это не то же самое, что manual transport boilerplate.
- Многим модулям по-прежнему нужно:
  - нормализовать некорректные данные;
  - переводить DTO в UI-модели;
  - собирать feature-facing return contract;
  - локализовывать error handling.

Что изменилось:

- Механическая transport-работа сократилась.
- Настоящая domain adaptation осталась явной.

Показательные примеры:

- `src/features/auth/model/api/users/use-current-user.ts`
- `src/features/notifications/model/api/use-notifications-query.ts`
- `src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts`

Практический эффект:

- Миграция убрала шум, не размыв feature boundaries.

### 14. Auth- и public-overrides должны быть стандартизованы, а не повторяться вручную

Решение:

- Для generated Kubb calls были добавлены shared helper configs:
  - `kubbAuthClientConfig`
  - `kubbAuthHookClientOptions`
  - `kubbPublicClientConfig`
  - `kubbPublicHookClientOptions`

Почему:

- Во многих wrappers повторялись одни и те же config objects:
  - `{ client: kubbAuthRequestClient }`
  - `{ client: { client: kubbAuthRequestClient } }`
  - и их public-аналог
- Это создавало визуальный шум и усложняло дальнейшие рефакторинги.

Что изменилось:

- Простые inline client overrides были заменены на shared config helpers.

Показательный пример:

- `src/shared/api/kubb-client-config.ts`

Показательные потребители:

- `src/features/company/model/api/use-list-company-users.ts`
- `src/features/ai-chat/model/api/use-get-thread-messages.ts`
- `src/features/auth/model/api/login/use-login.ts`
- `src/features/auth/model/api/refresh-token/use-refresh-token.ts`

Практический эффект:

- Разделение public и auth transport осталось явным, но повторяющийся конфигурационный шум заметно сократился.

### 15. Public auth-flow должны оставаться public даже при несовершенной схеме

Решение:

- Публичные auth-flow явно используют public client.

Почему:

- Login, signup, password recovery и reset-password flow не должны требовать access token.
- Refresh во frontend runtime рассматривается как cookie-driven public transport call, даже несмотря на то, что текущая OpenAPI-схема помечает его как bearer-protected.

Что изменилось:

- Public auth-flow теперь используют public client явно или через shared helpers.

Показательные примеры:

- `src/features/auth/model/api/login/use-login.ts`
- `src/features/auth/model/api/register/use-register.ts`
- `src/features/auth/model/api/password-recovery/use-password-recovery.ts`
- `src/features/auth/model/api/refresh-token/use-refresh-token.ts`
- `src/app/providers/Router/AuthInitializer.tsx`

Практический эффект:

- Frontend runtime сохраняет корректное поведение даже там, где схема пока содержит рассинхрон.

### 16. Генерация должна быть воспроизводимой и безопасной

Решение:

- Генерационный pipeline задокументирован и должен проходить в таком порядке:
  1. `pnpm exec kubb generate --config kubb.config.ts`
  2. `pnpm run typecheck`
  3. `pnpm run build`

Почему:

- Codegen-рефакторинг считается стабильным только тогда, когда он воспроизводим с нуля.

Что изменилось:

- Связанные scripts и docs были приведены в соответствие с реальным Kubb-based flow.
- Legacy assumptions о генерации были убраны или явно помечены как deprecated.

Показательные документы:

- `docs/kubb/post-migration-contract.md`
- `docs/kubb/api-layer-release-readiness.md`

Практический эффект:

- Codegen-path теперь рассматривается как штатный инженерный workflow, а не как разовая ремонтная процедура.

## Какие Идеи Были Явно Отклонены

### Миграция на axios

Отклоненное решение:

- Заменить кастомный fetch runtime на axios как основной transport для Kubb.

Почему отказались:

- В проекте уже был рабочий fetch-based runtime с явным auth/public split.
- Стоимость миграции не оправдывалась ожидаемой пользой.
- Такой переход добавил бы новые moving parts, не решая реальной архитектурной проблемы.

Итог:

- Fetch-based runtime остался официальной transport boundary.

### Удаление всех feature wrappers

Отклоненное решение:

- Перевести продуктовый код напрямую на raw generated Kubb hooks во всех местах.

Почему отказались:

- Это протащило бы transport-oriented naming в UI-код.
- Это ослабило бы domain boundaries.
- Это не сохранило бы сложное cache behavior внутри feature-модулей.

Итог:

- Wrappers остаются там, где они действительно приносят пользу.

### Сделать auth transport generated-default для всего слоя

Отклоненное решение:

- Использовать auth transport как client по умолчанию для всего generated code.

Почему отказались:

- Public auth-flow стали бы сложнее или просто некорректны.
- Публичные маршруты не должны зависеть от наличия access token.

Итог:

- Public остается generated-default client.
- Auth остается явным там, где он действительно нужен.

## Отложенные Вопросы

### 1. Циклические зависимости через feature barrels

Отложенная проблема:

- Некоторые feature root barrels по-прежнему создают циклические import paths, особенно вокруг `projects` и `meetings`.

Показательные примеры:

- `src/features/projects/model/api/use-delete-project.ts`
- `src/features/meetings/index.ts`
- `src/features/projects/index.ts`

Почему отложено:

- Это реальный технический долг, но он не является ядром Kubb-миграции.
- Его лучше исправлять отдельным проходом, чтобы codegen-рефакторинг оставался обзорным и проверяемым.

### 2. Рассинхрон контракта refresh route

Отложенная проблема:

- Frontend трактует refresh как cookie-driven public flow, тогда как схема сейчас помечает `/api/v1/auth/token/refresh/` как bearer-protected route.

Показательный пример:

- `src/shared/api/schema/main.yaml`

Почему отложено:

- Runtime behavior приложения уже корректно.
- Исправлять нужно сам контракт схемы и его согласование с backend, а не ломать текущий auth bootstrap во frontend.

## Паттерны “Было / Стало”

### Паттерн A: ручной query boilerplate заменяется на generated query options

Было:

- ручной `queryKey`;
- ручной `queryFn`;
- ручной вызов endpoint-а;
- ручной `response.data` unwrap.

Стало:

- generated `get...QueryKey(...)` или `get...QueryOptions(...)`;
- wrapper оставляет только доменное поведение.

Показательные примеры:

- `src/features/auth/model/api/users/current-user-query-options.ts`
- `src/features/company/model/api/use-list-company-users.ts`

### Паттерн B: transport простой мутации переходит на generated mutation hooks

Было:

- `useMutation({ mutationFn })` существовал в основном для вызова generated или raw client function.

Стало:

- generated mutation hooks берут на себя transport;
- wrapper сохраняет side effects, error mapping и invalidation.

Показательные примеры:

- `src/features/auth/model/api/login/use-login.ts`
- `src/features/projects/model/api/use-create-project.ts`

### Паттерн C: сложная мутация сохраняет orchestration, но упрощает transport

Было:

- manual mutation transport и manual orchestration жили в одном модуле.

Стало:

- transport call упрощен или переведен на generated primitive;
- orchestration остается ручной.

Показательные примеры:

- `src/features/meetings/model/api/use-delete-meeting.ts`
- `src/features/projects/model/api/use-delete-project.ts`

## Итог

Kubb-миграция не ставила целью полностью заменить feature-level API-код на code generation.

Ее реальная архитектурная цель была гораздо точнее:

- OpenAPI владеет transport-контрактами;
- Kubb генерирует инфраструктуру из этих контрактов;
- `request-client.ts` владеет runtime transport behavior;
- feature-wrapper-ы остаются там, где они защищают доменный язык, parsing, cache contracts или orchestration;
- ручной код сокращается там, где он только дублировал transport/query механику;
- ручной код сохраняется там, где он выражает настоящее продуктовое поведение.

Именно это разделение и является основной стабильной моделью, которой должен следовать дальнейший API-development в репозитории.
