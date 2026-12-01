# 30 — refactor-final: подготовленный GET-only postdeploy runner

Дата: 2026-11-11. **PREPARED / NOT RELEASED / LIVE NOT RUN.** Координатор ещё не дал разрешение на postdeploy execution. Этот документ и static policy tests не являются приёмкой опубликованного приложения.

## Разрешённый writeset и фактическая подготовка

Созданы только:

- `test-results/refactor-final/postdeploy.mjs` — новый standalone runner;
- `test-results/refactor-final/policy.mjs` — замкнутая request policy и release gate;
- `test-results/refactor-final/policy.test.mjs` — чистые policy/static tests;
- `test-results/refactor-final/static-policy.log` и `prepared-manifest.json` — подготовительные receipts;
- этот `docs/completion-20261111/30-postdeploy-plan.md`.

Старый `test-results/product-experience-v2-20261111/live.mjs` прочитан как reference, не изменён и не импортируется: его широкий GET fence и разрешение первого login POST без отдельной401-arm заменены более узкими guards. Его косвенный импорт `public-product-live.mjs` также не выполняется. Существующие source/tests/CSS/evidence и retained browser не изменялись. Docker/deploy/build, Flownix/Git, HTTP к8081, любой запрос к8080, provider/paid и новые сканы **не выполнялись**. Profile/credential JSON при подготовке не читались.

## Точная команда для parent — ТОЛЬКО ПОСЛЕ отдельного release

Рабочая директория:
`/Users/vsevolod/Documents/oldstartup/diplom`

```sh
node test-results/refactor-final/postdeploy.mjs --release=refactor-final-20261111
```

Для terminal tool: `cd` указывать отдельным параметром, `timeout_ms: 250000`. Внутренний watchdog210s; browser, собственный non-forwarding deny-proxy и временная private-profile копия очищаются в `finally`.

**Сейчас эту команду не запускать.** Без единственного точного release-аргумента runner печатает `HOLD` и завершается exit2, не открывая profile/credentials/browser/server/HTTP. Дополнительные origin/options-аргументы не принимаются. Даже наличие аргумента не заменяет решение координатора; автоматического запуска/cron/attach нет.

## Пинованные границы

- Единственный target: `http://127.0.0.1:8081`.
- **8080 запрещён безусловно**, включая GET, localhost/IPv6/leading-zero варианты. Другие origins/ports, credentials-in-URL, WebSockets, downloads и неожиданные native dialogs запрещены.
- Единственный реальный отчёт: `305a55de-6d94-4af6-a653-2bd117e1ec85`; смены отчёта, аккаунта, поиска нового скана или подстановки демо нет.
- Два viewport journeys: **375×900 и1280×900**, reduced-motion, service workers blocked. Browser zoom/native phone keyboard/SR в этот postdeploy scope не добавлялись.
- Browser/readiness/факт deploy пока не проверены. Build/deployment receipt и сопоставление с rollout предоставляет parent отдельно; source freeze или наличие этого runner не доказывают совпадение опубликованных bytes.

## Retained own session и единственное исключение для POST

После release runner читает только retained own profile `test-results/native-h7v3-sol/browser` и делает рабочую копию **внутри нового namespace**. Оригинальный profile не запускается и не меняется. При наличии Singleton lock runner останавливается: он не удаляет locks, не убивает процесс и не присоединяется к чужому browser.

Копируются только `Local State` и `Default` без symlinks, startup sessions/preferences, extensions, service-worker/cache/sync деревьев. Рабочая копия находится в закрытой run-директории0700 и удаляется в `finally`. Исходная retained сессия не обновляется новым login cookie; logout POST отсутствует.

