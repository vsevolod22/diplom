# RPD — Пост-рефакторинговый backlog: документирование, public API sync и Kubb cleanup

> Обновлено: 2026-03-22.
> Закрытые диапазоны `TASK-*` в документе синхронизированы с актуальным `docs/tasks/tasks.json`; секция Wave I ниже описывает активный range текущего task board.
> Волны F–H завершены; следующий целевой трек — cleanup Kubb generation pipeline и удаление временного alias-based workaround для `@kubb/plugin-client/clients/fetch`.

## 1. Назначение

Документ фиксирует закрытые post-refactor волны и следующий операционный backlog:
- архивировать завершенные волны документирования (`Wave F`), синхронизации feature public API (`Wave G`) и residual UI/boundary closure (`Wave H`);
- держать в одном месте правила для следующего инженерного трека `Wave I`, связанного с Kubb toolchain cleanup;
- синхронизировать `docs/rpd.md`, `docs/tasks/tasks.json`, `docs/progress.md` и `scripts/ralph.sh`, чтобы автоматизация работала по актуальному backlog;
- не смешивать runtime Kubb cleanup с несвязанными feature/UI-рефакторами.

## 2. Жесткие ограничения

- Верстка и логика не меняются.
- Форматирование не трогаем; автоформат выключен.
- Новые зависимости запрещены без отдельного approval, кроме целевых Kubb-пакетов в `Wave I`, которые прямо импортируются из `kubb.config.ts` и нужны для воспроизводимой генерации.
- Комментарии только на русском, без домыслов.
- Тесты не добавляем без прямой необходимости задачи; для `Wave I` обязательны существующие Kubb/shared-api regression tests, `pnpm exec tsc --noEmit` и `pnpm run build`.
- Для Wave G разрешены только правки root public API фич (`src/features/*/index.ts`) и миграция внешних импортов на эти root entrypoints; бизнес-логика, DOM и пользовательские сценарии не меняются.
- Для Wave G источником связей считается только `src/**`; `tests/**`, `docs/**`, `scripts/**`, generated-артефакты и task-файлы в аудит не входят.
- Для `Wave I` `kubb.config.ts` остается в корне репозитория; переносить его в `src/**` нельзя.
- Для `Wave I` manual runtime/support код Kubb должен жить внутри `src/shared/api/kubb/**`; root-level shim-файлы допустимы только как временное состояние и должны быть удалены к концу волны.
- Для `Wave I` generated Kubb clients меняются через `pnpm run kubb:generate`; ручные правки допустимы только в `scripts/kubb/**`, шаблонах и manual bridge/runtime файлах.
- Если `.d.ts` существует только для поддержки alias-костыля, его нужно удалить; перенос внутрь `src/**` допустим только при реальном upstream typing gap после миграции.

## 3. Полный scope покрытия (документирование)

### 3.1 Что покрываем

- `src/features/**`
- `src/pages/**`
- `src/app/**`
- `src/shared/**`
### 3.2 Что фиксируем отдельно

- `generated` артефакты (в первую очередь `src/shared/api/kubb/**`) не рефакторятся вручную как продуктовая логика.
- Для `generated` файлов в реестре покрытия указывается причина исключения и связанный manual boundary-файл.

## 4. Единая модель 3 сценариев документирования (без перекрытий)

Для каждого модуля/компонентного стека выполняется один и тот же цикл:

### Сценарий 1/3 — Границы и публичные точки

Цель:
- добавить JSDoc над публичными входами (хуки, компоненты, адаптеры);
- кратко описать параметры и возвращаемые данные;
- отметить исключения для generated.

В этот сценарий **не входят**:
- внутренние обработчики/эффекты;
- дополнительная декомпозиция.

### Сценарий 2/3 — Внутренние состояния и обработчики

Цель:
- добавить точечные `//` для useState/useMemo/useEffect/handlers;
- описать основные переходы состояния без изменения логики.

В этот сценарий **не входят**:
- новые зависимости или перемещения кода;
- визуальные правки.

