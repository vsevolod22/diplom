# RPD — Internal Admin Panel Contract

> Обновлено: 2026-04-04.
> Документ задает execution-contract для разработки внутренней административной панели AutoBrief.
> В основу положены продуктовое описание панели из текущего запроса, reuse-анализ реального кода и правила из `AGENTS.md`, `rpd.md`, `rpd.refactoring.md`, `rpd.old.md`, `docs/**` и `vitepress-docs/docs/**`.
> Детальная execution matrix с reference zones, boundary verdicts, canonical contracts и backend gaps зафиксирована в `docs/admin/admin-execution-matrix.md`.
> Flow-by-flow register для backend contract strategy зафиксирован в `docs/admin/admin-backend-contract-register.md`.

## 1. Назначение

Внутренняя административная панель AutoBrief должна стать отдельным operational workspace для команды продукта, а не еще одной пользовательской dashboard-страницей и не параллельным мини-приложением со своей архитектурой.

Ключевая цель:

- собрать обзор платформы, реестр компаний, поддержку и внутренние ссылки в одном рабочем контуре;
- использовать текущие layout/UI/data-flow паттерны проекта только как reference, не создавая runtime-связей admin feature с другими feature-зонами;
- держать admin-panel в отдельной feature-зоне со своими owner-границами и без прямого контакта с другими `src/features/**`;
- не превращать admin-panel в новую god-feature с размазанными route/query/form/store обязанностями.

## 2. Что унаследовано из предыдущих RPD

Из `rpd.old.md` переносим и считаем обязательными:

- инкрементальную поставку вместо big rewrite;
- минимальный дифф и раздельность workstream-ов;
- запрет на новые зависимости без отдельного основания;
- приоритет на поведенческую совместимость и управляемость техдолга.

Из `rpd.md` переносим и считаем обязательными:

- синхронность `RPD <-> tasks <-> progress <-> ralph.sh`;
- явный scope каждой волны;
- запрет смешивать unrelated cleanup и feature-delivery в одном проходе;
- фиксацию verification-step в конце каждой волны.

Из `rpd.refactoring.md` переносим и считаем обязательными:

- company-aligned ownership model;
- thin page / route layer;
- feature entry как owner screen assembly;
- `TanStack Query + generated Kubb` как canonical server-state / transport boundary;
- `RHF + Zod` как единственный owner editable form state и validation;
- `Zustand` только для coarse-grained client flow state;
- запрет на god-hooks, neutral shims, faux API layers и broad public barrels.

## 3. Источники, которые были проанализированы

Текущий документ опирается на следующие реальные артефакты репозитория:

- `AGENTS.md`
- `rpd.md`
- `rpd.refactoring.md`
- `rpd.old.md`
- `docs/customer/full-refactor-plan.md`
- `docs/company/company-integration-checklist.md`
- `docs/help-center/help-center-integration-checklist.md`
- `docs/dashboard/dashboard-integration-checklist.md`
- `vitepress-docs/docs/architecture/data-flow-and-api.md`
- `vitepress-docs/docs/cookbook/add-new-feature.md`
- `vitepress-docs/docs/features/company.md`
- `src/app/providers/layout/**`
- `src/app/providers/router/routes/routes.tsx`
- `src/features/dashboard/**`
- `src/features/company/**`
- `src/features/help-center/**`
- `src/pages/dashboard/settings/**`
- `src/shared/api/schema/main.yaml`
- `src/shared/api/kubb/**`

## 4. Жесткие ограничения

- Admin-panel должна собираться из текущего проектного shell и shared UI, а не из отдельной дизайн-системы.
- Новый admin-route layer должен быть thin и не должен становиться owner-ом data-fetching, form lifecycle и dialog orchestration.
- `src/features/admin/**` должна быть отдельной feature-зоной и не должна импортировать runtime-код из других `src/features/**`.
- Если admin-панели нужен общий код, его нужно либо поднять в `src/shared/**`, либо оставить как admin-local implementation. Прямые runtime-связи `admin -> company/help-center/dashboard/...` запрещены.
- Generated Kubb/OpenAPI artifacts остаются canonical transport contract; локальные DTO, query keys и runtime validators нельзя дублировать вручную, если контракт уже сгенерирован.
- Пока backend для части admin-flow отсутствует, временным runtime transport layer для локальной разработки и UI-интеграции считается `Mock Service Worker`.
- Если backend contract слабый, его нужно чинить upstream в OpenAPI/Kubb либо закрывать одним явным boundary owner-ом. Нельзя размазывать `unknown`/`Partial`/ad-hoc guards по UI.
- `RHF` владеет только редактируемыми полями, `TanStack Query` владеет server state, `Zustand` владеет только flow state.
- Нельзя копировать `CompanyPageFeature`, `HelpCenterView` или `SettingsPage` в новую admin-папку. Допустимы только bounded extraction или прямое переиспользование.
- `ralph.sh`, `tasks.admin.json`, `progress-admin.md` и `rpd.admin.md` должны оставаться синхронными.