1. Сначала собственный pinned report и GET `/api/v1/auth/me`.
2. При200 retained identity привязывается к запуску; login POST запрещён.
3. **Только при подтверждённом initial401** разрешён переход через report gate «войдите», сохраняющий exact report `returnTo`.
4. Только внутри этой ветки, уже после release, читаются own credentials из существующего private JSON, указанного старым runner. Его содержимое не читалось при подготовке, не включается в evidence/argv/logs и не должно пересылаться агенту.
5. Единственный POST `/api/v1/auth/login` разрешается отдельным arm и синхронной одноразовой reservation. Payload обязан точно совпасть с прочитанными own email/password; дубликат/гонка/повтор запрещены.
6. После login200 повторный GET/me подтверждает тот же own email и фиксирует owner. Credentials очищаются из рабочих переменных. При403,5xx, неизвестном результате login, последующей401 или смене owner — остановка, **без повторного login**.

Не допускаются register/logout/password/reset/revoke, scan create/eligibility/cancel, LLM summary/chat/decision POST, платный consent activation или любые PUT/PATCH/DELETE/OPTIONS/HEAD. Runner никогда не активирует send/decision/scan controls; draft только локальный.

## Request fence

Allowlist GET:

- документы только `/account`, `/login` и exact pinned report;
- compiled same-origin `/assets/*` с закрытым набором расширений и favicon;
- `/api/v1/auth/me`;
- exact own report status и `results/sbom/vuln` с bounded query grammar, без duplicate/unknown query keys;
- exact own report `llm/context`, `summary`, `usage`, `readiness`, `chat/context`, `history`, `chat/usage` — только существующие read contracts, не generation/decision endpoints.

Нет list crawl, другого scan ID, internal JWT API, SSE/events, произвольного URL или dev-file/private-file GET. Бюджет512 requests на запуск. Любой неожиданный запрос блокируется, защёлкивает failure и прекращает дальнейшее forwarding.

**Единственная точка forwarding — `route.fetch(FETCH_OPTIONS)`**, с `maxRedirects:0`, `maxRetries:0`, timeout15s. Ответы3xx не передаются браузеру: redirect останавливает проверку. Нет `route.continue()` для live requests и нет обхода через `context.request`/отдельный fetch клиент.

Дополнительная защита startup/background egress: Chromium направлен через собственный ephemeral loopback **non-forwarding deny-proxy**, с отключённым loopback bypass. Proxy ничего не читает/не пересылает и закрывает соединения. Только уже проверенные page requests обслуживаются guarded Node-side `route.fetch`; service workers/extensions/sync/background networking выключены. Это подготовленный защитный дизайн; его совместимость с реальным retained Chromium ещё не проверена, так как browser не запускался. Не ослаблять fence при ошибке — зафиксировать blocker.

## Сохранённые сценарии — статически сверены, live ещё не исполнены

| Check ID                        | Предстоящий критерий при375 и1280                                                                                                                                                        |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `account-ready`                 | `.demo-auth__identity` видима после settlement, loader отсутствует, GET/me подтверждённый owner; email скрыт в PNG                                                                       |
| `history-five-before-open`      | launcher закрыт (`aria-expanded=false`), widget скрыт; panel `aria-busy=false`; **ровно5** `.cs-message--incoming` уже в DOM; новый успешный own history GET подтверждён **до открытия** |
| `cve-seven-page-one`            | верхняя numbered pagination отмечает страницу1, pager settled; **7** `.scan-vuln-row`, ready screenshot и page overflow≤1                                                                |
| `widget-keyboard-focus`         | явный focus seed на launcher, Enter открывает текущий widget; настоящий contenteditable editor получает фокус; viewport bounds                                                           |
| `composer-icon-no-refresh-stop` | ровно1 SVG в send button, target≥44×44 внутри `.scan-chat-compose-field`; normal refresh/stop/cancel-wait buttons отсутствуют, включая hidden DOM; send не активируется                  |
| `draft-modal-focus`             | synthetic draft не отправляется; «Данные и использование» открывается Enter; Tab/Shift+Tab остаются внутри; Escape возвращает trigger focus, widget/draft сохраняются                    |
| `draft-minimize-reopen-escape`  | minimize→launcher, reopen→editor; тот же draft; Escape из editor закрывает widget и возвращает launcher; новый reopen сохраняет текст                                                    |
| `source-disclosure`             | существующая первая source disclosure раскрывается; вложенный source открывается только при наличии; никакие source actions/URLs не активируются; draft очищается локально               |
| `cve-seven-page-two`            | Enter на «Страница2»; `aria-current=page`, pager settled, **7** cards, row fingerprints отличаются от страницы1; focus остаётся на page2 button; overflow≤1                              |
| `request-fence-clean`           | owner/session всё ещё подтверждены; неожиданных запросов/page errors нет; loginPosts≤1 на весь запуск                                                                                    |