### Сценарий 3/3 — Финальная фиксация и отчёт

Цель:
- проверить полноту покрытия модуля;
- обновить реестр покрытия и docs/progress.md;
- зафиксировать остаточные исключения/риски.

## 5. Порядок выполнения (post-refactor backlog)

- Закрытые треки: Wave F (документирование), Wave G (feature public API sync), Wave H (residual UI/boundary closure).
- Следующий planned track: Wave I — Kubb cleanup и importPath migration.
- Исторический контекст: Waves A–E (основной рефакторинг) завершены; детали перенесены в раздел «История» ниже.

## 6. Карта взаимосвязей (уровень модулей)

- `app` зависит от контрактов фич, но не от их внутренних реализаций.
- `pages` выступают контейнерами сценариев и не хранят доменную инфраструктуру.
- `features` взаимодействуют друг с другом только через явные входы/выходы (ports/adapters/contracts).
- Внешние связи `features -> features/pages/app` должны быть отражены через root public API `src/features/<feature>/index.ts`, а не через неявные deep imports.
- `shared` не импортирует feature-логику.
- `generated API` используется как источник типов/фабрик, а не как место бизнес-логики.

## 7. Definition of Done (архивный doc-track)

Для каждого модуля/стека:
- S1 закрыт: JSDoc на публичных API, исключения задокументированы.
- S2 закрыт: ключевые состояния/эффекты/хендлеры снабжены комментариями.
- S3 закрыт: coverage-реестр обновлён, docs/progress.md содержит запись.

## 8. Wave F — Полное документирование кода (JSDoc + inline, closed)

Задачи: `TASK-DOC-001..TASK-DOC-006` (консолидированный doc-pass по feature/pages/app/shared зонам)

Цель:
- добавить русскоязычную документацию без изменения логики: JSDoc над хуками/компонентами + точечные `//` для state/effect/handlers;
- покрыть все ручные файлы `src/**`, исключая автогенерацию (`generated`, `kubb`, OpenAPI и т.п.);
- зафиксировать DoD для документирования в docs/progress.md.

Общие правила (синхронизированы с `scripts/ralph.sh`):
- JSDoc: 1–2 предложения, кратко по каждому параметру и возвращаемым данным.
- useState/useReducer/useMemo: короткий `//` о том, что хранится/кешируется.
- useEffect/значимые обработчики: короткий `//` что делает эффект/хендлер.
- Язык комментариев: русский; не придумывать поведение, если его нет в коде.
- Не менять логику, названия, типы, форматирование; не запускать автоформат.
- Тесты и зависимости не добавляем; `pnpm exec tsc --noEmit` опционально, результат фиксировать.

Покрытие зон (консолидировано в `TASK-DOC-001..TASK-DOC-006`):
- features: auth, projects, company, meetings, ai-chat, notifications, integrations, participants, share, upload-meeting, help-center, dashboard.
- pages/app/shared: pages/dashboard, pages/utils/auth, app слой, shared/hooks, shared/utils, shared/ui, shared/api manual boundaries.

Исключения:
- Автогенерированные файлы помечаются в реестре покрытия с причиной исключения и ссылкой на соответствующий manual boundary-файл.

DoD Wave F:
- Все задачи `TASK-DOC-*` закрыты; в `docs/progress.md` есть записи по зонам.
- Комментарии соответствуют правилам из `scripts/ralph.sh` и не меняют поведение.
- Карта покрытия обновлена (manual vs generated) и приложена к финальному отчету.

Для программы в целом:
- есть реестр покрытия всех файлов `src/**`;
- для каждого manual-модуля закрыт цикл 3 сценариев;
- есть финальный сводный отчет по дельте и остаточным рискам.

## 8.1 Wave G — Синхронизация feature public API по реальным связям (closed)

Задачи для добавления в `docs/tasks/tasks.json`: `TASK-211..TASK-223` (12 feature-задач + 1 финальный аудит)