Уточнение по `MSW`:

- `MSW` — временный mock boundary, а не новый source of truth.
- Источником истины для transport contract остается OpenAPI/Kubb или явно зафиксированный draft contract до его генерации.
- `MSW` должен повторять запланированный backend shape, чтобы UI не строился вокруг локальных вымышленных полей.

## 5. Reuse-first анализ текущего проекта

### 5.1 Shell и навигация

Уже есть готовая оболочка:

- `src/app/providers/layout/Layout.tsx` — базовый dashboard layout;
- `src/app/providers/layout/LayoutSidebar/sidebarConfig.ts` — точка расширения навигации;
- `src/features/dashboard` и `src/shared/ui/DashboardShell` — page-level header/layout primitives.

Вывод:

- admin-panel должна использовать существующий layout и dashboard shell;
- вход в админку должен происходить только по прямой ссылке; отдельного пункта в основном dashboard sidebar быть не должно;
- внутри `/admin/**` допускается собственная конфигурация навигации без fork-а layout;
- новый route namespace должен жить рядом с текущими dashboard routes и переиспользовать те же shell-компоненты.

### 5.2 Company как главный референс ownership

Текущее `src/features/company/**` уже показывает правильную модель:

- `src/pages/dashboard/company/CompanyPage.tsx` — thin route wrapper;
- `src/features/company/modules/CompanyPageFeature/CompanyPageFeature.tsx` — feature-level screen assembly;
- `src/features/company/model/store/use-company-page-flow-store.ts` — flow-only Zustand store;
- `src/features/company/model/form/company-member-form.ts` — RHF + Zod boundary;
- `src/features/company/model/api/use-company-details.ts` и `company-member.service.ts` — Query/mutation layer на Kubb.

Вывод:

- admin companies flow должен повторять ownership-модель `company`, но оставаться отдельной feature-зоной;
- current `/company` — это self-service screen пользователя своей компании, а не внутренняя админка;
- `features/company` используется только как архитектурный reference, а не как runtime dependency для admin.

### 5.3 Help Center как референс support-boundary

Текущее `src/features/help-center/**` уже показывает правильную форму support request flow:

- `HelpCenterView` использует общий `DashboardPageLayout` и `DashboardPageHeader`;
- `SupportModal` разделяет mobile/desktop shell без дублирования form lifecycle;
- `support-request-form.ts` держит `RHF + Zod` boundary;
- `mutations.ts` использует generated Kubb mutation для `/api/v1/ticket/`.

Вывод:

- support inbox для admin должен использовать ticket contract и proven attachment/form patterns как reference;
- текущий API покрывает только создание тикета (`POST /api/v1/ticket/`), но не admin inbox/list/status flows;
- `features/help-center` не должен становиться runtime dependency для admin support.

### 5.4 Settings как референс section-driven layout

Текущее `src/pages/dashboard/settings/**` полезно как reference для:

- section-by-section screen composition;
- sidebar/anchor navigation;
- form sections и локальных UI blocks.

Вывод:

- links registry и некоторые admin details screens могут повторять section composition, но без runtime-зависимости от settings page;
- если понадобится section/sidebar pattern, его нужно поднимать как bounded shared primitive или feature-local shell, а не копировать JSX.

## 6. Что уже покрыто текущим API, а что нет

### 6.1 Уже покрыто OpenAPI/Kubb

Из `src/shared/api/schema/main.yaml` и generated Kubb уже доступны:

- список компаний: `GET /api/v1/company/`
- создание компании: `POST /api/v1/company/`
- получение компании: `GET /api/v1/company/{company_id}/`
- изменение компании: `PATCH /api/v1/company/{company_id}/`
- удаление компании: `DELETE /api/v1/company/{company_id}/`
- список участников компании: `GET /api/v1/company-user/{company_id}/`
- массовое добавление участников: `POST /api/v1/company-user/{company_id}/add-users/`
- update/delete участника: `PATCH` / `DELETE /api/v1/company-user/{company_id}/{user_id}/`
- создание обращения: `POST /api/v1/ticket/`
- список встреч: `GET /api/v1/meeting/`

### 6.2 Уже видимые contract gaps

В текущем API/схемах отсутствуют или неполны для admin-panel:

- агрегированный overview endpoint для токенов Яндекса, токенов Сбера, количества компаний и количества встреч;
- admin-only support inbox: list/detail/status/filter endpoints;
- links registry CRUD;
- company tags/comments contract;
- grafana link contract или deterministic server-provided builder;
- company logo в canonical DTO/schemas;
- нормализованный contract участника компании с `email`, `full_name`, `spec` в `CompanyUserDTO`;
- contract первичного импорта участников с построчной валидацией, конфликтами и invitation statuses;
- admin access / role boundary на уровне route и backend authorization.

Особенно важно:

- `CompanyDTO` сейчас не содержит logo field;
- `CompanyDTO.members` имеет слабый shape `{ [key: string]: unknown }[]`, а текущий runtime normalizer в `company-member.mappers.ts` компенсирует этот gap локально;
- `TicketDTO` хранит только request echo и не покрывает inbox/status workflow.

### 6.3 Временная стратегия до появления backend

Пока backend для части admin-panel не готов, разработка должна идти через `Mock Service Worker`.

Правила временной стратегии:

- `MSW` используется для overview aggregates, support inbox/status, links registry, tags/comments, Grafana bridge и других admin flows, где реального backend contract пока нет.
- Mock handlers должны жить как временный API boundary и повторять согласованный contract, а не маскировать его отсутствие произвольными ответами.
- Если draft contract еще не зафиксирован в OpenAPI, он должен быть явно описан рядом с admin feature boundary и затем перенесен upstream.
- После появления backend `MSW` должен заменяться contract-by-contract, без переписывания screen ownership и form/query/store границ.
- Нельзя строить UI так, чтобы он зависел от mock-only полей, которых нет в согласованном contract.

### 6.4 Contract strategy register по admin flows

Подробный flow-by-flow register вынесен в `docs/admin/admin-backend-contract-register.md`.

Краткий sync verdict для следующих волн:

- overview metrics — `extend OpenAPI` + временный `temporary boundary owner` / `MSW` до появления aggregate contract;
- companies registry — `reuse generated` company read contracts;
- company create/edit/delete — `reuse generated` для core CRUD, `extend OpenAPI` для logo contract;
- company detail workspace — `reuse generated` для base snapshot, `temporary boundary owner` для weak members read model, `extend OpenAPI` для analytics/tags/comments/Grafana;
- member onboarding/import — `extend OpenAPI`, при необходимости один temporary boundary owner вокруг draft/import contract;
- support inbox/detail/status — `extend OpenAPI` + временный `temporary boundary owner` / `MSW`;
- links registry — `extend OpenAPI` + временный `temporary boundary owner` / `MSW`.

Этот register обязателен для всех последующих admin waves: локальные DTO, shadow query keys и разрозненные UI guards вместо canonical contract strategy запрещены.

## 7. Целевая продуктовая структура admin-panel

Admin-panel должна состоять из четырех разделов.

### 7.1 Overview

Показывает:

- потраченные токены Яндекса;
- потраченные токены Сбера;
- количество компаний;
- количество встреч.

Фильтр периода:

- `1 day`
- `7 days`
- `30 days`
- custom range

Ownership:

- filter state: feature-local flow state;
- metric values: TanStack Query;
- date-range form: RHF + Zod, если используется полноценная форма выбора периода.

### 7.2 Companies

Состоит из двух уровней:

- companies registry;
- company detail workspace.

Registry должен поддерживать:

- list/search/open company;
- create company;
- edit/delete company.

Company detail должен поддерживать:

- company base info;
- company analytics by period;
- participants table;
- первичный импорт участников;
- tags/comments;
- Grafana link.

### 7.3 Support

Состоит из:

- support inbox list;
- ticket detail;
- status change;
- filters by company и date-time;
- attachment open/download.

### 7.4 Links

Состоит из:

- internal links registry list;
- create/edit/archive link;
- метаданных ссылки: title, category, url, description, sort/order, access note.

## 8. Целевая архитектура

### 8.1 Route и layout слой

Целевой route contract:

- `src/pages/admin/**` — только thin route wrappers;
- новый namespace вида `/admin`, `/admin/companies`, `/admin/companies/:companyId`, `/admin/support`, `/admin/links`;
- reuse существующего `HomeLayout`/sidebar/header primitives.

Page layer имеет право:

- читать route params;
- монтировать feature entry component;
- подключать route-local guards.

Page layer не имеет права:

- владеть query/mutation orchestration;
- держать dialog open state, editable form state и submit lifecycle;
- собирать giant prop bags для feature children.

### 8.2 Feature слой

Рекомендуемая структура:

```text
src/features/admin/
  index.ts
  shell/
  overview/
  companies/
  support/
  links/
```

Внутри каждой bounded зоны:

- `model/api/**` — query/mutation wrappers вокруг generated Kubb и явных admin-boundary adapters;
- `model/form/**` — RHF + Zod boundary для create/edit/import flows;
- `model/store/**` — только coarse-grained flow state;
- `modules/**` — screen sections, dialogs, drawers, compound feature blocks;
- `ui/**` — leaf components без orchestration.

Boundary rule:

- `src/features/admin/**` может импортировать только `src/shared/**`, `src/app/**`, generated Kubb/OpenAPI layer и собственные admin-модули;
- прямые runtime imports из `src/features/company/**`, `src/features/help-center/**`, `src/features/dashboard/**`, `src/features/projects/**` и других feature-зон запрещены;
- если общий код действительно нужен и вне admin, сначала выполняется bounded extraction в `src/shared/**`.

### 8.3 Reuse rules

- `DashboardPageLayout`, `DashboardPageHeader`, layout/navigation primitives и общие UI допускается использовать только через `src/shared/**` или `src/app/**`.
- `LayoutSidebar` не копируем; для dashboard нельзя добавлять отдельный entrypoint админки, а внутренняя навигация `/admin/**` расширяется через app-level config/boundary.
- `features/company`, `features/help-center`, `features/dashboard`, `pages/dashboard/settings/**` используются только как reference для паттернов и анализа.
- Если какая-то часть этих зон нужна admin runtime, сначала делается extraction в `src/shared/**`; прямой import в `src/features/admin/**` запрещен.
- Для временно отсутствующих backend flows screen/query boundary проектируется сразу как production-shaped, а реальные данные локально подаются через `MSW`.

### 8.4 UI и дизайн-ограничения

- Админка не получает отдельную дизайн-систему и не вводит новый набор bespoke UI-patterns.
- Для layout, filters, cards, tabs, tables, dialogs, buttons и service states используются только уже существующие компоненты проекта из `src/shared/**` и `src/app/**`.
- Допустимо делать более широкий контейнер, tabbed-композицию и более удобную группировку секций, но только на базе существующих project UI components.
- Нельзя придумывать новые "авторские" кнопки, отдельные admin-only control variants или декоративные компоненты, которых нет в текущем UI-контуре проекта.
- Целевой визуальный стиль admin-panel: лаконичный, плотный, удобный для операционной работы, с явным акцентом на filters, tables, summary и быстрые действия.

## 9. Ownership matrix для admin-panel

| Что хранится                                    | Где хранить                                           | Примечание                        |
| ----------------------------------------------- | ----------------------------------------------------- | --------------------------------- |
| Текущий период overview                         | feature-local Zustand или local state                 | Только committed filter / UI flow |
| Значения карточек overview                      | TanStack Query                                        | Query keys зависят от периода     |
| Поля create/edit company                        | RHF + Zod                                             | Не в store и не в Query cache     |
| Список компаний                                 | TanStack Query                                        | Generated company queries         |
| Открыт ли create/edit/delete dialog             | Zustand / local UI state                              | Только coarse-grained flow        |
| Поля импорта участников                         | RHF + Zod                                             | Array/import form boundary        |
| Результат импорта, conflicts, validation errors | RHF server mapping + mutation result                  | Не shadow-store                   |
| Список тикетов поддержки                        | TanStack Query                                        | После появления backend contract  |
| Статусы фильтров support inbox                  | RHF для transient input, Zustand для committed filter | Не каждая печать в query key      |
| Список ссылок                                   | TanStack Query                                        | После появления backend contract  |

