# RPD — Company-aligned Refactor Contract для следующих модулей

> Обновлено: 2026-03-29.

# RPD — Refactor Tracks

> Обновлено: 2026-03-29.
> Документ задает refactor-tracks для bounded рефакторинговых workstream-ов в репозитории.
> Текущий состав: основной track для `src/pages/dashboard/help-center/**` + `src/features/help-center/**` и `Appendix A` для `src/features/meetings/**`.
> Базовые правила: `AGENTS.md`, `docs/architecture/forms-query-kubb-and-boundaries-ideas.md`, а также практики `$juniors-best-practice`, `$react`, `$react-hook-form`, `$tanstack-query`, `$zod`, `$vercel-react-best-practices`, `$zustand-state-management`.
> Источники исполнения: `docs/tasks/tasks.json`, `docs/tasks/tasks.meetings.json`.
> =======
> Документ задает reusable refactor-contract для bounded workstream-ов в репозитории.
> Он больше не описывает единичный `help-center`-only track и использует завершенный refactor `src/features/company/**` как основной ownership-эталон.
> Текущий состав: общий company-aligned contract для следующих модулей проекта и `Appendix A` для отдельного meetings track.
> Базовые источники: `AGENTS.md`, `progress.md`, `forms-query-kubb-and-boundaries-ideas.md`, текущий runtime-код `src/features/company/**`, а также практики `$zustand-state-management`, `$juniors-best-practice`, `$react-hook-form`, `$react`, `$zod`, `$tanstack-query`, `$vercel-react-best-practices`.
> Источники исполнения: `tasks.json`, `tasks.meetings.json`.
>
> > > > > > > Stashed changes:rpd.refactoring.md

## 1. Назначение

Следующие модули должны рефакториться по аналогии с `company` не в смысле механического копирования файлов, а в смысле одинаковой ownership-модели:

- page или route layer остается тонким;
- screen assembly живет внутри feature;
- `Zustand` либо отсутствует, либо хранит только coarse-grained client flow state;
- `React Hook Form + Zod` владеют editable form state и validation boundary;
- `TanStack Query + generated Kubb` владеют server state, transport contract, cache identity и mutation lifecycle;
- form/query/store/public API не маскируются neutral adapters, prop-bags, faux API hooks и god-hooks.

Ключевой смысл этого RPD: следующие модули не должны придумывать новый локальный refactor-стиль. Базовый эталон уже есть в `company`, и новые треки должны повторять именно эту структуру ownership.

Важно:

- аналогия с `company` не означает, что каждому модулю обязательно нужен store;
- аналогия с `company` не означает, что каждому модулю обязательно нужен RHF;
- если модуль не имеет shared client flow, editable form или server state, соответствующий слой не надо добавлять ради симметрии.

## 2. Эталон: что именно зафиксировал refactor `company`

Референсные записи в `docs/progress.md`, которые считаются каноническими для этого RPD:

- `2026-03-27 — Cleanup ownership границ company`
- `2026-03-27 — Упрощение screen-level composition company`
- `2026-03-28 — Нормализация auth/users query boundary`
- `2026-03-28 — Выравнивание company под transport- и form-contract`

Референсные runtime-файлы:

- `src/pages/dashboard/company/CompanyPage.tsx`
- `src/features/company/index.ts`
- `src/features/company/modules/CompanyPageFeature/CompanyPageFeature.tsx`
- `src/features/company/model/store/use-company-page-flow-store.ts`
- `src/features/company/model/form/company-member-form.ts`
- `src/features/company/model/api/use-company-details.ts`
- `src/features/company/model/api/use-list-company-users.ts`
- `src/features/company/model/api/company-member.service.ts`
- `src/features/company/model/api/utils/invalidate-company-queries.ts`
- `src/features/company/model/mappers/company-member.mappers.ts`
- `src/features/company/modules/MemberAddDialog/*`
- `src/features/company/modules/MemberEditDialog/*`
- `src/features/company/ui/CompanyMemberFormShell.tsx`

### 2.1 Reusable rules, выведенные из `company`

| Reference in `company`                                                     | Что доказано текущим кодом                                                                         | Правило для следующих модулей                                                                                                  |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `src/pages/dashboard/company/CompanyPage.tsx`                              | page-layer сведен к одному thin route wrapper                                                      | page не должен держать screen orchestration, shell props и page-level glue hooks                                               |
| `modules/CompanyPageFeature/CompanyPageFeature.tsx`                        | feature сам собирает auth/query/loading/error/ready branches и dialogs                             | screen assembly должен жить внутри feature entry component или нескольких bounded feature-local components                     |
| `model/store/use-company-page-flow-store.ts`                               | store хранит только `activeTab`, dialog open state, `editingMemberId`, `pendingDeleteMember`       | store допустим только для coarse-grained client flow, без server snapshots, RHF values/errors и mutation echoes                |
| `model/form/company-member-form.ts`                                        | schema, `defaultValues`, role options и `useForm(...)` колоцированы в одной feature-local boundary | form boundary должна быть одной и явной; поля по возможности transport-aligned                                                 |
| `model/api/use-company-details.ts` и `model/api/use-list-company-users.ts` | generated Kubb hooks используются напрямую через `query.select`, без ручной сборки `useQuery`      | query wrappers должны быть thin и строиться от generated pipeline, а не пересобирать `queryKey/queryFn` локально               |
| `model/api/company-member.service.ts`                                      | mutation orchestration и invalidation живут рядом с API boundary                                   | cache invalidation, `setQueryData` и mutation-side effects должны быть централизованы в feature mutation layer                 |
| `modules/MemberAddDialog/*` и `modules/MemberEditDialog/*`                 | dialogs читают store/current-user/query локально и не зависят от prop shuttle со страницы          | dialogs и drawers не должны получать giant prop-bag ради данных, которые они могут взять на своем owner-слое                   |
| `ui/CompanyMemberFormShell.tsx`                                            | mobile `Drawer` и desktop `Dialog` сведены в общий shell с одним owner-ом responsive branching     | responsive shell должен иметь одного owner-а; дублировать open/close/submit wiring в двух местах нельзя                        |
| `model/mappers/company-member.mappers.ts`                                  | boundary normalization происходит один раз: sanitize, trim, dedupe, reject invalid rows            | мапперы нужны только для реальной transport/domain/UI трансформации, не для церемонии и не для `any`-пробинга по всему коду    |
| `src/features/company/index.ts`                                            | root barrel сужен до стабильных feature entry points                                               | public API feature должен быть узким; внутренние dialogs/hooks/types/export-адаптеры наружу не торчат без реального consumer-а |