Цель:
- выровнять `src/features/*/index.ts` по реальным внешним зависимостям из `src/**`;
- убрать wildcard-экспорты и неиспользуемые снаружи root exports;
- добавить недостающие explicit exports для реально используемых снаружи feature-элементов;
- мигрировать внешние deep imports `@/features/<feature>/**` на root public API `@/features/<feature>`;
- сделать комментарии к каждой связи по эталону `src/features/company/index.ts`.

Референс реализации:
- `src/features/company/index.ts` — базовый пример формата комментариев и explicit public API.

Правила Wave G:
- Аудитировать оба типа связей: `@/features/<feature>` и `@/features/<feature>/**` во всем `src/**`.
- Учитывать только внешних потребителей: другие `features`, `pages`, `app`. Импорты внутри самой фичи не считаются основанием для root public API.
- Если внешний consumer использует deep import из фичи, сначала добавить explicit export в root `index.ts`, затем перевести consumer на `@/features/<feature>`.
- Если у фичи нет `src/features/<feature>/index.ts`, но есть внешние потребители из `src/**`, root entrypoint должен быть создан.
- Если export присутствует в root `index.ts`, но не используется вне своей фичи, он удаляется из root public API.
- `export *` в root feature index запрещен.
- `shared/**` не должен становиться consumer feature public API; такие случаи фиксируются как boundary-нарушение, а не как допустимая связь.

Формат комментариев для root public API:
- Перед каждым `export` и `export type` в `src/features/<feature>/index.ts` обязателен однострочный комментарий вида:
  `// <ConsumerA> (feat/<name>|page/<name>|app/<name>), <ConsumerB> (...)`
- В комментарии указываются именно consumer-элементы: имена top-level hooks/components/functions/types, которые напрямую импортируют данный export после миграции на root public API.
- Метки слоев:
  - `feat/<feature>` — consumer находится в `src/features/<feature>/**`;
  - `page/<name>` — consumer находится в `src/pages/**`; использовать доменный сценарный сегмент (`page/company`, `page/meeting`, `page/project-details`, `page/auth`), а не технические префиксы `dashboard`/`utils`;
  - `app/<name>` — consumer находится в `src/app/**`.
- Порядок consumer-элементов в комментарии должен быть стабильным и однозначным; перечисление через запятую в одной строке.
- Комментарий обязателен для каждой связи; grouped export с несколькими символами допускается только если у них совпадает один и тот же список consumer-элементов, иначе export должен быть развернут поэлементно.

Категории задач для `docs/tasks/tasks.json`:
- `TASK-211..TASK-222`: `integration`, priority `high`.
- `TASK-223`: `infrastructure`, priority `critical`.

Разбиение задач Wave G для добавления в `docs/tasks/tasks.json`:
- `TASK-211` — auth: синхронизировать root public API `src/features/auth/index.ts` по реальным внешним связям из `src/**`.
- `TASK-212` — projects: синхронизировать root public API `src/features/projects/index.ts` по реальным внешним связям из `src/**`.
- `TASK-213` — company: довести root public API `src/features/company/index.ts` до полного соответствия всем внешним связям из `src/**`.
- `TASK-214` — meetings: синхронизировать root public API `src/features/meetings/index.ts` по реальным внешним связям из `src/**`.
- `TASK-215` — ai-chat: создать или синхронизировать root public API `src/features/ai-chat/index.ts` по реальным внешним связям из `src/**`.
- `TASK-216` — notifications: синхронизировать root public API `src/features/notifications/index.ts` по реальным внешним связям из `src/**`.
- `TASK-217` — integrations: синхронизировать root public API `src/features/integrations/index.ts` по реальным внешним связям из `src/**`.
- `TASK-218` — participants: синхронизировать root public API `src/features/participants/index.ts` по реальным внешним связям из `src/**`.
- `TASK-219` — share: синхронизировать root public API `src/features/share/index.ts` по реальным внешним связям из `src/**`.
- `TASK-220` — upload-meeting: синхронизировать root public API `src/features/upload-meeting/index.ts` по реальным внешним связям из `src/**`.
- `TASK-221` — help-center: синхронизировать root public API `src/features/help-center/index.ts` по реальным внешним связям из `src/**`.
- `TASK-222` — dashboard: синхронизировать root public API `src/features/dashboard/index.ts` по реальным внешним связям из `src/**`.
- `TASK-223` — финальный аудит Wave G: проверить все feature public API, закрыть остаточные deep imports, зафиксировать отчет и summary.

