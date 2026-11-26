# OCI / VISION — product experience v2

## 1. Решение и границы
Это новый композиционный проход, не ещё одна редактура текста: единый рабочий каркас → выбор образа → читаемый отчёт → просторный messenger. Существующая тёмная acid/lilac-палитра и характер A1 остаются.
Пользователь уже одобряет стиль. Не заменять его светлой SaaS-темой, новыми шрифтами, радугой статусов, одинаковыми плитками KPI или декоративной боковой панелью.
Только frontend presentation; не менять backend, API-контракты, данные, деньги, auth/session guards, cursor/identity guards, разрешения, idempotency/recovery, порядок отправки. Не трогать существующие чужие изменения.

## 2. Что действительно видно в исходных скриншотах
База: `test-results/product-ux-pass-20261110/`; просмотрены `live-list-{375,1280}`, `live-create-{375,1280}`, `live-report-{375,1280}`, `live-chat-{375,1280}`, `live-home-{375,1280}`, `live-login-{375,1280}` (все `.png`).
`live-list-375`: шапка занимает 148px, светлая демо-плашка ещё 108px; первая запись начинается только около y=541. Слишком много повторов, слишком мало истории в первом экране.
`live-create-1280`: поле поиска начинается около y=752; на mobile около y=835. До полезного действия стоят повторный chapter, заголовки и несколько объяснений.
`live-report-375`: вложенные рамки summary/метрик и длинные оговорки; важное различие «1 находка» / «не проверено» теряется среди равновесных блоков.
`live-chat-375`: редактор вместе с toolbar около 126px, а disclosure/actions забирают почти весь нижний экран; на desktop окно всего 460px шириной. Вопрос писать тесно.
`live-home-*` и `live-login-*` показывают loader, не готовую страницу: это НЕ доказательство вида готовых экранов или установленного бага. Для композиции дополнительно просмотрены готовые `home-1280.png`, `login-1280.png` и текущие TSX/CSS.
Применены текущие Anthropic frontend-design принципы: предметная композиция, осмысленная типографика, один выразительный акцент, раскрытие деталей по действию; предпочтение пользователя по палитре важнее отказа от «типичного acid».

## 3. Общая геометрия и visual contract
Цвета сохранять по существующим областям: app canvas `#141324`, surface `#211f34`, raised `#29263c`, text `#faf8ff`, muted `#c2bfd1`, accent `#d1ff5e`; landing сохраняет `#0b0c11`, `#d5fb57`, `#a58aff`.
Рамки: обычная `#414054`, активная/контролы `#625e74`; lilac — вторичный контекст, acid — primary action/выбор/focus, amber — реальные ограничения. Не делать все ссылки acid-жирными.
Шрифт: существующий Inter для приложения; существующий display-face только на landing. Monospace только адрес, digest, версии, код. Не добавлять загрузку шрифтов/зависимости.
Scale desktop/mobile: page title 36/28px, line-height 1.15, weight 750–800; section 22/20px; body 16px/1.55; metadata 13px/1.45; labels 14px/600. Длинный текст ≤72ch.
Spacing: 4/8/12/16/24/32/48px. App max-width 1200px; ≥1024px gutters 32px, 640–1023px 24px, <640px 16px. При 1280px content x=40..1240; при 375px x=16..359.
Panels radius 16px; form controls 10px; badges pill; list rows 12px. Border 1px, без glow/shadow на каждом panel. Рабочие поверхности без наклона и фоновых орбит.
Любая интерактивная цель ≥44×44px; input/select 48px, primary 48px. Focus 2px acid + offset 3px; hover меняет surface/border, не двигает layout. Disabled читаемый, причина рядом, не только tooltip.
На mobile сетки складываются без горизонтального page-scroll; `min-width:0`, длинные reference/ID `overflow-wrap:anywhere`. Таблица скроллится внутри именованной области, не всей страницы.
Motion: только открытие/выбор 120–180ms; никакого stagger на каждой записи/находке, бесконечного ticker в workbench, навигации через hover. Reduced-motion без transform/animation.