### 2.2 Что считать успешной аналогией с `company`

Следующий модуль считается идущим по company-path, если после refactor выполняются все эти признаки:

- page-layer не содержит feature-owned glue code;
- feature entry сам владеет screen assembly;
- store либо отсутствует, либо маленький и flow-only;
- form boundary колоцирован и transport-aligned;
- query/mutation слой опирается на generated Kubb contracts;
- dialogs self-serve нужный context локально;
- root barrel feature узкий;
- docs/tests/progress описывают уже новый contract, а не legacy layout.

## 3. Источники истины и режим исполнения

Этот документ должен быть пригоден не только как архитектурный текст, но и как execution-contract для следующих bounded refactor-проходов.

Основные источники истины:

- `AGENTS.md`
- `docs/progress.md`
- `docs/tasks/tasks.json`
- текущий runtime-код целевого модуля
- текущий runtime-код `src/features/company/**` как эталон
- generated Kubb artifacts, если модуль взаимодействует с API

Правила режима исполнения:

- одна итерация = одна bounded зона ответственности;
- каждая итерация обновляет `docs/progress.md`;
- этот RPD задает generic contract, а конкретные task ids для нового модуля живут в `docs/tasks/tasks.json`;
- если модуль не требует какой-то волны из раздела 7, wave нужно явно пропустить, а не симулировать;
- нельзя смешивать page split, store rewrite, form boundary rewrite, query normalization и dead-code cleanup в один бесконтрольный diff.

### 3.1 Multi-agent contract

Каждый следующий refactor-track должен выполняться как coding multi-agent loop с фиксированными ролями:

- `implementer`
  - делает bounded change только в рамках выбранной волны;
  - не подменяет собой review и testing;
- `validator`
  - проверяет архитектурную корректность diff;
  - сверяет результат с `AGENTS.md`, skill-guardrails, `docs/progress.md` и этим RPD;
- `tester`
  - реально выполняет `test_steps`;
  - отдельно проверяет, что runtime, docs и tests не разъехались;
- `debugger`
  - подключается только если validator или tester нашли конкретный failure;
  - чинит минимальную первопричину, не расширяя scope.

Handoff order для каждой волны:

- `implementer -> validator -> tester -> debugger`

`debugger` остается optional role. Если validator и tester не нашли блокирующих проблем, wave закрывается без него.

### 3.2 Agent-specific quality bar

`implementer` обязан:

- не копировать старые module-specific архитектурные схемы;
- не тащить page-level glue в feature под новым именем;
- держать ownership boundary явным.

`validator` обязан:

- явно проверять state ownership:
  - что живет в page;
  - что живет в feature entry;
  - что живет в store;
  - что живет в RHF;
  - что живет в Query;
  - что остается local UI state;
- блокировать решения, где server state или RHF state утекают в store;
- блокировать решения, где generated Kubb pipeline дублируется руками без реальной причины.

`tester` обязан:

- реально запускать `test_steps`, а не пересказывать их;
- фиксировать residual risks, если checks не могут быть выполнены;
- подтверждать синхронность runtime/docs/tests/progress после соответствующих волн.

`debugger` обязан:

- чинить только конкретный failure;
- не превращать fix в новый refactor-проход.

## 4. Ownership contract для любого следующего модуля

### 4.1 Page или route layer

Page layer должен повторять принцип `CompanyPage.tsx`:

- page читает только route-level concerns;
- page монтирует feature entrypoint;
- page не владеет dialog state, screen tabs, form lifecycle, mutation wiring и shell props;
- page-level hooks, которые просто пробрасывают feature data/actions дальше, считаются smells.

Допустимо оставлять в page:

- route params;
- route-level auth preconditions, если это реально page concern;
- feature mounting;
- page-local layout wiring, если оно не дублирует feature orchestration.

Недопустимо:

- `useXxxPageModel`, `buildXxxShellProps`, `xxxDialogProps`, `xxxShellModel` на page уровне только ради проброса в feature;
- page-level types, которые описывают внутренние props feature-модуля;
- повторное хранение screen flow state вне feature.

### 4.2 Feature entry и screen assembly

Feature entry должен повторять принцип `CompanyPageFeature.tsx`:

- сборка loading/error/ready states видна на screen owner-слое;
- dialogs, drawers и subordinate surfaces монтируются внутри feature;
- feature entry может читать auth/query/store напрямую или через несколько bounded hooks;
- giant hook с giant return object считается smell даже внутри feature.

Допустимо:

- небольшое количество bounded hooks, если каждый владеет одним слоем;
- прямое чтение query/store в feature entry, если это делает код проще и не смешивает ownership.

Недопустимо:

- mega-hook, который одновременно владеет route params, store, query, form, mutation, responsive shell и navigation guards;
- giant prop-bag между feature parent и dialogs;
- extra shell adapters без реального owner-value.

### 4.3 Zustand

Правило по умолчанию: сначала доказать, что Zustand вообще нужен.

Если store действительно нужен, он должен повторять `use-company-page-flow-store.ts` по классу ответственности:

- хранить только shared client flow state;
- хранить только coarse-grained orchestration flags и selected ids;
- обновляться явными actions;
- читаться через narrow selectors.