Шаблон acceptance criteria для задач `TASK-211..TASK-222`:
- Все внешние импорты feature-элементов из `src/**` переведены на root public API `@/features/<feature>`, если это допустимая feature boundary-связь.
- Root `src/features/<feature>/index.ts` содержит только explicit exports; `export *` отсутствует.
- Каждый root export снабжен комментарием с реальными consumer-элементами в формате Wave G.
- Root exports, не используемые вне своей фичи, удалены из `index.ts`.
- Если root `index.ts` отсутствовал, но у фичи есть внешние consumer-элементы, файл создан и задокументирован.

Шаблон test steps для задач `TASK-211..TASK-222`:
- Шаг 1: Выполнить `rg -n "from '@/features/<feature>(/|')" src` и собрать все root/deep imports фичи из `src/**`.
- Шаг 2: Проверить `src/features/<feature>/index.ts` на explicit exports, отсутствие `export *` и наличие комментария перед каждым export.
- Шаг 3: Выполнить существующие boundary/integration тесты целевой фичи и зависимых consumers; дополнительно выполнить `pnpm exec tsc --noEmit` и зафиксировать внешние падения вне scope.

Acceptance criteria для `TASK-223`:
- Во всех `src/features/*/index.ts` отсутствуют `export *`.
- Для каждой внешней связи `features/pages/app -> feature` root public API отражает ее явным export с комментарием в формате Wave G.
- Не осталось недокументированных deep imports на feature internals из `src/features/**`, `src/pages/**`, `src/app/**`, кроме явно зафиксированных exception cases.
- В `docs/progress.md` добавлен итоговый summary Wave G с перечнем синхронизированных feature public API и остаточных исключений.

Test steps для `TASK-223`:
- Шаг 1: Выполнить аудит `rg -n "export \\* from" src/features/*/index.ts` и подтвердить отсутствие wildcard root exports.
- Шаг 2: Выполнить аудит `rg -n "from '@/features/[^']+/.+'" src/features src/pages src/app` и подтвердить, что оставшиеся deep imports либо устранены, либо зафиксированы как explicit exceptions.
- Шаг 3: Выполнить целевой регрессионный прогон существующих boundary/integration тестов по feature public API и `pnpm exec tsc --noEmit`; зафиксировать итог в `docs/progress.md`.

DoD Wave G:
- Каждый feature root index отражает только реальные внешние связи из `src/**`.
- Комментарии к каждой связи добавлены в формате `consumer (feat/page/app)`.
- Неиспользуемые снаружи root exports удалены, недостающие внешние связи подняты в root public API.
- Финальный аудит и отчетность Wave G закрыты без изменения runtime-поведения.

## 8.2 Wave H — Residual UI/boundary closure (closed)

Задачи: `TASK-224..TASK-236`

Цель:
- закрыть остаточные UI/boundary exceptions после Wave G без изменения пользовательского поведения;
- вынести inline-type debt, добить documented deep-import exceptions и стабилизировать public contracts в `auth/company/help-center/integrations/notifications/participants/projects/meetings`;
- зафиксировать пост-Wave-H состояние в `docs/tech-debt` и `docs/progress.md`.

Итог:
- residual UI freeze-list и boundary backlog для этих зон закрыты;
- company forms переведены на единый RHF + Zod contract;
- следующий backlog сместился из feature/UI слоя в shared API generation/tooling слой.

DoD Wave H:
- `TASK-224..TASK-236` закрыты;
- `docs/progress.md` содержит итоговые summary по boundary/UI cleanup;
- residual backlog для следующего трека ограничен Kubb/tooling cleanup и не требует возврата к старым UI-wave задачам.

## 8.3 Wave I — Kubb cleanup и importPath migration

