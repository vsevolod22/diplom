## 2026-03-22 — TASK-VPD-044 (done)

Summary:
- `writer` в sequential fallback-pass (subagents tooling недоступен) провёл финальный refactor audit вокруг canonical technical pages и внёс только минимальные sync-правки: усилил discoverability в `vitepress-docs/docs/reference/index.md` и `vitepress-docs/docs/guide/structure.md`, а в `vitepress-docs/docs/reference/feature-public-api.md` убрал остаточную опору на `docs/rpd.md`, чтобы handbook опирался на текущий код и public docs entrypoints, а не на внутренний исторический документ.
- `validator` в том же sequential fallback-pass сверил audit-тезисы с репозиторием и текущими docs: подтверждены root feature entrypoints `src/features/*/index.ts` без `export *`, consumer-comments в `src/features/company/index.ts`, generated boundary через `src/shared/api/schema/main.yaml`, `scripts/kubb/prepare-schema.cjs`, `kubb.config.ts`, `src/shared/api/kubb/**`, а также layer guardrails в `scripts/check-layer-boundaries.cjs` и отсутствие обычных импортов `shared -> features` и `features -> app/pages`.
- `validator` отдельно подтвердил, что handbook теперь держит явные canonical entrypoints по ключевым technical темам: `reference/feature-public-api.md`, `reference/manual-vs-generated.md` и `reference/boundary-exceptions-and-anti-patterns.md`; в public docs не осталось ссылок на `docs/rpd.md`, task/Wave wording или конкурирующих process-only entrypoints по тем же темам.
- `tester` выполнил обязательный `cd vitepress-docs && pnpm docs:build` — `PASS`, затем проверил наличие dist-route файлов `vitepress-docs/docs/.vitepress/dist/reference/feature-public-api.html`, `vitepress-docs/docs/.vitepress/dist/reference/manual-vs-generated.html`, `vitepress-docs/docs/.vitepress/dist/reference/boundary-exceptions-and-anti-patterns.html`, `vitepress-docs/docs/.vitepress/dist/reference/index.html` и `vitepress-docs/docs/.vitepress/dist/guide/structure.html` — `PASS`.
- `tester` также прошёл критичный маршрут чтения по source cross-links из `guide`, `architecture`, `cookbook` и `reference`: canonical pages по public API, generated boundary и boundary exceptions остаются discoverable и не создают nav drift или broken links. Неблокирующим остаётся только уже известный warning Vite/Rollup про chunk size после minification.
- `debugger` не подключался: validator и tester не нашли broken links, build blocker, nav issue или явное противоречие, требующее отдельного root-cause fix.
- Выполнены `test_steps` задачи:
  1. Canonical technical pages сверены с существующими guide/architecture/cookbook/reference материалами; дубли сведены к компактным cross-links и уточняющим summary-секциям — `PASS`.
  2. Выполнен `cd vitepress-docs && pnpm docs:build`, после чего пройден критичный маршрут чтения по новым technical entrypoints — `PASS`.
  3. Итоговый refactor summary и residual gaps зафиксированы в `docs/progress-vitepress-docs.md`, затем `docs/tasks/tasks-vitepress-docs.json` переведён в `done` только после validator/tester sign-off — `PASS`.

## 2026-03-22 — TASK-VPD-043 (done)

Summary:
- `writer` в sequential fallback-pass (subagents tooling недоступен) добавил каноническую страницу `vitepress-docs/docs/reference/boundary-exceptions-and-anti-patterns.md`, где в одном handbook-entrypoint собраны normal patterns, temporary exceptions и layer smells вокруг boundary usage вместо разрозненных предупреждений по нескольким страницам.
- `writer` также обновил discoverability и cross-links в `vitepress-docs/docs/.vitepress/config.mts`, `vitepress-docs/docs/reference/index.md`, `vitepress-docs/docs/reference/feature-public-api.md`, `vitepress-docs/docs/reference/faq.md`, `vitepress-docs/docs/architecture/layers-and-boundaries.md`, `vitepress-docs/docs/cookbook/add-new-feature.md` и `vitepress-docs/docs/guide/where-to-start-a-change.md`, чтобы старая boundary-логика сокращалась до компактных ссылок на новую canonical page.
- `validator` в том же sequential fallback-pass сверил новые тезисы с реальным кодом и текущими docs: подтверждены page-local adapters `src/pages/dashboard/model/adapters/feature-internals.ts`, `src/pages/utils/auth/model/adapters/feature-auth.ts`, shape adapter `src/pages/dashboard/help-center/model/adapters/help-center-current-user.auth-adapter.ts`, app-level adapters `src/app/model/adapters/feature-auth.ts`, `src/app/model/adapters/feature-auth-refresh.ts`, `src/app/model/adapters/feature-auth-user-query.ts`, `src/app/providers/Router/model/adapters/router-current-user.feature-adapter.ts`, feature-local boundaries `src/features/projects/model/adapters/projects-user-context.auth-adapter.ts`, `src/features/notifications/model/adapters/notifications-access-token.auth-adapter.ts`, `src/features/ai-chat/model/adapters/ai-chat-user-context.auth-adapter.ts`, `src/features/upload-meeting/model/shared-boundary.ts`, `src/features/share/model/share-boundary.ts`, `src/features/participants/model/shared-boundary.ts`, а также historical bootstrap exception в `src/main.tsx`.
- `validator` отдельно подтвердил boundary-утверждения по нижнему слою: в `src/shared/**` нет обычных импортов из `@/features/**`, а запрет `shared -> features` формально закреплён в `scripts/check-layer-boundaries.cjs`; также проверено, что в `src/features/**` нет обычных импортов из `@/app` и `@/pages`, поэтому smell-пункты про верхние зависимости не выдуманы.
- `tester` выполнил обязательный `cd vitepress-docs && pnpm docs:build` — `PASS`, затем проверил наличие route `vitepress-docs/docs/.vitepress/dist/reference/boundary-exceptions-and-anti-patterns.html` и source/dist cross-links на новую canonical page из `architecture`, `cookbook`, `guide` и `reference` — `PASS`.
- `tester` подтвердил, что новая страница реально уменьшает дубли: подробный каталог exceptions/smells вынесен из `reference/feature-public-api.md` и сокращён до cross-links в architecture/cookbook/guide. Неблокирующим остаётся только уже известный warning Vite/Rollup про chunk size после minification.
- `debugger` не подключался: validator и tester не нашли broken links, nav drift, factual contradictions или build blocker, требующие отдельного root-cause fix.
- Выполнены `test_steps` задачи:
  1. Собраны repo-backed boundary-правила и исключения из `docs/rpd.md`, `layers-and-boundaries.md`, cookbook-страниц и реальных boundary/adapters файлов — `PASS`.
  2. Создана каноническая страница `vitepress-docs/docs/reference/boundary-exceptions-and-anti-patterns.md` без process/task wording — `PASS`.
  3. Обновлены handbook-ссылки так, чтобы старые рассыпанные предупреждения сокращались до компактных cross-links на новую страницу — `PASS`.
  4. Выполнен `cd vitepress-docs && pnpm docs:build`, после чего обновлён `docs/progress-vitepress-docs.md`, а задача переведена в `done` только после validator/tester sign-off — `PASS`.

## 2026-03-22 — TASK-VPD-042 (done)

Summary:
- `writer` в sequential fallback-pass (subagents tooling недоступен) добавил каноническую страницу `vitepress-docs/docs/reference/manual-vs-generated.md`, где собран один public handbook-entrypoint по границе между ручным API-кодом и generated Kubb/OpenAPI output: входная schema, preparation step, codegen config, template-backed runtime support и output tree.
- `writer` также обновил discoverability новой canonical page в `vitepress-docs/docs/.vitepress/config.mts`, `vitepress-docs/docs/reference/index.md`, `vitepress-docs/docs/reference/faq.md`, `vitepress-docs/docs/reference/folder-map.md`, `vitepress-docs/docs/architecture/data-flow-and-api.md` и `vitepress-docs/docs/cookbook/integrate-api-query.md`, чтобы scattered hints про generated boundary сокращались до одной reference-точки входа.
- `validator` в том же sequential fallback-pass сверил все тезисы страницы с реальным кодом: подтверждены source-of-truth entrypoints `src/shared/api/schema/main.yaml`, `scripts/kubb/prepare-schema.cjs`, `kubb.config.ts`, корневой `pnpm api` pipeline из `package.json`, generated markers в `src/shared/api/kubb/client/getApiV1Project.ts`, `src/shared/api/kubb/hooks/generated.ts`, `src/shared/api/kubb/hooks/index.ts`, а также template restore-механика в `scripts/kubb/generate-hooks.cjs` для `scripts/kubb/templates/request-client.ts` и `scripts/kubb/templates/query-key-utils.ts`.
- `validator` отдельно подтвердил manual boundary вокруг generated-слоя: runtime/auth/query infrastructure в `src/shared/api/auth-middleware.ts`, `src/shared/api/instance.ts`, `src/shared/api/query-client.ts`, `src/shared/api/adapters/api-client-config.shared-config-adapter.ts`, compatibility facade `src/shared/api/kubb/schema-compat.ts` и реальные consumers этого facade в `src/features/**` и `src/pages/**`; неподтверждённые советы про ручную правку generated output в docs не добавлялись.
- `tester` выполнил обязательный `cd vitepress-docs && pnpm docs:build` — `PASS`, затем проверил generated output `vitepress-docs/docs/.vitepress/dist/reference/manual-vs-generated.html` и связанные страницы `reference/index.html`, `reference/faq.html`, `reference/folder-map.html`, `architecture/data-flow-and-api.html`, `cookbook/integrate-api-query.html` на наличие новой canonical ссылки — `PASS`.
- `tester` подтвердил, что handbook теперь даёт однозначный путь для API/codegen вопросов вместо рассыпанных подсказок; найден только уже известный неблокирующий warning Vite/Rollup про chunk size после minification.
- `debugger` не подключался: validator и tester не нашли broken links, nav drift, factual contradictions или build blocker, требующие отдельного root-cause fix.
- Выполнены `test_steps` задачи:
  1. Собраны repo-backed сигналы про generated-слой из `docs/rpd.md`, handbook-страниц и реальных schema/config/scripts/API boundary файлов — `PASS`.
  2. Создана каноническая reference-страница `vitepress-docs/docs/reference/manual-vs-generated.md` и встроена в public docs route без process-only wording — `PASS`.
  3. Проверено, что страница не спорит с текущими Kubb/OpenAPI entrypoints и не отправляет разработчика редактировать generated output вручную — `PASS`.
  4. Выполнен `cd vitepress-docs && pnpm docs:build`, затем обновлён `docs/progress-vitepress-docs.md`, после validator/tester sign-off задача переведена в `done` — `PASS`.

## 2026-03-22 — TASK-VPD-041 (done)

Summary:
- `writer` в sequential fallback-pass (subagents tooling недоступен) добавил каноническую страницу `vitepress-docs/docs/reference/feature-public-api.md`, где собран один handbook-entrypoint по root `src/features/<feature>/index.ts`, explicit exports, запрету `export *` на root-level, deep imports, page-local adapters и допустимым exception paths без process/history шума из `docs/rpd.md`.
- `writer` также обновил discoverability новой canonical page в `vitepress-docs/docs/.vitepress/config.mts` и `vitepress-docs/docs/reference/index.md`, а разрозненные handbook-упоминания в `vitepress-docs/docs/guide/first-hour.md`, `vitepress-docs/docs/guide/how-to-read-the-project.md`, `vitepress-docs/docs/architecture/layers-and-boundaries.md`, `vitepress-docs/docs/cookbook/add-new-feature.md` и `vitepress-docs/docs/reference/glossary.md` свёл к ссылкам на новый reference-entrypoint вместо ещё одного самостоятельного объяснения всей темы.
- `validator` в том же sequential fallback-pass сверил все тезисы страницы с реальным кодом: подтверждены root public API в `src/features/auth/index.ts`, `src/features/company/index.ts`, `src/features/meetings/index.ts`, adapter-паттерны в `src/pages/dashboard/model/adapters/feature-internals.ts`, `src/pages/utils/auth/model/adapters/feature-auth.ts`, `src/app/model/adapters/feature-auth*.ts`, отсутствие root wildcard-экспортов в `src/features/*/index.ts` и отсутствие `src/shared/** -> features` импортов.
- `validator` отдельно подтвердил исключения и boundary-формулировки: handbook не выдумывает массовые deep imports в `pages/app`, но фиксирует реальный bootstrap-exception в `src/main.tsx` (`@/features/auth/model/store`) как узкий repo-specific case, а не как рекомендуемый паттерн; acceptance criteria про canonical page, repo-backed claims, cross-links и progress summary закрыты.
- `tester` выполнил обязательный `cd vitepress-docs && pnpm docs:build` — `PASS`, затем проверил generated output `vitepress-docs/docs/.vitepress/dist/reference/feature-public-api.html` и связанные страницы `guide/how-to-read-the-project.html`, `guide/first-hour.html`, `architecture/layers-and-boundaries.html`, `cookbook/add-new-feature.html`, `reference/index.html` на наличие новой canonical ссылки — `PASS`.
- `tester` подтвердил, что новая страница действительно замыкает тему как один public handbook-entrypoint, а не создаёт новый dangling route; найден только уже известный неблокирующий warning Vite/Rollup про chunk size после minification.
- `debugger` не подключался: validator и tester не нашли broken links, nav drift, factual contradictions или build blocker, требующие отдельного root-cause fix.
- Выполнены `test_steps` задачи:
  1. Собраны правила из `docs/rpd.md`, текущих handbook-страниц и реальных import/export паттернов `src/**` вокруг root public API, deep imports и feature boundaries — `PASS`.
  2. Создана каноническая public docs-страница `vitepress-docs/docs/reference/feature-public-api.md`, которая описывает тему для этого репозитория на основе реального кода — `PASS`.
  3. Обновлены cross-links в guide/architecture/cookbook/reference и sidebar, чтобы handbook ссылался на одну canonical page без появления нового конкурирующего entrypoint — `PASS`.
  4. Выполнен `cd vitepress-docs && pnpm docs:build`, затем добавлен summary в `docs/progress-vitepress-docs.md`, после validator/tester sign-off задача переведена в `done` — `PASS`.

