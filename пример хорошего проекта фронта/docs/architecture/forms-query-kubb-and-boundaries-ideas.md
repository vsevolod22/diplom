# Идеи для VitePress: формы, Query, Kubb, границы и service layers

> Обновлено: 2026-03-24.
> Этот документ не является финальной страницей документации. Это source backlog из концепций, проблем и решений, которые обсуждались при анализе проекта. Его задача — помочь разнести материал по нескольким новым или расширенным страницам в `vitepress-docs/docs/**`.

## 1. Зачем нужен этот документ

За последние задачи всплыло несколько связанных тем:

- большие god hooks и page orchestration;
- смешение server state, form state и client-only flow state;
- непоследовательная интеграция React Hook Form, Zod, TanStack Query и Kubb;
- избыточные `ports/adapters/mappers`;
- compatibility-first подход вокруг `schema-compat` вместо понятного `kubb-first`.

Каждая из этих тем слишком большая для одной статьи. Поэтому этот файл лучше понимать как набор будущих страниц и расширений для текущего VitePress-сайта.

## 2. Как использовать этот backlog

Каждая идея ниже содержит:

- что именно нужно объяснить;
- какую проблему она решает;
- какой набор решений стоит зафиксировать;
- какие реальные файлы проекта можно использовать как примеры;
- в какой раздел VitePress это лучше переносить.

Практически это значит:

- часть идей должна стать новыми страницами;
- часть — расширить уже существующие;
- часть — уйти в reference/checklist материал для review и code review policy.

## 3. Карта будущих страниц

### Архитектура

- расширить `architecture/data-flow-and-api.md`
- расширить `architecture/layers-and-boundaries.md`
- добавить страницу про ownership состояния:
  `architecture/state-ownership-rhf-query-zod-zustand.md`
- добавить страницу про `kubb-first` и API boundary:
  `architecture/kubb-first-and-api-boundaries.md`

### Cookbook

- расширить `cookbook/forms-dialogs-and-shared-ui.md`
- расширить `cookbook/integrate-api-query.md`
- добавить рецепт:
  `cookbook/edit-form-with-query-rhf-zod.md`
- добавить рецепт:
  `cookbook/reduce-god-hooks-and-prop-drill.md`

### Reference

- добавить glossary entry или отдельную страницу:
  `reference/anti-patterns-god-hooks-service-layers.md`
- добавить checklist:
  `reference/kubb-first-review-checklist.md`

### Features

- обновить `features/meetings.md`
- обновить `features/projects.md`
- обновить `features/company.md`
- при необходимости добавить краткий раздел про notifications как пример schema-gap boundary

## 4. Идея 1. Ownership состояния: кто чем владеет

### Суть идеи

Нужно явно зафиксировать правило ownership:

- TanStack Query владеет server state;
- React Hook Form владеет editable/ephemeral form state;
- Zod владеет validation и type boundary;
- Zustand владеет только client-only flow state.

### Почему это важно

Сейчас в проекте часть проблем возникает именно из-за нарушения этих границ:

- query data копируется в локальный `useState`;
- form orchestration засовывается в page-level hooks;
- server state местами начинает жить в store;
- transport parsing размазывается по UI и feature hooks.

### Что нужно объяснить на будущей странице

- почему серверные данные нельзя считать “просто еще одним local state”;
- почему RHF не должен хранить live query cache;
- почему Zod — это не только resolver для формы, но и boundary between raw input and parsed values;
- почему Zustand полезен, но только если не подменяет Query и RHF.

### Основные решения

1. Query хранит то, что пришло с сервера и должно синхронизироваться между экранами.
2. RHF хранит то, что пользователь прямо сейчас редактирует.
3. Zod определяет, как raw input превращается в валидный submit payload.
4. Zustand хранит transient flow state:
   - шаг wizard;
   - открытый dialog;
   - незавершенный recording flow;
   - локальные UI-флаги.

### На чем показать в коде

- хороший ownership-пример формы:
  `src/pages/dashboard/settings/model/form/settings-form.ts`
- плохой orchestration-пример:
  `src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts`
- похожий плохой пример:
  `src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts`