Активные задачи в `docs/tasks/tasks.json`: `TASK-237..TASK-240`

Цель:
- убрать временный root shim `kubb-plugin-client-fetch.ts` и alias `@kubb/plugin-client/clients/fetch` из `vite.config.ts`;
- оставить `kubb.config.ts` в корне, но сделать его полноценным source-of-truth для генерации с явными `@kubb/*` зависимостями в `package.json`;
- перенести manual Kubb runtime/client support файлы в `src/shared/api/kubb/**` и перевести `pluginClient` на официальный `importPath`;
- удалить `kubb-plugin-client-fetch.d.ts`, если он нужен только для workaround, либо перенести типы внутрь `src/**` только при реальной необходимости;
- добиться того, чтобы `pnpm run kubb:generate` воспроизводимо генерировал client-файлы без alias-костылей.

Scope Wave I:
- `kubb.config.ts`
- `package.json`, `pnpm-lock.yaml`
- `vite.config.ts`, `tsconfig.json`, `jest.config.cjs`
- `scripts/kubb/**`
- `kubb-plugin-client-fetch.ts`, `kubb-plugin-client-fetch.d.ts`
- `src/shared/api/kubb/{client,hooks,runtime,.kubb}/**`
- связанные тесты `tests/shared/api/kubb/**`, `tests/shared/api/schema/**`, `tests/features/*/model/api/task-0{54,55}-*.test.ts`

Правила Wave I:
- `kubb.config.ts` остается root entrypoint; перенос конфига в `src/**` запрещен.
- Canonical manual runtime client должен жить внутри `src/shared/api/kubb/runtime/**`; `hooks/request-client.ts` может переиспользовать его или реэкспортировать, но не должен быть единственным неявным source-of-truth.
- `pluginClient` должен использовать официальный `importPath`, а не генерацию с последующей Vite alias-подменой package import.
- Если generated client import path нужно изменить, сначала правится `kubb.config.ts`/`scripts/kubb/**`, затем запускается `pnpm run kubb:generate`; массовая ручная правка `src/shared/api/kubb/client/**` не считается корректным source-of-truth.
- `kubb-plugin-client-fetch.d.ts` сохраняется только если после удаления workaround остается реальный неразрешенный typing gap; в противном случае файл удаляется.
- В `package.json` должны быть явно объявлены все пакеты, импортируемые из `kubb.config.ts`: `@kubb/core`, `@kubb/plugin-client`, `@kubb/plugin-oas`, `@kubb/plugin-ts`.
- Любые изменения вне Kubb/tooling/shared-api scope считаются out of scope, кроме минимального fallout в тестах и build-конфигах.

Категории задач для `docs/tasks/tasks.json`:
- `TASK-237`: `infrastructure`, priority `critical`.
- `TASK-238`: `integration`, priority `critical`.
- `TASK-239`: `infrastructure`, priority `critical`.
- `TASK-240`: `infrastructure`, priority `critical`.

Разбиение задач Wave I в `docs/tasks/tasks.json`:
- `TASK-237` — Kubb toolchain baseline: добавить missing `@kubb/*` dependencies в `package.json`/lockfile и закрепить root `kubb.config.ts` как воспроизводимый generator entrypoint.
- `TASK-238` — runtime source migration: перенести custom fetch client внутрь `src/shared/api/kubb/runtime/**`, переключить `kubb.config.ts` на `pluginClient({ importPath })` и удалить root shim `kubb-plugin-client-fetch.ts`.
- `TASK-239` — alias/declaration cleanup: убрать alias `@kubb/plugin-client/clients/fetch` из `vite.config.ts`, удалить workaround declaration `kubb-plugin-client-fetch.d.ts` если он больше не нужен, переделать manual/generated импорты и связанные тесты.
- `TASK-240` — финальный аудит Wave I: подтвердить, что `pnpm run kubb:generate` идемпотентен, Kubb client stack больше не зависит от alias/shim, и зафиксировать summary в `docs/progress.md`.

