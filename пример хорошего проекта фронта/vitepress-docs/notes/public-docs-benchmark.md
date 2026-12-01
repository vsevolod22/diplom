# Public docs benchmark — input for `TASK-VPD-040`

Этот benchmark нужен не как ещё одна public-handbook страница, а как внутренний вход для следующей задачи по переписыванию IA. Поэтому заметка лежит вне `vitepress-docs/docs/**` и не возвращает в public navigation meta-контент, который уже был вычищен в `TASK-VPD-037` и `TASK-VPD-038`.

## Что сравниваем

- Текущий handbook проекта после pruning: `vitepress-docs/docs/.vitepress/config.mts`, `vitepress-docs/docs/index.md`, `vitepress-docs/docs/guide/*.md`, `vitepress-docs/docs/reference/*.md`.
- Обязательный внешний референс: `reactuse.org`.

Здесь intentionally нет page-by-page или pixel-by-pixel разбора чужого сайта. Для этой волны важен не визуальный аудит ради аудита, а список решений по public surface: что нам полезно перенять, что нужно адаптировать, а что нельзя копировать в handbook, который описывает кодовую базу, а не публичную hook library.

## Текущая база handbook

Сейчас публичный маршрут handbook уже сильно чище, чем в ранних волнах:

- top nav ограничен шестью entrypoints: `Главная`, `Гайд`, `Архитектура`, `Фичи`, `Рецепты`, `Справочник`;
- из public navigation уже убраны internal-only страницы и whole `roadmap` section;
- слабый entrypoint `features/dashboard-shell.md` уже слит в `architecture/routing-and-layout.md`;
- handbook всё ещё держит несколько meta/reference страниц, которые полезны не всем читателям как first-click surface: `guide/documentation-principles.md`, `guide/structure.md`, `reference/ci-and-release-pipeline.md`, `reference/glossary.md`.

Из этого следует важная рамка для benchmark: следующая задача не должна снова «наращивать docs вокруг docs». Её цель — упростить first-click route для нового разработчика и оставить только те public entrypoints, которые реально помогают читать код и находить change path.

## Pattern matrix: adopt / adapt / reject

| Измерение | Решение | Почему | Что это значит для handbook |
| --- | --- | --- | --- |
| Minimal public surface | **Adopt** | Сильный public docs-сайт не заставляет читателя сначала разбираться в process/meta-разделах. | В `TASK-VPD-040` нельзя возвращать в public IA roadmap/process-like страницы и новые meta-entrypoints. Public surface должен оставаться коротким и объяснять продуктовый handbook, а не процесс сопровождения handbook. |
| Landing как быстрый вход | **Adopt** | Public landing должна отвечать на два вопроса за первые секунды: «что это за docs» и «куда нажать первым». | `vitepress-docs/docs/index.md` стоит держать максимально короткой: value proposition, 2–3 сильных CTA и без длинного обзора всех разделов. Основные кандидаты на first-click actions уже видны в текущем IA: `/guide/getting-started`, `/architecture/overview`, `/reference/folder-map`. |
| Shallow IA и ясные top-level категории | **Adopt** | Хорошая public IA сначала показывает несколько стабильных разделов, а не полный список внутренних тем. | Текущие top-level категории (`guide`, `architecture`, `features`, `cookbook`, `reference`) — уже подходящая рамка. В `TASK-VPD-040` лучше упрощать содержимое внутри них, а не создавать новые top-level buckets. |
| Discoverability через маршрут чтения, а не через dump ссылок | **Adapt** | Для library docs discoverability часто строится вокруг быстрого поиска известного API. Для codebase handbook важнее маршрут чтения сверху вниз. | Home, `guide/getting-started` и `guide/how-to-read-the-project` должны ещё жёстче направлять пользователя по пути `main -> app -> pages -> features -> shared`, а не конкурировать десятком равнозначных ссылок. |
| Плотность страницы | **Adopt** | Сильная docs-страница быстро показывает структуру, а не скрывает полезный маршрут за длинным прологом. | В public entrypoints нужно оставлять короткий контекст, явные секции и список конкретных переходов. Если страница в первую очередь рассказывает о самом handbook, а не о системе проекта, её нужно понизить в иерархии или слить с более полезной страницей. |
| Sidebar как инструмент first-click, а не архив всего полезного | **Adapt** | В public docs sidebar должен помогать выбрать следующий осмысленный шаг, а не обещать одинаковую ценность всем страницам. | Для следующей волны полезно переоценить вес `guide/documentation-principles.md`, `guide/structure.md`, `reference/ci-and-release-pipeline.md` и `reference/glossary.md`: это не кандидаты на удаление по умолчанию, но и не сильнейшие public entrypoints. |
| Item-per-page taxonomy | **Reject** | Паттерн library docs с каталогом маленьких сущностей не переносится напрямую на handbook по кодовой базе. | Нельзя превращать handbook в «по странице на папку» или в список route-level заметок без архитектурного сюжета. Сильнее работают страницы уровня `architecture/*`, `features/*` и `cookbook/*`, где одна тема раскрыта сверху вниз. |
| Example-first surface | **Adapt** | Для public library docs examples часто являются основным продуктом. Для этого проекта примеры важны, но только как подтверждённые recipes внутри change flow. | Примеры и how-to нужно оставлять в `cookbook`, а не переносить на home или в верхний уровень nav как отдельный каталог примеров. |
| Library-first naming | **Reject** | Library docs часто оптимизированы под читателя, который уже знает названия API. Новый разработчик кодовой базы думает задачами и доменами. | Public IA нужно выстраивать по сценариям чтения и зонам ответственности: onboarding, architecture, feature map, recipes, reference. Нельзя копировать библиотечную таксономию в handbook только потому, что она хорошо работает для `reactuse.org`. |