## 4. Общий shell — только parent/integrator
Parent единолично редактирует `src/features/scans/ScanShell.tsx` и `src/features/scans/scan-a1.css`; авторы четырёх lane НЕ редактируют их, shared primitives, app router или shared API.
Desktop: один header 72px: `[brand] [Мои проверки | Новая проверка] ........ [Демо] [Аккаунт] [Выйти]`. Активный раздел — surface + acid underline 2px; report сохраняет контекст «Мои проверки».
Mobile: brand/account верхняя строка 60px, nav нижняя 44px; logout остаётся доступен с 44px target, при нехватке места переносится в дополнительную строку, не исчезает. Убрать дублирующую «На главную»: brand уже ссылка домой.
Не рендерить hero/eyebrow/nav-cards в рабочем shell. `compact` продолжает поддерживаться, но оба режима получают один каркас. Не менять реализацию logout и очистки query/session.
Демо-note внутри content сразу после header: тёмная tinted поверхность, amber-иконка/тонкая полоса, padding 10px 12px, text 13px: «Демо: вымышленные данные, не результат проверки вашего образа». Без бело-жёлтого billboard; текст не скрывать.
После note gap 24px desktop/20px mobile до page heading. Удалить shell hidden h1, страницы владеют одним h1; сохранить section `aria-labelledby` и существующие anchors. Page title/description не дублировать chapter-надписью.
Shared CSS отвечает только за shell/tokens/common existing primitives; page composition в lane CSS. Не добавлять глобальные `section`, `button`, `details` selectors и broad `!important` overrides.
Контракт классов lane: `.workbench-v2` (list/create), `.report-v2` (report), существующие `.home`/`.demo-auth`, `.scan-chat-widget`; parent не переопределяет их внутреннюю геометрию.

## 5. Четыре независимых handoff / точные scopes
Все пути ниже относительно проекта; проверка точечного scope, без полного suite, Docker, live/paid запросов, Git-операций и новых tracker/spec/status записей.
| Автор | Разрешённые файлы | Не пересекать |
|---|---|---|
| landingauth | `src/pages/home/HomePage.tsx`, `HomePage.css`; `src/pages/auth/DemoAuthPage.tsx`, `demo-auth.css` | shell, scans, chat, auth API/session hooks |
| workbench | `src/pages/scans/ScanListPage.tsx`, `ScanCreatePage.tsx`, `scan-create-selection.css`; новый `scan-workbench-v2.css`, импорт только в list/create | `scan-detail-a1.css` (его уже импортирует list, но владелец report); `useScanListPages.ts`, `imageSelection.ts` и shared guards |
| report | `src/pages/scans/ScanDetailPage.tsx`, `ScanReportOverview.tsx`, `ScanReportSections.tsx`, `VulnAdvisoryCard.tsx`, `ReportViewControls.tsx`, `scan-detail-a1.css` | shell, list/create, chat, `CursorReportPager.tsx`/fingerprints/API; CSS report-only под `.report-v2` |
| chat | `src/features/scans/ScanChatWidget.tsx`, `ScanChatPanel.tsx`, `ChatMarkdownComposer.tsx`, `ChatConversation.tsx`, `scan-chat-widget.css`, `chat-markdown-composer.css`, `chat-conversation.css` | summary/translation/shared disclosure/API, report/sidebar layout |
Реорганизация разрешена в presentation JSX/CSS; не переписывать state machines ради удобной вёрстки. Если scope не хватает, передать parent точное изменение, не редактировать чужой файл.

## 6. Landingauth: выразительная витрина, короткий путь в продукт
Landing desktop wireframe: `72 header / 2-column hero (copy 7fr | образ→слои→находки 5fr) / full-width product workflow / capabilities / final CTA + footer`.
Сохранить фирменный poster headline, но ограничить desktop hero ~620px после header; lead ≤54ch, actions на одном baseline. Убрать повторные декоративные eyebrow/звёздочки вокруг каждого заголовка, оставить один характерный visual.
Правая hero-иллюстрация: выровненный product specimen вместо сильно наклонённого «окна»: reference → четыре строки категорий → видимое «Иллюстрация, не результат проверки». Без выдуманных score/статистики или псевдоинтерактивных строк.
Следующая секция не ещё четыре одинаковые карточки: слева короткий путь «Выбрать образ → Проверить → Разобрать находки», справа один пример структуры отчёта/существующие tabs; номера только у настоящей последовательности.
Mobile: title 48–56px с ручными переносами без обрезания, intro/actions раньше иллюстрации; primary full-width 48px, secondary 44px; specimen ниже, без орбит шире viewport. Hero не фиксировать на 100vh.
Login/register desktop: max-width 1040px, intro 1fr / form 440px, top-aligned с gap 64px; одна форма с title, не два почти одинаковых «Вход/Войти в аккаунт». Карточка padding 32px, fields gap 20px.
Mobile auth: header 64px, один h1 + короткая причина входа, form padding 20px; поля и CTA в первом 900px viewport. «Забыли пароль?» и смена режима отдельными 44px targets; demo-link ниже формы, не конкурирует с submit.
Account: заголовок + identity/access status компактной строкой; ниже «Безопасность» / «Настройки» самостоятельными секциями. Деструктивные session actions secondary, последствия видимы рядом. Pending/ошибка проверки скрывают identity как сейчас; не показывать stale email.
Сохранить returnTo/authState/autocomplete/password limits, подтверждение владельца и focus recovery. Создание аккаунта не обещает разрешение запускать сканы; не добавлять неработающие reset/social-login controls.