В store допустимо:

- текущая вкладка;
- open or close state диалогов и drawer-ов;
- selected entity id;
- pending delete intent;
- wizard step;
- review mode;
- route-adjacent flow flags.

В store недопустимо:

- query snapshots;
- server lists or detail payloads;
- mutation echoes;
- RHF field values;
- RHF errors;
- `isSubmitting`;
- transport request bodies;
- derived values, которые легко считаются во время render.

Дополнительные guardrails из `$zustand-state-management`:

- если достаточно local component state, store не нужен;
- если selector возвращает object или array, он должен быть стабильным или использовать `useShallow`;
- отдельный `selectors.ts` нужен только тогда, когда shared selector logic действительно повторяется;
- не использовать устаревшие v4 patterns вокруг equality args на `create`;
- middleware добавлять только если он реально улучшает дизайн.

### 4.4 React Hook Form

Если модуль имеет editable form, form boundary должен повторять принцип `company-member-form.ts` плюс dialog hooks `use-company-member-add-dialog-form.ts` и `use-company-member-edit-dialog-form.ts`:

- одна feature-local boundary хранит schema, `defaultValues`, `useForm(...)` и form-specific types;
- поля по умолчанию имеют полные `defaultValues`;
- базовый режим по умолчанию: `mode: 'onSubmit'`, `reValidateMode: 'onBlur'`;
- edit re-seed выполняется явно через `reset(...)`, а не через неограниченный effect-sync;
- при приходе свежего snapshot в edit form нельзя clobber-ить dirty user input.

Дополнительные guardrails из `$react-hook-form`:

- `register` используется для native inputs first;
- `Controller` или `useController` только для реально controlled widgets;
- `useWatch` и `useFormState` предпочтительнее broad `watch()` на корне;
- `useFormContext` применять для deep trees, но не строить вокруг него лишние абстракции;
- `useForm` return object не использовать как effect dependency;
- field-array правила применяются только там, где модуль реально имеет массивы.

### 4.5 Zod и transport boundary

Если модуль имеет schema boundary, она должна повторять принцип `company-member-form.ts` и company progress summary:

- generated Kubb schema и generated DTO types являются канонической transport truth;
- feature schema должна композиционно строиться поверх generated contracts, а не переписывать их руками;
- если form fields совпадают с transport contract, использовать transport-aligned field names;
- если контракт слабый, gap закрывается один раз на boundary, а не размазывается по UI, hook-ам и mapper-ам.

Дополнительные guardrails из `$zod`:

- типы выводятся из schema, а не пишутся вручную параллельно;
- при transform or codec нужно различать `z.input` и `z.output`;
- `safeParse` or `safeParseAsync` использовать на boundary, где ошибка ожидаема и должна быть обработана;
- `superRefine` применять для cross-field validation, а не разносить такие проверки по submit handler-ам.

### 4.6 TanStack Query и generated Kubb

Query and mutation ownership должен повторять принципы `use-company-details.ts`, `use-list-company-users.ts`, `company-member.service.ts` и company-related progress entries:

- generated Kubb hooks или query options остаются canonical pipeline;
- wrapper над generated hook должен быть thin и добавлять только реальную feature value;
- `query.select` предпочтителен для `response.data` unwrap и легкой projection;
- `enabled` or `skipToken` предпочтительнее manual refetch orchestration;
- mutation layer должна централизовать invalidation и cache updates.

Дополнительные guardrails из `$tanstack-query`:

- не пересобирать `queryKey` inline, если generated key уже существует;
- query wrappers должны reuse-ить один и тот же canonical contract;
- invalidation должна быть точечной;
- если mutation возвращает canonical saved entity, нужно предпочесть `setQueryData` и точечный cache patch вместо немедленного full refetch detail query;
- optimistic updates допустимы только при очевидной rollback semantics.

### 4.7 Mappers, parsers и boundary normalization

Мапперы и boundary helpers должны повторять принцип `company-member.mappers.ts`:

- маппер нужен только там, где shape действительно меняется;
- invalid transport rows нужно отбрасывать один раз на boundary;
- sanitize, dedupe и normalization выполняются один раз и рядом с owner-слоем;
- near-identity mappers и fallback-probing по произвольным ключам считаются техдолгом.

Допустимо:

- transport DTO -> domain model;
- domain model -> UI card props;
- one-time parser/normalizer для слабого backend contract.

Недопустимо:

- маппер, который просто переименовывает одинаковые поля ради ceremony;
- parallel UI-shaped domain, если transport-aligned shape уже подходит feature;
- повторная нормализация одного и того же payload на нескольких слоях.

### 4.8 UI shell, dialogs и responsive branching

UI shell должен повторять принцип `CompanyMemberFormShell.tsx` и dialog composition `company`:

- mobile vs desktop branching должен иметь одного owner-а;
- shared shell разрешен, если он убирает duplicate open/close/submit wiring;
- dialogs и drawers должны сами читать store or query context там, где это делает контракт проще;
- screen-level children не должны получать пропсы, которые живут на их собственном owner-слое.

Guardrails из `$react`, `$vercel-react-best-practices` и `$juniors-best-practice`:

- derived state считать во время render, а не через sync effects;
- избегать unnecessary memoization infrastructure без измеримой причины;
- избегать inline subcomponents и prop explosion;
- использовать early returns, если они упрощают reading flow;
- responsive ownership нельзя дублировать между несколькими компонентами.

### 4.9 Public API feature

Root public API должен повторять принцип `src/features/company/index.ts`:

- наружу экспортируются только стабильные entry points и реально используемые contracts;
- `export *` в root barrel не допускается;
- если dialog, hook, mapper или type не нужен вне feature, он не должен торчать из root barrel;
- stale exports и stale comments должны исчезать в том же треке, где исчез их consumer-value.

Недопустимо:

- root barrel как dump всех internal symbols;
- internal prop types или shell builders в public API;
- двойной публичный surface: root barrel плюс legacy deep imports без явного решения.

## 5. Keep / Move / Delete heuristics

Следующие refactor-проходы должны использовать такую матрицу по аналогии с `company`.

### 5.1 Keep

Сохранять стоит только то, что дает явный owner-value:

- thin feature entry components;
- bounded feature-local hooks с одной четкой ответственностью;
- form shell components, если они убирают duplicate responsive wiring;
- parsers and mappers только при реальной shape transformation;
- small store actions, если есть shared client flow.

### 5.2 Move

Перемещать стоит только для выравнивания ownership:

- network-facing services и mutation orchestration в `model/api`;
- boundary helpers для query or mutation рядом с `model/api/utils`;
- schema, `defaultValues` и `useForm(...)` в `model/form`;
- flow store в `model/store`;
- pure feature helpers в `model/modules`;
- real UI leaves в `ui` or `modules/*`.

### 5.3 Delete

Удалять нужно без сожаления:

- page-level glue hooks and types;
- shell prop builders;
- faux API hooks вокруг локальных констант;
- near-identity wrappers;
- dead exports;
- legacy aliases полей формы;
- parallel DTO clones;
- wide root barrels;
- comments, которые описывают уже несуществующий contract.

## 6. Skill-guardrails для следующих модулей

### 6.1 `$zustand-state-management`

- сначала доказать необходимость store;
- store должен быть минимальным и explicit;
- selectors должны быть узкими;
- не возвращать нестабильные object or array shapes без причины;
- не превращать store в shadow cache.

### 6.2 `$react-hook-form`

- always full `defaultValues`;
- default validation mode для больших форм: `onSubmit`;
- `reValidateMode: 'onBlur'` по умолчанию;
- `useWatch` or `useFormState` вместо broad root subscriptions;
- `Controller` only for controlled UI libraries;
- edit reseed через `reset(...)`, при необходимости с `keepDirtyValues: true`.

### 6.3 `$zod`

- schema — это единственный boundary source of truth;
- generated schema compose first, rewrite never first;
- `z.infer`, `z.input`, `z.output` использовать осознанно;
- validation errors обрабатываются на boundary, а не размазываются по UI.

### 6.4 `$tanstack-query`

- generated query keys and hooks are canonical;
- wrapper добавляет только `enabled`, `select`, error formatting или one-time normalization;
- invalidation точечная и централизованная;
- query results не копируются в store ради удобства.

### 6.5 `$react` и `$vercel-react-best-practices`

- derived state считать в render;
- не плодить unnecessary effects;
- не плодить unnecessary memoization;
- не создавать inline components в render;
- устранять request and render waterfalls, если данные независимы;
- responsive branching и expensive subscriptions держать на одном owner-слое.

### 6.6 `$juniors-best-practice`

- early returns лучше лишней вложенности;
- prop contracts должны быть читаемыми;
- near-identity wrappers удаляются;
- лишняя destructuring ceremony и двойные отрицания не приветствуются;
- imports и module surface должны оставаться предсказуемыми.

## 7. Generic waves для следующих модулей

Каждый новый модульный трек должен маппить эти generic waves на конкретные ids в `docs/tasks/tasks.json`. Не каждая wave обязательна для каждого модуля, но пропуск нужно фиксировать явно.

### 7.0 Wave 0 — Analysis / ownership map

Цель:

- собрать точную матрицу `keep / split / move / delete` для целевого модуля;
- зафиксировать, какие части модуля похожи на pre-refactor `company`, а какие уже близки к target shape.

Результат:

- есть ownership map;
- есть список smells;
- есть решение, какие waves реально нужны модулю.

### 7.1 Wave 1 — Page or route thinning

Цель:

- свести page-layer к thin route wrapper;
- убрать page-level glue hooks, shell props и промежуточные facades.

Результат:

- feature entry становится owner-ом screen assembly;
- page больше не является транспортом для feature internals.

### 7.2 Wave 2 — Store normalization

Цель:

- либо удалить лишний store;
- либо сузить его до client-only flow state по аналогии с `company`.

Результат:

- в store нет RHF or Query state;
- selectors и actions отражают только flow ownership.

### 7.3 Wave 3 — Form and schema boundary normalization

Цель:

- собрать form boundary в feature-local contract;
- выровнять field names и submit pipeline под transport truth.

Результат:

- schema, `defaultValues`, `useForm(...)` и submit preparation лежат рядом;
- broad `watch()` и effect-sync drift устранены.

### 7.4 Wave 4 — Query and mutation normalization

Цель:

- выровнять server-state слой под generated Kubb plus TanStack Query pattern;
- убрать ручную сборку query contracts там, где generated pipeline уже решает задачу.

Результат:

- wrappers становятся thin;
- invalidation и cache updates централизованы;
- faux API and duplicated query keys уходят.

### 7.5 Wave 5 — Screen/dialog/shell cleanup

Цель:

- убрать prop shuttle;
- выделить одного owner-а для responsive shells and dialog surfaces;
- упростить screen-level composition.

Результат:

- dialogs читают локальный context сами;
- responsive flow не дублируется.

### 7.6 Wave 6 — Public API and dead-code cleanup

Цель:

- сузить public API;
- удалить stale adapters, types, exports, comments and wrappers.

Результат:

- root barrel соответствует реальному external contract;
- internal surface больше не протекает наружу.

### 7.7 Wave 7 — Tests / docs / progress sync

Цель:

- синхронизировать runtime, docs, tests и `docs/progress.md`.

Результат:

- docs и tests описывают новый contract;
- residual risks зафиксированы явно;
- old wording не тянет legacy architecture обратно.

### 7.8 Wave 8 — Final verification

Цель:

- подтвердить, что модуль действительно пришел к company-aligned ownership model.

Результат:

- `typecheck` и `build` проходят;
- targeted module checks проходят или blockers зафиксированы честно;
- page/feature/store/form/query/public API boundaries явно лучше исходного состояния.