- store как признак ухода orchestration вверх:
  `src/features/meetings/model/store/meeting-user-role.store.ts`

### Куда переносить

- новая архитектурная страница про ownership состояния
- cookbook-страница про edit/create form flows

## 5. Идея 2. Что такое god hook и почему он опасен

### Суть идеи

Нужно отдельно описать anti-pattern god hook:

- один хук одновременно делает query, mutation, prefill формы, UI-флаги, навигацию, toast handling, dialog orchestration и сборку большого page contract

### Почему это важно

Этот паттерн уже есть в проекте и усиливает сразу несколько проблем:

- giant prop drill;
- широкую связность между page и children;
- трудность тестирования;
- лишние ререндеры;
- рост служебных adapter/port слоев;
- слабую локальность данных и логики.

### Основные решения

1. Разделять page orchestration и feature logic.
2. Не возвращать из хука “весь экран”.
3. Использовать `FormProvider` и `useFormContext` вместо глубокого prop drill для form data.
4. Часть client-only orchestration выносить в локальный store, а не в giant page-hook.
5. Данные для subtrees читать через `useWatch` / `useFormState` / узкие query hooks, а не протаскивать сверху огромный prop bag.

### На чем показать в коде

- `src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts`
- `src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts`
- `src/pages/dashboard/model/adapters/feature-internals.ts`
- `src/features/meetings/model/hooks/useMeetingFormEntities.ts`
- `src/features/projects/model/hooks/use-project-about-tab.ts`

### Куда переносить

- новая cookbook-страница `reduce-god-hooks-and-prop-drill`
- reference anti-pattern page
- частично в `features/meetings.md`

## 6. Идея 3. RHF + TanStack Query: правильные edit/create/search паттерны

### Суть идеи

Нужно дать отдельную практическую страницу не про “как вызвать useQuery”, а про то, как правильно соединять Query и RHF.

### Почему это важно

Именно здесь проект сегодня неоднороден:

- есть хороший паттерн через `values + keepDirtyValues`;
- есть ручной field-by-field prefill через `setValue(...)`;
- есть hooks, где query и form соединены неявно и императивно.

### Основные решения

#### Edit form

- получать server snapshot из Query;
- инициализировать форму через:
  - `values`, либо
  - `async defaultValues`, либо
  - `reset(mapped, { keepDirtyValues: true })`;
- после success сбрасывать форму от canonical server response;
- не перетирать dirty-поля background refetch-ем.

#### Create form

- начинать со статических `defaultValues`;
- reference data загружать отдельно через Query;
- submit делать через mutation;
- после success делать `reset()` или `reset(serverEcho)`.

#### Search / filter form

- RHF хранит transient filter controls;
- query key строится от committed filter state;
- lazy query запускать через `enabled` или `skipToken`;
- debounce делать вне TanStack Query.

### Что отдельно подчеркнуть

- использовать `useWatch` вместо broad `watch()`;
- держать подписки глубоко, где они реально нужны;
- не строить page-level mega-hook только ради формы;
- server errors мапить в RHF через `setError`.

### На чем показать в коде

- хороший текущий пример:
  `src/pages/dashboard/settings/model/form/settings-form.ts`
- прямой, но хрупкий prefill:
  `src/features/meetings/model/hooks/useMeetingPrefill.ts`
- page-level integration:
  `src/features/meetings/model/hooks/useMeetingSettingsDialogModel.ts`
- еще один flow:
  `src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts`

### Куда переносить

- расширить `cookbook/forms-dialogs-and-shared-ui.md`
- расширить `cookbook/integrate-api-query.md`
- добавить отдельный рецепт по edit forms

## 7. Идея 4. Zod как единый boundary для формы и transport

### Суть идеи

Нужно показать, что Zod в проекте должен быть не “просто resolver рядом с useForm”, а источником типов и boundary между сырой формой, transport payload и domain submit values.

### Почему это важно

Сейчас это правило не всегда явно проговаривается:

- часть payload shaping делается руками;
- есть ручные parsers там, где можно было бы использовать schema;
- generated `plugin-zod` почти не участвует в runtime boundary.