## 7. Workbench: история как рабочая поверхность, создание как форма
List desktop: `[h1 + subtitle] .... [Новая проверка]`, gap 24px, затем одна поверхность истории с колонками «Образ / Состояние / Отчёт». Заголовок колонок один раз; rows 104–120px, padding 20px, divider, не огромные отдельные panels.
В row: reference 18px/700; ниже ID/digest 13px; состояние справа badge; короткая строка о partial/активном процессе только по факту. Стрелка открытия 44px, вся строка остаётся единственной ссылкой (без вложенной кнопки).
Mobile row padding 16px: reference → status → metadata; 12px gap между независимыми rows, ~156–180px высота для обычного reference. Убрать повторы «Подробности в отчёте» и демо-текст из каждой записи: global note уже виден, demo-сущности не выдавать за реальные.
После heading допустима одна тонкая строка «Загружено N проверок» из snapshot; НЕТ total/risk/trend KPI, процентов и «активно N», если нет глобального подтверждённого источника. Пагинация остаётся «Показать ещё» с cursor, не номера страниц.
Loading: 3 статичные row skeleton с `aria-busy`; empty только после подтверждённого пустого snapshot. Error/401/403/identity-mismatch сохраняют разные сообщения/действия; сохранённые данные маркировать как последние, не текущие.
Create desktop wireframe: `title + scope / [form minmax(0,1fr), gap24, summary 320px]`; form три секции с dividers: «Образ», «Проверки», «Подтверждение». Нумерация оправдана порядком, но не дублировать title отдельным chapter.
В первом card padding24; сразу label + search 48px, одна helper-строка. При 1280×900 поле видно до y≈360; mobile до y≈410, не после длинного intro. Демо disabled search получает короткую причину и доступный путь к существующим примерам/ручному адресу.
Repository/tag picker: full-width selection rows 56px, две строки; выбранное состояние border acid + check/icon + `aria-pressed`, не только цвет. Сохранить возврат к repository, cursor load-more, ручной retry и управление focus.
Проверки: четыре checkbox-строки минимум64px (название 15px/600, пояснение13px); desktop 2×2, mobile column. Сохранять доступные наборы и radio local-profile. Изменение цели/набора сбрасывает confirmation как сейчас.
Правая summary — не рекламный «Что получите»: выбранный reference, выбранные checks, eligibility status, scope «Публичный Docker Hub, Linux amd64», ссылка ограничений. Только отражение существующего state, не дублирующий submit/новая eligibility-проверка.
Confirmation + единственная primary «Запустить проверку» остаются внутри form после checks; видимый disabled reason/неподтверждённый прошлый запуск рядом. Summary static mobile после checks, до confirmation; не sticky footer поверх полей/клавиатуры.
Оговорки «образ, не работающий контейнер», «пусто не значит безопасно» — кратко рядом со scope/result expectations; технические лимиты в существующем dialog; runtime остаётся отдельным disclosure внизу, не основной CTA.

## 8. Report: находка — объект, покрытие — граница вывода
Wireframe desktop: `breadcrumb / reference + state / outcome + four category cells / section links / [findings 1fr | coverage 280px] / technical details + optional AI`.
Один page h1 «Отчёт по образу», reference 20px/mono ниже; убрать chapter «ОТЧЁТ» и повторный длинный title. Breadcrumb «Мои проверки / Отчёт» 44px target; «Новая проверка» secondary справа, не ещё один acid primary.
Overview — одна surface padding24/16; outcome title 24/22px, одна inline coverage caution, 4 cells на desktop, 2×2 mobile, без ещё четырёх тяжёлых framed panels. Значение 28px только для подтверждённого count, текст unknown 14px без большого «0»/зелёной галки.
Категории всегда подписаны: уязвимости, возможные секреты, настройки, состав. SBOM count — пакеты, не уязвимости. «Не запрашивалось», failed, unsupported, pending и неизвестно различимы текстом; сохранить `scanCheckSnapshot` и все count predicates.
Список «Что требует внимания» превратить в компактные action rows внутри overview, не ещё grid карточек. Отображать только подтверждённые ветки; не придумывать severity totals и общий security score.
Ниже overview gap24; section links 44px, только существующие доступные разделы. Findings главная широкая колонка; coverage справа с открываемыми причинами. Mobile порядок: overview → links → краткая coverage caution/link → findings → coverage details; anchors/auto-open остаются рабочими.
Finding card anatomy: `[severity text badge] package / identifier`, затем `Установлено → Исправление по источнику`, затем «Следующий шаг», затем раскрытие «Описание и источники». Padding20/16, gap12, один divider; не укладывать всё в одинаковый paragraph.
Для secret: тип совпадения, redacted location, подтверждение/отзыв ключа; никогда не раскрывать исходный секрет ради красивого code block. Для config сохранить границу image-user vs runtime privileges.
Конфликт/неполнота источников рядом с fix/severity остаются inline; «не указано» не заменять «исправления нет». Debian TEMP/DLA не переименовывать в CVE; CVSS/source/version provenance — в раскрытии, перевод только по существующему consent.
Filter controls выровнять label/select/count в один toolbar desktop, column mobile; не вводить новую клиентскую сортировку полного отчёта по загруженной странице. Cursor/page identity/ownership и source-navigation guards неизменны.