## Что именно не нужно копировать из library-docs модели

Даже если внешний public reference выглядит сильным, для этого проекта нельзя механически переносить такие решения:

- навигацию, заточенную под lookup уже известного hook/API name;
- дробление handbook на большое количество мелких страниц без сильной owner-topic страницы;
- home как каталог всех возможностей вместо короткого entrypoint в чтение кода;
- приоритет snippet browsing над объяснением границ, data flow и change path.

Иначе handbook перестанет быть картой кодовой базы и превратится в формально аккуратный, но слабый каталог заметок.

## Что стоит взять в `TASK-VPD-040`

Ниже — не сами правки, а shortlist решений, которые логично проверить в следующей задаче:

1. **Оставить публичный верхний уровень коротким.** Не добавлять новых top-level разделов и не возвращать meta/process surface в navigation.
2. **Сделать home ещё короче.** Оставить только позиционирование handbook и 2–3 strongest first-click actions.
3. **Усилить first-session route.** Внутри `guide` приоритет должен быть у `getting-started`, `first-hour`, `how-to-read-the-project`, `where-to-start-a-change`.
4. **Понизить вес docs-about-docs страниц.** `documentation-principles` и `structure` полезны как supporting material, но не обязаны быть заметными public entrypoints наравне с onboarding и architecture.
5. **Оставить feature map компактной.** В public surface сильнее выглядят страницы по большим продуктовым зонам (`meetings`, `projects`, `company`) и компактная curated page по secondary domains, чем набор тонких страниц на каждую подсистему.
6. **Держать recipes и reference как support layers.** `cookbook` и `reference` нужны, но не должны перетягивать на себя роль primary landing surface.

## Итог benchmark

Главный вывод из внешнего benchmark для этого handbook простой: полезно перенимать **компактность public surface, ясный first-click route, плотные entrypoint pages и строгую дисциплину навигации**, но нельзя переносить **library-first taxonomy** и lookup-модель чтения.

Это и есть рабочий input для `TASK-VPD-040`: не «сделать как `reactuse.org`», а сделать handbook настолько же быстрым для первого клика, оставаясь при этом картой реальной кодовой базы.