## 8. Общие guardrails

- один diff = одна bounded зона;
- сначала выровнять ownership, потом делать косметический cleanup;
- не переносить server state в store;
- не переносить RHF field values and errors в store;
- не создавать faux API hooks вокруг локальных констант;
- не пересобирать generated query pipeline руками без реальной feature value;
- не добавлять `Controller`, если работает `register`;
- не заменять один effect-driven drift другим effect-driven drift;
- не создавать neutral adapters, super-hooks, super-stores и super-barrels;
- если меняется public contract, consumers и tests должны идти в том же diff;
- если модулю не нужен Zustand, его отсутствие считается успехом, а не неполнотой refactor.

## 9. Definition of done для любого следующего модуля

- у `help-center` есть явная ownership-модель состояния;
- coarse-grained flow state, если вынесен в Zustand, остается маленьким и не дублирует RHF/Query;
- FAQ больше не живет в faux API слое;
- support form использует один понятный RHF + Zod boundary;
- generated Kubb ticket contract переиспользуется как transport truth или документирован единичный boundary-gap;
- submit pipeline разделен на form/schema/mutation/submit responsibilities;
- responsive shell имеет одного owner-а;
- dead code и лишние exports удалены;
- page остается thin composition layer;
- tests/docs/progress синхронизированы;
- `typecheck`, `build` и targeted help-center checks проходят.

# Appendix A — Meetings Refactor Track

> Appendix A задает отдельный execution-contract для `src/features/meetings/**`.
> Источник исполнения для этого appendix: `docs/tasks/tasks.meetings.json`.
> Refactor должен завершить split в подмодули и cleanup ownership boundaries без функционального drift.

## A.1 Назначение

Этот refactor-track доводит `features/meetings` до явной подмодульной схемы ownership:

- внешний feature contract проходит только через `src/features/meetings/index.ts`;
- cross-submodule imports разрешены только через sibling `index.ts`;
- legacy-дерево `model/modules/hooks/ui` перестает быть runtime contract и постепенно схлопывается до compatibility/shim слоя, а затем удаляется;
- `core`, `list`, `form`, `media`, `review`, `comments`, `members` получают явные ownership boundaries;
- `TanStack Query`, `React Hook Form + Zod` и `Zustand` применяются строго по ownership matrix из `AGENTS.md`;
- целевой graph ориентируется на bounded feature ownership из `src/features/company/**`, но не копирует его дерево механически.

Главный акцент трека: не просто раскидать файлы по папкам, а зафиксировать публичные границы, убрать legacy drift и локализовать формы, query/cache и flow state в правильных owner-слоях.

## A.2 Источники истины

Refactor опирается на:

- `AGENTS.md`
- `docs/architecture/forms-query-kubb-and-boundaries-ideas.md`
- `docs/tasks/tasks.meetings.json`
- `docs/progress-meetings.md`
- текущий runtime-код в `src/features/meetings/**`
- прямых consumers в `src/pages/dashboard/**`, `src/features/projects/**` и связанных feature/page слоях
- текущие tests/docs/checklists, которые проверяют `meetings` contracts
- `src/features/company/**` как reference implementation bounded feature ownership
- generated Kubb artifacts, если `meetings` используют transport/query/schema contracts из generation pipeline

Дополнительно учитывать:

- ownership matrix из `AGENTS.md`;
- правила RHF/Zod/TanStack Query/Kubb-first из `AGENTS.md`;
- skill-guardrails по `$juniors-best-practice`, `$react-hook-form`, `$tanstack-query`, `$zod`;
- Context7 как обязательный reference source для спорных semantics RHF/Zod/TanStack Query, если они неочевидны из локального кода и `AGENTS.md`.

## A.3 Операционный контракт для итераций

Этот appendix должен быть пригоден как execution-contract для автоматизированного multi-agent выполнения задач по `meetings`.

Правила итерационного режима:

- одна итерация = одна bounded задача из `docs/tasks/tasks.meetings.json`;
- каждая итерация обновляет `docs/progress-meetings.md`;
- scope каждой итерации ограничен:
  - `src/features/meetings/**`
  - direct consumers `meetings`, если задача меняет public contract
  - связанные tests/docs/checklists, если задача меняет import graph или behavior contract
  - `docs/progress-meetings.md`
  - при необходимости `docs/rpd.refactoring.md`
  - при необходимости `scripts/ralph.sh`
- нельзя смешивать split, boundary cleanup, consumer migration и docs/test sync в один бесконтрольный diff;
- если задача меняет public API, consumers, contract tests и docs должны идти в том же diff;
- если semantics RHF/Zod/TanStack Query спорны, implementer обязан свериться с Context7 до фиксации boundary решения.

Важно:

- `features/meetings` уже находится в hybrid-state:
  - папки `core/list/form/media/review/comments/members` уже существуют;
  - legacy-дерево `model/modules/hooks/ui` еще живет параллельно;
  - `index.ts` на момент старта appendix отсутствуют;
- значит track не стартует "с нуля", а завершает split, hardening public APIs и cleanup legacy surface;
- отдельная verification wave для tests/docs обязательна, потому что часть suites читает legacy paths напрямую и может падать даже при рабочем runtime/build.

### A.3.1 Multi-agent contract

Meetings track должен выполняться как coding multi-agent loop с фиксированными ролями:

- `implementer`
  - делает bounded change только в рамках выбранной wave/задачи;
  - не подменяет собой review, regression-проверку и testing;
- `validator`
  - проверяет архитектурную корректность diff;
  - сверяет результат с `AGENTS.md`, skill-guardrails, этим appendix и acceptance criteria выбранной задачи;
- `tester`
  - выполняет все `test_steps`;
  - отдельно подтверждает, что tests/docs/checklists не отстали от runtime graph;