## 9. Chat: отдельный messenger, а не маленькая форма с инструкцией
Desktop ≥900px: окно шириной `min(600px, calc(100vw - 48px))`, высотой `min(820px, calc(100dvh - 48px))`, отступ24px. Mobile: inset8px + safe-area, ширина viewport−16px, высота доступного `dvh`; header64px.
Вертикальный layout: `header / transcript flex:1 min-height:0 / composer / compact policy / utilities`. На 375×900 transcript целится ≥40% высоты окна, editable writing area min120px + toolbar40px; desktop editable min144px, max240px. При низком viewport разрешить scroll нижней области, не обнулить transcript/скрыть send.
Composer background raised, padding12px; 16px text, toolbar единая строка/доступное переполнение, send44px в отдельном нижнем action-row либо с зарезервированным местом, НЕ поверх набранных строк. Сохранять BlockNote, Markdown safety и UTF-8 limit.
Снизу видимы: «Не вводите секреты», byte feedback по прежнему порогу, provider/paid state, бюджет или uncapped warning, «оценка не счёт», передача вопроса/истории/контекста, retention uncertainty. Переформатировать в короткие смысловые строки, не прятать существенные условия за dialog.
Paid action получает видимый текст «Отправить · платно» (44px, acid), отдельное нажатие остаётся consent; бесплатный профиль явно называется бесплатным без paid fallback. Неизвестный/заблокированный профиль не получает активную отправку. Никаких автоотправок suggestions/retry.
«Данные и использование» и «Решения (N)» разместить в компактном utility row, targets44px, не две full-width синие кнопки. Полная политика/учёт — существующий dialog, без копирования всех технических параграфов в основной composer.
Transcript: user bubble справа ≤88%, assistant слева на ширину области с line-height1.6; метка статуса/ошибки рядом с сообщением. Ошибка «Ответ не подтверждён; расход мог быть учтён» видима; «Подготовить повтор» только заполняет draft, повтор платно лишь отдельной отправкой.
Не прокручивать к последнему сообщению после ручного чтения выше; сохранить followLatest, close→trigger focus, source→report focus, Escape/editor-menu precedence, nonmodal dialog semantics. Не менять scope/context fence/history ownership и generation readiness.

## 10. Приёмка parent/reviewer
Проверить готовые home/login/account/list/create/report и chat в 375×900 и 1280×900 на существующих безопасных fixtures; loader не считать итоговым скриншотом. Снять также длинный reference, partial/unknown, ошибка чата, раскрытые источники и диалог ограничений.
Сравнение обязано показать другую композицию: меньше chrome/banner, раньше поиск/история, широкая findings-колонка, заметно больше площади письма. Если изменились только copy, radius и gap — проход не принят.
Проверить keyboard/focus/Escape, 44px targets, 200% zoom и отсутствие page overflow; реальная клавиатура mobile требует отдельной проверки. Не заявлять её или browser acceptance выполненными по одному CSS.
Дизайн-документ не утверждает готовую реализацию, тесты, deploy или live-проверку. Реализаторы сообщают точные файлы, точечные проверки и ограничения; интеграция общих файлов и визуальная приёмка остаются у parent.