Шаблон acceptance criteria для `TASK-237..TASK-239`:
- Изменения ограничены Kubb/tooling/shared-api generation stack и не трогают бизнес-логику фич.
- Source-of-truth для Kubb runtime/client wiring расположен внутри `src/shared/api/kubb/**`, а не в root shim-файлах.
- После правок `pnpm run kubb:generate` и целевые regression tests проходят либо внешние падения явно зафиксированы как out-of-scope.

Acceptance criteria для `TASK-240`:
- В активном коде и конфигах больше нет зависимости на `kubb-plugin-client-fetch.ts`, `kubb-plugin-client-fetch.d.ts` и alias `@kubb/plugin-client/clients/fetch`.
- `kubb.config.ts` остается в корне, а `package.json` явно содержит нужные `@kubb/*` пакеты для генерации.
- `docs/progress.md` содержит итоговый summary Wave I с перечислением удаленных workaround-артефактов, новой canonical структуры файлов и результатов проверок.

Test steps для `TASK-240`:
- Шаг 1: Выполнить `pnpm run kubb:generate`, затем `git diff --exit-code -- src/shared/api/kubb scripts/kubb kubb.config.ts package.json pnpm-lock.yaml vite.config.ts tsconfig.json jest.config.cjs` и подтвердить отсутствие нового diff в чистом post-wave состоянии.
- Шаг 2: Выполнить аудит `rg -n "kubb-plugin-client-fetch|@kubb/plugin-client/clients/fetch" src tests scripts kubb.config.ts vite.config.ts tsconfig.json jest.config.cjs package.json` и подтвердить, что не осталось активных runtime/tooling ссылок на workaround.
- Шаг 3: Выполнить целевой регрессионный прогон Kubb/shared-api тестов, `pnpm exec tsc --noEmit` и `pnpm run build`; зафиксировать итог в `docs/progress.md`.

DoD Wave I:
- Root Kubb shim/alias workaround удален.
- `kubb.config.ts` остается в корне и использует воспроизводимый `pluginClient({ importPath })`.
- Manual runtime/support код Kubb живет в `src/shared/api/kubb/**`.
- `package.json` содержит явные `@kubb/*` зависимости, нужные для генерации.
- Финальный аудит подтверждает, что генерация и сборка больше не завязаны на временный alias-костыль.

## 9. История рефакторинга (A–H, архив)

- Wave A (features), Wave B (pages/app/shared), Wave C (component stacks), Wave D (финализация), Wave E (UI quality) — завершены, см. предыдущие версии RPD.
- Волны F–H закрыты и кратко зафиксированы в разделе 8.
- API migration gate `TASK-051..TASK-068` закрыт ранее.

## 10. Артефакты по фазам A/B/C

### Фаза A (диагностика)
- Top findings (по таксономии).
- Предложения A/B/C по ROI.
- Сценарии «до»: state map, transitions, GWT, контракты, риски, checklist.

### Фаза B (реализация)
- Патчи по выбранным предложениям.
- Минимальный дифф, без смешения типов изменений.
- Ручная проверка по сценариям.

### Фаза C (после изменений)
- Итоговые сценарии «после».
- Дельта: Unchanged / Modified / Removed / Added.
- Обновленная карта переходов и checklist с пометками NEW/CHANGED.

## 11. Текущий task board (актуализация)

- Закрыто: Wave F документирование — `TASK-DOC-001..TASK-DOC-006`.
- Закрыто: Wave G feature public API sync — `TASK-211..TASK-223`.
- Закрыто: Wave H residual UI/boundary closure — `TASK-224..TASK-236`.
- Активный backlog task board: Wave I Kubb cleanup — `TASK-237..TASK-240`.
- Архив: API migration (`TASK-051..TASK-068`), refactor Waves A–E (`TASK-069..TASK-201`) — все закрыты.

Итог:
- Документирование, public API sync и residual UI/boundary cleanup завершены.
- Следующий целевой backlog: убрать Kubb workaround-слой, перевести генерацию на официальный `importPath` и синхронизировать task board/automation под `TASK-237..TASK-240`.

---