- `regression-guard`
  - проверяет behavioral parity;
  - подтверждает, что изменение действительно делит модуль и чистит код, а не меняет продуктовый сценарий;
- `debugger`
  - подключается только если validator/tester/regression-guard нашли конкретную проблему;
  - чинит минимальную первопричину, не расширяя scope.

Handoff order для каждой meetings-волны:

- `implementer -> validator -> tester -> regression-guard -> debugger`

`debugger` является optional role. Если validator, tester и regression-guard не нашли блокирующих проблем, wave закрывается без него.

### A.3.2 Agent-specific quality bar

`implementer` обязан:

- не смешивать несколько waves в одном diff;
- не создавать новые neutral adapters, ports, shims, god-hooks и broad barrels без реальной архитектурной причины;
- держать ownership boundary явным на уровне imports, API и file responsibilities;
- смотреть `src/features/company/**` как reference bounded ownership и public API discipline;
- применять `$juniors-best-practice`, `$react-hook-form`, `$tanstack-query` и `$zod` как source-of-truth для качества решений.

`validator` обязан:

- явно проверять state ownership:
  - что живет в TanStack Query;
  - что живет в RHF + Zod;
  - что остается client-only Zustand state;
  - что остается local UI state;
- блокировать решения, где server state утекает в Zustand или RHF values/errors утекают в store;
- блокировать cross-submodule imports мимо `index.ts`.

`tester` обязан:

- реально запускать `test_steps`, а не пересказывать их;
- фиксировать residual risks, если checks не могут быть выполнены;
- проверять runtime/tests/docs/checklists вместе, а не только `typecheck`.

`regression-guard` обязан:

- явно подтверждать сохранение текущего UX и page contracts;
- блокировать изменения, которые меняют поведение под видом split/cleanup;
- проверять, что compatibility shims временные и не становятся новым постоянным contract surface.

`debugger` обязан:

- чинить только конкретный failure;
- не расширять fix в новый refactor-проход.

## A.4 Scope

### A.4.1 Входит в scope

- `src/features/meetings/**`
- root и submodule public API `meetings`
- direct consumers `meetings`, если их import path или contract меняется
- `tests/features/meetings/**`
- связанные `tests/pages/**`, `tests/shared/**`, `tests/docs/**`, если они проверяют `meetings` contracts
- `docs/progress-meetings.md`
- `docs/tasks/tasks.meetings.json`
- `scripts/ralph.sh` только в части routing для `meetings-refactor`

### A.4.2 Не входит в scope

- unrelated feature refactors вне `meetings`, кроме вынужденных import fixes у direct consumers
- generated Kubb output как самостоятельная цель
- OpenAPI regeneration сама по себе
- визуальный redesign meetings surfaces
- перепридумывание page contracts, если это не требуется для owner-boundary cleanup
- замена working business behavior новой semantics под видом split

## A.5 Skill-guardrails для этого трека

### A.5.1 `$tanstack-query`

- `core` является canonical query/mutation/query-key/options boundary;
- query keys и query options должны быть централизованы и переиспользуемы;
- mutation success должен использовать `setQueryData`, когда сервер возвращает canonical updated entity;
- invalidation должна быть точечной;
- нельзя дублировать server state в Zustand или form state.

### A.5.2 `$react-hook-form`

- `form` и `review` формы обязаны использовать полные `defaultValues`;
- `mode: 'onSubmit'` и `reValidateMode: 'onBlur'` считаются дефолтным выбором для крупных форм, если продукт явно не требует иного;
- broad `watch()` на корне формы считается smell, если достаточно `useWatch` или `useFormState`;
- `Controller` использовать только для реально controlled widgets;
- schema должна жить вне компонента и использовать `zodResolver(...)`.

### A.5.3 `$zod`

- каждая form boundary имеет одну feature schema как source-of-truth;
- transport truth должен опираться на generated contract, если он уже существует;
- различать `z.input` и `z.output`, если используются transforms/codecs;
- не дублировать transport validators и DTO вручную без реальной boundary причины;
- один и тот же payload/response нельзя валидировать повторно в нескольких downstream слоях.

### A.5.4 `$juniors-best-practice`

- ранние выходы вместо лишней вложенности;
- readable prop contracts и локальные типы без лишнего ceremony;
- удалять near-identity wrappers и неиспользуемые exports;
- держать file responsibilities узкими и понятными;
- не плодить "на вырост" абстракции.

### A.5.5 Context7 и reference module

- при спорных решениях по RHF/Zod/TanStack Query implementer обязан сверяться с Context7 до изменения boundary;
- `src/features/company/**` использовать как эталон bounded feature ownership, thin page composition и узкого public API;
- reference module не является буквальным template по именам файлов и папок, а только quality bar.

## A.6 Цели

- ввести и зафиксировать root public API `src/features/meetings/index.ts`;
- ввести и зафиксировать public API для `core`, `list`, `form`, `media`, `review`, `comments`, `members`;
- довести import graph до правила "внешний мир -> root `index.ts`, sibling modules -> только через submodule `index.ts`";
- завершить перенос логики из legacy `model/modules/hooks/ui` в owner-подмодули;
- минимизировать дублирование кода внутри новых подмодулей;
- выровнять RHF/Zod/TanStack Query boundaries по `AGENTS.md` и skill guardrails;
- убрать лишние adapters/ports/shims там, где они не несут реальной boundary-value;
- сохранить текущее поведение meeting flows.

## A.7 Не-цели

- не переписывать весь `meetings` заново ради "идеальной" структуры;
- не добавлять новый shared infra-слой без прямой необходимости;
- не тащить server state в Zustand;
- не переносить RHF field state в Zustand;
- не оставлять legacy `index.ts` как постоянный public contract;
- не поддерживать одновременно два равноправных import graph-а;
- не удалять compatibility shim, пока живы реальные consumers/tests/docs на старом пути;
- не менять UX или page orchestration без необходимости, продиктованной ownership cleanup.