Это десять check records на каждый из двух viewport journeys, **не20 независимых end-to-end потоков**. Если история уже не содержит5 replies, page2 больше недоступна или count изменился, runner честно падает; нельзя создавать/удалять ответы или новые сканы ради зелёного результата. Assert errors сохраняются только как закрытые codes, без private DOM/credential текста. Непройденные/не достигнутые пункты не считаются PASS.

## Evidence и приватность после release

Будущая отдельная директория:
`test-results/refactor-final/run-<UTC>/`

- `result.json`: check records, geometry/counts, aggregate request kinds/statuses, loginPosts0/1, release runner/policy SHA, failure codes и cleanup status.
- PNG только после ready account/report/widget/modal states. Login screenshots отсутствуют; account email и email/password inputs маскируются.
- Нет trace/video/HAR, raw console, cookie/header/body/auth JSON, credential values, raw error message/stack или request query values. Debug env, способные печатать `fill()` arguments, отключаются перед dynamic Playwright import.
- Собственные report/chat PNG остаются **private ignored evidence**, не публичным артефактом. Working cookie profile удаляется; retained original не трогается.
- `result.passed` относится к DOM/keyboard/request assertions, не к качеству raster export. Screenshots не объявляют manual SR/native keyboard либо pixel parity. Автоматической PNG pixel-sanity проверки здесь нет: parent отдельно просматривает кадры и не присваивает visual PASS пустому/неверному PNG.

## Выполненная статическая валидация подготовки

**PASS:** `node --check` для трёх новых `.mjs`; Prettier только этих файлов; `node --test --test-concurrency=1 test-results/refactor-final/policy.test.mjs` — **10/10 PASS**, fail/skip/cancel0,60.93ms. Лог: `test-results/refactor-final/static-policy.log`.

Проверены release token/extra-arg rejection, pinned report/asset reads, полное запрещение8080 и альтернативных origins, mutation denial, initial401→arm→единственный own login, post-auth запрет login, query/budget bounds, maxRedirects0/maxRetries0, наличие всех check IDs и точных5/7 assertions, mask/error-output guards. Отдельный subprocess запущен **без release-аргумента**: exit2/HOLD, stderr пустой, namespace содержимое не изменилось. Это не browser launch и не HTTP smoke.

**Не выполнено:** released runner, чтение retained profile/credentials, HTTP к8081, браузер, postdeploy account/report/chat checks, build/deploy. Статические policy tests не подтверждают реальные cookies, backend responses, startup proxy/Chromium compatibility, published assets или фактическое число сохранённых replies. Следующий шаг — отдельное решение координатора, затем parent запускает точную gated команду выше.

---

## Финальный release HOLD — NOT RELEASED

**UNKNOWN / STOP_OPERATOR_REQUIRED. Runner/browser/live/login НЕ ЗАПУСКАТЬ.** Эта запись supersedes условный следующий шаг выше: release отсутствует, а наличие подготовленной gated команды не является разрешением на её выполнение.

### Parent-reported факты — независимо этой lane не проверялись