### Основные решения

1. Для формы задавать один schema boundary.
2. Использовать:
   - `z.input<typeof Schema>` для form/input values;
   - `z.output<typeof Schema>` для parsed submit values.
3. Делать coercion в schema, а не раскидывать `Number(...)`, `Boolean(...)`, `new Date(...)` по `onSubmit`.
4. Если transport-схема соответствует OpenAPI, использовать generated zod schema из Kubb.
5. Если transport-схема слабая, делать feature-local composition или один parser поверх generated weak boundary.

### На чем показать в коде

- текущие формы проекта на RHF + Zod
- generated schemas в `src/shared/api/kubb/zod/**`
- отсутствие их использования вне generated tree как симптом

### Куда переносить

- новая архитектурная страница про `kubb-first`
- cookbook-страница про формы и API boundary

## 8. Идея 5. `kubb-first`: что это реально значит для проекта

### Суть идеи

Нужно зафиксировать практическое значение `kubb-first`, а не оставлять его как абстрактный лозунг.

### Почему это важно

Сейчас проект уже использует Kubb, но не как очевидный single source of truth:

- generated hooks/types есть;
- generated zod тоже есть;
- но feature-код часто живет через `schema-compat`, local DTO clones и ручные runtime guards.

### Главный тезис

`kubb-first` в этом проекте не означает:

- “удалить все mappers”
- “перестать делать feature-level adaptation”
- “ломать текущую схему использования plugin-react-query”

`kubb-first` означает:

1. если generated contract строгий, ему доверяют;
2. если generated contract слабый, проблему лечат один раз на boundary;
3. новый слой нельзя добавлять поверх уже достаточного codegen;
4. transport-тип не нужно дублировать permissive локальным типом без причины.

### Основные решения

#### Когда generated contract strong

- не писать `isXResponse`;
- не создавать local DTO clone;
- не создавать trivial port над generated type.

#### Когда generated contract weak

- либо чинить OpenAPI;
- либо оставить один явный parser рядом с API hook;
- не разносить `unknown`-поверхность дальше по feature.

### На чем показать в коде

- strong contract:
  `src/shared/api/kubb/types/GetApiV1CompanyUserCompanyId.ts`
- weak contracts:
  `src/shared/api/kubb/types/GetApiV1AuthUsers.ts`
  `src/shared/api/kubb/types/GetApiV1Notifications.ts`
  `src/shared/api/kubb/types/GetApiV1ProjectUserProjectId.ts`
  `src/shared/api/kubb/types/GetApiV1MeetingUserMeetingId.ts`
- текущий compat layer:
  `src/shared/api/schema-compat.ts`
- boundary policy:
  `tests/shared/task-120-shared-api-boundary.test.ts`

### Куда переносить

- новая architecture-страница про `kubb-first`
- reference checklist page
- частично в `architecture/data-flow-and-api.md`

## 9. Идея 6. `schema-compat` как переходный слой, а не финальный дизайн

### Суть идеи

Нужно отдельно описать роль `schema-compat`.

### Почему это важно

Именно этот слой сегодня делает систему двусмысленной:

- Kubb уже есть;
- но feature-разработчик чаще видит `ApiSchemas`, а не generated imports;
- из-за этого migration к `kubb-first` неочевиден.

### Основные решения

1. Рассматривать `schema-compat` как migration membrane.
2. Не усиливать этот слой новыми искусственными aliases без необходимости.
3. Для новых модулей постепенно использовать более прямую связь с generated contracts.
4. Не пытаться сделать “новый compat поверх compat”.

### Практический тезис для документации

Документация должна честно сказать:

- да, сейчас `schema-compat` нужен;
- нет, это не идеальная конечная цель;
- приоритет в будущем — уменьшать расстояние между feature-кодом и generated Kubb contracts.

### Куда переносить

- `architecture/data-flow-and-api.md`
- новая страница про `kubb-first`

## 10. Идея 7. Когда `ports/adapters/mappers` оправданы, а когда это boilerplate

### Суть идеи

Нужно сделать отдельный материал про различие между:

- полезным domain/UI mapping;
- инфраструктурным adapter boundary;
- service-layer boilerplate без новой семантики.

### Почему это важно

В проекте есть оба типа примеров, и сейчас они часто смешиваются в одно общее ощущение “adaptation layer”.

### Оправданные случаи

- `dto -> domain`
- `domain -> UI cards`
- websocket events -> query cache state
- transport parsing для weak endpoint-а
- boundary к shared request client, i18n или другой внешней инфраструктуре

### Неоправданные случаи

- adapter, который только читает `useCurrentUser()`
- port ради одного `accessToken`
- mapper, который просто переименовывает `company_id -> companyId`
- local DTO clone поверх уже строгого generated Kubb type

### На чем показать в коде

#### Полезные примеры

- `src/features/company/model/mappers/company-page.mappers.ts`
- `src/features/meetings/model/mappers/chat-tree.ts`
- `src/features/notifications/modules/settings-notifications/model/notification-settings-adapter.ts`
- `src/features/meetings/model/api/chat/chat-query-adapter.ts`

#### Слабые или лишние примеры

- `src/features/notifications/model/adapters/notifications-access-token.auth-adapter.ts`
- `src/features/ai-chat/model/adapters/ai-chat-user-context.auth-adapter.ts`
- `src/features/projects/model/adapters/projects-user-context.auth-adapter.ts`
- `src/features/auth/model/adapters/auth-page-forms.adapter.ts`
- `src/features/integrations/model/adapters/integrations-current-user-role.auth-adapter.ts`

#### Частично оправданные boundary shields

- `src/features/company/model/mappers/company-member.mappers.ts`
- `src/features/meetings/model/adapters/meeting-form-dialog-dependencies.features-adapter.ts`
- `src/features/meetings/model/adapters/edit-review-project-users.projects-adapter.ts`

### Куда переносить

- reference page про anti-patterns
- reference checklist page
- частично в `architecture/layers-and-boundaries.md`

## 11. Идея 8. Почему generated `plugin-zod` почти не используется и что с этим делать

### Суть идеи

Нужно прямо зафиксировать наблюдение:

- `@kubb/plugin-zod` уже подключен;
- generated zod живет в `src/shared/api/kubb/zod/**`;
- но вне generated tree почти не используется.

### Почему это важно

Без этого проект упускает часть ценности Kubb:

- generated types используются;
- generated hooks используются;
- а runtime boundary снова пишется вручную.

### Основные решения

1. Для новых transport-boundary сценариев сначала смотреть на generated schema.
2. Если schema strict — использовать ее напрямую.
3. Если schema weak — не ругать zod, а чинить OpenAPI или строить один parser поверх weak schema.
4. Не плодить независимые handwritten validators там, где generated schema уже достаточна.

### Куда переносить

- новая страница про `kubb-first`
- reference checklist page

## 12. Идея 9. Zustand как решение только для client-only flow state

### Суть идеи

Нужно документально развести “store как удобный контейнер UI-flow” и “store как второй query cache”.

### Почему это важно

В разговорах про рефакторинг god hooks легко скатиться в:

- “давайте просто вынесем все в Zustand”

Это слишком грубое решение и в данном проекте может сделать хуже.

### Основные решения

Zustand подходит для:

- wizard step;
- open/close state нескольких поверхностей;
- recording flow;
- draft flags и transient client-only сценариев.

Zustand не подходит для:

- fetched entity detail как replacement Query;
- live editable form state вместо RHF;
- transport parsing;
- глобального хранения derived query snapshots без причины.

### На чем показать в коде

- симптоматичный пример:
  `src/features/meetings/model/store/meeting-user-role.store.ts`
- связанный orchestration hook:
  `src/features/meetings/model/hooks/useMeetingUserRole.ts`

### Куда переносить

- новая architecture-страница про ownership состояния
- cookbook про сокращение god hooks

## 13. Идея 10. Feature-local структура для нового кода

### Суть идеи

Нужно оформить это как практическое правило для будущих изменений:

- `schema.ts`
- `api.ts`
- `queries.ts`
- `mutations.ts`
- `form.tsx`
- `mappers.ts`

### Почему это важно