## A.8 Главные smells в текущем `meetings`

### A.8.1 Hybrid graph вместо завершенного split

Сейчас в `src/features/meetings/**` одновременно существуют:

- новые папки `core/list/form/media/review/comments/members`;
- legacy-дерево `model/modules/hooks/ui`;
- root `index.ts` как широкий barrel;
- отсутствие `index.ts` как явных public boundaries.

Это означает, что split начат, но import graph и ownership contract еще не завершены.

### A.8.2 Legacy runtime surface до сих пор равноправен новым подмодулям

Часть runtime-кода и tests продолжает опираться на:

- `src/features/meetings/model/**`
- `src/features/meetings/modules/**`
- `src/features/meetings/hooks/**`
- `@/features/meetings`

В результате новый submodule layout не является настоящим contract surface, а лишь соседствует с legacy путями.

### A.8.3 Public API слишком широкий и неявный

Текущий `src/features/meetings/index.ts` экспортирует много разнотипных сущностей сразу.

Это размывает ownership:

- pages/features не видят, какой подмодуль реально является owner-ом export-а;
- внутренние зависимости могут обходить будущие `index.ts`;
- compatibility layer рискует стать постоянным public API.

### A.8.4 Forms и review boundaries еще несут legacy abstractions

В `form` и `review` уже есть новые папки, но рядом остаются legacy:

- adapters и ports;
- form control файлы и hooks старого дерева;
- связи через root/legacy barrels.

Это мешает увидеть один явный owner для RHF schema/form/submit/query orchestration.

### A.8.5 Tests/docs завязаны на старый graph

Часть suites читает конкретные legacy paths напрямую.

Следствие:

- runtime и build могут быть зелеными;
- но path-based contract tests останутся красными;
- значит отдельная wave для tests/docs sync обязательна, а не optional cleanup.

## A.9 Ownership matrix для `meetings`

### A.9.1 Что живет в `core`

- query keys и query options;
- mutation/query wrappers;
- access normalization;
- canonical list/detail helpers без UI;
- transport-adjacent helpers и boundary normalization.

### A.9.2 Что живет в `list`

- `MeetingsCard` и связанный list presentation слой;
- list-specific hooks и utils;
- card actions и cells;
- mapping list data в card-ready read model, если это реально list concern.

### A.9.3 Что живет в `form`

- create/upload/settings/dialog form boundary;
- RHF form initialization;
- Zod schemas и submit payload preparation;
- lookup/entities hooks, необходимые для form surface;
- form shell и form UI pieces.

### A.9.4 Что живет в `media`

- recorder/upload/video capture flow;
- ws/webrtc/media hooks;
- media UI surfaces;
- media-specific API boundary, если он не является общим `core`.

### A.9.5 Что живет в `review`

- edit-review dialog/tabs/store;
- review schema/form/hooks;
- summary editing boundary;
- review-specific mappers/services/constants/types.

### A.9.6 Что живет в `comments`

- chat/comments sidebar;
- quote/thread/chat types;
- chat services, hooks и API boundary;
- formatting и thread helpers, относящиеся только к comments/chat.

### A.9.7 Что живет в `members`

- participants dialog;
- meeting user role flow;
- participants/access-related UI-flow;
- только coarse-grained UI/store state для members surface, без server-state mirrors.

### A.9.8 Что не должно жить в `meetings`

- два параллельных равноправных public API;
- duplicated DTO/query keys/runtime validators, если их уже дает Kubb;
- page-level orchestration, не являющаяся feature responsibility;
- broad barrels, скрывающие owner-подмодуль export-а.

## A.10 Целевая модель после refactor

### A.10.1 Public API contract

Целевой public surface:

- `src/features/meetings/index.ts`
- `src/features/meetings/core/index.ts`
- `src/features/meetings/list/index.ts`
- `src/features/meetings/form/index.ts`
- `src/features/meetings/media/index.ts`
- `src/features/meetings/review/index.ts`
- `src/features/meetings/comments/index.ts`
- `src/features/meetings/members/index.ts`

Правила импорта:

- внешний мир импортирует только из `@/features/meetings`;
- sibling submodules импортируют только через `<submodule>/index.ts`;
- direct imports из `model/modules/hooks/ui` запрещены как целевой contract;
- текущий `src/features/meetings/index.ts` после split допускается только как временный compatibility shim;
- финальная acceptance wave требует ноль runtime/tests/docs consumers у `@/features/meetings`.

### A.10.2 `core`

`core` становится единственным owner-ом:

- query/mutation/query-key/options boundary;
- list/detail transport helpers;
- cache update helpers;
- access normalization;
- shared meeting domain helpers без UI.

### A.10.3 `list`

`list` становится owner-ом:

- card/grid/list presentation;
- list-only hooks и actions;
- list utils и list UI contracts.

`list` не должен тянуть произвольные внутренности из legacy `model/*`.

### A.10.4 `form`

`form` становится owner-ом:

- `MeetingDialogs`, `MeetingForm`, `MeetingFormShell`;
- RHF + Zod boundary;
- form entities/lookups;
- submit payload shaping и form-specific adapters только там, где shape реально отличается.

### A.10.5 `media`, `review`, `comments`, `members`

- `media` владеет recorder/upload/video stack и media hooks;
- `review` владеет edit-review UI/model/store/schema/services;
- `comments` владеет chat/sidebar/quote/thread boundaries;
- `members` владеет participants dialogs и user-role/access flow.

### A.10.6 Legacy compatibility strategy

- legacy файлы сначала переводятся в thin shims или consumers мигрируют на новые пути;
- после consumer migration остатки legacy дерева удаляются отдельной cleanup wave;
- tests/docs не должны остаться последним owner-ом старых путей.

## A.11 Волны выполнения

### A.11.0 Wave 0 — Analysis / execution matrix

Taskboard mapping:

- `TASK-MEETINGS-001`