- Deployment `af1327` для app web/API завершился неудачей на worker readiness.
- Одна guarded forward-попытка также завершилась неудачей; по сообщению parent API/web остались на прежнем состоянии (`same before`). Успешный rollout или восстановление этим не подтверждены.
- Финальный read-only classifier parent: **`UNKNOWN / STOP_OPERATOR_REQUIRED`**; stand **`ready=false`**, **`locked=true`**.
- Последние UI/refactor changes **не развёрнуты**. Parent сообщил full-root **2088 PASS**, typecheck и build PASS; это source/build evidence, **не postdeploy acceptance**, не подтверждение readiness и не доказательство доставки текущих bytes на стенд.

Эта lane не выполняла deploy/status/HTTP-проверку этих утверждений и не объявляет причиной отказа что-либо сверх parent-reported worker readiness failure. Не предполагаются rollback success, снятие lock или готовность оператора продолжать.

### Итог и сохранность evidence

- Новый live/postflight **не выполнялся**: runner, browser, own login и запросы к8081/8080 не запускались. **Live postflight PASS отсутствует**; исторические isolated/source/browser и подготовительные static результаты не переназначаются этому неудавшемуся rollout.
- На этом шаге изменён только этот документ, append-only. Тесты и команды валидации не запускались.
- Prepared runner/policy/tests, `static-policy.log` и `prepared-manifest.json` оставлены без изменений. Сохранены ранее зафиксированные byte hashes:
  - `postdeploy.mjs`: `0aa3c31cf1175ac2c953d3a6dabc24382719e83d1b801c8497a662c95cf375c4`;
  - `policy.mjs`: `5de64ef748474a8101ed4e0b14b05a0255c525e38b604925d685b03cad71b3d5`.
- Исторический `prepared-manifest.json` не переписывается ради нового hash этого дополненного плана: его hash документа относится к моменту подготовки, а runner hashes остаются прежними. Новая проверка hashes на этом шаге не выполнялась; сохранность обеспечена отсутствием writes в runner namespace.

**Дальше — только оператор/координатор.** До отдельного явного снятия HOLD и нового release не предпринимать retry/forward/deploy/unlock/login/browser/postflight. Этот документ не даёт такого разрешения.

---

## Новый user GO test+deploy — подготовка actual questionLink, runner всё ещё NOT RELEASED

**STATIC_READY_NOT_RELEASED.** По новому сообщению parent пользователь разрешил test+deploy, но stand по-прежнему **ready=false / locked=true**, parent занимается diagnosis. Это parent-reported состояние, не результат проверки этой lane. Новый user GO не является отдельным release для `refactor-final`; предыдущий HOLD остаётся активным. Recovery, unlock, новый deploy или соответствие опубликованных bytes не подтверждены. Runner/browser/live/login и обращения к8081/8080 не выполнялись.

### Найденный пробел и единственное изменение runner

Статически прочитаны текущие `ScanDetailPage.tsx` и `ScanChatWidget.tsx`:

- Реальный report `questionLink` — ссылка **«Задать вопрос»** с `href="#scan-report-chat"`.
- Её обработчик вызывает `preventDefault()` и только при `sourceNavigationCurrent()` — `chatWidget.current?.open()`. Guard проверяет live scope, owner/generation, retainable non-stale snapshot, успешный и idle текущий status query.
- Widget control `open()` меняет локальную видимость; это не отправка question/generation/decision и не новый scan.
- Прежняя подготовка открывала чат только отдельным floating launcher, поэтому actual report link не была покрыта. Простое наличие `href` не проверило бы её новую imperative-open связь.

В рамках явно разрешённого minimal-assert исключения изменён **только owned `postdeploy.mjs`**, внутри уже существующего `widget-keyboard-focus` check. Теперь он использует реальную ссылку, проверяет её видимость/href/focus, Enter→widget visible/launcher hidden, неизменный exact report URL без hash-навигации и focus настоящего contenteditable editor. Проверка floating launcher не удалена: он по-прежнему участвует в последующих minimize/reopen/Escape шагах. Новых check IDs/числа journeys, request permissions, retries, source/CSS или данных аккаунта не добавлено.

