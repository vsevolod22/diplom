## 2026-04-05 — TASK-ADMIN-APP-017 standalone workspace scaffold created

Summary:

- Создан новый standalone workspace `apps/admin-app/**` с собственными `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html` и локальным `src/main.tsx`, так что новый admin bootstrap больше не опирается на `src/admin-app/main.tsx` как production entrypoint.
- Внутри workspace поднят минимальный self-contained слой `src/app`, `src/pages`, `src/features`, `src/shared`: локальный router/shell, overview feature и базовые UI primitives живут внутри `apps/admin-app/src/**` и не deep-import-ят embedded admin runtime.
- Для developer wiring добавлены root-скрипты `dev:admin-app:standalone`, `typecheck:admin-app:standalone`, `build:admin-app:standalone`, `preview:admin-app:standalone`, а `scripts/ralph.sh` обновлён так, чтобы admin-app workflow явно включал `apps/admin-app/**` в scope нового трека.
- Проверки выполнены: `pnpm --dir apps/admin-app typecheck`, `pnpm --dir apps/admin-app build`, `pnpm run typecheck:admin-app:standalone`, `pnpm run build:admin-app:standalone`, `bash -n scripts/ralph.sh`.

## 2026-04-05 — TASK-ADMIN-APP-016 standalone migration contract locked

Summary:

- Проверен и зафиксирован migration-contract для следующей волны: `src/admin-app/**` больше не считается финальным target-state, новым source-of-truth target указан standalone workspace `apps/admin-app/**`.
- В `docs/rpd.admin-app.md` подтверждены обязательные boundaries нового проекта: собственные `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, локальный `src/app|pages|features|shared` и обязательное дублирование UI-слоя в `apps/admin-app/src/shared/ui/**`.
- Backlog `docs/tasks.admin-app.json` содержит связанную цепочку `TASK-ADMIN-APP-017`...`TASK-ADMIN-APP-022` для scaffold, UI duplication, app/shared infra migration, feature/page migration, workspace wiring и финальной decoupling verification.
- Дополнительно проверены consistency-артефакты: standalone wave уже отражена в progress, а `scripts/ralph.sh` проходит `bash -n`, так что docs/workflow слой остаётся синхронным перед переходом к scaffold-задаче.

## 2026-04-05 — standalone admin workspace migration wave planned

Summary:

- Зафиксирована следующая migration wave для admin-панели: текущий `src/admin-app/**` больше не считается финальной целью, новый target-state перенесён в standalone workspace `apps/admin-app/**`.
- В `RPD` добавлен новый контракт на полную изоляцию: собственные `package/config` boundaries, локальный `src/shared/ui/**`, локальная сборка и запрет на runtime imports из root `src/**` и embedded `src/admin-app/**`.
- Backlog расширен задачами `TASK-ADMIN-APP-016`...`TASK-ADMIN-APP-022`: analysis, scaffold нового workspace, дублирование UI, перенос shared/app infra, миграция features/pages, настройка scripts/workflow и финальная decoupling verification.

## 2026-04-05 — TASK-ADMIN-APP-015 admin-app bootstrap + feature-contract verification

Summary:

- Подтверждена bootstrap isolation нового admin-app: `index.html` по-прежнему грузит только `src/main.tsx`, отдельный `admin.html` грузит только `src/admin-app/main.tsx`, а `vite.admin.config.ts` собирает отдельный entrypoint в `dist-admin` без смешивания с основным `vite.config.ts`.
- Зафиксирована финальная company-like feature structure для `src/admin-app/features/**`: каждая feature остаётся в раскладке `model/modules/ui` с публичным `index.ts`, reuse идёт через `src/admin-app/shared/**`, а root-level screen drift не возвращается.
- Для повторяемой verification wave добавлен узкий контрактный чекер `scripts/check-admin-app-contract.cjs` и npm-скрипт `check:admin-app-contract`; он валидирует bootstrap isolation, проверяет feature roots на `index.ts`-only public entry, запрещает `screen/screens` артефакты и ловит импорты из main-app layers вместо `src/admin-app/shared/**`.
- Во время проверки удалён пустой drift-артефакт `src/admin-app/features/home`, который не соответствовал финальному feature-contract и не должен был оставаться в новом admin-app.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm run build:admin-app`, `pnpm run check:admin-app-contract`, targeted проверка `index.html`, `admin.html`, `vite.config.ts`, `vite.admin.config.ts` и targeted `rg`/структурная валидация по `src/admin-app/features/**`.

## 2026-04-05 — TASK-ADMIN-APP-014 overview feature-shape refactor

Summary:

- `src/admin-app/features/overview/**` больше не живет как одиночный `AdminOverviewScreen.tsx`: feature root оставлен только с публичным `index.ts`, а ownership разнесён по `model/read-model.ts`, `modules/AdminOverviewFeature/**` и `ui/**`.
- Page integration осталась тонкой: `src/admin-app/pages/overview/AdminOverviewPage.tsx` теперь только монтирует `AdminOverviewFeature`, а screen assembly переехал в `src/admin-app/features/overview/modules/AdminOverviewFeature/AdminOverviewFeature.tsx`.
- Overview адаптирован под read-only scenario без screen-only/ui-only drift: read-model собирает app-level и context routes поверх `src/admin-app/shared/config/**`, а UI разделён на `AdminOverviewRoutesTable` и `AdminOverviewContextPanel` поверх `AdminAppFrame` и `AdminNotice` из `src/admin-app/shared/**`.
- Overview feature не дублирует app shell: внутри feature нет `AdminAppShell`, навигация остаётся лаконичной и app-level, а контекстный маршрут карточки компании описан как часть feature-flow, а не как отдельный shell block.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm run build:admin-app`, `find src/admin-app/features/overview -maxdepth 4 -type f | sort` и `rg` на отсутствие `AdminAppShell`/`AdminOverviewScreen` внутри нового overview feature.

## 2026-04-05 — TASK-ADMIN-APP-013 links feature-shape refactor

Summary:

- `src/admin-app/features/links/**` перестроен под company-like contract: feature root теперь содержит только публичный `index.ts`, а ownership разнесён по `model/api/**`, `model/form/**`, `model/store/**`, `modules/**` и `ui/**`.
- Page integration осталась тонкой: `src/admin-app/pages/links/AdminLinksPage.tsx` теперь только монтирует `AdminLinksFeature`, а screen assembly переехал в `src/admin-app/features/links/modules/AdminLinksFeature/AdminLinksFeature.tsx`.
- Links feature больше не выглядит как top-level screen с россыпью `api/form/mutations/queries/schema/store/submit`: query/mutation boundary живёт в `src/admin-app/features/links/model/api/**`, RHF + Zod формы и error mapping — в `src/admin-app/features/links/model/form/**`, Zustand orchestration store — в `src/admin-app/features/links/model/store/use-admin-app-links-store.ts`, а рабочие панели реестра/detail/editor/archive остались в `ui/**`.
- Links flow продолжает использовать уже вынесенный admin-app shared layer без legacy runtime reuse: `AdminAppFrame`, `AdminFiltersPanel`, `AdminFilterActions`, `AdminNotice`, `AdminPlaceholderPanel` и `formatAdminAppDateTime` приходят из `src/admin-app/shared/**`, без deep-import в старый встроенный `/admin`.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm exec vite build --config vite.admin.config.ts`, `find src/admin-app/features/links -maxdepth 4 -type f | sort` и проверка, что в корне feature остался только `index.ts`.

## 2026-04-05 — TASK-ADMIN-APP-012 support feature-shape refactor

Summary:

- `src/admin-app/features/support/**` перестроен под company-like contract: feature root теперь содержит только публичный `index.ts`, а ownership разнесён по `model/api/**`, `model/form/**`, `model/store/**`, `modules/**` и `ui/**`.
- Page integration осталась тонкой: `src/admin-app/pages/support/AdminSupportPage.tsx` теперь только монтирует `AdminSupportFeature`, а screen assembly переехал в `src/admin-app/features/support/modules/AdminSupportFeature/AdminSupportFeature.tsx`.
- Support feature больше не выглядит как top-level screen с россыпью `form/store/queries/mutations/schema/submit`: фильтры и статусная форма живут в `src/admin-app/features/support/model/form/**`, query/mutation boundary — в `src/admin-app/features/support/model/api/**`, Zustand orchestration store — в `src/admin-app/features/support/model/store/use-admin-app-support-store.ts`, а общие presentation helpers вынесены в `src/admin-app/features/support/ui/support-presentation.ts`.
- Support продолжает использовать admin-app shared layer без legacy runtime reuse: `AdminAppFrame`, `AdminFiltersPanel`, `AdminFilterActions` и `AdminNotice` импортируются из `src/admin-app/shared/**`, без deep-import в старый встроенный `/admin`.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm run build:admin-app`, targeted `find src/admin-app/features/support -type f | sort` и `rg` на отсутствие старого top-level screen-only shape.

## 2026-04-05 — TASK-ADMIN-APP-011 companies feature-shape refactor

Summary:

- `src/admin-app/features/companies/**` перестроен под company-like contract: feature root теперь содержит только публичный `index.ts`, а ownership разнесён по `model/api/queries.ts`, `model/form/**`, `model/store/**`, `modules/**` и `ui/**`.
- Page integration осталась тонкой: `src/admin-app/pages/companies/AdminCompaniesPage.tsx` и `src/admin-app/pages/companies/detail/AdminCompanyDetailsPage.tsx` только монтируют feature entry (`AdminCompaniesFeature`, `AdminCompanyDetailsFeature`) без screen-pile логики в `pages/**`.
- Registry и detail assembly больше не живут россыпью top-level screen-файлов: старые `AdminCompaniesScreen.tsx`, `AdminCompanyDetailsScreen.tsx`, `form.tsx`, `store.ts`, `queries.ts` и `schema.ts` удалены из корня feature, а presentation helpers для статуса/участников собраны в `src/admin-app/features/companies/ui/company-presentation.ts`.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, targeted `find` по `src/admin-app/features/companies/**` на bounded structure и ручная проверка thin wrappers в `src/admin-app/pages/companies/**`.

## 2026-04-05 — TASK-ADMIN-APP-010 admin-app shared extraction

Summary:

- В `src/admin-app/shared/**` собран более полный bounded shared layer: app-level contracts перенесены в `src/admin-app/shared/config/route-paths.ts`, `src/admin-app/shared/config/admin-navigation.ts` и `src/admin-app/shared/ui/AdminAppShell.tsx`, а feature-local повторы подняты в `src/admin-app/shared/ui/AdminFiltersPanel.tsx`, `src/admin-app/shared/ui/AdminFilterActions.tsx`, `src/admin-app/shared/ui/AdminNotice.tsx` и `src/admin-app/shared/ui/AdminPlaceholderPanel.tsx`.
- Повторяющиеся filter-shell/action/notice/placeholder блоки больше не размазаны по `companies`, `support` и `links`: формы фильтров и common feedback states переведены на shared UI-contracts без deep-import из legacy `src/features/admin/**` и без нового runtime reuse из основного `src/shared/**`.
- App-level shell/navigation больше не живут в `src/admin-app/app/**`: router теперь собирается через shared route/navigation contracts и `AdminAppShell`, что усиливает отдельный admin-app bootstrap как собственное приложение с bounded shared слоем.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm run build:admin-app` и targeted `rg` по `src/admin-app/**` на использование новых shared units и удаление дублирующихся feature-local filter/notice/placeholder шаблонов.

## 2026-04-05 — TASK-ADMIN-APP-008 final verification wave

Summary:

- Финальная verification wave для отдельного admin-app завершена: `pnpm exec tsc --noEmit --pretty false`, `pnpm exec vite build --config vite.admin.config.ts` и `bash -n scripts/ralph.sh` проходят успешно.
- Подтверждён целевой scaffold нового приложения в `src/admin-app/**`: отдельные `app`, `pages`, `features`, `shared` и собственный `main.tsx` работают как отдельный runtime entrypoint без опоры на legacy встроенный `/admin` shell.
- Синхронность трека проверена между `docs/rpd.admin-app.md`, `docs/tasks.admin-app.json`, `docs/progress-admin-app.md`, `scripts/ralph.sh` и `package.json`: `ralph` поддерживает отдельный `admin-app` workflow mode, а package scripts покрывают `dev/build/preview` для нового entrypoint.
- Legacy встроенный `/admin` зафиксирован как переходный reference-layer, а не target architecture: source-of-truth для нового трека остаётся `src/admin-app/**` и отдельный admin-app workflow.
- Дополнительно проверены границы нового runtime: в `src/admin-app/**` нет deep-import зависимости на legacy `src/features/admin/**`/`src/pages/admin/**`, а target UI по-прежнему не возвращает запрещённые summary/explanatory блоки.

## 2026-04-05 — TASK-ADMIN-APP-007 admin-app copy cleanup

Summary:

- В `src/admin-app/**` зачищен пользовательский copy: shell, overview, not-found, companies detail, support flow и links flow теперь используют краткие русские заголовки и описания без legacy explanatory текста и технических промо-формулировок.
- В support flow локализованы пользовательские метки владельцев и приоритетов: вместо raw значений `Operations`, `Success`, `Platform`, `low`, `medium`, `high`, `urgent` UI использует русские label maps из `src/admin-app/features/support/model/form/schema.ts`.
- В links flow убраны англоязычные mock fragments и сервисные описания: заменены `handoff`/`URL`-формулировки, упрощены тексты реестра и очищены mock descriptions/error messages в `src/admin-app/features/links/api.ts`.
- Overview и app shell больше не выглядят как объясняющий стенд новой архитектуры: навигация и тексты сведены к рабочему уровню без legacy quick-link/promo-copy.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, targeted `rg` по `src/admin-app/**/*.tsx` на английские text nodes/prop strings и targeted `rg` по `src/admin-app/**` на legacy explanatory/English copy.

## 2026-04-05 — TASK-ADMIN-APP-006 links flow in separate admin-app

Summary:

- В `src/admin-app/features/links/**` собран отдельный links flow нового admin-app: feature-local `schema.ts`, `api.ts`, `queries.ts`, `mutations.ts`, `store.ts`, `submit.ts`, `form.tsx` и UI-модули реестра, detail, editor и archive-сценария.
- Экран `src/admin-app/features/links/AdminLinksScreen.tsx` теперь даёт рабочий layout `filters + registry + detail/actions`: committed filters, выбор записи и открытие create/edit/archive сценариев живут в feature-local Zustand store, а сам реестр остаётся в TanStack Query через отдельный boundary owner в `api.ts`.
- Новый runtime не deep-import-ит legacy `src/features/admin/**` и не копирует старый `/admin` shell: links flow целиком живёт внутри `src/admin-app/**`, использует RHF + Zod для фильтров и формы ссылки и маппит server-like validation ошибки обратно в RHF.
- В новом links UI нет legacy summary/related transitions слоёв: вместо промо-блоков собраны лаконичные фильтры, таблица ссылок, рабочая карточка записи и inline панели редактирования/архива.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm exec vite build --config vite.admin.config.ts` и targeted `rg` по `src/admin-app/features/links/**` на структуру модулей, отсутствие forbidden legacy admin imports и отсутствие legacy explanatory блоков.

## 2026-04-05 — TASK-ADMIN-APP-005 support flow in separate admin-app

Summary:

- В `src/admin-app/features/support/**` собран отдельный support flow нового admin-app: теперь bounded ownership живёт в `model/api/**`, `model/form/**`, `model/store/**`, `modules/**` и `ui/**`.
- `src/admin-app/features/support/modules/AdminSupportFeature/AdminSupportFeature.tsx` даёт рабочий layout `filters + queue + detail`: committed filters и выбор обращения живут в Zustand, список/detail — в TanStack Query, а фильтры и status update используют RHF + Zod.
- Новый runtime не deep-import-ит legacy `src/features/admin/**` и не копирует старый `/admin` shell: support flow целиком живёт внутри `src/admin-app/**` и использует только shared boundary helpers вроде `parseApiError` и Kubb-generated `ticketDTOSchema`.
- В карточке обращения добавлены операционные сценарии detail/status: контекст заявки, вложения, история статусов и форма обновления статуса с server-error mapping обратно в RHF.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm exec vite build --config vite.admin.config.ts` и targeted `rg` по `src/admin-app/**` на отсутствие forbidden legacy admin imports и promo summary/quick-link слоёв.

## 2026-04-05 — TASK-ADMIN-APP-004 companies flow in separate admin-app

Summary:

- В `src/admin-app/features/companies/**` собран новый companies flow: feature-local `schema.ts`, `form.tsx`, `store.ts`, `queries.ts`, реестр компаний и отдельный detail screen.
- В `src/admin-app/pages/companies/**` добавлен прямой detail route, а router contract расширен путём `'/companies/:company_id'` внутри нового admin-app namespace.
- Реестр начинается с рабочего контента: фильтры по названию и статусу, таблица компаний и прямые переходы в карточку компании без legacy summary/promo-блоков и запрещённых explanatory слоёв.
- Данные для list/detail читаются через Kubb-generated company contracts и TanStack Query wrappers, при этом committed filter state остаётся в feature-local Zustand store, а editing state фильтров — в RHF + Zod.
- Для runtime-проверки обновлён `vite.admin.config.ts`: admin build теперь понимает tsconfig path aliases, после чего успешно прошли `pnpm exec tsc --noEmit --pretty false`, `pnpm exec vite build --config vite.admin.config.ts` и targeted `rg` по namespace/imports/forbidden copy.

## 2026-04-05 — TASK-ADMIN-APP-009 shared/feature-contract expansion

Summary:

- `docs/rpd.admin-app.md` расширен новым рефакторинговым контрактом: admin-app должен сохранять отдельный bootstrap, не грузиться вместе с основным приложением как default runtime-entry и иметь полноценный `src/admin-app/shared/**`.
- Отдельно зафиксировано, что эталон feature-shape для admin-app — это архитектурный паттерн [company](/home/vsevolod/startup/autobrief/src/features/company), а не screen-only/ui-only организация feature-кода.
- В новый backlog `docs/tasks.admin-app.json` добавлены отдельные волны на `shared` extraction, refactor `companies/support/links/overview` к company-like structure и финальную bootstrap/feature verification.

## 2026-04-05 — TASK-ADMIN-APP-001 separate admin-app track baseline

Summary:

- Зафиксирован новый трек `admin-app`: админка теперь рассматривается как отдельное приложение, а не как развитие встроенного `/admin` внутри основного dashboard shell.
- Добавлен отдельный `RPD` в `docs/rpd.admin-app.md` с целевой структурой `src/admin-app/app`, `src/admin-app/pages`, `src/admin-app/features`, `src/admin-app/shared`, `src/admin-app/main.tsx`.
- В `RPD` явно перечислены legacy UI-блоки, которые не должны переехать в новый интерфейс: `Операционный контур`, `Компаний в выборке`, `Активных фильтров`, `Реестр + карточка`, `Контур работы`, `Смежные переходы` и related explanatory blocks.
- Создан новый backlog `docs/tasks.admin-app.json` с отдельными волнами на scaffold, navigation/layout, companies, support, links, copy cleanup и final verification.
- `scripts/ralph.sh` должен поддерживать отдельный workflow mode для этого нового admin-app трека.

## 2026-04-05 — TASK-ADMIN-APP-002 separate admin-app scaffold

Summary:

- Добавлен отдельный entrypoint `admin.html` и новый runtime bootstrap в `src/admin-app/main.tsx`.
- Создан независимый scaffold `src/admin-app/app`, `src/admin-app/pages`, `src/admin-app/features`, `src/admin-app/shared` с локальным router/query bootstrap внутри нового namespace.
- Добавлен отдельный Vite config `vite.admin.config.ts` и scripts `dev:admin-app`, `build:admin-app`, `preview:admin-app` для запуска и сборки нового admin-приложения.
- Новый scaffold не импортирует runtime-код из legacy `src/features/admin/**`, `src/pages/admin/**`, а также не зависит от `src/app/**`, `src/pages/**`, `src/features/**`.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm exec vite build --config vite.admin.config.ts`, targeted `rg` по импортам и структуре `src/admin-app/**`.

## 2026-04-05 — TASK-ADMIN-APP-003 admin-app shell and navigation contract

Summary:

- Новый app shell собран внутри `src/admin-app/app/**`: добавлены верхняя навигация, layout route и прямые section entrypoints `Обзор`, `Компании`, `Обращения`, `Ссылки`.
- Router contract переведен на отдельные route entrypoints внутри `src/admin-app/pages/**`; root route теперь ведет на `Обзор`, а не на legacy-встроенный `/admin` shell.
- `AdminAppFrame` упрощен до рабочего page container, а overview переведен с промо-карточек на плотный shell-level экран со списком маршрутов и runtime boundaries.
- Для `Компании`, `Обращения` и `Ссылки` добавлены минимальные route-level экраны в `src/admin-app/features/**` и `src/admin-app/pages/**`, чтобы navigation/layout были собраны отдельно от следующих feature waves.
- Проверки выполнены: `pnpm exec tsc --noEmit --pretty false`, `pnpm exec vite build --config vite.admin.config.ts`, targeted `rg` на запретные legacy summary/quick-link тексты и на отсутствие forbidden imports из старого app/admin runtime.