Цель:

- собрать execution matrix гибридного `meetings`.

Результат:

- все legacy и новые файлы размечены как `keep / move / split / remove / shim`;
- отдельно перечислены direct consumers и hardcoded tests/docs;
- матрица привязана к waves этого appendix.

### A.11.1 Wave 1 — Public API skeleton

Taskboard mapping:

- `TASK-MEETINGS-002`

Цель:

- ввести `index.ts` для root и подмодулей.

Результат:

- target export surface определен явно;
- внутренний import graph переводится на public boundaries;
- compatibility shim не расширяется сверх необходимого.

### A.11.2 Wave 2 — `core`

Taskboard mapping:

- `TASK-MEETINGS-003`

Цель:

- нормализовать canonical server-state boundary.

Результат:

- query keys/options/mutation wrappers сосредоточены в `core`;
- list/detail helpers и access normalization больше не размазаны по legacy дереву;
- нет near-identity wrappers вокруг Kubb без реальной ценности.

### A.11.3 Wave 3 — `list`

Taskboard mapping:

- `TASK-MEETINGS-004`

Цель:

- завершить `list` как owner list presentation и actions.

Результат:

- `MeetingsCard` stack и list hooks живут в `list`;
- зависимости на legacy `model/*` internals либо удалены, либо сведены к thin public contract.

### A.11.4 Wave 4 — `form`

Taskboard mapping:

- `TASK-MEETINGS-005`

Цель:

- завершить `form` как единую RHF + Zod boundary.

Результат:

- `MeetingDialogs`, `MeetingForm`, `MeetingFormShell` и entities/lookups живут в `form`;
- legacy adapters/ports удалены там, где они не несут boundary-value;
- defaults/subscriptions/schema/submit pipeline выровнены по `AGENTS.md` и skills.

### A.11.5 Wave 5 — `members`

Taskboard mapping:

- `TASK-MEETINGS-006`

Цель:

- завершить participants/user-role surface.

Результат:

- dialog/store/selectors ограничены coarse UI flow;
- server-state mirrors и лишние boundary hops удалены.

### A.11.6 Wave 6 — `media`

Taskboard mapping:

- `TASK-MEETINGS-007`

Цель:

- завершить recorder/upload/video stack.

Результат:

- media hooks и media UI живут в `media`;
- legacy `hooks/*` drift устранен или сведен к временным shim-ам.

### A.11.7 Wave 7 — `review`

Taskboard mapping:

- `TASK-MEETINGS-008`

Цель:

- завершить review ownership boundary.

Результат:

- edit-review dialog/tabs/store/hooks/schema/services живут в `review`;
- сохранение summary использует canonical cache update flow;
- лишний refetch после canonical echo не остается по умолчанию.

### A.11.8 Wave 8 — `comments`

Taskboard mapping:

- `TASK-MEETINGS-009`

Цель:

- закрепить chat/comments boundary в `comments`.

Результат:

- quote/thread/chat types и services перестают вытекать через review/root legacy layers;
- sidebar и chat hooks получают явного owner-а.

### A.11.9 Wave 9 — Consumer migration

Taskboard mapping:

- `TASK-MEETINGS-010`

Цель:

- перевести pages/features consumers на `@/features/meetings`.

Результат:

- прямые imports из `model/modules/hooks/ui` убраны;
- root `index.ts` остается только временным shim-слоем без новых consumers.

### A.11.10 Wave 10 — Tests / docs / path contracts

Taskboard mapping:

- `TASK-MEETINGS-011`

Цель:

- синхронизировать tests/docs/checklists с новым graph.

Результат:

- path-based и contract-based suites знают новый graph;
- legacy paths больше не являются обязательным contract surface;
- red tests из-за hardcoded paths устраняются отдельной bounded волной.

### A.11.11 Wave 11 — Cleanup

Taskboard mapping:

- `TASK-MEETINGS-012`

Цель:

- удалить мертвые legacy exports/comments/shims.

Результат:

- tree duplication схлопнута;
- obsolete helpers и stale comments удалены;
- kept compatibility surface явно минимален.

### A.11.12 Wave 12 — Final verification

Taskboard mapping:

- `TASK-MEETINGS-013`

Цель:

- подтвердить, что `meetings` после split соответствует новой ownership-схеме.

Результат:

- `typecheck` и `build` проходят;
- targeted meetings/page/shared/docs suites проходят;
- `docs/progress-meetings.md` фиксирует done scope, keep-zones, residual risks и временные shim-ы.

## A.12 Guardrails

- один diff = одна bounded задача;
- сначала зафиксировать public API и ownership, потом делать косметическую чистку;
- не оставлять cross-submodule imports мимо `index.ts`;
- не создавать новые neutral adapters/ports/shims "на всякий случай";
- не дублировать query keys, transport DTO и validators без реальной причины;
- не переносить server state в Zustand или RHF;
- не переносить RHF field ownership в Zustand;
- не оставлять `@/features/meetings` как финальный public contract;
- если меняется public contract, consumers/tests/docs должны идти в том же diff;
- если behavior change не требуется задачей, его нельзя вносить под видом refactor.

## A.13 Definition of done для этого трека

- у `meetings` есть явный root public API через `src/features/meetings/index.ts`;
- у каждого подмодуля есть собственный `index.ts`;
- внешний import graph использует только `@/features/meetings`;
- sibling imports идут только через submodule public APIs;
- `core`, `list`, `form`, `media`, `review`, `comments`, `members` имеют явные ownership boundaries;
- legacy `model/modules/hooks/ui` больше не является runtime contract;
- RHF + Zod + TanStack Query boundaries выровнены по `AGENTS.md`;
- лишние adapters/ports/shims и dead code удалены или явно помечены как временные compatibility pieces;
- tests/docs/progress синхронизированы с новым graph;
- `typecheck`, `build` и targeted verification suites проходят;
- текущий UX и page contracts сохранены.