## 10. Product и engineering правила по разделам

### 10.1 Overview

- Не собирать overview метрики вручную внутри page-компонента.
- Нельзя смешивать longfuse token integration, meetings count и company count в giant `useAdminDashboard`.
- Если токены приходят из внешнего источника, нужен явный boundary owner, который нормализует ответ один раз.
- Пока production backend для overview aggregates отсутствует, UI должен работать через `MSW` handlers, повторяющие согласованный aggregate contract.

### 10.2 Companies

- Company registry и company detail — это admin feature, а не новое состояние current `/company`.
- Нельзя подключать `features/company` как dependency admin runtime.
- Если какие-то company leaf pieces реально нужны admin, они сначала выделяются в `src/shared/**` или реализуются заново внутри admin boundary.
- Logo, tags, comments и Grafana не должны жить как ad-hoc local fields без server contract.

### 10.3 Member onboarding

- Импорт участников — отдельный workflow.
- Валидация email, duplicates, conflicts и role assignment должны жить в явном form/schema boundary.
- Промежуточные invitation statuses — canonical server state, не Zustand.
- Текущий runtime admin-panel должен reuse-ить generated `company-user` patch/delete writes для member management, а import preview/result держать в одном явном temporary boundary owner-е до появления canonical onboarding result contract в OpenAPI/Kubb.

### 10.4 Support

- Support inbox и ticket status — это server state.
- Existing help-center create-ticket flow не должен разрастаться до admin inbox через условные флаги и branch-логику.
- Нельзя делать direct runtime imports из `features/help-center` в `features/admin`.
- Attachments и field-level server errors должны reuse-ить proven patterns из help-center, но через отдельный owner.
- Пока admin support backend не готов, list/detail/status flows должны идти через `MSW`, а не через локальные массивы в компонентах.

### 10.5 Links

- Links registry не должен быть захардкоженным массивом в компоненте.
- Даже если в первой wave links будут статичны, boundary для будущего CRUD должен быть зафиксирован явно.
- Если реального backend еще нет, links CRUD временно поднимается через `MSW` поверх согласованного draft contract.

## 11. Предлагаемые волны реализации

### Wave ADMIN-A — analysis + contract register

- собрать reuse/gap matrix;
- зафиксировать direct boundary ban: `features/admin` не импортирует другие feature-зоны;
- зафиксировать реальные current assets и backend gaps;
- зафиксировать, какие admin flows до backend rollout закрываются через `MSW`;
- синхронизировать `rpd.admin.md`, `tasks.admin.json`, `progress-admin.md`, `ralph.sh`.

### Wave ADMIN-B — shell + routing

- route namespace `/admin/**`;
- прямой вход по ссылке без отдельного пункта админки в основном sidebar;
- thin pages и feature entrypoints.
- подготовка точки подключения `MSW` для admin routes, если реальные endpoints еще отсутствуют.

Текущее runtime-состояние:

- route namespace `/admin/**` и thin `src/pages/admin/**` уже внедрены;
- `HomeLayout`/`LayoutSidebar` переиспользуются для admin без layout fork;
- вход в админку зафиксирован только по прямой ссылке; отдельный пункт в dashboard sidebar убран, при этом внутренняя навигация `/admin/**` остается в общей layout-оболочке.

### Wave ADMIN-C — overview

- period filter boundary;
- admin overview queries;
- normalized integration boundary для longfuse/db metrics.
- временный `MSW` contract для aggregate endpoints, если production backend еще не доступен.

### Wave ADMIN-D — companies registry + company CRUD

- list/search/detail navigation;
- create/edit/delete company form boundary;
- logo contract decision.

Текущее runtime-состояние:

- registry/search/detail navigation уже работают через generated company queries и thin admin route wrappers;
- company create/edit/delete boundary реализован внутри `src/features/admin/companies/**` на `RHF + Zod` поверх generated company contracts;
- `PATCH` payload собирается из `dirtyFields`, detail cache обновляется mutation echo-ответом, list queries инвалидируются;
- `logo` не добавляется как ad-hoc field: runtime фиксирует explicit upstream gap до расширения OpenAPI/Kubb contract.

### Wave ADMIN-E — company detail workspace

- company analytics;
- members table;
- import/onboarding flow;
- tags/comments;
- Grafana bridge.

Текущее runtime-состояние:

- `/admin/companies/:companyId` теперь собирается bounded feature entrypoint-ом внутри `src/features/admin/companies/**`, а page layer остается thin wrapper;
- detail workspace разделен на identity/edit-delete, analytics-by-period, participants и tags/comments/Grafana sections вместо giant hook;
- generated company detail и company-user contracts продолжают быть canonical read boundaries, а weak `CompanyDTO.members` нормализуется один раз внутри admin-local boundary owner;
- analytics, tags/comments и Grafana bridge остаются временными admin boundary-owner contracts до расширения OpenAPI/Kubb и не импортируют runtime-код из `features/company`.

### Wave ADMIN-F — support + links

- support inbox/detail/status;
- links registry.
- для неподнятых backend endpoints используется `MSW`, но shape данных должен повторять согласованный contract.

Текущее runtime-состояние:

- `src/features/admin/support/**` теперь владеет отдельным admin support inbox boundary: RHF + Zod используются для filters/status forms, TanStack Query — для inbox/detail snapshots, а Zustand держит только committed filters и выбранный ticket id.
- Support inbox/detail/status flows живут на одном temporary boundary owner-е до расширения OpenAPI/Kubb и не импортируют runtime-код из `src/features/help-center/**`.
- Attachment open/download actions и server-error mapping повторяют proven support patterns через shared UI/helpers, но без смешения с user-facing create-ticket flow.
- `src/features/admin/links/**` теперь владеет links registry boundary: RHF + Zod держат filters/create-edit forms, TanStack Query — registry snapshot и mutation invalidation, а Zustand хранит только committed filter state.
- Links list/create/edit/archive flows живут на одном temporary boundary owner-е с explicit draft CRUD contract и не маскируются hardcoded массивом внутри screen component.
- Section-driven composition reuse-ит dashboard/settings layout patterns только как reference и остается admin-local реализацией без runtime-импортов из `src/pages/dashboard/settings/**`.

### Wave ADMIN-G — verification + docs sync

- route/public API cleanup;
- docs sync;
- final checks.

Текущее runtime-состояние:

- `src/features/admin/index.ts` зафиксирован как единственный внешний feature public API для admin screen assembly; page wrappers в `src/pages/admin/**` импортируют только `@/features/admin` и остаются thin.
- `src/pages/admin/index.ts` остается единственным page-level entrypoint для router/layout integration; `src/app/providers/router/**` и `src/app/providers/layout/**` не зависят от deep imports в admin pages или feature internals.
- Временный placeholder export `AdminCompanyWorkspaceScreen` закрыт: company detail runtime собирается только внутри `src/features/admin/companies/**`, без второго параллельного shell contract.
- Bounded reusable owners для admin-panel зафиксированы окончательно: runtime reuse идет только через `src/app/**`, `src/shared/ui/DashboardShell/**`, `src/shared/ui/**`, `src/shared/utils/**` и generated `src/shared/api/**` contracts.
- `scripts/check-admin-boundaries.cjs` добавлен как automated guardrail против deep-import drift и cross-feature runtime imports в `company/help-center/dashboard/settings` reference zones.
- Отдельных admin-specific compatibility shims больше не осталось; sanctioned external surfaces ограничены `@/features/admin` и `@/pages/admin`.
- Финальная UX/copy verification подтверждает, что `overview`, `companies`, `support` и `links` читаются как единый operational workspace, а русская версия admin-panel не показывает пользовательский английский copy вне технических contract identifiers.
- Правило входа остается неизменным: отдельного dashboard sidebar entry для админки нет, а визуальный слой продолжает собираться только из существующих shared/dashboard-shell primitives без нового admin-only UI-kit.

## 12. Definition of Done

Admin-panel change считается завершенным только если:

- page layer остается thin;
- reusable feature entry собирает экран без giant hook;
- `TanStack Query`, `RHF + Zod`, `Zustand` используются по ownership matrix;
- generated Kubb contracts reused, а gaps закрыты upstream или одним boundary owner-ом;
- `src/features/admin/**` не имеет direct runtime imports из других feature-зон;
- временные `MSW` handlers описаны как временный слой и не подменяют собой contract source of truth;
- не создан параллельный admin design system/layout fork;
- `tasks.admin.json`, `progress-admin.md`, `rpd.admin.md`, `ralph.sh` синхронизированы;
- verification-step реально выполнен и зафиксирован.