## 2026-03-22 — TASK-VPD-040 (done)

Summary:
- `writer` в sequential fallback-pass (subagents tooling недоступен) переписал public IA вокруг более коротких section entrypoints: в `vitepress-docs/docs/.vitepress/config.mts` top nav теперь ведёт в `/guide/`, `/features/`, `/cookbook/`, `/reference/`, а sidebar перестроен вокруг section-overview страниц вместо случайных deep links в первую попавшуюся страницу раздела.
- `writer` добавил новые public landing pages `vitepress-docs/docs/guide/index.md`, `vitepress-docs/docs/features/index.md`, `vitepress-docs/docs/cookbook/index.md`, `vitepress-docs/docs/reference/index.md`, чтобы handbook открывался как компактный public docs site: сначала маршрут чтения, потом product zones, recipes и reference-support, без пустых route-entrypoints.
- `writer` также упростил ключевые public entrypoints `vitepress-docs/docs/index.md`, `vitepress-docs/docs/guide/getting-started.md` и cross-links в `vitepress-docs/docs/architecture/overview.md`: home стала короче, `getting-started` жёстче ведёт по пути `src/main.tsx -> src/app/providers/Router/** -> src/pages/** -> src/features/** -> src/shared/**`, а docs-about-docs страницы понижены до supporting material вместо first-click surface.
- `validator` в том же sequential fallback-pass сверил новую IA с benchmark-note `vitepress-docs/notes/public-docs-benchmark.md`, текущими public docs и реальным кодом: подтверждены benchmark-решения про shallow IA, короткий home, section landings и demotion для `guide/structure.md` / `guide/documentation-principles.md`; неподтверждённых утверждений о runtime, product zones или process-flow не оставлено.
- `validator` отдельно подтвердил acceptance coverage: public navigation и ключевые entrypoints упрощены, handbook не возвращает internal-process noise, новая структура следует benchmark-выводам без копирования library-docs taxonomy, а `guide`, `features`, `cookbook`, `reference` теперь читаются как явные public entrypoints, а не как набор несвязанных deep links.
- `tester` выполнил обязательный `cd vitepress-docs && pnpm docs:build` — `PASS`, затем проверил критичный public маршрут через новые собранные entrypoints `vitepress-docs/docs/.vitepress/dist/{guide,features,cookbook,reference}/index.html` и `vitepress-docs/docs/.vitepress/dist/index.html` — `PASS`.
- `tester` не нашёл broken nav entries, пустых новых маршрутов или dangling cross-links; зафиксирован только уже известный неблокирующий warning Vite/Rollup про chunk size после minification.
- `debugger` не подключался: validator и tester не нашли build/nav/link blocker или контентную regression, требующую отдельного root-cause fix.
- Выполнены `test_steps` задачи:
  1. Взяты результаты `TASK-VPD-037..039`, benchmark-note и текущее public IA; на их основе определены правки для nav, sidebar и ключевых public entrypoints — `PASS`.
  2. Обновлены `vitepress-docs/docs/**` и `vitepress-docs/docs/.vitepress/config.mts`: public сайт стал короче, появились section landing pages, а first-click route стал чище — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`, затем пройден критичный маршрут по новым public entrypoints в generated output — `PASS`.
  4. Summary добавлен в `docs/progress-vitepress-docs.md`, после validator/tester sign-off задача переведена в `done` — `PASS`.

## 2026-03-22 — TASK-VPD-039 (done)

Summary:
- `writer` в sequential fallback-pass (subagents tooling недоступен) не публиковал benchmark как новую public handbook-страницу и вместо этого собрал внутреннюю заметку `vitepress-docs/notes/public-docs-benchmark.md`: там зафиксирован компактный external benchmark вокруг обязательного референса `reactuse.org` с матрицей `adopt / adapt / reject` и явным списком решений для следующей IA-задачи `TASK-VPD-040`.
- `writer` привязал benchmark к реальному состоянию handbook после pruning: заметка опирается на текущие public entrypoints из `vitepress-docs/docs/.vitepress/config.mts`, `vitepress-docs/docs/index.md`, `vitepress-docs/docs/guide/*.md`, `vitepress-docs/docs/reference/*.md` и не возвращает в public surface process/meta noise, уже вычищенный в `TASK-VPD-037` и `TASK-VPD-038`.
- `validator` в том же sequential fallback-pass перепроверил, что benchmark не скатывается в слепое копирование library-docs модели: все выводы сформулированы как решения для handbook по кодовой базе, а не как попытка перенести внешний сайт один в один; отдельно зафиксировано, что для проекта неприменимы `item-per-page taxonomy`, API-name lookup-модель и example-first home surface.
- `validator` подтвердил acceptance coverage: в заметке есть разбор обязательного референса, выводы по IA/landing/navigation/page density/discoverability/minimal public surface и явный bridge к следующей задаче `TASK-VPD-040`.
- `tester` проверил, что internal benchmark-note не создаёт новых public nav entries и не ломает handbook discoverability, затем выполнил обязательный `cd vitepress-docs && pnpm docs:build` — `PASS`.
- `tester` не нашёл broken links или confusing nav side effects; зафиксирован только уже известный неблокирующий warning Vite/Rollup про chunk size после minification.
- `debugger` не подключался: validator и tester не нашли build/nav/link blocker или противоречие, требующее отдельного root-cause fix.
- Выполнены `test_steps` задачи:
  1. Собран benchmark для обязательного внешнего референса и сформулирован в терминах public-docs паттернов, полезных для handbook — `PASS`.
  2. Выводы зафиксированы во внутреннем артефакте `vitepress-docs/notes/public-docs-benchmark.md` с явным списком `adopt / adapt / reject` — `PASS`.
  3. Проверено, что benchmark не толкает handbook к бессмысленному копированию library-docs структуры и соотнесён с текущей природой проекта — `PASS`.
  4. Summary добавлен в `docs/progress-vitepress-docs.md`, после validator/tester sign-off задача переведена в `done` — `PASS`.

## 2026-03-22 — TASK-VPD-038 (done)

Summary:
- `writer` в sequential fallback-pass (subagents tooling недоступен) убрал слабый самостоятельный entrypoint `vitepress-docs/docs/features/dashboard-shell.md`: полезный shell-контекст не потерян, а слит в более сильную страницу `vitepress-docs/docs/architecture/routing-and-layout.md`, где уже живут router tree, layout boundary и практические точки входа для shell-правок.
- `writer` синхронизировал IA после merge: из `vitepress-docs/docs/.vitepress/config.mts` удалён sidebar entry `Dashboard Shell`, а cross-link в `vitepress-docs/docs/features/secondary-domains.md` переведён на `Routing и layout shell`, чтобы handbook не вёл в удалённый или слабый маршрут.
- `writer` подчистил placeholder-like секции в `vitepress-docs/docs/features/auth.md` и `vitepress-docs/docs/features/help-center.md`: формальные блоки `Куда идти при типовых изменениях` заменены на содержательные `Типовые точки изменений` с явным вводом и корректной иерархией подпунктов, без пустого H2-обещания перед серией однотипных заголовков.
- `validator` в том же sequential fallback-pass перепроверил решение по `dashboard-shell`: отдельная страница действительно дублировала архитектурный материал из `routing-and-layout`, а все сохранённые тезисы в merged-секции подтверждаются кодом в `src/app/providers/Router/**`, `src/app/providers/layout/**`, `src/shared/ui/DashboardShell/**`, `src/features/dashboard/**`, `src/features/notifications/**`, `src/pages/dashboard/help-center/HelpCenterPage.tsx` и `src/pages/dashboard/settings/SettingsPage.tsx`.
- `validator` отдельно проверил, что cleanup не срезал нужные точки входа: `features/auth.md` и `features/help-center.md` сохранили практические change-routes, direct-ссылок на `/features/dashboard-shell` в `vitepress-docs/docs/**` и config больше нет, а handbook после pruning остаётся связным по `architecture` ↔ `features` маршруту.
- `tester` выполнил обязательный `cd vitepress-docs && pnpm docs:build` — `PASS`. Дополнительно проверено, что в generated output нет `features/dashboard-shell.html`, а раздел `features` в navigation больше не содержит пустого/слабого entrypoint.
- `tester` не обнаружил broken nav entries или dangling links после cleanup; остался только уже известный неблокирующий warning Vite/Rollup про chunk size после minification.
- `debugger` не подключался: validator и tester не нашли build/nav/link regression, требующей отдельного root-cause fix.
- Выполнены `test_steps` задачи:
  1. Пройден `vitepress-docs/docs/**`, отмечены слабые элементы с низкой практической ценностью: standalone-страница `features/dashboard-shell.md` и формальные H2-блоки `Куда идти при типовых изменениях` — `PASS`.
  2. Слабый entrypoint слит в `architecture/routing-and-layout.md`, placeholder-like секции переработаны в `features/auth.md` и `features/help-center.md`, navigation и cross-links синхронизированы — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; удалённый route больше не генерируется, пустых/дублирующих entrypoints в nav не осталось — `PASS`.
  4. Summary добавлен в `docs/progress-vitepress-docs.md`, после validator/tester sign-off задача переведена в `done` — `PASS`.

## 2026-03-22 — TASK-VPD-037 (done)

Summary:
- `writer` в sequential fallback-pass (subagents tooling недоступен) вырезал из публичного handbook internal-only process/meta-контент: из `vitepress-docs/docs/.vitepress/config.mts` убраны nav/sidebar entrypoints для `RPD`, `Внутренние артефакты`, `Процесс обновления docs`, `Checklist валидации docs`, `Диагностировать падение docs build` и whole `roadmap` section.
- `writer` подчистил публичный маршрут чтения в `vitepress-docs/docs/guide/getting-started.md`, `vitepress-docs/docs/guide/structure.md`, `vitepress-docs/docs/reference/faq.md` и `vitepress-docs/docs/reference/ci-and-release-pipeline.md`: onboarding и reference больше не отправляют читателя в process-driven pages как в обязательный путь, а ссылки на internal-only handbook-страницы заменены или удалены.
- `writer` перевёл internal-only материалы во внутренний контур через удаление их из VitePress handbook: удалены `vitepress-docs/docs/reference/internal-artifacts.md`, `vitepress-docs/docs/reference/docs-contribution-workflow.md`, `vitepress-docs/docs/reference/docs-validation-checklist.md`, `vitepress-docs/docs/cookbook/debug-failing-docs-build.md` и `vitepress-docs/docs/roadmap/project-documentation-rpd.md`.
- `validator` в том же sequential fallback-pass перепроверил acceptance criteria и фактологию: pruning затронул только internal/process/meta-страницы, а public product docs-секции `guide`, `architecture`, `features`, `cookbook` и оставшийся `reference` сохранили свой маршрут и не потеряли подтверждённые repo-backed claims.
- `validator` отдельно прогнал поиск по `vitepress-docs/docs/**` и подтвердил, что прямых ссылок на удалённые маршруты больше нет, deleted files действительно отсутствуют в docs tree, а сохранённые утверждения в `guide/getting-started.md` по `src/main.tsx`, `src/app/providers/Router/**`, `src/pages/{dashboard,utils}/**`, `src/features/**` и `src/shared/**` совпадают с текущей структурой репозитория.
- `tester` выполнил обязательный `cd vitepress-docs && pnpm docs:build` — `PASS`. Дополнительно проверены build output routes `guide/getting-started`, `guide/structure`, `reference/folder-map`, `reference/faq` и `reference/ci-and-release-pipeline`, а удалённые public routes `reference/internal-artifacts`, `reference/docs-contribution-workflow`, `reference/docs-validation-checklist`, `cookbook/debug-failing-docs-build` и `roadmap/project-documentation-rpd` больше не генерируются в `vitepress-docs/docs/.vitepress/dist/**`.
- `tester` зафиксировал только уже известный неблокирующий warning Vite/Rollup про chunk size после minification; broken nav entries, dangling cross-links и build blockers после pruning не обнаружены.
- `debugger` не подключался: validator и tester не нашли broken links, nav regression или route conflict, требующих отдельного root-cause fix.
- Выполнены `test_steps` задачи:
  1. Найдены все упоминания internal-only страниц в `vitepress-docs/docs/**` и `vitepress-docs/docs/.vitepress/config.mts` — `PASS`.
  2. Internal-only страницы удалены из публичной navigation, а cross-links из `guide` и `reference` вычищены без side effects для основного handbook-маршрута — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; broken links, пустых nav entrypoints и генерации удалённых routes не осталось — `PASS`.
  4. Summary добавлен в `docs/progress-vitepress-docs.md`, после validator/tester sign-off задача переведена в `done` — `PASS`.

## 2026-03-22 — TASK-VPD-036 (done)

Summary:
- `writer` в sequential fallback-pass (subagents tooling недоступен) повторно прошёл `guide`, `architecture`, `features`, `cookbook`, `reference` и `roadmap` как единый handbook и не открывал новый контентный scope: для финального sign-off хватило четырёх минимальных sync-правок discoverability в `vitepress-docs/docs/guide/getting-started.md`, `vitepress-docs/docs/guide/structure.md`, `vitepress-docs/docs/architecture/auth-and-session.md` и `vitepress-docs/docs/features/dashboard-shell.md`.
- Эти правки закрыли последние неблокирующие разрывы между разделами: `getting-started` и `structure` теперь явно отправляют в `reference/glossary` и `reference/faq`, `auth-and-session` даёт прямой переход в `features/auth`, а `dashboard-shell` — в `features/help-center` и обратно в системный auth/session контур.
- `validator` в том же sequential fallback-pass подтвердил, что whole-site pass не добавил неподтверждённых claims: все новые формулировки ссылаются только на уже существующие handbook-страницы и согласуются с текущим execution contract в `docs/tasks/tasks-vitepress-docs.json`, `docs/progress-vitepress-docs.md`, `vitepress-docs/docs/.vitepress/config.mts` и кодовой картой проекта, зафиксированной в handbook.
- `validator` отдельно перепроверил связность handbook по разделам `guide → architecture → features → cookbook → reference → roadmap`: внутренние markdown-ссылки разрешаются, orphaned handbook-routes после sync-правок не осталось, стиль и маршрут чтения остаются curated, а не превращаются в набор разрозненных заметок.
- `tester` выполнил обязательный `cd vitepress-docs && pnpm docs:build` — `PASS`. Дополнительно пройден критичный navigation/cross-link walkthrough через build output: подтверждены маршруты `index`, `guide/getting-started`, `guide/structure`, `architecture/overview`, `architecture/auth-and-session`, `features/dashboard-shell`, `features/auth`, `features/help-center`, `reference/folder-map`, `reference/glossary`, `reference/faq` и `roadmap/project-documentation-rpd` в `vitepress-docs/docs/.vitepress/dist/**`.
- `tester` зафиксировал только уже известный неблокирующий warning Vite/Rollup про chunk size после minification; broken links, build regressions, navigation drift и cross-link regressions на whole-site pass не обнаружены.
- `debugger` не подключался: validator и tester не нашли blocker'ов, требующих отдельного root-cause fix в docs/theme/config.
- Финальный sign-off по покрытию: сайт теперь закрывает основные вопросы нового разработчика по onboarding-маршруту, системной архитектуре, ключевым product/support feature-зонам, recipes для типовых изменений и workflow поддержки handbook. Residual gaps на конец Wave 8 — только неблокирующие и maintenance-driven: следующий цикл нужен при существенных изменениях route tree, product domains, testing/CI contract или при появлении новой зоны, которая ещё не требует отдельной curated-страницы.
- Выполнены `test_steps` задачи:
  1. Повторно пройдены `guide`, `architecture`, `features`, `cookbook`, `reference` и `roadmap`; подтверждена согласованность терминологии, стиля и маршрута чтения — `PASS`.
  2. Выполнен `cd vitepress-docs && pnpm docs:build`, затем проверены критичные navigation/cross-link маршруты whole-site handbook — `PASS`.
  3. Финальный sign-off summary и residual gaps зафиксированы в `docs/progress-vitepress-docs.md`, после validator/tester sign-off задача переведена в `done` — `PASS`.

## 2026-03-22 — TASK-VPD-035 (done)

Summary:
- `writer` в sequential fallback-pass собрал единый список подтверждённых defects после `TASK-VPD-033` и `TASK-VPD-034`: prose-level nav drift вокруг новых страниц `vitepress-docs/docs/architecture/theme-i18n-and-presentation.md`, `vitepress-docs/docs/reference/testing-and-quality-gates.md` и `vitepress-docs/docs/reference/ci-and-release-pipeline.md`; слабый cross-link из `vitepress-docs/docs/architecture/overview.md`; и слабую discoverability operational reference-страниц из `vitepress-docs/docs/guide/getting-started.md`, `vitepress-docs/docs/guide/structure.md`, `vitepress-docs/docs/reference/docs-contribution-workflow.md` и `vitepress-docs/docs/reference/docs-validation-checklist.md`.
- `writer` закрыл эти defects без расширения scope: синхронизировал обзорные формулировки handbook с текущим sidebar-покрытием, добавил прямой маршрут из architecture overview к presentation-layer странице и встроил новые testing/CI reference-страницы в maintenance path для docs-задач.
- `validator` в том же sequential fallback-pass подтвердил, что каждая правка адресует конкретный уже существующий defect, а не общий polish: новые ссылки ведут в реальные страницы handbook, утверждения о `pnpm docs:build`, GitLab pipeline и role-loop остаются подтверждаемыми по `vitepress-docs/docs/reference/testing-and-quality-gates.md`, `vitepress-docs/docs/reference/ci-and-release-pipeline.md`, `.gitlab-ci.yml`, `vitepress-docs/package.json` и `docs/tasks/tasks-vitepress-docs.json`.
- `validator` отдельно перепроверил, что после фиксов не появилось новых stale code references, broken cross-links или терминологических конфликтов между onboarding, architecture и reference-страницами; неподтверждённых claims не осталось.
- `tester` прошёл affected navigation paths и выполнил обязательный `cd vitepress-docs && pnpm docs:build`; сборка прошла успешно. Дополнительно подтверждено наличие затронутых маршрутов в `vitepress-docs/docs/.vitepress/dist/{guide,architecture,reference}/**` для `getting-started`, `structure`, `overview`, `docs-contribution-workflow`, `docs-validation-checklist`, `testing-and-quality-gates` и `ci-and-release-pipeline`.
- `tester` зафиксировал только неблокирующий warning Vite/Rollup про chunk size после minification; broken links, build regressions, Mermaid regressions и sidebar/nav drift на затронутых маршрутах не обнаружены.
- `debugger` не подключался: validator и tester не нашли blocker'ов, требующих отдельного root-cause fix в docs/theme/config.
- Residual gaps after docs-fix pass: новых подтверждённых blocking defects в рамках `TASK-VPD-035` не осталось; финальный whole-site sign-off остаётся отдельным scope следующей задачи `TASK-VPD-036`, а не незакрытым defect этой задачи.
- Выполнены `test_steps` задачи:
  1. Собран единый список конкретных defects из результатов вычитки, gap-fill pass и текущего validator/tester feedback — `PASS`.
  2. Подтверждённые проблемы исправлены в `vitepress-docs/docs/**` без лишнего rework и без расширения контентного scope — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`, перепроверены affected navigation paths и новые cross-links; broken links и Mermaid/nav regressions не найдены — `PASS`.
  4. `docs/progress-vitepress-docs.md` обновлён, `docs/tasks/tasks-vitepress-docs.json` переведён в `done` только после validator/tester sign-off — `PASS`.

## 2026-03-22 — TASK-VPD-034 (done)

Summary:
- `writer` в sequential fallback-pass закрыл все три подтверждённых residual gap из `TASK-VPD-033` без расширения scope: добавил `vitepress-docs/docs/reference/testing-and-quality-gates.md` про реальную карту проверок и `tests/**`, `vitepress-docs/docs/reference/ci-and-release-pipeline.md` про `.gitlab-ci.yml`/`Dockerfile` и `vitepress-docs/docs/architecture/theme-i18n-and-presentation.md` про `ThemeProvider`, `src/app/styles/**`, `src/shared/config/i18n/i18n.ts`, `src/shared/hooks/useLanguage/useLanguage.ts` и `public/locales/**` как один cross-cutting runtime слой.
- `writer` также встроил новый контент в текущую IA сайта через `vitepress-docs/docs/.vitepress/config.mts`: architecture sidebar получил страницу `Theme, i18n и presentation layer`, а reference sidebar — страницы `Тесты и quality gates` и `CI и release pipeline`.
- `validator` в том же sequential fallback-pass проверил, что каждая новая страница закрывает конкретный repo-backed gap из `TASK-VPD-033`, а не дублирует существующие handbook-страницы: подтверждены команды и test-split из корневого `package.json`, реальные зоны `tests/**`, CI шаги и branch-логика в `.gitlab-ci.yml`, container/runtime детали в `Dockerfile` и `nginx.conf`, а также theme/i18n contracts в `src/main.tsx`, `src/app/providers/Theme/**`, `src/shared/config/i18n/i18n.ts`, `src/shared/hooks/useLanguage/useLanguage.ts`, `src/pages/dashboard/settings/SettingsPage.tsx` и `components.json`.
- `validator` отдельно отсеял и исправил две неточные file references в testing-странице до tester-pass; после этого неподтверждённых path-claims и явных дублей с `guide`, `architecture`, `features`, `cookbook` и `reference` страницами не осталось.
- `tester` проверил nav/sidebar discoverability новых маршрутов в `vitepress-docs/docs/.vitepress/config.mts`, затем выполнил обязательный `cd vitepress-docs && pnpm docs:build`; сборка прошла успешно, а новые страницы появились в `vitepress-docs/docs/.vitepress/dist/{architecture,reference}/**`.
- `tester` зафиксировал только неблокирующий warning Vite/Rollup про chunk size после minification; broken links, build regressions и выпадения новых страниц из маршрута чтения не обнаружены.
- `debugger` не подключался: validator и tester не нашли build/nav/link конфликтов, требующих отдельного root-cause fix pass.
- Residual gaps after gap-fill pass: подтверждённые content-gap'ы из `TASK-VPD-033` закрыты; новых blocking gaps validator/tester не зафиксировали.
- Выполнены `test_steps` задачи:
  1. Взяты и подтверждены все три docs-gap'а из результата `TASK-VPD-033`, действительно требовавшие новых страниц, а не косметической правки старых — `PASS`.
  2. Новый контент добавлен в `vitepress-docs/docs/**`, navigation обновлена в `vitepress-docs/docs/.vitepress/config.mts`, страницы встроены в текущую IA без дублей — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`, новые маршруты проверены в собранном `dist`, broken links и nav drift не найдены — `PASS`.
  4. `docs/progress-vitepress-docs.md` обновлён, `docs/tasks/tasks-vitepress-docs.json` переведён в `done` только после validator/tester sign-off — `PASS`.

## 2026-03-22 — TASK-VPD-033 (done)

Summary:
- `writer` в sequential fallback-pass прошёл весь handbook по разделам `guide`, `architecture`, `features`, `cookbook`, `reference` и `roadmap`, но вносил только подтверждённые редакторские правки без смены текущей IA: усилены переходы для docs-maintenance маршрута в `vitepress-docs/docs/guide/getting-started.md` и `vitepress-docs/docs/guide/structure.md`, добавлен следующий шаг после выбора entrypoint в `vitepress-docs/docs/guide/where-to-start-a-change.md`.
- `writer` также исправил подтверждённый stale wording вокруг shared UI: handbook больше не описывает несуществующий `src/components/**` как живую runtime-зону и вместо этого ссылается на реальные `src/shared/ui/**`, `src/shared/ui/index.ts` и `src/shared/ui/animate-ui/**` в `vitepress-docs/docs/guide/where-to-start-a-change.md`, `vitepress-docs/docs/reference/folder-map.md`, `vitepress-docs/docs/reference/faq.md` и `vitepress-docs/docs/reference/glossary.md`.
- `validator` в том же sequential fallback-pass сверил каждое новое утверждение с репозиторием: наличие `src/shared/ui/animate-ui/**` и `src/shared/ui/index.ts`, фактический импорт progress primitive из `src/features/meetings/modules/edit-review/tabs/ProcessingState.tsx`, а также alias/source-of-truth в `components.json`, `tsconfig.json` и `vite.config.ts`; неподтверждённых ссылок на `@/components/*` или отдельный `src/components/**` runtime-layer после правок не осталось.
- `validator` отдельно подтвердил acceptance criteria задачи: proofreading-pass покрывает все основные разделы сайта, правки остаются редакторскими и точечными, не переписывают handbook хаотично и усиливают cross-links между onboarding, reference и operational docs-страницами.
- `tester` выполнил обязательный nav walkthrough по `vitepress-docs/docs/.vitepress/config.mts`, подтвердил discoverability маршрутов `/guide/getting-started`, `/guide/structure`, `/reference/docs-contribution-workflow`, `/reference/docs-validation-checklist` и `/reference/folder-map`, затем прогнал `cd vitepress-docs && pnpm docs:build` — сборка прошла успешно.
- `tester` дополнительно проверил наличие затронутых страниц в `vitepress-docs/docs/.vitepress/dist/{guide,reference}/**`; build выпустил только неблокирующий warning Vite/Rollup про chunk size после minification, но broken links, nav drift и build regressions не выявлены.
- `debugger` не подключался: validator и tester не нашли противоречий, broken links или build/navigation blocker после writer-pass.
- Выполнены `test_steps` задачи:
  1. Пройден весь `vitepress-docs/docs/**`, подтверждённые редакторские и структурные проблемы зафиксированы и исправлены точечно — `PASS`.
  2. Подтверждённые проблемы исправлены в существующих страницах без выдумывания новой архитектуры и без хаотичного rework всего сайта — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`, nav/sidebar повторно проверены, новых broken links и navigation drift не найдено — `PASS`.
  4. `docs/progress-vitepress-docs.md` обновлён, `docs/tasks/tasks-vitepress-docs.json` переведён в `done` только после validator/tester sign-off — `PASS`.

## 2026-03-22 — TASK-VPD-032 (done)

Summary:
- `writer` в sequential fallback-pass провёл финальный audit execution contract между `scripts/ralph.sh`, `docs/tasks/tasks-vitepress-docs.json`, `vitepress-docs/docs/roadmap/project-documentation-rpd.md`, `vitepress-docs/docs/reference/docs-contribution-workflow.md`, `vitepress-docs/docs/reference/docs-validation-checklist.md` и `vitepress-docs/docs/cookbook/debug-failing-docs-build.md`; минимально синхронизированы формулировки в `reference/docs-contribution-workflow.md` и `roadmap/project-documentation-rpd.md`, чтобы runner, taskboard и handbook явно читались как один процесс, а не как параллельные версии workflow.
- `validator` в том же sequential fallback-pass сверил каждый тезис нового audit wording с реальным prompt-контрактом в `scripts/ralph.sh`, top-level `agent_instructions` и `workflow_defaults`, task-level `execution` у `TASK-VPD-032`, а также с уже существующими workflow/checklist/debug страницами; неподтверждённых обещаний о subagents, sign-off или debug escalation не осталось.
- `validator` отдельно подтвердил acceptance criteria: единый execution contract теперь явно описан в handbook, workflow/checklist/debug страницы не противоречат друг другу по ролям и handoff order, а nav/sidebar уже покрывают operational pages через `vitepress-docs/docs/.vitepress/config.mts`.
- `tester` выполнил nav walkthrough по `vitepress-docs/docs/.vitepress/config.mts`, подтвердил наличие страниц `reference/docs-contribution-workflow`, `reference/docs-validation-checklist`, `cookbook/debug-failing-docs-build` и `roadmap/project-documentation-rpd` в собранном `vitepress-docs/docs/.vitepress/dist/**`, а затем прогнал обязательный `cd vitepress-docs && pnpm docs:build` — сборка прошла успешно.
- На tester-pass зафиксирован только неблокирующий warning Vite/Rollup про chunk size после minification; это не regression docs-process и не мешает считать audit завершённым. Blocking residual gaps не осталось.
- `debugger` не подключался: validator и tester не нашли противоречия execution contract, broken links, nav drift или build blocker после writer-pass, поэтому минимальный root-cause fix не потребовался.
- Выполнены `test_steps` задачи:
  1. Сверены `scripts/ralph.sh`, `docs/tasks/tasks-vitepress-docs.json`, `vitepress-docs/docs/roadmap/project-documentation-rpd.md` и workflow/checklist/debug страницы на единый execution contract — `PASS`.
  2. Выполнены nav walkthrough и `cd vitepress-docs && pnpm docs:build`; relevant operational pages discoverable через sidebar и собираются без ошибок — `PASS`.
  3. Добавлен финальный audit summary в `docs/progress-vitepress-docs.md`, blocking residual gaps не осталось, `docs/tasks/tasks-vitepress-docs.json` переведён в `done` после validator/tester sign-off — `PASS`.

## 2026-03-22 — TASK-VPD-031 (done)

Summary:
- `writer` в sequential fallback-pass добавил страницу `vitepress-docs/docs/cookbook/debug-failing-docs-build.md` с практическим debug-playbook по текущему docs stack: `pnpm docs:build`, `vitepress-docs/docs/.vitepress/config.mts`, `vitepress-docs/docs/.vitepress/theme/index.ts`, `vitepress-docs/docs/.vitepress/theme/components/MermaidDiagram.vue`, `vitepress-docs/docs/.vitepress/theme/style.css` и generated `dist/cache` артефактам как симптомам, а не source of truth.
- Страница покрывает именно подтверждённые для этого репозитория классы сбоев: broken links, sidebar/nav drift, markdown/frontmatter issues, VitePress config errors, Mermaid/theme regressions и safe debug order; для Mermaid отдельно использованы реальные regression-примеры из `docs/progress-vitepress-docs.md` по `TASK-VPD-026` и `TASK-VPD-028`.
- `writer` также обновил cookbook sidebar в `vitepress-docs/docs/.vitepress/config.mts` и добавил двусторонние связи с `vitepress-docs/docs/reference/docs-contribution-workflow.md` и `vitepress-docs/docs/reference/docs-validation-checklist.md`, чтобы debug-рецепт читался как часть одного multi-agent процесса.
- `validator` в том же sequential fallback-pass сверил каждый debug-сценарий с реальными файлами проекта, taskboard и уже зафиксированными regressions; неподтверждённых советов про VitePress вне текущего репозитория не осталось, acceptance criteria покрыты полностью.
- `tester` проверил cookbook discoverability, cross-links между cookbook/reference страницами и выполнил обязательный `cd vitepress-docs && pnpm docs:build` — сборка прошла успешно. Зафиксировано только неблокирующее предупреждение Vite/Rollup про chunk size после minification.
- `debugger` не подключался: validator и tester не нашли broken links, nav conflict, theme regression или build blocker после writer-pass, поэтому отдельный root-cause fix не потребовался.
- Выполнены `test_steps` задачи:
  1. Проанализированы `vitepress-docs/docs/.vitepress/**`, `MermaidDiagram.vue`, nav/sidebar config и existing progress entries по UX/regression задачам — `PASS`.
  2. Оформлена `cookbook/debug-failing-docs-build.md` с safe debug order, картой симптомов и минимальными безопасными действиями — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; новая страница discoverable через cookbook sidebar и связана с workflow/checklist без broken links — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` после validator/tester sign-off — `PASS`.

## 2026-03-22 — TASK-VPD-030 (done)

Summary:
- `writer` в sequential fallback-pass добавил страницу `vitepress-docs/docs/reference/docs-validation-checklist.md` с отдельными checklist-блоками для `validator` и `tester`, примерами типовых ошибок, правилами фиксации residual gaps и связями с workflow/RPD-страницами; одновременно обновлён reference sidebar в `vitepress-docs/docs/.vitepress/config.mts`.
- Чтобы не дублировать `vitepress-docs/docs/reference/docs-contribution-workflow.md`, `writer` минимально развёл роли страниц: workflow остаётся про handoff и execution contract, а новый checklist — про pre-`done` validation pass; для этого в workflow-страницу добавлена явная ссылка на детальный checklist.
- `validator` в том же sequential fallback-pass сверил содержание с `docs/tasks/tasks-vitepress-docs.json`, `scripts/ralph.sh`, `vitepress-docs/docs/roadmap/project-documentation-rpd.md`, текущим reference workflow и config; неподтверждённых обещаний о runner/subagents не осталось, различие между editorial и technical checks зафиксировано явно.
- `tester` проверил discoverability новой страницы в reference sidebar, наличие cross-links между workflow и checklist, а также выполнил обязательный `cd vitepress-docs && pnpm docs:build` — сборка прошла успешно. Зафиксировано только неблокирующее предупреждение Vite/Rollup про chunk size после minification.
- `debugger` не подключался: validator и tester не нашли broken links, navigation drift или build regression, поэтому минимальный root-cause fix не потребовался.
- Выполнены `test_steps` задачи:
  1. Повторяющиеся validation criteria собраны из текущих docs-task артефактов и разделены на validator/tester responsibilities в отдельной reference-странице — `PASS`.
  2. Оформлена `reference/docs-validation-checklist.md` с компактными checklist-блоками, примерами типовых ошибок и правилами фиксации residual gaps — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; cross-links между workflow/checklist работают, страница discoverable через reference sidebar — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` после validator/tester sign-off — `PASS`.

## 2026-03-22 — TASK-VPD-029 (done)

Summary:
- `writer` в sequential fallback-pass добавил страницу `vitepress-docs/docs/reference/docs-contribution-workflow.md` про multi-agent docs workflow и обновил reference sidebar в `vitepress-docs/docs/.vitepress/config.mts`, чтобы новая страница была discoverable из справочного раздела.
- Страница опирается на реальные process artifacts проекта: `scripts/ralph.sh`, `docs/tasks/tasks-vitepress-docs.json`, `docs/progress-vitepress-docs.md`, `vitepress-docs/docs/.vitepress/config.mts` и кодовую базу как источник подтверждения фактов; внутри зафиксированы роли orchestrator/writer/validator/tester/debugger, handoff order, Definition of Ready/Done, quality gates и анти-паттерны.
- `validator` в том же sequential fallback-pass перепроверил каждую секцию по taskboard и runner-контракту, убрал неподтверждённые обещания о будущих checklist-страницах и оставил только тезисы, которые подтверждаются текущими артефактами репозитория и acceptance criteria задачи.
- `tester` подтвердил discoverability страницы через reference sidebar и выполнил обязательный `cd vitepress-docs && pnpm docs:build` — сборка прошла успешно. Зафиксировано только неблокирующее предупреждение Vite/Rollup про chunk size после minification.
- `debugger` не подключался: validator и tester не нашли противоречий, broken nav или build regression, поэтому root-cause fix не потребовался.
- Выполнены `test_steps` задачи:
  1. Прочитаны `scripts/ralph.sh`, `docs/tasks/tasks-vitepress-docs.json`, `docs/progress-vitepress-docs.md` и текущая структура `vitepress-docs/docs/**` как источники workflow-контракта — `PASS`.
  2. Оформлена страница `reference/docs-contribution-workflow.md` с role-loop, handoff rules, anti-patterns и минимальным checklist по ролям — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; reference sidebar содержит ссылку на новую страницу, структура раздела не сломана — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` после validator/tester sign-off — `PASS`.

## 2026-03-16 — TASK-VPD-028 (done)

Summary:
- В `vitepress-docs/docs/.vitepress/theme/components/MermaidDiagram.vue` исправлен root cause oversized Mermaid height regression в renderer layer: injected `themeCSS` больше не задаёт `width: 100%` и `height: 100%` для `foreignObject > div`, потому что именно эти правила раздували временные HTML label containers, которые Mermaid создаёт во время измерения.
- Источник дефекта подтверждён по реальному upstream render path в `mermaid@11.12.2`: util `addHtmlSpan(...)` сначала создаёт `foreignObject` с временными размерами `10 * width`, после чего меряет `div.getBoundingClientRect()`. Наши overrides заставляли `div` занимать весь этот временный контейнер, поэтому короткие label'ы превращались в гигантские bounding boxes и затем проталкивали в SVG аномальные высоты узлов, subgraph-блоков и других контейнеров.
- В `vitepress-docs/docs/.vitepress/theme/style.css` зеркально синхронизирован runtime CSS для inline/viewer режимов: вместо растягивания на весь `foreignObject` label wrapper снова остаётся content-sized block с тем же padding и `text-align`, поэтому визуальный слой остаётся консистентным, но больше не ломает размеры SVG.
- Фикс остаётся локальным для общего docs-компонента Mermaid и автоматически покрывает affected diagrams из `vitepress-docs/docs/architecture/auth-and-session.md`, `vitepress-docs/docs/architecture/data-flow-and-api.md`, `vitepress-docs/docs/architecture/routing-and-layout.md` и других страниц, которые рендерятся через тот же theme/viewer path.
- Выполнены `test_steps` задачи:
  1. Регрессия oversized heights воспроизведена и разобрана по renderer-коду: связка `foreignObject` measurement в Mermaid и наших `width/height: 100%` overrides объясняет появление пустых вертикальных столбов и прямоугольников на affected diagrams — `PASS`.
  2. Исправлены renderer/theme/viewer overrides в `MermaidDiagram.vue` и `style.css`, чтобы размеры Mermaid-элементов снова определялись содержимым, а не временным measurement container — `PASS`.
  3. Выполнен обязательный `cd vitepress-docs && pnpm docs:build`; сборка прошла успешно — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-026 (done)

Summary:
- В `vitepress-docs/docs/.vitepress/theme/components/MermaidDiagram.vue` исправлен root cause large modal regression: viewer больше не открывает диаграмму всегда в жёстком `100%` масштабе. При открытии теперь вычисляется `fit zoom` по реальным `svg`-размерам и размерам viewport внутри модалки, поэтому wide/tall схемы сразу попадают в предсказуемый стартовый кадр вместо сломанного top-left crop.
- Закрыт мобильный дефект прошлой версии viewer: прежние ограничения `min zoom = 0.5` и `min image width = 240px` не давали уместить крупные схемы на узких экранах. Теперь нижняя граница zoom зависит от реального `fit zoom`, а ширина enlarged SVG считается без искусственного floor, поэтому modal режим остаётся рабочим и на desktop, и на mobile.
- В `vitepress-docs/docs/.vitepress/theme/style.css` переработан modal layout: overlay учитывает safe-area inset, использует предсказуемый `z-index`, containment для overscroll и размеры dialog относительно самого overlay, а не через жёсткие `100vw/100vh` вычисления. Это убирает нестабильное центрирование и странные переполнения у большой модалки.
- Canvas enlarged viewer теперь центрирует схемы, которые помещаются в viewport, но сохраняет scrollable режим для действительно широких диаграмм. В результате modal не выглядит сломанной ни для compact block diagrams, ни для длинных flow/sequence схем из `vitepress-docs/docs/architecture/auth-and-session.md`, `vitepress-docs/docs/architecture/data-flow-and-api.md`, `vitepress-docs/docs/features/projects.md`, `vitepress-docs/docs/features/company.md`, `vitepress-docs/docs/features/secondary-domains.md` и `vitepress-docs/docs/cookbook/add-new-page-and-route.md`.
- Дополнительно улучшен modal accessibility flow: backdrop закрывается только по `self` click, viewer продолжает поддерживать `Esc`, а фокус после закрытия возвращается к элементу, с которого открывали enlarged diagram.
- Выполнены `test_steps` задачи:
  1. Зафиксированы broken scenarios текущей большой модалки по реальным viewer flows: старт в слишком крупном масштабе для wide diagrams, невозможность достаточно уменьшить схему на mobile и нестабильные размеры dialog относительно overlay — `PASS`.
  2. Исправлены modal/fullscreen layout, controls и overflow behavior в theme/component layer через правки `MermaidDiagram.vue` и `style.css` — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; сборка прошла успешно. Дополнительно smoke-check по `vitepress-docs/docs/.vitepress/dist/assets/style.*.css` подтвердил, что новые viewer-правила с safe-area и modal sizing попали в собранную тему — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-025 (done)

Summary:
- В `vitepress-docs/docs/.vitepress/theme/components/MermaidDiagram.vue` реализован интерактивный viewer для Mermaid-диаграмм: схема открывается по клику на сам блок и по явной кнопке `Открыть схему`, а enlarged view рендерится в отдельной модалке через `Teleport`.
- В viewer добавлены обязательные controls задачи: `zoom in`, `zoom out`, `Сбросить`, `Закрыть`; модалка закрывается по кнопке, клику в backdrop и клавише `Esc`, а масштаб сбрасывается при каждом новом открытии.
- Для обычного reading flow сохранён текущий renderer без переписывания страниц: все изменения ограничены theme layer, а текущие Mermaid-блоки в `architecture/*`, `features/*` и `cookbook/*` автоматически получили новый viewer без ручных правок в markdown.
- В `vitepress-docs/docs/.vitepress/theme/style.css` добавлены стили modal/viewer UX: scrollable viewport для больших схем, desktop/mobile layout, scroll lock для `body`, toolbar и кнопки управления, чтобы enlarged-режим был читаемым и предсказуемым.
- Дополнительно сделан smoke-check собранного bundle: строки `Mermaid viewer`, `Открыть схему`, `Сбросить` и `Увеличенная Mermaid-диаграмма` присутствуют в `vitepress-docs/docs/.vitepress/dist/assets/chunks/theme.*.js`, значит controls действительно попали в theme bundle после сборки.
- Выполнены `test_steps` задачи:
  1. В theme layer спроектирован и реализован modal/viewer UX для Mermaid diagrams в `MermaidDiagram.vue` и `style.css` — `PASS`.
  2. Добавлены сценарии `zoom/reset/close`, закрытие мышью и клавиатурой (`Esc`), а также backdrop close без вмешательства в markdown-страницы — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; сборка прошла успешно. Дополнительно проверено по dist bundle, что viewer controls включены в собранную тему — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-024 (done)

Summary:
- Исправлена стратегия рендера больших Mermaid-диаграмм в `vitepress-docs/docs/.vitepress/theme/components/MermaidDiagram.vue`: компонент теперь после рендера измеряет реальный `svg` (`viewBox`/intrinsic width), сравнивает его с доступной шириной контейнера и автоматически переключает схему между режимами `fit` и `scroll`.
- Для wide flow/sequence схем убран принудительный shrink-to-fit: в scroll-режиме диаграмма сохраняет свою естественную ширину вместо ужатия до `max-width: 100%`, а контейнер отдаёт пользователю горизонтальный просмотр без деградации typography.
- В `vitepress-docs/docs/.vitepress/theme/style.css` добавлены CSS-правила для нового large-diagram layout strategy: более устойчивый horizontal scroll container, mobile-friendly overflow, отдельный scroll-mode и явная подсказка для широких схем.
- Regression set для задачи зафиксирован по реальным страницам с широкими Mermaid-блоками: `vitepress-docs/docs/architecture/auth-and-session.md`, `vitepress-docs/docs/architecture/data-flow-and-api.md`, `vitepress-docs/docs/features/projects.md`, `vitepress-docs/docs/features/company.md`, `vitepress-docs/docs/features/secondary-domains.md` и `vitepress-docs/docs/cookbook/add-new-page-and-route.md`.
- Правка намеренно осталась в theme layer и не потребовала переписывать существующие Mermaid-блоки по страницам.
- Выполнены `test_steps` задачи:
  1. Проблемные wide-диаграммы выделены в regression set по страницам `architecture/*`, `features/*` и `cookbook/*`, где flow/sequence схемы содержат длинные горизонтальные цепочки и раньше сильнее всего страдали от ужатия — `PASS`.
  2. В component/style layer реализован устойчивый режим `fit | scroll`: большие схемы сохраняют readable width и открываются через горизонтальный scroll вместо масштабирования до микрошрифта — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; сборка прошла успешно. Дополнительно проверено, что новые `vp-mermaid--scroll`/hint стили попали в собранный bundle — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-023 (done)

Summary:
- Исправлен renderer layer для Mermaid в `vitepress-docs/docs/.vitepress/theme/components/MermaidDiagram.vue`: добавлены `themeCSS`, глобальный `wrap`, `markdownAutoWrap`, более щадящие `flowchart` spacing/padding и `wrappingWidth`, а для `sequenceDiagram` — перенос сообщений, увеличенные actor/box margins и более устойчивые width/padding для длинных подписей.
- В `vitepress-docs/docs/.vitepress/theme/style.css` добавлены зеркальные CSS-override'ы поверх Mermaid SVG/`foreignObject`: снят навязанный `white-space: nowrap`, включены `overflow-wrap: anywhere` и `word-break: break-word`, увеличен внутренний padding и разрешён `overflow: visible` для label-контента.
- Фикс адресует реальные проблемные подписи из `vitepress-docs/docs/architecture/data-flow-and-api.md`, `vitepress-docs/docs/architecture/auth-and-session.md` и `vitepress-docs/docs/architecture/routing-and-layout.md`, где встречаются длинные строки вроде `getAuthMiddlewareAccessToken() + notifyAuthMiddlewareUnauthorized(...)`, `appSessionManager.invalidateSession(api_401)` и `ProtectedRoute/CompanyGuard`.
- Правки намеренно ограничены theme/config layer и не требуют переписывать существующие Mermaid-блоки по страницам.
- Выполнены `test_steps` задачи:
  1. Проверены проблемные схемы в `architecture/data-flow-and-api.md`, `architecture/auth-and-session.md` и `architecture/routing-and-layout.md`; источник clipping подтверждён по текущим длинным label'ам и по локально установленному Mermaid, который встраивает `white-space: nowrap` в HTML labels — `PASS`.
  2. Скорректированы Mermaid config/CSS/renderer layer так, чтобы длинные подписи переносились без ручной правки всех диаграмм — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; сборка прошла успешно. Дополнительно проверено, что новые Mermaid style/config override попали в собранный бандл — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-022 (done)

Summary:
- Проведена финальная вычитка визуального слоя VitePress-документации: Mermaid-блоки по `guide`, `architecture`, `features`, `cookbook` и `reference` приведены к одному паттерну чтения с одинаковым маркером `Как читать схему:` вместо разнородных подпунктов и одиночных фраз.
- Обновлены пояснения вокруг схем в `vitepress-docs/docs/{guide/first-hour,architecture/{overview,routing-and-layout,data-flow-and-api,auth-and-session},reference/folder-map,features/{help-center,secondary-domains,company,projects,meetings},cookbook/{add-new-feature,add-new-page-and-route,integrate-api-query,forms-dialogs-and-shared-ui}}.md`, чтобы каждая диаграмма объясняла один вопрос: границу ответственности, точку входа или маршрут изменения.
- В `vitepress-docs/docs/guide/documentation-principles.md` зафиксированы единые Mermaid-конвенции: одинаковый пост-разбор, общая легенда для прямоугольников, ромбов, `subgraph` и пунктирных стрелок.
- В `vitepress-docs/docs/.vitepress/theme/components/MermaidDiagram.vue` и `vitepress-docs/docs/.vitepress/theme/style.css` выровнен визуальный стиль диаграмм: общая тема на базе VitePress CSS variables, одинаковые spacing/padding, более стабильные цвета границ и текста для flowchart/sequenceDiagram в light и dark mode.
- Выполнены `test_steps` задачи:
  1. Пройдены страницы со схемами и проверено единообразие Mermaid-стиля, подписей и легенд — `PASS`.
  2. Слабые или перегружающие схемы не добавлялись; существующие диаграммы переработаны через более явные пояснения и общую легенду вместо декоративных подпунктов — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; сборка прошла успешно — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-021 (done)

Summary:
- В feature map и cookbook добавлены Mermaid-схемы ровно в те страницы, где они сокращают путь до кода: `vitepress-docs/docs/features/{meetings,projects,company,help-center,secondary-domains}.md` и `vitepress-docs/docs/cookbook/{add-new-feature,add-new-page-and-route,integrate-api-query,forms-dialogs-and-shared-ui}.md`.
- Схемы опираются на реальные entrypoints и boundaries проекта: `src/pages/dashboard/index.ts`, `src/pages/dashboard/meeting/**`, `src/pages/dashboard/projects/**`, `src/pages/dashboard/project-details/**`, `src/pages/dashboard/company/CompanyPage.tsx`, `src/pages/dashboard/help-center/HelpCenterPage.tsx`, `src/app/providers/Router/routes/routes.tsx`, `src/app/providers/layout/**`, `src/features/{meetings,projects,company,help-center,integrations,participants,share,ai-chat,notifications,upload-meeting}/**`, `src/shared/**`.
- В feature-страницах схемы показывают, где начинается page orchestration, где подключается reusable feature logic и где проходит shared/API boundary для `meetings`, `projects`, `company`, support flow и secondary domains.
- В cookbook-страницах схемы добавлены как рабочие decision maps: выбор owner-слоя для новой feature, маршрут регистрации нового URL, цепочка `owner -> query keys -> hook -> consumer -> cache sync` и разделение `page -> feature -> shared/ui` для форм и диалогов.
- Выполнены `test_steps` задачи:
  1. Выбраны только те feature/cookbook-страницы, где визуализация реально улучшает понимание сценария или рецепта — `PASS`.
  2. Mermaid-блоки добавлены без дублирования соседних абзацев и с опорой на подтверждённые entrypoints проекта — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; сборка прошла успешно — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-020 (done)

Summary:
- В architecture-раздел добавлены Mermaid-схемы, которые закрывают четыре ключевые темы задачи: слой ответственности в `vitepress-docs/docs/architecture/layers-and-boundaries.md`, route/layout shell в `vitepress-docs/docs/architecture/routing-and-layout.md`, auth/session bootstrap и `401`-ветку в `vitepress-docs/docs/architecture/auth-and-session.md`, а также data/API boundary в `vitepress-docs/docs/architecture/data-flow-and-api.md`.
- Все диаграммы привязаны к реальным entrypoints проекта, а не к абстрактной архитектуре: `src/main.tsx`, `src/app/providers/Router/RouterProvider.tsx`, `src/app/providers/Router/AuthInitializer.tsx`, `src/app/providers/Router/routes/routes.tsx`, `src/app/providers/Router/{ProtectedRoute,CompanyGuard}.tsx`, `src/app/providers/Router/loader/userLoader.tsx`, `src/app/providers/layout/Layout.tsx`, `src/app/session/{session-manager,app-session-manager}.ts`, `src/features/auth/model/store/authStore.ts`, `src/shared/api/{instance,auth-middleware,query-client}.ts`, `src/shared/api/kubb/hooks/request-client.ts`.
- Схемы встроены как рабочая карта потоков: они показывают, где создаётся router, где проходит bootstrap persisted auth-store, как расходятся public/protected ветки, как `401` переводится в `appSessionManager.invalidateSession(...)`, и как путь `page -> feature -> shared/api` возвращает данные через React Query cache.
- Контент остался в стиле product/framework handbook: схемы не пересказывают файлы построчно, а помогают новичку быстро увидеть границы между `app`, `pages`, `features`, `shared`, routing shell и API boundary.
- Выполнены `test_steps` задачи:
  1. Пройдены architecture-страницы и подтверждены целевые Mermaid-схемы для слоёв, routing/layout, auth/session и data flow по реальным entrypoints — `PASS`.
  2. Mermaid-блоки добавлены в `vitepress-docs/docs/architecture/{layers-and-boundaries,routing-and-layout,auth-and-session,data-flow-and-api}.md` без несвязанных изменений в docs-дереве — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; сборка прошла успешно — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-019 (done)

Summary:
- В docs-трек добавлен базовый Mermaid-слой без изменения продуктового кода: в `vitepress-docs/docs/.vitepress/config.mts` подключён markdown-рендеринг для fenced-блоков `mermaid`, а в `vitepress-docs/docs/.vitepress/theme/index.ts`, `vitepress-docs/docs/.vitepress/theme/components/MermaidDiagram.vue` и `vitepress-docs/docs/.vitepress/theme/style.css` добавлен клиентский рендерер диаграмм для VitePress.
- На странице `vitepress-docs/docs/guide/documentation-principles.md` зафиксированы Mermaid-конвенции: когда схема нужна, какой тип диаграммы выбирать и как подписывать узлы, чтобы они опирались на реальные entrypoints, а не были декоративными.
- Первые диаграммы встроены ровно в целевые страницы задачи: `vitepress-docs/docs/guide/first-hour.md`, `vitepress-docs/docs/architecture/overview.md` и `vitepress-docs/docs/reference/folder-map.md`. Они визуализируют подтверждённый по коду маршрут чтения `src/main.tsx -> src/app/providers/Router/** -> src/app/providers/layout/Layout.tsx -> src/pages/** -> src/features/** -> src/shared/**` и верхнеуровневую карту репозитория.
- Содержимое диаграмм опирается на реальные файлы и конфиги проекта: `src/main.tsx`, `src/app/providers/Router/RouterProvider.tsx`, `src/app/providers/Router/routes/routes.tsx`, `src/app/providers/layout/Layout.tsx`, `src/pages/dashboard/index.ts`, `src/pages/utils/index.ts`, `tsconfig.json`, `vite.config.ts`, `components.json`.
- Выполнены `test_steps` задачи:
  1. Mermaid-конвенции оформлены на `vitepress-docs/docs/guide/documentation-principles.md` — `PASS`.
  2. Mermaid-схемы добавлены в onboarding/overview/folder map страницы и не дублируют основной текст — `PASS`.
  3. Выполнен `cd vitepress-docs && pnpm docs:build`; сборка прошла успешно, а в `vitepress-docs/docs/.vitepress/dist/{guide/first-hour.html,architecture/overview.html,reference/folder-map.html}` есть рендер-контейнеры `vp-mermaid` и собранный Mermaid bundle в `vitepress-docs/docs/.vitepress/dist/assets/**` — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-018 (done)

Summary:
- Проведена финальная вычитка docs-сайта и устранены два системных дефекта навигации: устаревшие блоки в `vitepress-docs/docs/guide/structure.md` и `vitepress-docs/docs/architecture/overview.md`, а также некликабельные route/path-ссылки в `guide`, `architecture`, `features`, `cookbook` и `reference` страницах.
- В `vitepress-docs/docs/.vitepress/config.mts` навигация и sidebar приведены к единому русскоязычному тону handbook-сайта: локализованы названия разделов, убран языковой микс между `Guide`/`Architecture`/`Reference` и русским интерфейсом, уточнены подписи вроде `Структура docs-сайта`, `Карта репозитория`, `Вторичные домены`.
- `vitepress-docs/docs/guide/getting-started.md` и `vitepress-docs/docs/guide/structure.md` переработаны в роль входных хабов: теперь они ведут в `guide`, `architecture`, `features`, `cookbook`, `reference` и `roadmap` реальными переходами и объясняют, куда идти по типу задачи, а не обещают будущие разделы, которые уже существуют.
- Сквозные переходы между разделами зафиксированы прямо в контенте: обновлены `vitepress-docs/docs/guide/{first-hour,how-to-read-the-project,where-to-start-a-change}.md`, `vitepress-docs/docs/architecture/{overview,auth-and-session,routing-and-layout}.md`, `vitepress-docs/docs/cookbook/{add-new-feature,add-new-page-and-route,forms-dialogs-and-shared-ui}.md`, `vitepress-docs/docs/features/{auth,dashboard-shell,secondary-domains}.md`, `vitepress-docs/docs/reference/{faq,internal-artifacts}.md`.
- Выполнены `test_steps` задачи:
  1. Проведена вычитка структуры и содержимого `vitepress-docs/docs/**`, проверены cross-links и навигация — `PASS`.
  2. Выполнен `cd vitepress-docs && pnpm docs:build`; сайт собирается без ошибок — `PASS`.
  3. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`; остаточные пробелы перечислены явно ниже — `PASS`.

Residual gaps:
- Нет отдельной handbook-страницы про стратегию тестов и навигацию по `tests/**`: сейчас эта зона упоминается только точечно, например в `vitepress-docs/docs/reference/folder-map.md`.
- Нет отдельной страницы про CI/release pipeline и `.gitlab-ci.yml`; текущий сайт почти не описывает путь изменения от локальной правки до пайплайна.
- Нет отдельной страницы про theming/i18n/runtime presentation layer: `ThemeProvider`, `src/app/styles/**`, `src/shared/config/i18n/**` и `public/locales/**` упоминаются в onboarding и repo map, но не собраны в одну системную тему.

## 2026-03-15 — TASK-VPD-017 (done)

Summary:
- Добавлена curated reference-страница `vitepress-docs/docs/reference/internal-artifacts.md`, которая отделяет основной handbook в `vitepress-docs/docs/**` от внутренних рабочих материалов в корневой `docs/**` и объясняет, когда действительно нужно открывать старые markdown-артефакты.
- На странице собраны только подтверждённо полезные семейства материалов: контракт по `401/session` из `docs/auth/auth-401-contract.md`, WebSocket-контракт из `docs/ws/websocket-contract.md`, Kubb/API migration-артефакты из `docs/kubb/manual-api-audit.md`, `docs/kubb/api-layer-release-readiness.md`, `docs/kubb/legacy-compatibility-layer.md`, coverage-реестры из `docs/tech-debt/wave-{d,e,f}-*.md` и regression/checklist-материалы вроде `docs/ui/regression-checklist.md` и `docs/app/app-layer-integration-checklist.md`.
- Контент опирается на реальные runtime boundaries проекта и явно связывает старые артефакты с текущим кодом: `src/shared/api/instance.ts`, `src/shared/api/auth-middleware.ts`, `src/app/providers/Router/AuthInitializer.tsx`, `src/app/providers/Router/loader/userLoader.tsx`, `src/app/session/**`, `src/shared/api/ws/**`, `src/features/ai-chat/model/ai-chat-websocket.service.ts`, `src/features/notifications/model/notifications-websocket.service.ts`, `src/features/meetings/model/api/chat/chat-websocket.service.ts`, `src/features/meetings/hooks/useWebSocketRecorder.ts`, `src/shared/api/schema/main.yaml`, `src/shared/api/kubb/{hooks,client}/**` и `kubb.config.ts`.
- В `vitepress-docs/docs/.vitepress/config.mts` reference-раздел sidebar расширен ссылкой на новую страницу, а `vitepress-docs/docs/reference/faq.md` теперь ведёт на неё из ответа про корневую `docs/`, чтобы старые материалы были discoverable, но не подменяли собой onboarding-маршрут.
- Выполнены `test_steps` задачи:
  1. Проведена ревизия корневой `docs/` и выбраны только материалы, которые помогают понимать систему, историю миграций и regression-проверки — `PASS`.
  2. Оформлена curated reference/navigation page `vitepress-docs/docs/reference/internal-artifacts.md` без копирования старых markdown-файлов как есть — `PASS`.
  3. Проверено, что новый reference-раздел остаётся компактным и явно отделяет handbook от внутренних рабочих артефактов команды — `PASS`.
  4. `cd vitepress-docs && pnpm docs:build`, затем обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json` — `PASS`.

## 2026-03-15 — TASK-VPD-016 (done)

Summary:
- Добавлены cookbook-страницы `vitepress-docs/docs/cookbook/integrate-api-query.md` и `vitepress-docs/docs/cookbook/forms-dialogs-and-shared-ui.md` с практическими рецептами по подключению новых query/mutation, форм и адаптивных диалогов без смешения `pages`, `features`, `shared/api` и `shared/ui`.
- Материалы опираются на реальные паттерны проекта: bootstrap и React Query infra в `src/main.tsx`, `src/shared/api/query-client.ts`, `src/shared/api/kubb/hooks/request-client.ts`, `src/shared/api/kubb/query-key-utils.ts`; feature-level API hooks и query keys в `src/features/projects/model/api/project-query-keys.ts`, `src/features/projects/model/api/use-list-projects.ts`, `src/features/projects/model/api/use-get-project.ts`, `src/features/projects/model/api/use-create-project.ts`, `src/features/projects/model/api/use-update-project.ts`, `src/features/company/model/api/company-query-keys.ts`, `src/features/company/model/api/use-company-details.ts`, `src/features/auth/model/api/users/use-list-users.ts`, `src/features/company/model/adapters/company-users-lookup.auth-adapter.ts`, `src/features/meetings/model/api/use-meeting-summary.ts`.
- В рецепте по forms/dialogs зафиксированы подтверждённые кодом boundary-паттерны: multi-step form control в `src/features/projects/model/form/project-info-form.control.ts`, `src/features/projects/model/hooks/useProjectForms.ts`, `src/features/projects/modules/create-project/ProjectInfoForm.tsx`, локальная dialog-form orchestration в `src/features/projects/modules/edit-project/EditProjectDialog.tsx`, feature-specific dialog surfaces в `src/features/projects/ui/ProjectDialogWrapper/ProjectDialogWrapper.tsx`, `src/features/company/modules/MemberAddDialog/CompanyMemberAddDialog.tsx`, `src/features/company/modules/MemberAddDialog/ui/CompanyMemberAddDialogSurface.tsx`, `src/features/company/modules/MemberAddDialog/ui/CompanyMemberAddDialogFormFields.tsx`, `src/features/company/modules/MemberEditDialog/CompanyMemberEditDialog.tsx`, `src/features/company/model/hooks/use-company-member-form.ts`, а также shared primitives в `src/shared/ui/Dialog/Dialog.tsx`, `src/shared/ui/Drawer/Drawer.tsx`, `src/shared/ui/Form/Form.tsx`, `src/shared/ui/index.ts`.
- В `vitepress-docs/docs/.vitepress/config.mts` раздел `Cookbook` расширен ссылками на оба новых рецепта, чтобы query/API и form/dialog материалы были discoverable рядом с уже существующими cookbook-страницами.
- Выполнены `test_steps` задачи:
  1. Изучены representative API hooks, формы и диалоги в `src/features/**`, `src/pages/**`, `src/shared/**` и выбраны реальные owner-patterns — `PASS`.
  2. Оформлены `vitepress-docs/docs/cookbook/integrate-api-query.md` и `vitepress-docs/docs/cookbook/forms-dialogs-and-shared-ui.md` с короткими маршрутами по коду и практическими decision rules — `PASS`.
  3. Проверено, что recipes опираются на код проекта и не дублируют architecture pages, а переводят их в task-oriented формат — `PASS`.
  4. `cd vitepress-docs && pnpm docs:build`, запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-015 (done)

Summary:
- Добавлена cookbook-страница `vitepress-docs/docs/cookbook/add-new-feature.md` с практическим рецептом по расширению существующей feature-зоны или созданию новой sibling feature без смешения `pages`, `features` и `shared`.
- Рецепт опирается на реальные паттерны проекта: public API и доменные boundary в `src/features/projects/index.ts`, `src/features/company/index.ts`, `src/features/meetings/index.ts`, `src/features/upload-meeting/index.ts`, page orchestration в `src/pages/dashboard/projects/ProjectsPage.tsx`, `src/pages/dashboard/projects/model/useProjectsPageModel.ts`, `src/pages/dashboard/company/CompanyPage.tsx`, `src/pages/dashboard/meeting/upload/UploadMeetingPage.tsx`, а также на thin-page adapter flow в `src/pages/dashboard/help-center/HelpCenterPage.tsx` и `src/pages/dashboard/help-center/model/adapters/help-center-current-user.auth-adapter.ts`.
- На странице зафиксированы три подтверждённых кодом паттерна: расширение большой feature с orchestration на уровне страницы, выделение отдельной capability в `src/features/upload-meeting/**` рядом с `src/features/meetings/**`, и thin page wrapper вокруг feature view в help center; отдельно описано, когда локализовать deep imports в `src/pages/dashboard/model/adapters/feature-internals.ts` и когда не поднимать доменный код в `src/shared/**` с опорой на `scripts/check-layer-boundaries.cjs`.
- В `vitepress-docs/docs/.vitepress/config.mts` раздел `Cookbook` расширен ссылкой `Добавить новую feature-зону`, чтобы новый рецепт был discoverable рядом с материалом про добавление маршрутов.
- Выполнены `test_steps` задачи:
  1. Выбраны representative feature patterns из `projects`, `company`, `meetings`, `upload-meeting` и `help-center`, затем оформлен cookbook по добавлению новой feature-зоны — `PASS`.
  2. Проверено, что рецепт помогает не смешивать page orchestration, feature logic и shared-layer responsibilities — `PASS`.
  3. `cd vitepress-docs && pnpm docs:build` — `PASS`.
  4. Обновлены `docs/progress-vitepress-docs.md` и `docs/tasks/tasks-vitepress-docs.json`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-014 (done)

Summary:
- Добавлена cookbook-страница `vitepress-docs/docs/cookbook/add-new-page-and-route.md` с практическим рецептом по добавлению нового dashboard-экрана, регистрации URL и встраиванию страницы в текущую цепочку `ProtectedRoute -> CompanyGuard -> HomeLayout`.
- Рецепт опирается на реальные route patterns из `src/app/providers/Router/RouterProvider.tsx`, `src/app/providers/Router/routes/routes.tsx`, boundary-цепочку `src/pages/dashboard/index.ts` -> `src/app/providers/Router/model/adapters/router-dashboard-pages.pages-adapter.ts` -> `src/app/providers/Router/model/router-boundary.ts`, а также на навигационные паттерны в `src/app/providers/layout/LayoutSidebar/sidebarConfig.ts` и `src/app/providers/layout/LayoutSidebar/model/modules/sidebar-footer-action-handler.ts`.
- На странице зафиксированы реальные примеры трёх сценариев: top-level dashboard screen через `src/pages/dashboard/projects/ProjectsPage.tsx`, detail route через `src/pages/dashboard/project-details/ProjectDetailsPage.tsx` и support-screen внутри shell через `src/pages/dashboard/help-center/HelpCenterPage.tsx`; отдельно описано, когда нужно идти в auth-ветку `src/pages/utils/**` и children `path: 'auth'` в `src/app/providers/Router/RouterProvider.tsx`.
- В `vitepress-docs/docs/.vitepress/config.mts` добавлены nav-link `Cookbook` и sidebar-секция `Cookbook`, чтобы рецепт был discoverable рядом с архитектурными и reference-страницами.
- Выполнены `test_steps` задачи:
  1. Изучены текущие маршруты и page entrypoints, затем оформлен cookbook по добавлению новой страницы — `PASS`.
  2. Проверено, что рецепт опирается на реальные паттерны `RouterProvider` и `DASHBOARD_ROUTES` — `PASS`.
  3. `cd vitepress-docs && pnpm docs:build` — `PASS`.
  4. Запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-013 (done)

Summary:
- Добавлена curated map-страница `vitepress-docs/docs/features/secondary-domains.md`, которая объясняет роль вторичных доменов поверх уже описанных product-зон и показывает, где в коде искать `integrations`, `participants`, `share`, `ai-chat`, `notifications` и смежный `upload-meeting` flow.
- Страница опирается на подтверждённые кодом entrypoints: `src/features/integrations/modules/ProjectIntegrationsTab.tsx`, `src/features/participants/ParticipantsManager.tsx`, `src/features/share/ShareMeetingDialog.tsx`, `src/features/ai-chat/ui/AskAiWidget.tsx`, `src/features/notifications/NotificationDialog.tsx`, а также на container/page integration points в `src/features/projects/modules/create-project/ProjectInfoForm.tsx`, `src/features/projects/modules/settings/ProjectAboutTab.tsx`, `src/features/projects/modules/settings/ProjectAccessTab.tsx`, `src/features/meetings/modules/MeetingFormShell/MeetingFormShell.tsx`, `src/features/meetings/modules/MeetingDialogs/ParticipantsDialog.tsx`, `src/pages/dashboard/meeting/view/ui/MobileMeetingActions.tsx`, `src/features/meetings/modules/MeetingsCard/MeetingActionDialogs.tsx`, `src/pages/dashboard/project-details/ProjectDetailsPage.tsx`, `src/app/providers/layout/LayoutHeader/LayoutHeader.tsx` и `src/pages/dashboard/settings/SettingsPage.tsx`.
- Для каждой зоны зафиксированы не только entrypoints, но и реальная причина изменений: providers и credential flow для integrations, suggestions/sync rules для participants, email/download submit path для share, thread/WS lifecycle для AI chat, query + websocket + settings composition для notifications, и upload-prefill/file flow для `src/features/upload-meeting/**`.
- В `vitepress-docs/docs/.vitepress/config.mts` добавлен sidebar-link `Secondary Domains`, чтобы эта карта была доступна рядом с остальными feature map-страницами и не терялась внутри reference-раздела.
- Выполнены `test_steps` задачи:
  1. Прочитаны representative entrypoints из `src/features/{integrations,notifications,participants,share,ai-chat}/**` и связанных page/container зон — `PASS`.
  2. Оформлен компактный обзор secondary domains в `vitepress-docs/docs/features/secondary-domains.md` — `PASS`.
  3. Проверено, что страница объясняет назначение зон и точки входа, а не сводится к списку папок — `PASS`.
  4. `cd vitepress-docs && pnpm docs:build`, запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-012 (done)

Summary:
- Добавлены support-flow страницы `vitepress-docs/docs/features/auth.md`, `vitepress-docs/docs/features/help-center.md` и `vitepress-docs/docs/features/dashboard-shell.md`, чтобы новый разработчик видел отдельную карту access/support-сценариев поверх уже описанных core feature-зон.
- `features/auth.md` опирается на реальные entrypoints `src/app/providers/Router/RouterProvider.tsx`, `src/app/providers/Router/AuthInitializer.tsx`, `src/app/providers/Router/AuthRoute.tsx`, `src/app/providers/Router/ProtectedRoute.tsx`, `src/app/session/session-manager.ts`, page wrappers `src/pages/utils/auth/**` и feature-слой `src/features/auth/**`; на странице зафиксирована граница между auth UI, session bootstrap и входом в dashboard через guard chain.
- `features/help-center.md` опирается на подтверждённый кодом маршрут `src/app/providers/Router/routes/routes.tsx`, sidebar entry `src/app/providers/layout/LayoutSidebar/LayoutSidebar.tsx`, page adapter `src/pages/dashboard/help-center/HelpCenterPage.tsx`, boundary `src/pages/dashboard/help-center/model/adapters/help-center-current-user.auth-adapter.ts`, а также на feature-слой `src/features/help-center/**`, где живут FAQ, support modal, форма и submit flow на `/api/v1/ticket/`.
- `features/dashboard-shell.md` описывает реальную shell-цепочку `src/app/providers/Router/ProtectedRoute.tsx` -> `src/app/providers/Router/CompanyGuard.tsx` -> `src/app/providers/layout/Layout.tsx` -> `src/app/providers/Router/routes/routes.tsx`, а также роли `src/app/providers/layout/LayoutHeader/LayoutHeader.tsx`, `src/app/providers/layout/LayoutSidebar/**`, `src/shared/ui/DashboardShell/**`, `src/features/dashboard/**` и adapter boundary к `src/features/notifications/**`.
- В `vitepress-docs/docs/.vitepress/config.mts` добавлен sidebar-блок `Support Flows` со ссылками на новые страницы, чтобы support-зоны были доступны из общей навигации сайта без смешения с core feature map.
- Выполнены `test_steps` задачи:
  1. Прочитаны `src/pages/utils/auth/**`, `src/pages/dashboard/help-center/**`, `src/features/auth/**`, `src/features/help-center/**` и релевантные app entrypoints — `PASS`.
  2. Оформлены обзорные страницы по auth/help-center/dashboard shell без line-by-line пересказа — `PASS`.
  3. Проверено, что страницы объясняют границы access/support логики и shell-слоя, а также дают маршрут по коду для типовых изменений — `PASS`.
  4. `cd vitepress-docs && pnpm docs:build`, запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-011 (done)

Summary:
- Добавлены feature-страницы `vitepress-docs/docs/features/projects.md` и `vitepress-docs/docs/features/company.md` с картой реальных runtime-сценариев, entrypoints и границ ответственности для зон projects и company.
- `features/projects.md` опирается на подтверждённый кодом маршрут `src/app/providers/Router/routes/routes.tsx`, page entrypoints `src/pages/dashboard/projects/ProjectsPage.tsx` и `src/pages/dashboard/project-details/ProjectDetailsPage.tsx`, page-model `src/pages/dashboard/projects/model/useProjectsPageModel.ts`, data flow `src/pages/dashboard/project-details/model/useProjectDetailsData.ts`, а также reusable feature-слой `src/features/projects/**`, `src/features/meetings/**`, `src/features/integrations/**` и `src/features/ai-chat/ui/AskAiWidget.tsx`.
- На странице projects зафиксированы подтверждённые текущим кодом границы: список и details-экран держат route orchestration, а create/settings/query boundaries живут в `src/features/projects/**`; отдельно отмечен важный нюанс, что актуальный entrypoint деталей проекта находится в `src/pages/dashboard/project-details/**`, а не в legacy-папке `src/pages/dashboard/projects/ProjectDetailsPage/**`.
- `features/company.md` опирается на реальный route chain `src/app/providers/Router/RouterProvider.tsx` -> `src/app/providers/Router/CompanyGuard.tsx` -> `src/pages/dashboard/company/CompanyPage.tsx`, page-model `src/pages/dashboard/company/model/hooks/use-company-page-model.ts`, shell `src/features/company/ui/CompanyOverviewShell.tsx`, member service `src/features/company/model/services/company-member.service.ts`, role constants `src/features/company/model/constants/company-roles.ts` и disabled hooks `src/features/company/model/api/use-create-company.ts`, `src/features/company/model/api/use-update-company.ts`.
- В `vitepress-docs/docs/.vitepress/config.mts` раздел `Features` расширен ссылками на `Projects` и `Company`, чтобы новые feature map-страницы были доступны из общей навигации сайта.
- Выполнены `test_steps` задачи:
  1. Прочитаны `src/pages/dashboard/projects/**`, `src/pages/dashboard/project-details/**`, `src/pages/dashboard/company/**`, `src/features/projects/**`, `src/features/company/**` и смежные entrypoints router/data-flow — `PASS`.
  2. Оформлены `vitepress-docs/docs/features/projects.md` и `vitepress-docs/docs/features/company.md` с типовыми сценариями, entrypoints и точками расширения — `PASS`.
  3. Проверено, что страницы не дублируют architecture docs и помогают искать нужную ответственность — `PASS`.
  4. `cd vitepress-docs && pnpm docs:build`, запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-010 (done)

Summary:
- Добавлена feature-страница `vitepress-docs/docs/features/meetings.md` с картой meeting-домена: list, create, upload, view и settings flow, а также с практическими точками входа для изменений по каждому сценарию.
- Контент опирается на реальные runtime entrypoints и boundaries проекта: `src/app/providers/Router/routes/routes.tsx`, `src/pages/dashboard/index.ts`, `src/pages/dashboard/meeting/list/MeetingsPage.tsx`, `src/pages/dashboard/meeting/create/CreateMeetingsPage.tsx`, `src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts`, `src/pages/dashboard/meeting/create/model/hooks/use-meeting-mutations.ts`, `src/pages/dashboard/meeting/upload/UploadMeetingPage.tsx`, `src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts`, `src/pages/dashboard/meeting/upload/model/hooks/use-upload-meeting-submit.ts`, `src/pages/dashboard/meeting/view/MeetingPage.tsx`, `src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts`, `src/pages/dashboard/model/adapters/feature-internals.ts`, `src/features/meetings/index.ts`, `src/features/meetings/model/api/meeting-query-keys.ts`, `src/features/meetings/model/api/use-create-meeting.ts`, `src/features/meetings/model/api/use-update-meeting.ts`, `src/features/meetings/model/api/use-delete-meeting.ts`, `src/features/meetings/model/api/use-meeting-summary.ts`, `src/features/meetings/model/api/use-update-meeting-summary.ts`, `src/features/meetings/model/hooks/useMeetingFormEntities.ts`, `src/features/meetings/model/hooks/useMeetingSettingsDialogModel.ts`, `src/features/meetings/model/hooks/useMeetingUserRole.ts`, `src/features/meetings/modules/MeetingsCard/MeetingsCard.tsx`, `src/features/meetings/modules/MeetingsCard/createColumns.registry.tsx`, `src/features/meetings/modules/MeetingDialogs/SettingsDialog.tsx`, `src/features/meetings/modules/comments-sidebar/CommentsSidebar.tsx`, `src/features/meetings/modules/edit-review/index.ts`, `src/features/upload-meeting/model/api/use-upload-meeting-file.ts`, `src/features/upload-meeting/model/modules/upload-meeting-file-pipeline.ts`, `src/features/upload-meeting/modules/UploadMeetingDialog/UploadMeetingDialog.tsx`.
- На странице зафиксированы подтверждённые текущим кодом границы: page-уровень оркестрирует route-specific flow, `features/meetings` держит reusable form/API/dialog/comment logic, а файловая загрузка вынесена в отдельный boundary `features/upload-meeting`.
- В `vitepress-docs/docs/.vitepress/config.mts` добавлен раздел `Features` и ссылка на `features/meetings`, чтобы feature map читалась как отдельный слой документации, а не пряталась в architecture/reference.
- Выполнены `test_steps` задачи:
  1. Прочитаны `src/pages/dashboard/meeting/**`, `src/features/meetings/**` и смежные entrypoints `src/features/upload-meeting/**`, `src/features/share/**`, `src/features/ai-chat/**`, `src/features/projects/**` — `PASS`.
  2. Оформлена `features/meetings.md` как обзор домена с потоками, entrypoints, boundaries и anti-patterns — `PASS`.
  3. Проверено, что страница помогает находить точку изменения для типовых meeting-сценариев, а не пересказывает каждый компонент — `PASS`.
  4. `cd vitepress-docs && pnpm docs:build`, запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-008 (done)

Summary:
- Добавлена архитектурная страница `vitepress-docs/docs/architecture/data-flow-and-api.md` с реальной схемой data flow от page-level сценария до API boundary: React Query policy, `shared/api`, generated Kubb clients, adapters и границы ответственности между `pages`, `features` и `shared`.
- Контент опирается на текущие runtime и API entrypoints проекта: `src/main.tsx`, `src/shared/api/query-client.ts`, `src/shared/api/instance.ts`, `src/shared/api/auth-middleware.ts`, `src/shared/api/kubb/hooks/request-client.ts`, `src/shared/api/kubb/query-key-utils.ts`, `src/shared/config/api/config.ts`, `src/features/auth/model/api/users/current-user-query-options.ts`, `src/features/auth/model/api/users/use-current-user.ts`, `src/features/company/model/api/use-company-details.ts`, `src/features/company/model/api/utils/invalidate-company-queries.ts`, `src/features/projects/model/api/use-create-project.ts`, `src/features/projects/model/api/project-query-keys.ts`, `src/features/meetings/model/api/use-meeting-summary.ts`, `src/features/meetings/model/api/use-update-meeting-summary.ts`, `src/features/meetings/model/api/use-delete-meeting.ts`, `src/features/meetings/model/api/chat/chat-query-adapter.ts`, `src/features/notifications/model/api/use-notifications-query.ts`, `src/pages/dashboard/project-details/model/useProjectDetailsData.ts`, `src/pages/dashboard/main/MainPage.tsx`, `src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts`, `src/pages/dashboard/settings/model/hooks/useUpdateUser.tsx`, `src/app/providers/Router/AuthInitializer.tsx`.
- На странице зафиксированы подтверждённые проектом правила: базовый маршрут `page -> feature -> shared/api`, централизованная политика `queryClient`, доменные query keys рядом с feature-кодом и различие между целевым правилом для новых изменений и текущими page-level исключениями, которые уже существуют в репозитории.
- В `vitepress-docs/docs/.vitepress/config.mts` архитектурный sidebar расширен ссылкой на новую страницу, чтобы data flow и shared API читались как отдельная системная тема, а не как абзац в overview.
- Выполнены `test_steps` задачи:
  1. Прочитаны `src/shared/api/**`, `src/main.tsx` и representative hooks/adapters из `src/features/**` — `PASS`.
  2. Оформлена `architecture/data-flow-and-api.md` с примерами реальных паттернов запросов и мутаций — `PASS`.
  3. Проверено, что описание не дублирует код и не смешивает page orchestration с API-boundary — `PASS`.
  4. `cd vitepress-docs && pnpm docs:build`, запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-007 (done)

Summary:
- Добавлена архитектурная страница `vitepress-docs/docs/architecture/auth-and-session.md` с реальной схемой auth bootstrap, session invalidation, login/logout flow и связями между runtime, router и API boundary.
- Контент опирается на текущие entrypoints auth/session: `src/main.tsx`, `src/app/session/app-session-manager.ts`, `src/app/session/session-manager.ts`, `src/app/providers/Router/AuthInitializer.tsx`, `src/app/providers/Router/RouterProvider.tsx`, `src/app/providers/Router/AuthRoute.tsx`, `src/app/providers/Router/ProtectedRoute.tsx`, `src/app/providers/Router/CompanyGuard.tsx`, `src/app/providers/Router/loader/userLoader.tsx`, `src/features/auth/model/store/authStore.ts`, `src/features/auth/model/api/login/use-login.ts`, `src/features/auth/model/api/register/use-register.ts`, `src/features/auth/model/api/users/current-user-query-options.ts`, `src/shared/api/auth-middleware.ts`, `src/shared/api/kubb/hooks/request-client.ts`, `src/app/providers/layout/LayoutSidebar/LayoutSidebar.tsx`.
- На странице зафиксированы оба подтверждённых кода сценария: нормальный startup flow с hydration/refresh access token и сценарий `401/unauthorized`, где API и router переводят приложение в единый `appSessionManager.invalidateSession({ reason: 'api_401' })`.
- В `vitepress-docs/docs/.vitepress/config.mts` архитектурный sidebar расширен ссылкой на новую страницу, чтобы auth/session flow был доступен как отдельная системная тема, а не как часть общего overview.
- Выполнены `test_steps` задачи:
  1. Прочитаны auth/session entrypoints в `src/main.tsx`, `src/app/session/**`, `src/app/providers/Router/**`, `src/features/auth/**` — `PASS`.
  2. Оформлена `architecture/auth-and-session.md` с ключевыми сценариями и ограничениями — `PASS`.
  3. Проверено, что текст подтверждается кодом и не спорит с текущим bootstrap/redirect flow (`useAuthInitialization`, `configureApiAuth`, `appSessionManager`, `ProtectedRoute`, `AuthRoute`, `userLoader`, `CompanyGuard`) — `PASS`.
  4. `cd vitepress-docs && pnpm docs:build`, запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-006 (done)

Summary:
- Добавлена архитектурная страница `vitepress-docs/docs/architecture/routing-and-layout.md` с реальным маршрутом пользователя от auth bootstrap до dashboard page entrypoints, картой URL и правилами расширения routing/layout shell.
- Контент опирается на текущие точки входа и guard-цепочку проекта: `src/main.tsx`, `src/app/providers/Router/RouterProvider.tsx`, `src/app/providers/Router/AuthInitializer.tsx`, `src/app/providers/Router/routes/routes.tsx`, `src/app/providers/Router/ProtectedRoute.tsx`, `src/app/providers/Router/CompanyGuard.tsx`, `src/app/providers/Router/loader/userLoader.tsx`, `src/app/providers/layout/Layout.tsx`, `src/app/providers/layout/LayoutSidebar/sidebarConfig.ts`, `src/pages/dashboard/index.ts`, `src/pages/utils/index.ts`, `src/features/auth/model/api/users/current-user-query-options.ts`, `src/features/auth/model/api/users/use-current-user.ts`, `src/app/session/**`.
- В `vitepress-docs/docs/.vitepress/config.mts` архитектурный sidebar расширен ссылкой на новую страницу про routing и layout shell.
- На странице зафиксированы реальные границы ответственности: router tree и session redirects живут в `app/providers/Router/**`, dashboard chrome — в `app/providers/layout/**`, а page entrypoints подключаются через `DASHBOARD_ROUTES` и `src/pages/dashboard/index.ts`.
- Выполнены `test_steps` задачи:
  1. Прочитаны `src/app/providers/Router/**` и `src/app/providers/layout/**` — `PASS`.
  2. Оформлена `architecture/routing-and-layout.md` с маршрутом пользователя и правилами расширения — `PASS`.
  3. Проверено соответствие описания текущим route objects, loader и guard-цепочке (`AuthRoute -> ProtectedRoute -> CompanyGuard -> HomeLayout -> DASHBOARD_ROUTES`) — `PASS`.
  4. `cd vitepress-docs && pnpm docs:build`, запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-004 (done)

Summary:
- Добавлен справочный onboarding-блок для новичка: `vitepress-docs/docs/reference/glossary.md`, `vitepress-docs/docs/reference/faq.md` и `vitepress-docs/docs/guide/where-to-start-a-change.md`.
- Новый контент опирается на реальные паттерны проекта: bootstrap в `src/main.tsx`, routing и guards в `src/app/providers/Router/**`, dashboard shell в `src/app/providers/layout/**`, page orchestration в `src/pages/dashboard/**`, feature public API в `src/features/**`, shared API и query policy в `src/shared/api/**`, а также vendor-style primitives в `src/components/**`.
- В `vitepress-docs/docs/.vitepress/config.mts` обновлены `Guide` и `Reference` sidebar-секции, чтобы новый onboarding-блок был доступен из навигации; `vitepress-docs/docs/guide/structure.md` синхронизирована с текущей структурой сайта.
- Страницы разведены по ролям без дублей: `where-to-start-a-change` даёт decision route для конкретной правки, `glossary` фиксирует рабочие термины проекта, `faq` отвечает на повторяющиеся вопросы по точкам входа, adapters, guards, shared UI и generated API.
- Выполнены `test_steps` задачи:
  1. Собраны повторяющиеся термины и вопросы по коду и существующим markdown-артефактам (`src/main.tsx`, `src/app/providers/Router/**`, `src/app/providers/layout/**`, `src/pages/**`, `src/features/**`, `src/shared/api/**`, `docs/**`) — `PASS`.
  2. Оформлены `reference/glossary.md`, `reference/faq.md` и `guide/where-to-start-a-change.md` — `PASS`.
  3. Проверено, что новые страницы дополняют, а не дублируют `/guide/how-to-read-the-project` и `/reference/folder-map` — `PASS`.
  4. `cd vitepress-docs && pnpm docs:build`, запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-005 (done)

Summary:
- Добавлена архитектурная страница `vitepress-docs/docs/architecture/layers-and-boundaries.md` с рабочей моделью слоёв `app / pages / features / shared`, маршрутом чтения кода и правилами выбора точки расширения.
- Текст опирается на реальные entrypoints и boundary-паттерны проекта: `src/main.tsx`, `src/app/providers/Router/RouterProvider.tsx`, `src/app/providers/Router/routes/routes.tsx`, `src/app/providers/Router/model/router-boundary.ts`, `src/app/model/adapters/feature-auth.ts`, `src/pages/dashboard/projects/ProjectsPage.tsx`, `src/pages/dashboard/projects/model/useProjectsPageModel.ts`, `src/pages/dashboard/model/adapters/feature-internals.ts`, `src/features/projects/index.ts`, `src/features/notifications/model/adapters/notifications-access-token.auth-adapter.ts`, `src/shared/api/instance.ts`, `src/shared/api/query-client.ts`, `scripts/check-layer-boundaries.cjs`.
- В `vitepress-docs/docs/.vitepress/config.mts` архитектурный sidebar расширен ссылкой на страницу про слои и границы.
- На странице зафиксировано текущее состояние архитектуры без идеализации: формально проверяется граница `shared -> !features`, `app` использует boundary/adapters для cross-layer связей, а `pages` в реальном коде держит orchestration и локализует deep feature imports через page-level adapters.
- Выполнены `test_steps` задачи:
  1. Изучены `src/app`, `src/pages`, `src/features`, `src/shared` и алиасы из `tsconfig.json`/`vite.config.ts` — `PASS`.
  2. Оформлена `architecture/layers-and-boundaries.md` с правилами ответственности и анти-паттернами — `PASS`.
  3. `cd vitepress-docs && pnpm docs:build` — `PASS`.
  4. Запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-027 (done)

Summary:
- В `vitepress-docs/docs/.vitepress/theme/components/MermaidDiagram.vue` исправлен broken modal open flow: viewer больше не открывает Mermaid через `data:image/svg+xml` и `<img>`, а получает отдельный Mermaid render того же `source` и текущей темы как живую SVG-разметку.
- В `vitepress-docs/docs/.vitepress/theme/style.css` modal viewer переведён на SVG-based rendering и теперь переиспользует те же typography, label и `foreignObject` правила, что и inline Mermaid block, без placeholder image layer.
- Исправление осталось локальным для общего docs-компонента `MermaidDiagram`, поэтому повторное открытие и переход между разными Mermaid-страницами проходит через один и тот же актуальный SVG/state path.
- Выполнены `test_steps` задачи:
  1. Найден и воспроизведён кодовый источник регрессии: modal path строился на `viewerSvgDataUrl` и `<img>`, а не на реальной SVG-разметке Mermaid — `PASS`.
  2. Исправлена передача diagram content в viewer layer: modal получает отдельный `mermaid.render(...)` с тем же `source` и theme config, затем рендерит SVG напрямую через `v-html` — `PASS`.
  3. Проверен общий viewer open/close path для Mermaid docs-компонента и выполнен `cd vitepress-docs && pnpm docs:build` — `PASS`.
  4. `docs/progress-vitepress-docs.md` обновлён, `docs/tasks/tasks-vitepress-docs.json` переведён в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-001 (done)

Summary:
- Создан отдельный docs-трек для VitePress с собственными артефактами: `docs/tasks/tasks-vitepress-docs.json`, `docs/progress-vitepress-docs.md` и RPD внутри `vitepress-docs/docs/roadmap/project-documentation-rpd.md`.
- Обновлены базовые entrypoints документации в `vitepress-docs/docs/**`: главная страница, `guide/getting-started`, `guide/structure`, новая страница `guide/documentation-principles` и обзор `architecture/overview`.
- Sidebar и top-nav перестроены под формат продуктовой документации: `Guide`, `Architecture`, `Roadmap`.
- Wave 1 повторно сверена после последующих итераций: `guide/structure.md` синхронизирована с фактическими разделами сайта и backlog-задача приведена в консистентное состояние со статусом `done`.
- `scripts/ralph.sh` переведен в временный режим `vitepress-docs` по умолчанию, чтобы дальнейшие агентные итерации работали с VitePress-доками, а не с comment-only потоком для `src/**`.
- Выполнены `test_steps` задачи:
  1. Базовые страницы и навигация обновлены под архитектурную документацию — `PASS`.
  2. Контент сверён с фактической структурой проекта (`src/main.tsx`, `src/app/**`, `src/pages/**`, `src/features/**`, `src/shared/**`) — `PASS`.
  3. `cd vitepress-docs && pnpm docs:build` — `PASS`.
  4. Запись синхронизирована в `docs/progress-vitepress-docs.md`, задача в `docs/tasks/tasks-vitepress-docs.json` переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-002 (done)

Summary:
- Добавлены onboarding-страницы `vitepress-docs/docs/guide/first-hour.md` и `vitepress-docs/docs/guide/how-to-read-the-project.md` для первого знакомства с кодовой базой и выбора правильного маршрута чтения.
- Маршрут чтения построен по реальным entrypoints проекта: `src/main.tsx -> src/app/providers/Router/** -> src/pages/** -> src/features/** -> src/shared/**`.
- В guide-навигацию добавлены новые onboarding-страницы через `vitepress-docs/docs/.vitepress/config.mts`, а `vitepress-docs/docs/guide/getting-started.md` обновлена как точка входа в этот маршрут.
- Контент опирается на фактические файлы репозитория: `src/app/providers/Router/RouterProvider.tsx`, `src/app/providers/Router/routes/routes.tsx`, `src/app/providers/layout/Layout.tsx`, `src/pages/dashboard/index.ts`, `src/pages/utils/index.ts`, `src/pages/dashboard/projects/ProjectsPage.tsx`, `src/pages/dashboard/help-center/HelpCenterPage.tsx`, `src/features/*/index.ts`, `src/shared/api/*`.
- Выполнены `test_steps` задачи:
  1. Прочитаны ключевые entrypoints (`src/main.tsx`, `src/app/**`, `src/pages/**`) и оформлены onboarding-страницы в `vitepress-docs/docs/guide/**` — `PASS`.
  2. Проверено, что маршрут чтения объясняет, с каких файлов начинать чтение и почему — `PASS`.
  3. `cd vitepress-docs && pnpm docs:build` — `PASS`.
  4. Запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.

## 2026-03-15 — TASK-VPD-003 (done)

Summary:
- Добавлена страница `vitepress-docs/docs/reference/folder-map.md` с repo map по ответственности: top-level директории, ключевые зоны `src/**`, alias map и рекомендуемые маршруты навигации по коду.
- Карта опирается на фактическую структуру репозитория и реальные entrypoints: `src/main.tsx`, `src/app/providers/Router/RouterProvider.tsx`, `src/app/providers/Router/routes/routes.tsx`, `src/app/providers/layout/Layout.tsx`, `src/pages/dashboard/index.ts`, `src/pages/utils/index.ts`, `src/features/meetings/index.ts`, `src/shared/ui/index.ts`, `scripts/check-layer-boundaries.cjs`, `kubb.config.ts`, `components.json`, `tsconfig.json`, `vite.config.ts`.
- Навигация docs-сайта обновлена под новый reference-раздел через `vitepress-docs/docs/.vitepress/config.mts`, а `vitepress-docs/docs/guide/structure.md` синхронизирована с текущей структурой сайта.
- Страница отдельно объясняет разницу между `app`, `pages`, `features`, `shared`, `components`, а также роль `public/**`, `tests/**`, `scripts/**`, `docs/**` и `vitepress-docs/**`.
- Выполнены `test_steps` задачи:
  1. Пройдены верхнеуровневые директории и алиасы проекта (`tsconfig.json`, `vite.config.ts`, `src/**`) — `PASS`.
  2. Оформлена `reference/folder-map.md` как карта ответственности, а не как копия `tree` — `PASS`.
  3. `cd vitepress-docs && pnpm docs:build` — `PASS`.
  4. Запись добавлена в `docs/progress-vitepress-docs.md`, задача переведена в `done` — `PASS`.