Сейчас часть проекта так уже мыслится, но не везде проговорена одинаково. Когда структура feature понятна, меньше шансов:

- тащить transport code в page-layer;
- писать parser в UI-компоненте;
- создавать случайные ports/adapters вместо простого и локального модуля.

### Основные решения

1. Schema и types рядом.
2. Query/mutation factories рядом с feature.
3. Mappers только там, где реально есть семантическое преобразование.
4. Form wiring рядом с form surface или feature-model.
5. Никаких giant “misc helpers” папок без границ ответственности.

### Куда переносить

- `guide/structure.md`
- `cookbook/add-new-feature.md`
- `cookbook/integrate-api-query.md`
- `cookbook/forms-dialogs-and-shared-ui.md`

## 14. Идея 11. Паттерн review: как распознавать архитектурный долг раньше

### Суть идеи

Нужен документ или checklist, который помогает во время review быстро понять, что код начинает съезжать в неправильную сторону.

### Вопросы для review

- Кто здесь owner server state?
- Где проходит form boundary?
- Есть ли один schema source of truth?
- Сильный ли у нас generated contract, или это schema-gap?
- Новый adapter реально меняет semantics или только переименовывает поле?
- Не превращается ли page hook в orchestration monster?
- Не дублирует ли store то, что уже есть в Query или RHF?
- Не создаем ли мы local DTO clone поверх generated type?

### Куда переносить

- `reference/kubb-first-review-checklist.md`
- `reference/faq.md`

## 15. Идея 12. Feature-примеры как живые кейсы документации

### Суть идеи

Важно не ограничиться абстрактными правилами. В документации должны быть реальные feature-кейсы:

- хорошие;
- спорные;
- временно компромиссные.

### Кандидаты на кейсы

#### Хорошие

- settings form:
  `src/pages/dashboard/settings/model/form/settings-form.ts`
- company page UI mapping:
  `src/features/company/model/mappers/company-page.mappers.ts`
- chat query adapter:
  `src/features/meetings/model/api/chat/chat-query-adapter.ts`

#### Спорные / учебные anti-patterns

- `src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts`
- `src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts`
- `src/pages/dashboard/model/adapters/feature-internals.ts`
- `src/features/meetings/model/hooks/useMeetingFormEntities.ts`

#### Компромиссные, но объяснимые

- `src/features/auth/model/api/users/list-users-response.ts`
- `src/features/notifications/model/notification-dialog-adapter.ts`
- `src/features/company/model/mappers/company-member.mappers.ts`

### Куда переносить

- `features/meetings.md`
- `features/projects.md`
- `features/company.md`
- cookbook и reference pages как side examples

## 16. Suggested порядок переноса в VitePress

### Wave 1. Архитектурное ядро

1. Страница про ownership состояния.
2. Страница про `kubb-first` и API boundaries.
3. Расширение `layers-and-boundaries.md` секцией про service-layer boilerplate.

### Wave 2. Практические рецепты

1. Edit form with Query + RHF + Zod.
2. Reduce god hooks and prop drill.
3. Update `integrate-api-query.md` с Kubb-first разделом.

### Wave 3. Reference

1. Anti-patterns: god hooks, prop drill, compat-first, trivial adapters.
2. Review checklist.
3. Glossary entries:
   - god hook
   - prop drill
   - server state
   - form state
   - boundary parser
   - schema-gap shield

### Wave 4. Feature pages

1. `meetings` как главный сложный кейс.
2. `projects` как пример query + settings/dialog flows.
3. `company` как пример полезных и спорных mappers.

## 17. Итоговая редакторская мысль

Из всех обсуждений складывается одна большая тема:

проекту нужна не просто “еще одна архитектурная статья”, а серия страниц про ownership, boundaries и степень доверия к generated contracts.

Если это оформить правильно, документация сможет отвечать на практические вопросы:

- где заканчивается page orchestration;
- где живет server state;
- как писать форму без god hook;
- когда нужен mapper, а когда это лишний service layer;
- как использовать Kubb как реальный источник истины, а не просто генератор типов.

Именно под такой перенос этот backlog и собран.
