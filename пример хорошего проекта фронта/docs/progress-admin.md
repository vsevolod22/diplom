## 2026-04-05 — TASK-ADMIN-016 final UX/copy verification

Summary:

- `docs/admin/admin-feedback.md` переведен из формата "что нужно исправить" в финальный verification verdict: подтверждены закрытые design/copy gaps, сохранение direct-link входа и отсутствие отдельного admin-only UI-kit.
- `docs/rpd.admin.md` синхронизирован с фактическим состоянием `Wave ADMIN-G`: admin workspace остается единым operational shell для `overview`, `companies`, `support` и `links`, а русская версия не показывает пользовательский английский copy вне технических contract identifiers.
- Shell-проверки подтвердили, что `src/app/providers/layout/LayoutSidebar/sidebarConfig.ts` не добавляет admin entry в dashboard sidebar, `src/app/providers/router/routes/routes.tsx` сохраняет отдельный admin route-set, а `public/locales/ru/admin.json` не содержит pure-English locale values.
- Остаточные риски сведены к backend contract gaps и будущему ручному regression-проходу на живых данных для support/links/company-detail adjunct flows; polish-фаза на текущем моковом runtime считается закрытой.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm run build`, `pnpm run check:admin-boundaries` и targeted shell-audit по route/sidebar/localization guardrails.

## 2026-04-05 — TASK-ADMIN-015 russian copy and mock cleanup

Summary:

- В `public/locales/ru/admin.json` убран пользовательский английский copy для overview, companies, company detail, support и links: рабочие descriptions, helper-тексты и CTA стали русскоязычными и менее техническими.
- В `src/features/admin/support/api.ts`, `src/features/admin/links/api.ts` и `src/features/admin/companies/detail/api.ts` локализованы mock titles, descriptions, notes, attachment labels, SLA-подписи, fallback/error messages и company-detail activity copy.
- Точечный `rg` по mock owners и `public/locales/ru/admin.json` больше не находит старые английские строки из admin runtime copy; в коде остаются только допустимые brand names, contract identifiers, URLs и validation keys.
- Проверки задачи выполнены: `pnpm exec tsc --noEmit --pretty false`, `node -e "JSON.parse(require('fs').readFileSync('public/locales/ru/admin.json','utf8'))"` и дополнительный `pnpm run check:admin-boundaries` проходят.

## 2026-04-05 — TASK-ADMIN-014 design polish pass

Summary:

- В `src/features/admin/shell/ui/AdminWorkspaceScreen.tsx` собран более плотный admin hero: highlights, summary/stat cards и action-entry cards теперь задают единый visual contract для `overview`, `companies`, `support` и `links`.
- В `src/features/admin/shell/ui/AdminWorkspaceScreen.tsx` верхняя навигация собрана в tabs поверх существующего shared UI, а быстрые переходы к соседним admin flows вынесены в отдельный related-workflows блок вместо ощущения разрозненных заглушек.
- Внутри `src/features/admin/shell/ui/AdminSurface.tsx` появился admin-local split layout для wide screens, а фильтры, registry/inbox/detail/cards и service states в `src/features/admin/**` переведены на него без выхода за admin boundaries.
- Фильтры в `src/features/admin/companies/form.tsx`, `src/features/admin/support/form.tsx` и `src/features/admin/links/ui/AdminLinksFiltersForm.tsx` стали более собранными и sticky на wide layouts; таблицы и section-cards получили единый header/state treatment.
- Русская admin copy синхронизирована с новым visual contract в `public/locales/ru/admin.json`: добавлены highlights, stats и workspace labels для overview, companies, support и links.
- Проверки задачи выполнены: `pnpm exec tsc --noEmit --pretty false` и `pnpm run check:admin-boundaries` проходят; targeted `rg` подтверждает единый surface contract по overview/companies/support/links и отсутствие direct runtime imports из других `src/features/**`.

## 2026-04-05 — TASK-ADMIN-013 design/copy feedback artifact

Summary:

- Добавлен новый feedback-артефакт `docs/admin/admin-feedback.md` с понятным разбором второго прохода по admin-panel: визуальные gaps, смешанный язык в моках и локалях, порядок исправлений и definition of done.
- В feedback отдельно зафиксированы проблемные зоны shell и mock-copy: `src/features/admin/shell/ui/AdminWorkspaceScreen.tsx`, `src/features/admin/support/api.ts`, `src/features/admin/links/api.ts`, `src/features/admin/companies/detail/api.ts` и `public/locales/ru/admin.json`.
- `docs/tasks.admin.json` расширен новыми follow-up waves: дизайн-полировка админки, очистка русского текста в моках/локалях и финальная UX/copy verification.

## 2026-04-04 — Admin-panel track baseline

Summary:

- Зафиксирован отдельный execution-contract для internal admin-panel в `rpd.admin.md`.
- В baseline включены правила из `rpd.md`, `rpd.refactoring.md` и `rpd.old.md`: incremental delivery, company-aligned ownership, `Kubb/TanStack Query` для server state, `RHF + Zod` для forms, `Zustand` только для flow state.
- Reuse-анализ подтвержден только как reference: admin-panel должна строиться как отдельная `features/admin` зона без direct runtime imports из других `src/features/**`.
- OpenAPI/Kubb уже покрывают companies CRUD, company users, ticket create и meetings list, но не покрывают admin overview aggregates, support inbox/status, links registry, company tags/comments, Grafana link, company logo и полноценный participant onboarding result contract.
- До появления backend для этих admin flows временным transport layer зафиксирован `Mock Service Worker`; он должен повторять согласованный contract и не становиться отдельным источником истины.
- Для дальнейшей автоматизации нужен отдельный `ralph.sh` workflow mode с `tasks.admin.json` и `progress-admin.md`.

## 2026-04-04 — TASK-ADMIN-001 execution matrix

Summary:

- Добавлен явный artifact `docs/admin/admin-execution-matrix.md` с reference zones для `layout/router`, `dashboard shell`, `company`, `help-center`, `settings` и `OpenAPI/Kubb`.
- По каждому admin workspace (`overview`, `companies/detail`, `support inbox`, `links registry`) зафиксированы reference owner, boundary verdict, anti-goals и прямой запрет на feature-to-feature runtime imports.
- Отдельно перечислены canonical contracts, уже покрытые OpenAPI/Kubb: companies CRUD, company users, ticket create, meetings list.
- Отдельно выделены backend gaps: overview aggregates, support inbox/detail/status, links registry CRUD, tags/comments, Grafana link, company logo и participant import validation result.
- Матрица выборочно сверена с реальным кодом и схемой по reference-файлам из `src/app/providers/layout/**`, `src/features/company/**`, `src/features/help-center/**`, `src/features/dashboard/**`, `src/pages/dashboard/settings/**` и `src/shared/api/schema/main.yaml`.

## 2026-04-04 — TASK-ADMIN-002 route and shell contract

Summary:

- Добавлен отдельный runtime namespace `/admin/**` с thin route wrappers в `src/pages/admin/**` и feature-owned screen assembly в `src/features/admin/**`.
- В router-слое появился `AdminRoute`, а `HomeLayout` переиспользуется и для dashboard, и для admin workspace без fork-а layout/header/sidebar JSX.
- Вход в админку зафиксирован только по прямой ссылке: отдельный entrypoint в dashboard sidebar убран, а внутри `/admin` остается отдельная navigation-конфигурация без дублирования `LayoutSidebar`.
- Зарезервированы admin route boundaries для `/admin`, `/admin/companies`, `/admin/companies/:companyId`, `/admin/support` и `/admin/links`, чтобы следующие волны могли добавлять query/form/store ownership без пересборки page layer.

## 2026-04-04 — TASK-ADMIN-003 backend contract register

Summary:

- Добавлен `docs/admin/admin-backend-contract-register.md` с явным verdict по каждому admin flow: `reuse generated`, `extend OpenAPI` или `temporary boundary owner`.
- Для overview, support inbox, links registry и import-preview зон отдельно зафиксирован временный `MSW handler contract`, чтобы mock оставался transport boundary, а не становился источником произвольных данных.
- Явно перечислены weak contracts, которые нельзя прятать в UI: `CompanyDTO.members`, отсутствие `logo` в `CompanyDTO`, weak `company-user add-users` request/response и `TicketDTO`, покрывающий только create-ticket echo.
- `docs/rpd.admin.md` синхронизирован с register: следующие admin waves теперь имеют короткий contract verdict по overview, companies, member onboarding, support и links flows.

## 2026-04-04 — TASK-ADMIN-005 companies registry

Summary:

- `src/features/admin/companies/**` стал отдельным feature boundary для admin companies registry: Zod-схема filter form, RHF form owner, committed filter Zustand store и query wrapper поверх generated Kubb company list contract.
- `AdminCompaniesScreen` теперь собирает реальный list/search/open flow внутри feature entry и остается изолированным от runtime-кода `src/features/company/**`.
- Cache identity осталась за Kubb/TanStack Query: `src/features/admin/companies/queries.ts` reuse-ит `getApiV1CompanyQueryOptions(...)` и `useGetApiV1Company(...)` вместо локальных query keys.
- Для open flow добавлен route helper `getAdminCompanyDetailsPath(...)` в `src/app/providers/router/routes/route-paths.ts`, а registry table ведет в уже зарезервированный `/admin/companies/:companyId` workspace.
- Локали `public/locales/en/admin.json` и `public/locales/ru/admin.json` расширены строками для registry filters, table states, statuses и action entrypoints.
- Проверки задачи выполнены: `pnpm exec tsc --noEmit --pretty false` проходит; `rg` подтвердил отсутствие runtime-импортов из `features/company`; query wrapper и consumer остались привязаны к generated Kubb contracts.

## 2026-04-04 — TASK-ADMIN-006 company CRUD boundary

Summary:

- `src/features/admin/companies/crud/**` добавил отдельный create/edit/delete boundary с feature-local `schema.ts`, `form.tsx`, `queries.ts`, `mutations.ts`, `submit.ts` и `mappers.ts` поверх generated company contracts.
- Create flow открывается из registry, использует `POST /api/v1/company/`, прогревает detail cache canonical echo-ответом, инвалидирует company list queries и переводит пользователя в `/admin/companies/:companyId`.
- Edit flow на `/admin/companies/:companyId` использует generated detail query, мержит новые snapshots через `reset(..., { keepDirtyValues: true })`, а `PATCH` payload собирает только из `dirtyFields`.
- Edit screen дополнительно memoize-ит mapped form snapshot перед `reset(...)`, поэтому фоновые refetch/re-render не пересеивают RHF baseline без реального изменения company snapshot.
- Delete flow централизован в одном admin boundary component/hook pair: `DELETE /api/v1/company/{company_id}/` обновляет detail cache canonical echo-ответом, инвалидирует list cache и возвращает пользователя к registry.
- `logo` не превращён в ad-hoc form field: runtime явно фиксирует upstream OpenAPI/Kubb gap через dedicated notice и оставляет logo contract outside form boundary до canonical schema update.
- Проверки задачи переисполнены после финальной полировки: `pnpm exec tsc --noEmit --pretty false`, `pnpm run test:jest -- --runInBand tests/features/admin/companies/crud/submit.test.ts tests/features/admin/companies/crud/mutations.test.ts tests/features/admin/task-admin-006-company-crud-boundary.test.ts` и `rg`-проверка ownership подтвердили RHF/Zod + TanStack Query contract без утечки form state в Zustand и без cross-feature runtime imports.

## 2026-04-04 — TASK-ADMIN-007 company detail workspace

Summary:

- `src/features/admin/companies/crud/AdminCompanyDetailsScreen.tsx` перестроен в bounded workspace assembly: identity/edit-delete, analytics-by-period, participants и tags/comments/Grafana sections собираются feature entrypoint-ом без giant hook и без утечки orchestration в `src/pages/admin/**`.
- Для analytics и operations sections добавлен admin-local temporary boundary owner в `src/features/admin/companies/detail/api.ts` + `queries.ts`; query ownership остается у TanStack Query, а participants section reuse-ит generated `company-user` contract и нормализует weak `CompanyDTO.members` один раз в `mappers.ts`.
- RHF + Zod используются только там, где это форма: period filter вынесен в `src/features/admin/companies/detail/form.tsx`, committed analytics period и participant status живут в маленьком feature-local Zustand store как coarse-grained workspace flow state.
- Detail workspace не импортирует runtime-код из `features/company`, `features/help-center` или `features/dashboard`; текущий `/company` self-service flow не меняется.
- Проверки задачи выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm run test:jest -- --runInBand tests/features/admin/company-details/mappers.test.ts tests/features/admin/task-admin-007-company-detail-workspace.test.ts tests/features/admin/companies/crud/submit.test.ts tests/features/admin/companies/crud/mutations.test.ts tests/features/admin/task-admin-006-company-crud-boundary.test.ts`, а также `rg`-проверка подтвердила thin page wrapper и отсутствие direct runtime imports из других feature-зон.

## 2026-04-04 — TASK-ADMIN-008 participant onboarding and member management

Summary:

- `src/features/admin/companies/detail/ui/AdminCompanyParticipantOnboardingCard.tsx` добавил отдельную RHF + Zod boundary для email/role/spec onboarding rows на `useFieldArray`, с полными `defaultValues` и без textarea parsing в submit handler.
- `src/features/admin/companies/detail/mutations.ts`, `queries.ts` и `api.ts` держат validation/conflict/invitation result внутри TanStack Query: onboarding activity живет под отдельным admin query key, а edit/delete reuse-ят generated `company-user` patch/delete mutations без Zustand shadow-store.
- `src/features/admin/companies/detail/ui/AdminCompanyParticipantsSection.tsx` теперь собирает onboarding, member edit и delete flows локально внутри admin participants section и не импортирует runtime-код из `features/company`.
- `src/shared/api/schema/main.yaml` расширен для текущих `company-user` write boundaries: `CompanyUserCreateDTO` теперь явно фиксирует `email/spec`, а `CompanyUserStatusDTO` — `role/spec`, чтобы текущие membership writes меньше опирались на schema-gap casts.
- Проверки задачи выполнены: `pnpm run kubb:generate`, `pnpm exec tsc --noEmit --pretty false`, `pnpm run test:jest -- --runInBand tests/features/admin/companies/detail/submit.test.ts tests/features/admin/companies/detail/api.test.ts tests/features/admin/task-admin-008-participant-onboarding-boundary.test.ts tests/features/admin/company-details/mappers.test.ts tests/features/admin/task-admin-007-company-detail-workspace.test.ts` и `rg`-проверка подтвердила отсутствие direct runtime imports из других feature-зон.

## 2026-04-04 — TASK-ADMIN-009 support inbox boundary

Summary:

- `src/features/admin/support/**` добавил отдельный admin support owner layer с feature-local `schema.ts`, `api.ts`, `queries.ts`, `mutations.ts`, `store.ts`, `form.tsx`, `submit.ts` и `ui/**` вместо placeholder shell внутри `src/features/admin/shell/**`.
- `AdminSupportScreen` теперь собирает list/detail/status/filter flows внутри feature entrypoint-а: RHF + Zod владеют editable filters и status dialog, TanStack Query — inbox/detail snapshots, а маленький Zustand store держит только committed filters и selected ticket id.
- До появления canonical backend contract support inbox использует один temporary boundary owner поверх composed generated `ticketDTOSchema`; attachment open/download actions и status history живут внутри этого boundary без локальных DTO-клонов по всему UI.
- Status mutation централизован в `mutations.ts` + `submit.ts`: detail cache патчится через `setQueryData`, inbox queries инвалидируются, а server validation errors маппятся обратно в RHF через `setError(...)` / `root.server`.
- Admin support runtime не импортирует `src/features/help-center/**`; user-facing create-ticket flow остается отдельным owner-ом для `POST /api/v1/ticket/`.
- Проверки задачи выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm run test:jest -- --runInBand tests/features/admin/support/api.test.ts tests/features/admin/task-admin-009-support-inbox-boundary.test.ts`, `rg`-проверка committed filter wiring и отсутствия `features/help-center` import-ов, а также JSON parse-проверка `public/locales/en/admin.json` и `public/locales/ru/admin.json`.

## 2026-04-04 — TASK-ADMIN-010 links registry boundary

Summary:

- `src/features/admin/links/**` добавил отдельный owner layer для admin links registry: `schema.ts`, `api.ts`, `queries.ts`, `mutations.ts`, `store.ts`, `form.tsx`, `submit.ts` и `ui/**` заменили placeholder shell на реальный list/create/edit/archive flow.
- `AdminLinksScreen` теперь собирает section-driven workspace внутри feature entrypoint-а: RHF + Zod владеют filters и create/edit формами, TanStack Query — registry snapshot и mutation invalidation, а маленький Zustand store держит только committed filters.
- Временный registry fixture переехал в явный boundary owner `src/features/admin/links/api.ts`; screen component больше не содержит hardcoded массива ссылок и не импортирует runtime-код из `src/features/company/**` или `src/features/help-center/**`.
- Draft transport contract зафиксирован и в runtime, и в docs: list/create/edit/archive echoes покрывают `section`, `order`, `visibility`, `status` и audit metadata, чтобы следующий шаг был прямым переносом в OpenAPI/Kubb.
- Проверки задачи выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm run test:jest -- --runInBand tests/features/admin/links/api.test.ts tests/features/admin/task-admin-010-links-registry-boundary.test.ts`, `rg -n "useAdminLinksRegistryQuery|useAdminLinksRegistryStore|createInitialLinksRegistry" src/features/admin/links src/pages/admin/links`, `rg -n "https://ops.autobrief.example|createInitialLinksRegistry" src/features/admin/links/AdminLinksScreen.tsx`, а также JSON parse-проверка `public/locales/en/admin.json` и `public/locales/ru/admin.json`.

## 2026-04-04 — TASK-ADMIN-011 runtime/docs/public API sync

Summary:

- `src/features/admin/index.ts` и `src/pages/admin/index.ts` зафиксированы как единственные sanctioned external surfaces для admin feature/page consumers; deep-import drift в admin internals теперь считается явным boundary violation.
- Удален legacy placeholder `src/features/admin/shell/screens/AdminCompanyWorkspaceScreen.tsx`, а `src/features/admin/shell/index.ts` больше не держит второй параллельный company workspace contract.
- Добавлен guardrail `scripts/check-admin-boundaries.cjs` и script entry `pnpm run check:admin-boundaries`, который валидирует отсутствие external deep imports в `src/features/admin/**` / `src/pages/admin/**` и запрещает runtime imports из `src/features/company/**`, `src/features/help-center/**`, `src/features/dashboard/**` и `src/pages/dashboard/settings/**` внутри admin scope.
- `docs/admin/admin-execution-matrix.md` и `docs/rpd.admin.md` синхронизированы с фактическим runtime graph: final reusable boundaries, stable public APIs и отсутствие admin-specific compatibility shims перечислены явно.
- Проверки задачи выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm run check:admin-boundaries`, targeted `rg`-поиск по admin/company/help-center/dashboard/settings imports и `pnpm run test:jest -- --runInBand tests/features/admin/task-admin-011-runtime-boundaries.test.ts`.

## 2026-04-04 — TASK-ADMIN-012 final verification wave

Summary:

- Финальный ownership-contract admin-panel подтвержден в актуальном runtime: реализованы `overview`, `companies registry/detail`, `support inbox` и `links registry`, при этом page layer в `src/pages/admin/**` остается thin, а screen assembly и state ownership живут внутри `src/features/admin/**`.
- Reuse boundaries закреплены без cross-feature drift: admin runtime использует только `src/app/**`, `src/shared/**` и generated `src/shared/api/**` contracts, а `pnpm run check:admin-boundaries` подтверждает отсутствие direct runtime imports из `src/features/company/**`, `src/features/help-center/**`, `src/features/dashboard/**` и `src/pages/dashboard/settings/**`.
- Осознанно оставленные contract gaps зафиксированы и не замаскированы UI guards: overview aggregates, support inbox/detail/status endpoints, links registry CRUD, company `logo`, Grafana bridge, tags/comments и participant onboarding result остаются либо upstream OpenAPI/Kubb work, либо явными temporary boundary owners до обновления backend contract.
- Admin workflow-артефакты синхронизированы: `docs/rpd.admin.md` содержит итоговый ownership matrix и Wave ADMIN-G contract, `docs/tasks.admin.json` закрывает backlog статусом `done`, `docs/progress-admin.md` фиксирует verification summary, а `scripts/ralph.sh` поддерживает `admin-panel` mode с `docs/tasks.admin.json` и `docs/progress-admin.md` как canonical files.
- Проверки задачи выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm run build` и `pnpm run check:admin-boundaries` проходят; в build остаются только уже существующие вне admin scope предупреждения Vite/Rollup про circular re-exports в `meetings/projects` и notice про `baseline-browser-mapping`.

## 2026-04-05 — TASK-ADMIN-016 final UX/copy verification

Summary:

- `docs/admin/admin-feedback.md` переведен из списка замечаний в финальный verification verdict: design/copy pass по `overview`, `companies`, `support` и `links` закрыт, а оставшиеся риски явно сведены к backend contract gaps, а не к runtime UX debt.
- Синхронность между docs и runtime подтверждена: rule «вход только по прямой ссылке» остается в `src/app/providers/layout/LayoutSidebar/sidebarConfig.ts` и `src/app/providers/router/routes/route-paths.ts`, а feedback doc явно фиксирует отсутствие dashboard sidebar entrypoint для admin вне `/admin`.
- Русская admin surface проходит copy-check: `public/locales/ru/admin.json` и admin-local boundary owners больше не подмешивают пользовательский английский текст в titles, descriptions, notes, SLA copy и CTA; английские имена/URL остаются только как технические идентификаторы или адреса.
- Остаточные UX-риски сведены к non-blocking contract темам: overview aggregates, support inbox/detail/status endpoints, links CRUD transport, company `logo`, Grafana bridge, tags/comments и participant onboarding result остаются в `docs/admin/admin-backend-contract-register.md` и `docs/rpd.admin.md` как следующий backend/Kubb track.
- Проверки задачи выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm run build`, а также targeted `rg`-проверки по `docs/admin/admin-feedback.md`, `docs/tasks.admin.json`, `docs/progress-admin.md`, `src/app/providers/layout/LayoutSidebar/sidebarConfig.ts` и `src/app/providers/router/routes/**`; `pnpm run build` проходит с уже существующими вне admin scope предупреждениями Vite/Rollup про circular re-exports и notice про `baseline-browser-mapping`.

## 2026-04-05 — TASK-ADMIN-015 russian admin copy cleanup

Summary:

- `public/locales/ru/admin.json` очищен от пользовательской латиницы в helper-copy и placeholders: убраны англоязычные шаблоны для названия компании, email-примера, URL placeholder и raw DTO field list в описании links contract.
- `src/features/admin/support/api.ts` и `src/features/admin/companies/detail/api.ts` больше не подмешивают в русскую surface английские имена и mock-author labels: requester names, системный actor и authors в comments переведены в русскоязычный runtime copy.
- `src/features/admin/companies/detail/mappers.ts` больше не отдает английские fallback-строки `unknown-user` и `unknown-role` в участниках компании; дефолтные значения теперь остаются русскими и не обходят i18n copy.
- Targeted copy-check подтверждает, что в admin runtime остались только технические идентификаторы, адреса и общеупотребимые product acronyms вроде `SSO`, `Chrome` и `Safari`, а не пользовательские английские titles, descriptions, notes или CTA.
- Проверки задачи выполнены: `pnpm exec tsc --noEmit --pretty false`, `node -e "JSON.parse(require('fs').readFileSync('public/locales/ru/admin.json','utf8'))"`, targeted `rg` по `src/features/admin/**` и `public/locales/ru/admin.json`, а также дополнительная boundary-проверка `pnpm run check:admin-boundaries`.