## 11. Фактический итог интеграции
- DIP-HRNS-3 v4, run `fb4e41d6-e41a-41a4-93fc-dd306c89c6a7`, завершён: designer → четыре независимых implementation lane → reviewer, 6 участников Sol6.1. Независимый source review — approved with evidence limits, не эстетическая приёмка пользователя и не закрытие DIP-TASK-22.
- Реализованы новые композиции landing/auth/account, history worktable/mobile cards, ранний поиск с summary выбранной цели, report findings/coverage, широкий messenger. Parent объединил shell: desktop 72px, mobile две строки, без hero/nav-cards/дублирующего h1, с тёмной краткой demo-note. API/backend/session/cursor/consent-контракты не менялись этим проходом.
- Прямое пожелание пользователя имеет приоритет над §9.90: маленькая icon-send 44px внутри поля, платный/бесплатный режим подписан рядом; большой CTA не добавлен. Обычные ручные refresh/stop-кнопки удалены. Начальная история загружается заранее; при ошибке начального чтения остаётся «Повторить загрузку».
- Production build/typecheck и scoped ESLint изменённых TSX прошли. Vite сохранил предупреждение о крупных lazy/editor/language chunks; bundle-оптимизация этим проходом не заявляется. Scoped diff whitespace check прошёл.
- Independent reviewer: 21/21 focused report/source/CVE tests PASS. Final parent: `chatPreload` + `chatFailureHistoryRecovery` 16/16 PASS; failure suite теперь ждёт `aria-busy=false` и проверяет повторное открытие отчёта вместо удалённой кнопки, не ослабляя GET-only recovery/contradiction/one-POST assertions. Первое выполнение этих двух suites дало 14 failures из-за старого button-based helper; исправление тестов и повторный PASS зафиксированы, не скрыты.
- Report lane отдельно сообщила 90/100 focused PASS; 10 failures относятся к прежним expectations списка лимитов без 7 и 25-row fixtures при действующем контракте CVE7. Общий suite не объявлен зелёным. Первоначальные chat-lane 47 PASS относятся к её промежуточной версии с refresh-кнопкой, не заявляются финальной проверкой удалённых контролов.
- Найден и исправлен реальный post-deploy дефект длинной истории: flex auto-basis занимал почти весь transcript и сжимал form до 64px при дочернем editor 219px, перекрывая utilities. Root fix: transcript `flex:1 1 0`, composer `flex:0 0 auto`. Отдельный source review подтвердил изменение; CSS-injected probe не подменяет последующую проверку опубликованной версии.
- Новый isolated Chromium regression использует длинный synthetic transcript, production wrapper classes и настоящий BlockNote: 375/1280 × 900/600, containment/hit-testing/send/utilities, доступность policy через scroll на низком экране, negative control со старыми flex-правилами. Final 38/38 PASS. Это synthetic panel hierarchy, не полноценная production data machine.
- Production-build browser: 12 route-width checks (home/list/create/report/account/login ×375/1280), overflow0/errors0/blocked0, modal bounds/Escape/focus PASS. Обнаруженный reviewer loader-only account capture переснят с ожиданием `.demo-auth--account` и завершения session-check. Heading measurements перенесены до modal focus-return: list first row y≈419 mobile/y≈339 desktop; create search на готовом кадре y≈408/370 вместо прежних ≈835/752.
- Опубликован только `web`, без миграций/API rollout. Потребовались три web rollout: исходная композиция, исправление обнаруженного overlap, удаление ошибочно возвращённых normal refresh/stop controls. Final receipt `completedAt=2026-11-10T21:49:13.291Z`, `new-healthy`, `lock=released`, `migration=false`, `historyMigration=none`; subsequent status `ready=true`, `locked=false`. Гарантия единственного rollout из плана не выполнена: дополнительные выкладки понадобились для реально найденных дефектов.
- Final deployed GET-only browser: 10 public route-width checks и own retained authenticated account/report/chat на375/1280 PASS. Подтверждены ready account, 5 saved replies preloaded до открытия, editable draft и его сохранение через modal/Escape/focus, icon-send внутри поля, отсутствие normal refresh/cancel/stop, раскрытие сохранённых источников, 7 `.scan-vuln-row` на странице1 и2/numbered page2, overflow0/pageErrors0/unexpected requests0. Новые сканы/генерация/решения/платные POST не выполнялись. Секреты не выводились; собственная существующая тестовая сессия использована только для чтения.
- Private/ignored evidence: `test-results/product-experience-v2-20261111/` (имя каталога по дате editor context; timestamp deployment выше — фактический server receipt). Готовые screenshots просмотрены parent; tests/visual/live runners и JSON хранят точные границы.
- Не подтверждены: полный suite, 200% реальный browser zoom, screen reader, реальная экранная клавиатура телефона, все возможные состояния продукта, эстетическая приёмка владельца. Нет push/новой ветки; чужие dirty backend/shared API/tests не изменены и не включены в этот UX результат. DIP-TASK-22 не закрывается и родители не каскадируются.