Это не live-доказательство: если опубликован старый hash-only link или guard не разрешает открытие, будущий postflight должен упасть, **не** обходя дефект fallback-click по launcher.

### Текущие hashes и сохранённые исходные bytes

На момент static-readiness receipt **2026-11-11T06:23:52.505Z**:

| Артефакт | SHA256 / состояние |
| --- | --- |
| Текущий `postdeploy.mjs` с actual questionLink assert | `f361019c290af5049e75521839dfb66b85c57aecd02b743d3e823882bd909ee7` |
| Копия прежнего runner `postdeploy.pre-question-link.mjs` | `0aa3c31cf1175ac2c953d3a6dabc24382719e83d1b801c8497a662c95cf375c4`, совпадает с прежним prepared manifest; архив, не команда запуска |
| `policy.mjs` | `5de64ef748474a8101ed4e0b14b05a0255c525e38b604925d685b03cad71b3d5`, **без изменений** |
| `policy.test.mjs`, прежний `static-policy.log`, `prepared-manifest.json` | Старые bytes сохранены; tests/log hashes проверены против исторического manifest, сам manifest не перезаписывался |

Новый receipt: `test-results/refactor-final/readiness-question-link.json`; новый отдельный лог: `static-policy-question-link.tap`. В receipt также сохранены hashes двух прочитанных source-файлов, **не deployed/build identity**. Прежние записи подготовки и release HOLD выше остаются историческими, а новый runner hash не переписывает их задним числом.

**Фактически выполнено только статически:** Prettier owned runner, `node --check` runner/policy, повтор тех же **10/10 pure policy/static tests PASS**, fail/skip/cancel0,138.53ms, и source-presence audit нового questionLink блока. Это не20 новых tests и не browser acceptance. Negative-gate subprocess снова запускался только **без release-аргумента** и вернул exit2/HOLD; browser, profile и credentials не открывались. Allowlist,403/5xx/no-relogin правила,8080 denial, maxRedirects0/maxRetries0 и единственный armed initial401 own login остаются прежними.

### Как проверять actual questionLink после recovery и отдельного parent release

1. Parent/operator отдельно подтверждает recovery/готовность нужного rollout и **явно выпускает этот runner**. Пока diagnosis/ready=false/locked=true — команду не выполнять. Готовый static receipt не снимает HOLD.
2. На **own saved account/report `305a55de-6d94-4af6-a653-2bd117e1ec85`** при375 и1280 сначала подтвердить identity и ready UI, **history5 до открытия**, CVE7 на странице1. Только существующие read endpoints; единственное auth POST-исключение остаётся прежним initial401 fallback.
3. Найти `getByRole('link', { name: 'Задать вопрос', exact: true })`, проверить `href="#scan-report-chat"` и закрытый widget. Дать явный focus seed ссылке и нажать Enter — **не submit/send**.
4. Требовать открытый widget, скрытый launcher, неизменный report URL без fragment-перехода, editable editor и focus editor, допустимые viewport bounds и чистый request fence. Сам hash-переход к hidden portal не считается успехом.
5. Сохранить прежние проверки draft/modal Tab/Escape/focus, minimize/reopen через launcher, icon-send и отсутствия normal refresh-stop. По текущему widget contract закрытие возвращает focus floating launcher; **возврат фокуса к questionLink не заявляется**. Draft остаётся локальным; Send/generation/decision не активируются.
6. Перейти numbered pagination на страницу2 и снова подтвердить CVE7/другие rows/focus; history или результаты не создавать, не исправлять и не удалять ради PASS. Credential values и raw private errors никогда не выводить.

Команда parent после отдельного release **не изменилась** и указана в начале плана. На этом шаге её released-ветка не выполнялась; live postflight PASS, successful deploy и восстановление stand не заявлены. Вне owned runner namespace дописан только этот план; production/CSS/старые tests не менялись.
