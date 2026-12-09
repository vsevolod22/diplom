# Обычное развёртывание

Команды выполняются из корня `diplom` с установленными зависимостями.
Это интерфейс нового `scripts/deploy.mjs`, не обёртка старого lifecycle launcher.

## Текущая готовность — 09.11.2026

- **ModuleAPI v7 активен**, модель `gpt-5.4-mini`, lifetime budget $5/account с сохранёнными UNKNOWN liabilities. Нижележащие записи08.11 «на стенде НЕ включён» — исторический snapshot, не текущее состояние. Secret установлен ранее API-only серверным способом, значение здесь не приводится. Native summary уже имел отдельную успешную приёмку; она не повторялась в этой выкладке.
- Удаление старых image obligations выполнено по явному согласию владельца:96oldimages+121projectcache records, безforce/volumes/containers/8080; immutable historical receipts сохранены, exact waiver отдельно. Docker.raw31→28GiB. См. [cleanup evidence](docker-cleanup-20261109.md).
- Исправлен host-remount blocker только для completed historical identities: текущая FS+inode/uid/mode/hash строгие, active locks/recovery остаются exact.20new/relatedtests+4scopedactivefenceregressionsPASS, четыре Sol review/test lanes иfinal review SOURCE GO в H6run `a7dd9b92-d253-4c78-bd1f-45728922416d`. Отдельный поздний broader deployment-tooling test command упёрся в120s timeout и НЕ считается PASS; не блокировал уже квалифицированный narrow release, причины unrelated test timeout не установлены.
- **Выложен новый чат37b120f** normal `node scripts/deploy.mjs app --services web,api --apply`: nonce `dcaa44be097ac42e33e568a7e7c86c6c`, new-healthy/lockreleased, completedAt2026-11-09T11:15:03.773Z. Migrationfalse/historyMigrationnone/operationspublic-images-v2; gateways не выбраны для обновления, worker возобновлён механизмом. Штатные store-preservation guards пройдены; postflightready/unlocked/root200/anonymousauth401.
- Реальный authenticated браузер своего retained тестового аккаунта, один явно разрешённый paid chat UI POST: **HTTP200 NDJSON**,6frames/3sources; анимация ожидания, ответ безreload, сохранностьпослеreload,375px nooverflow,0pageErrors,POST1/denied0. Private evidence `test-results/chat-ui-acceptance-20261109/result.json`; это не mock и не пользовательский аккаунт. Показатель51688ms включает сценарийreload и не объявляется latency модели. Native token stream и upgrade модели не реализованы. Details: [chat delivery](chat-delivery-20261109.md).

## Историческая готовность — 08.11.2026

### ModuleAPI v7 — код и offline-переход готовы, на стенде НЕ включён

- DIP-HRNS-6 v12 continuation `c339774a-c09a-4bf1-b286-bb65e11ce506` завершён: отдельные core/accounting/backend/UI/infra ветки ModuleAPI, независимое source review DIP-ARTF-647. Новые strict DTO, свежий ModuleAPI consent, русский ответ и общий $5 lifetime с историческими UNKNOWN; OpenAI/free grants не переносятся, no-training/verified tariff не обещаются.
- DIP-HRNS-6 v13 run `855618df-5907-4d3c-891f-b0a9f743aa3a`: реализован более короткий явный v6→v7 переход через замену существующего API-only gateway slot `openai-egress` и внутренний alias `moduleapi-egress`. Сохраняются8services/8networks, текущая image custody, четыре stores/JWT, old OpenAI external secret volume и OpenRouter; новые роли/сети и пересоздание БД не нужны. Изменение provider не маскируется именем инфраструктурного slot.
- Реальный preserving adapter с fake-engine прошёл first/repeat v7 и selected failures; финально29/29 (DIP-ARTF-654). Independent review нашло P2 protected operations reconciliation и postpublication old-local-tag custody; оба исправлены и закрыты DIP-ARTF-655,22 selected checks. Реальная offline source qualification: typescript/bundle/moduleapi=true, docker=false. Это не Linux/image qualification и не live generation.
- Parent исправил только positive fixtures в `openAiBrowser.test.tsx`: fits теперь explicit, неизвестный admission отдельно проверяет0POST. Selected OpenAI/ModuleAPI UI+contract116/116 PASS, root/API typechecks и frontend build PASS (existing large-chunk warning); не полный suite.
- Последний actual `node scripts/deploy.mjs status`: ready=true/locked=false. Ни apply, ни secret transfer, ни платных ModuleAPI calls не выполнялось. Metadata-only локальный preflight: `~/.diplom-moduleapi/server.env` отсутствует; значение из чата не копировалось в инструменты/логи. Для реальной приёмки нужны hidden local input, immutable Linux initializer/bootstrap qualification, reviewed effective-tariff/estimate settings, protected v7 descriptor и одна preserving выкладка. Рабочий отчёт/чат ModuleAPI пока НЕ подтверждён.
- Точный актуальный operator runbook и границы: [`server/deploy/moduleapi-deployment.md`](../server/deploy/moduleapi-deployment.md). Ранние source-only/new-gateway оценки ниже/в истории superseded v7 slot transition; historical `MODULEAPI_DEPLOYMENT` не выбирать как v7 authority. Задачи не закрыты,8080/CVE refresh/данные не менялись.

### Web-only поставка и ограниченная очистка — 08.11, завершено

- Flownix восстановлен. Existing DIP-HRNS-7v3 run `0455dc64-4d0a-493f-ae5d-52dafcc05da3` completed: шесть независимых Sol6.1 lanes (targeted tests, compatibility, LLM source, account/cache preservation, native-readonly review, security). Scoped web/API compatibility GO; upstream429 остаётся внешним blocker, новых provider calls нет. Задачи не закрывались.
- Старый DISK_HEADROOM superseded: перед текущей очисткой уже было около16GiB available (это не результат этой операции). Fresh web plan PASS, затем ONE `node scripts/deploy.mjs web --apply`: new-healthy/lockreleased, completedAt `2026-11-08T07:23:58.517Z`. Обновлён только web, API/worker/gateways/БД не пересоздавались, migration=false/historyMigration=none/operations public-images-v2. Доставлены540a31b/755aba9, включая guard неизвестного summary admission и различение app502/upstream429/localbudget. Root200/auth401/statusready-unlocked.
- Cache-only cleanup: свежие точные install-operation roots с namespace `diplom`/`@diplom/scan-api` и двумя непосредственными COPY-input звеньями соответствующих Dockerfiles, только forward descendants. Отбор пересечён с regular/reclaimable/immutable/unshared; current source seals, вся root→selected ancestry и context UNIX endpoint/daemon/worker identity перепроверены. Installed `du` доказал conjunction anchored-full-ID regex+type (negative source.local пуст). Один exact-ID/type cache-only prune, без `--all`: из88selected удалено15, Docker reported **1.686GB**. Никаких unselected cache removals, image/container/volume/network deletion; own8peer IDs/images/epochs, все project image refs и4650localstate metadata entries неизменны. Private receipts/script: `test-results/cleanup-20261108/`. Shared cache, базы/сессии/отчёты/квоты/UNKNOWN/snapshots/evidence/retainedrefs/protectedCVE tar/8080 не трогались. Последующий df около18GiB available, cache10.55GB (private5.961/shared4.588); Docker logical reclaim не равен точному host sparse-file reclaim.
- Current-source test reconciliation только в `llmSummaryPage.test.tsx`/`llmLifetimeBudgetUi.test.tsx`: устаревшая one-button assertion теперь проверяет оба legitimate controls, known exhausted/fault fixtures имеют exact admission, unknown не выдается за exhausted. Final targeted **293/293 PASS**, root typecheck/scoped lint PASS; no fullsuite. Эти test-only правки не требуют ещё одной выкладки.
- Реальный postdeploy own authenticated GET-only browser: `READONLY_READY_MISSING`,144requests/0POST/0denied/0pageerrors, report440vuln+1config, session/history unchanged, automationOFF/original persisted, reload0POST, usage/UNKNOWN unchanged. Evidence `test-results/summary-current-native/3ddcb5169cb9bffb0db77e336f168ce88e39c8673dac3d7c1adcdce3b385bc14.json`.
- Отдельный **synthetic transport replay against shipped UI**, не provider recovery: наблюдавшийся app502/upstream429 fulfilled только в браузере,1intercepted browserPOST/**0serverPOST**; current disclosure/normalCTA, alert и technical details показывают разные статусы/неизвестную точную причину, scanner report видим.375/1280 nooverflow/pageerrors, focus/online/reload без дополнительных POST; automationOFF restored. Первый operator replay runner завершился отменой in-flightGET при teardown; исправлена только ignored harness cleanup, затем replay PASS, не product/provider fix. Evidence `test-results/cleanup-20261108/shipped-ui-replay.json`.
- Генерация summary всё ещё не получила новый успешный результат: последний настоящий providerPOST остаётся429. Никаких повторных платных запросов/сброса spent markers/рефандов/смены модели или провайдера в этом продолжении. Runtime metadata доступа200 не доказывает billing/TPM/RPM. Последующий текст истории ниже — evidence предыдущих этапов, не утверждение текущего DISK_HEADROOM или недоступности MCP.

### Реальная browser-приёмка summary — 07.11, 23:11 UTC: upstream429, генерация не работает

- По свежему явному запросу пользователя выполнен **один** новый платный summary intent через штатный UI собственного retained тестового аккаунта и его completed Node scan `305a55de-6d94-4af6-a653-2bd117e1ec85` (440 vuln+1 config, secret0). Это не пользовательский scan `0d7242d7-7c81-4937-a516-ae908bc6e40c`, не auth bypass и не сброс прежних spent markers. Новый runner `tests-e2e/summary-current-native.mjs` сначала проверил реальные GET/DOM/current lifetime disclosure, отключил автоматизацию через account UI, затем отдельным свежим consent-click разрешил ровно один exact-bound summaryPOST. Остальные mutations, chat, translation, relaunch запрещены; durable authorization/dispatch markers сохранены до отправки.
- **Факт воспроизведения:** normal browser POST действительно отправлен (1/1), local admission=`fits`, остаток test account4930307 micros. Ответ приложения502/`LLM_PROVIDER_UNAVAILABLE`; безопасные headers: `X-LLM-Failure-Phase=headers`, `X-LLM-Failure-Reason=http_error`, **`X-LLM-Provider-Status=429`**. Finite provider error code/param отсутствуют. Ноль page errors/denied requests. Это реальный upstream HTTP-отказ, не ошибка локального бюджета или вывод из summaryGET404. Billing-vs-RPM/TPM причина **не установлена**.
- Отдельный **негенерирующий** GET метаданных pinned модели, тем же защищённым credential и через тот же verified TLS CONNECT path, вернул200/modelMatches. Ключ не передавался в argv/логи/frontend/артефакты; secret-source использован только внутри серверного процесса. Это подтверждает metadata access, **не billing/TPM/RPM entitlement генерации**. Production transport ограничения не менялись, direct fallback не вводился.
- После отказа отдельный authenticated GET-only browser pass подтвердил: summary по-прежнему missing, reload без POST, history/session неизменны, automation OFF/original сохранены через UI. Test-account lifetime settled69693 unchanged, held55960, remaining4874347. Hold — не подтверждённый расход; неопределённость сохранена, ничего не refunded/reset. У пользовательского аккаунта настройки/история/резервы не менялись. Успешного текста/durable summary эта приёмка **не получила**.
- Evidence private/git-ignored: `test-results/summary-current-native/c9ca804b0eacb94399cc7f519a51637a29b0caec50ba58c12f320c308461c55b.json` (failed POST finite headers), `91ba07e1f3eef43bc5d9920f2b98e0a7a80f410acd0953c6543ec435ef235379.json` (последующий GET-only). Повторять generate-one или сбрасывать markers нельзя; новый paid запрос требует отдельного обоснованного intent.
- Локальный UI теперь отличает provider429 от локального quota exhaustion, показывает finite upstream детали и предупреждает, что ручной retry может отправить ещё один оплачиваемый запрос. Нет автоматического повтора. Targeted component/client/deadline251 PASS; runner17 PASS; typecheck/scoped lint/diff-check PASS, независимое review блокеров не нашло. Это честная обработка отказа, **не исправление внешнего provider limit**.
- Web-only **read-only plan**, без apply, отказал `DISK_HEADROOM`: доступно примерно2.06GiB против обязательных4GiB. На стенде ничего не менялось, lock не acquired; status ready/unlocked. Установленные безопасные host caches дают лишь14.82MiB, поэтому бессмысленная очистка не проводилась. Базы/снапшоты/evidence/retainedrefs/protected CVE download/Docker assets не удалялись. Локальные UI-правки ещё не выложены. Для runtime-успеха требуется выяснить/снять ограничение OpenAI API в проекте установленного ключа; для rollout — освободить минимум примерно2GiB до сохранённого disk-headroom guard. Flownix MCP по-прежнему `server shut down`, harness/закрытие задач не заявлены.

### Summary: пассивная диагностика и локальные UI-правки — ещё не выложены

- Точная production-проекция scan `0d7242d7-7c81-4937-a516-ae908bc6e40c` прочитана отдельными readonly SQLite handles, без запуска writable-конструкторов ScanLedger/QuotaLedger, auth-подмены для генерации или provider calls. ReportVersion совпал с `f753d4fcaf6c300d00c160d7cb70564b2dc4a1562889f1e9af2119935654a0be`:441 находка; выбрано25. Production preparation проходит, reserve45873 input/4096 output/52837 microUSD; exact snapshot admission=`fits`. Lifetime limit5000000/settled19287/held436054/remaining4544659. Это operator-only проверка подготовки/учёта, **не authenticated browser acceptance и не успешная генерация**.
- Присланный usage JSON без `integrationEnabled`/`quotaEnabled` соответствует контракту `/llm/chat/usage`: там GET намеренно не рассчитывает exact admission без вопроса и возвращает `unavailable`. Это не доказательство ошибки подготовки summary. Исторический endpoint без исходного Network URL не установлен. `GET summary404/LLM_SUMMARY_MISSING` по-прежнему означает отсутствие подходящего сохранённого результата, а не причину upstream-отказа.
- Локально summary больше не отправляет POST при неизвестном **summary** admission; chat contract не изменён. Frontend сохраняет и показывает уже выдаваемые backend конечные upstream HTTP/code/param только для failed summary POST с `headers/http_error`. Неизвестные значения/сырой текст не выводятся; повторов/освобождения UNKNOWN не добавлено.
- Coordinator targeted component/client/deadline tests242 PASS; typecheck/scoped lint/diff-check PASS. Независимое ревью блокеров не нашло; дополнительная выборка291 PASS/1 FAIL: старый page test ожидает одну кнопку вместо двух, тот же отказ воспроизведён на HEAD через in-memory overlay. Не исправлялся как несвязанный.
- Старые доступные nonsecret receipts не установили upstream HTTP/code/param пользовательского сбоя. Новых платных запросов и диагностической выкладки не было; реальное исправление генерации **не заявляется**. MCP повторно отвечает `server shut down` даже после сообщения пользователя о восстановлении: harness/записи задач пока недоступны, задачи не закрыты. Для атрибуции нужен существующий failed POST response с безопасными `X-LLM-Provider-*` headers; повторно нажимать генерацию только ради диагностики не следует.

### Lifetime budget $5/account — опубликован 19:59 UTC

- По явному решению пользователя вместо дальнейшего расширения токеновых квот включён `LLM_QUOTA_LIFETIME_USER_COST_MICROS=5000000`: оценочный бюджет аккаунта за всё время. Учитываются все сохранённые settled и reserved/dispatched/fault расходы владельца по любым датам/сканам/политикам. Неизвестные обязательства не обнулены; суточные token caps больше не являются admission gate в этом режиме, request token/byte/time/concurrency bounds сохранены.
- `2f6a34a` добавляет backend atomic lifetime admission, запрет удаления settled rows даже при выключенном lifetime, совместимый optional usage/disclosure контракт и UI, exact consent-vs-usage lifetime matching. Перезапуск/смена суток/параллельные запросы/смена режима/граница $5 проверены целевыми тестами. Положительные расходы текущей БД сверены с26 сохранёнными quota snapshots: missing0/settled disagreements0. Самая ранняя paid запись Nov1; к Nov7 прежняя strict8day cleanup ещё не могла её удалить. Это проверка истории оценок, не сверка invoice OpenAI.
- Descriptor updater с общим operation lock и Python directory flock добавляет только согласованный lifetime field, сохраняет исходник и старые токеновые значения. Targeted descriptor/updater77 PASS, frontend212 coordinator PASS (затем strict binding follow-up231 PASS lane), backend целевые suites/typecheck PASS, root typecheck/scoped lint/build/diff-check PASS. Ни новых provider calls, ни автоматических платных retries.
- Штатный all-six app apply завершился `2026-11-07T19:59:16.099Z`, new-healthy, lock released, без migrations/operations upgrade; four-store preservation passed. Postflight ready/unlocked, root200/auth401, опубликован label lifetime в `ScanDetailPage-CW2BzSQ8.js`.
- Проверка реального runtime snapshot для проблемного scan: limit5000000, settled19287, held383217, remaining4597496 micros; reason ready, user/scan exhausted=false. Passive snapshot не изменил quota_attempt rows. Это подтверждение бюджета, **не успешности генерации**: предыдущее headers/http_error upstream ещё не атрибутировано точному статусу/коду; не называть LLM исправленным по изменению бюджета. Новая policy требует свежего согласия в UI. Flownix MCP `server shut down`, задачи не закрывались.

### Квота увеличена и опубликована — 19:14 UTC

- Фактический API environment после успешного all-six app rollout: `LLM_QUOTA_USER_OUTPUT=131072`, `LLM_QUOTA_SCAN_OUTPUT=16384`, monetary mode `uncapped`. Менялся только согласованный user-output лимит; оригинальный nonsecret descriptor сохранён рядом с настройками. Provider generation не запускалась; новая версия политики может потребовать нового согласия в UI.
- Rollout completion `2026-11-07T19:14:37.032Z`: new-healthy, lock released, no migrations/operations upgrade; штатная four-store preservation пройдена. Postflight ready/unlocked, root200, anonymous auth401.
- Предыдущий attempt `b97d0c7d07f30071df7b2c7dbf425f51` был прерван terminal timeout600s после чистой остановки old writers. Точные old IDs восстановлены без DB rollback; затем отдельный terminalizer выпустил совместимый old-restored completion и архивировал locks, не подделывая последнюю незавершённую readonly запись engine journal. Recovery tools/tests находятся в scripts/deploy-exact-*b97d0c7*. Следующий rollout запускался с timeout2400000ms и завершился.
- Bounded reference capacity256 (untagged16, исходные evidence/record/deadline/history guards сохранены): targeted custody79 и adapter/history67 PASS. Protected references не удалялись. Config updater использует общий operation lock и Python directory flock;13 isolated tests PASS. Recovery52, terminalization22 targeted tests PASS. Это не полный suite и не native paid acceptance.

### Backend repair выложен — 07.11, 16:04 UTC

- По запросу пользователя `429f9a9` выложен штатным `node scripts/deploy.mjs app --services api --apply`: `new-healthy`, lock released, completion `2026-11-07T16:04:30.181Z`. Обновлён только API; web и worker временно прерывались. Миграций и upgrade operations не было; штатная проверка сохранности stores прошла. После выкладки ready/unlocked, root200, anonymous auth401. Новых paid/provider вызовов не было; реальная генерация не проверена.
- Исправлены доказанные offline пути утечки: storage/quota cleanup handles захватываются внутри allocating callbacks до unwind enclosing guards; отказ синхронной последней проверки до входа в send компенсирует только свежий exact-bound dispatch без receipt. После входа в send любые ошибки сохраняют UNKNOWN; произвольного release исторических dispatched нет. Schema/caps/старые rows не менялись.
- OpenAI принимает отсутствующий/null/default service_tier при прежнем exact model; остальные tiers и неподтверждённые usage по-прежнему отвергаются. Это исправление совместимости, а не доказательство причины старого live сбоя.
- Исполнены 82 целевых provider/runtime/accounting/service регрессии: PASS; server typecheck, scoped lint и diff-check PASS. Отдельный openai-runtime-admission.test.ts падает при немедленном same-scan повторе после post-send abort: retained storage hold даёт409 LLM_HISTORY_CONFLICT. Независимый disposable baseline на предыдущем commit воспроизводит тот же отказ; несвязанный fixture не менялся.
- Текущий пользователь остаётся заблокирован старым UNKNOWN output32768: без подтверждённой сверки или согласованного изменения лимита новую генерацию не обещать. Дефекты воспроизведены offline, атрибуция старых UNKNOWN не установлена. Flownix ранее был недоступен, задачи/харнесс не закрыты.

### Summary retry blocker — 07.11, 15:14 UTC

- После уточнения пользователя «после нажатия повторить разбор» повторная read-only SQL диагностика установила текущую блокировку **до нового POST**: user output limit32768, used0, held+carried32768, remaining0;11 dispatched UNKNOWN attempts владельца. На самом scan по-прежнему одна старая dispatched-попытка. Денежный режим `uncapped` активен, но не отменяет технический output cap. Это объясняет текущий отказ повтора, **не восстанавливает причину первоначальной ошибки провайдера**. Holds/quotas/liabilities не сбрасывались и не повышались.
- `7bec50f`: summary показывает проверенный quota snapshot и отличает недоступный учёт от исчерпанной квоты. Кнопка «Проверить квоту и сохранённый разбор» делает только GET даже после восстановления допуска; генерация — отдельной явной кнопкой с действующим согласием. Final context fence перед счётчиками/Create, session/owner/policy drift скрывает снимок. Спекулятивные cache/preference изменения не включены.
- RED регрессии blocked→GET-only retry, blocked→fits→отдельный Create и policy drift исправлены; summary/client/OpenAI browser scope **199/199 PASS**, typecheck/scoped lint/diff-check/build PASS. Native paid acceptance не запускалась.
- Web-only apply: `new-healthy`, lock released, completion `2026-11-07T15:14:18.351Z`. После поставки ready/unlocked, root200/auth401, live report chunk `ScanDetailPage-sufWFz5-.js` содержит новое объяснение/кнопку. API/worker/gateways/stores не обновлялись. Flownix `server shut down`, harness/закрытие задач не заявлены.
- Для новой генерации требуется сверка UNKNOWN-учёта или отдельно согласованное повышение технической квоты с сохранением обязательств. Само исправление UI этот допуск не создаёт.

### Summary incident — 07.11, 14:43 UTC

- Для scan `0d7242d7-7c81-4937-a516-ae908bc6e40c` read-only operator SQL подтвердил `completed`, history schema5, одну quota-попытку `dispatched` без наблюдённого usage и reservation без готового/предыдущего summary. Резерв токенов не является фактическим расходом. `LLM_SUMMARY_MISSING` GET не устанавливает причину исходного POST; она не восстановлена из текущих метаданных. Данные/holds/liabilities не изменялись, provider-вызовов не было. Retained test session — другой owner, её HTTP404 не принят за воспроизведение пользовательской ошибки.
- `de480cd` исправляет потерю диагностики в frontend, **не доказывает исправление генерации**: конечные HTTP/phase/reason исходного failed POST сохраняются в памяти и показываются отдельно; открытие сведений не делает запросов. Неизвестные headers/body не выводятся, GET missing не становится POST-диагностикой; смена scope/session очищает сведения.
- Новые UI-regressions воспроизведены RED, после правки summary/client **160/160 PASS**, typecheck, scoped lint, diff-check и build PASS. Полные suites не запускались.
- Web-only apply завершился `new-healthy`, lock released, `2026-11-07T14:42:58.627Z`; API/worker/gateways/stores не обновлялись. После выкладки `ready:true`, `locked:false`, root200, anonymous auth401. Опубликованный report chunk `ScanDetailPage-0csJxJPJ.js`, достижимый из live entry, содержит новый UI. Локальный `dist` не использован как доказательство совпадения всех Docker assets.
- Точный исходный POST response/diagnostic для этого сбоя ещё нужен. Не запускать новый платный запрос только ради реконструкции старой ошибки. Flownix по-прежнему `server shut down`; записи/закрытия в tracker не заявлены.

### Предыдущая выкладка

- Web `769d0de68b245b7c3a81af5a5cdfa0b6` опубликован штатным `web --apply`: `new-healthy`, lock released, без миграций. От первого journal до completion — **89,9 с**, не обещание мгновенных будущих выкладок.
- Доставлены frontend-коммиты `5e60471` и `de1d10e`: безопасный возврат из восстановления пароля, восстановление сохранённого чата при readiness-timeout, сохранение проверенных источников черновика, видимый применённый фильтр и исправления навигации. API/worker/gateways не обновлялись; прежний API-only `fd4122b0af8bbb2f526930b64cfebcfb`/schema5 не мигрировал в этом запуске.
- Capacity fix `1df2930`: исторический каталог сохраняет active32/archive16/total48, adapter — отдельные 48 слотов с резервированием до мутации. Полная проверка истории/custody/evidence/ref128 сохраняется; конечная ёмкость не означает бесконечное хранение. Синхронное чтение evidence проверяет прежний operation/lease deadline.
- Целевые проверки: новые history12/12, смежные custody/actual-adapter/recovery53/53, выбранные web-deploy4/4, syntax/scoped lint/diff-check PASS. Это не полный test suite.
- На опубликованном 8081 выполнен authenticated GET-only report → saved summary (4 русских абзаца) → chat (3 источника) → reload на375/1280:198 GET,0 POST,0 denied/pageErrors, DTO стабильны, overflow нет, browser закрыт, session file unchanged. Новая генерация, семантическая точность и исправление исторического chat HTTP502 этим не подтверждены.
- Перед правкой очищены только воспроизводимые host caches (76 705 792 allocated bytes) и4 неиспользуемых/необязательных `:local` aliases;123 retained refs и8 public peer IDs/images/epochs сохранены. Image bytes не удалялись; неоднозначно атрибутированный BuildKit cache оставлен. Базы/snapshots/unknown liabilities/CVE/baselines/evidence не удалялись. Локальные receipts: `test-results/cleanup-20261106-host.json`, `test-results/cleanup-20261106-aliases.jsonl`.
- Финальные записи в Flownix на момент завершения не приняты: MCP ответил `server shut down`. Итог сохранён здесь; не считать harness полностью завершённым после прерывания source/test lanes квотой агентов. Push и закрытие задач не выполнялись. Loopback8081 по-прежнему не публичный production.

### Исторический snapshot подготовки batch27 — 03.11.2026

Следующие статусы относятся к моменту подготовки и superseded текущей записью выше.

**Новый batch27 не развёрнут и native acceptance не получена.** Последний live baseline
по handoff координатора: API-only deployment `e412479434bb16f97b1d7e4043214eb2`,
history schema **4**, four-store preservation. Это атрибуция, не повторная live-проверка
документной lane. Наличие schema5-кода, offline PASS и завершённого harness work не меняет
версию live authority и не даёт release GO. Public production readiness не заявляется.

В source подготовлены полный citation contract 7650 bytes/source и 65536 aggregate,
held summary slot 69632 bytes/schema5, postcommit deadline guard и уточнённый chat UX.
Они требуют одной согласованной поставки, final frozen-source review, проверки migration/
recovery и отдельной bounded native acceptance. Текущий статус и короткий checklist —
[batch27 final spec handoff](batch27-final-spec-handoff.md); ранний
[batch27 acceptance и release checklist](batch27-acceptance-release.md) сохранён как
snapshot предыдущего run, его mapping blocker и CVE-null ограничение superseded ниже.

Ниже сохранён исторический app rollout TASK32. Его READY относится только к той попытке,
не к batch27, текущему history schema5 или универсальному восстановлению.

### Исторический TASK32 app rollout

По actual evidence sole a7 в TASK32 app rollout **READY**:
`e8746d1a298cd49ebe42f3d729c167c5`, 505.5s, `new-healthy`, lock released,
HTTP8081 root200/anonymous auth-me401; опубликован `public-images-v2`.
Auth A2→A3: две квалификации constructor на копии, actual after-API fingerprint
совпал с expected; четыре stores сохранены с разрешённым additive auth изменением,
ledger/history/quota, включая liabilities, неизменны. Web открыт после preservation receipt.
Это первая успешная actual app-квалификация, не универсальная recovery/web-only/native
приёмка, не проверка нового AI token или paid AI. GET-only smoke учитывается отдельно.
Mandatory build/guards/health пройдены; optional --verify/fullsuite не запускались.
Исторический offline PASS 15/15 за 21.05s не предотвратил последующие actual отказы:
STOP_OUTPUT_INVALID, HELPER_CONTROL_CHANGED и HELPER_STOP_OUTPUT сохранены в TASK32.
Их OLD restore/reconciliation не означали новый rollout; неизвестный stop stdout не восстановлен.
Incident415 ранее архивирован в
`exact-recovery-compensations/restored-41522be2994d3a54fd5cd010ac26d3d4`
с incident и обоими locks. Прежние «OLD не обновлён» относятся к тем попыткам, не к текущему READY.
Docs lane runtime/git не проверяла. Public host/TLS/DR остаются отдельными gates;
каждый следующий rollout требует нового GO и свежих checks.

## План и статус

```sh
pnpm deploy:status
pnpm deploy:web
pnpm deploy:app --services web,api
```

Без `--apply` web/app выполняют read-only preflight и возвращают план:
это не сборка, резервирование или разрешение deploy. `--plan` и `--dry-run`
явно выбирают тот же режим; совмещать их с `--apply` нельзя.
`status` читает readiness/lock, не снимает HOLD. Ошибка чтения — не READY.
Даже успешный план не гарантирует, что состояние останется прежним до apply.

`app --plan` проверяет готовность текущего worker,
даже если `worker` не входит в `--services`. `app --apply` проверяет её заново
до захвата lock. Если готовность не подтверждена, CLI отказывает с кодом
`DEPLOY_WORKER_NOT_READY`. Если экземпляр worker или его конфигурация изменились
между успешной проверкой и preflight под блокировкой, сборка не начнётся.

## Web отдельно

Из корня репозитория `pnpm deploy:web:checked` без флагов читает `status`, требует `ready=true` и `locked=false`, затем получает свежий `web --plan`. Команда не собирает и не публикует образ. Допустим только `web` как единственный обновляемый и временно прерываемый сервис, без миграций и смены operations, с `rollbackSafe=true`.

После проверки изменений, локальных тестов и согласования выкладки:

```sh
git rev-parse HEAD
pnpm deploy:web:checked --apply --expect-head <полный-ожидаемый-SHA>
```

Подставьте заранее проверенный полный SHA. CLI проверяет `HEAD` и чистоту checkout до preflight, перед единственным штатным `web --apply` и после него. Игнорируемые файлы в каталогах `src/` и `public/`, которые Dockerfile копирует целиком, тоже блокируют apply. Не меняйте checkout, настройки или Docker-контекст параллельно с выкладкой. `expectedHead` — проверка checkout в указанные моменты, а не криптографическое доказательство состава образа; собственные проверки источников и блокировки штатного адаптера сохраняются.

- **Exit `0`** — принят план или подтверждены `new-healthy`, `lock=released`, чистый checkout и свежий `ready/unlocked`.
- **Exit `1`/`2`** — отказ проверки или блокировка. Смотрите `phase` и `apply`; не снимайте lock вручную.
- **Exit `3`** — apply не завершился успешно или его результат не подтверждён. Это не доказательство отсутствия изменений.
- **Exit `4`** — apply завершился, но итоговый статус или checkout не прошли проверку. Сохраните receipt и разберите причину; команда не откатывает и не повторяет apply.

После выкладки отдельно проверьте фактически опубликованный UI: `/`, `/admin.html`, анонимный `/api/v1/auth/me` (`401`), нужные демомаршруты и функции в Playwright. `deploy:web:checked` не заменяет браузерную проверку и не запускает сканы или ИИ.

Базовый `pnpm deploy:web --apply` остаётся штатным операторским примитивом, но не способом обойти отказ checked-команды. API, worker, gateways и хранилища web-only не обновляет; несовместимый backend — отдельная согласованная поставка. Для переезда между машинами используйте [отдельный план](deployment/move-to-another-computer.md).

## App и явная миграция

`app` требует точный `--services`; adapter требует включить `api`.
Допустимы только `web`, `api`, `worker`, `egress`, `llm-egress`, `openai-egress`.
Добавлять worker/gateways нужно лишь если они входят в проверенный upgrade scope,
а не для каждого обновления UI. Другие сервисы CLI не подразумевает.
Различайте `services` (обновляемые images) и `interruptedServices`: app временно
останавливает также `web/api/worker`; невыбранные web/worker возобновляются с прежними
container IDs. Изменение runtime selection требует всех шести targets; topology
networks/volumes менять этим CLI нельзя.

`app --apply` выполняет ещё две проверки после сборки и успешного drain, но до
fencing и остановки сервисов:

- Для профиля с pinned CVE проверить подпись и срок пригодности именно того
  CVE-релиза, который закреплён в конфигурации. Оставшийся срок пригодности
  должен покрывать оставшееся время lease и быть не меньше 2 минут. Если
  проверка не пройдена — `DEPLOY_CVE_PREFLIGHT`. Изменение проверенной
  привязки релиза во время операции сохраняет HOLD до разбора.
- Повторно проверить свободное место на диске: не менее 4 GiB. Если этот
  запас не подтверждён — `DEPLOY_DISK_HEADROOM`.

При безопасном отказе до fencing OLD продолжает работать. Если lock уже
захвачен, его можно освободить штатно только при прохождении обычных проверок
pre-fence release. Новые проверки не устраняют существующий HOLD. При
неопределённом результате переключения или fencing сохраняется HOLD: не
снимайте lock и не перезапускайте сервисы вручную. Не обходите CVE-проверку.

Для первоначального согласованного upgrade **всех этих шести сервисов**, если
план требует миграции, после qualification/rollout GO и штатного разрешения HOLD:

```sh
pnpm deploy:app --services web,api,worker,egress,llm-egress,openai-egress --upgrade-operations --migrate
pnpm deploy:app --services web,api,worker,egress,llm-egress,openai-egress --upgrade-operations --migrate --apply
```

`--upgrade-operations` явно выбирает `public-images-v2` только для app со всеми шестью services.
Обычные последующие обновления сохраняют operations selection без этого флага;
он не разрешает неявную смену provider/config или fallback и не доказывает live rollout.
Первая команда — только план. `--migrate` — явное app-only согласие, не команда
самостоятельного запуска миграции и не разрешение reset/пересоздания БД.
При отсутствии требуемой миграции не добавляйте флаг механически.

Для настроек отчётов A3→A4 сначала проверьте план:
`pnpm deploy:app --services web,api --migrate --plan`. Допустим только план
`authMigration: auth-a3-to-a4` с history5 без миграции истории и без изменения
провайдера или operations. После проверки worker, ёмкости и отсутствия HOLD
запустите ту же команду с `--apply` вместо `--plan`. Штатная квалификация
на копиях допускает новую пустую таблицу настроек и её автоиндекс, но ни одного
изменения ранее существующих строк; остальные три хранилища должны совпасть
целиком. При сбое после начала переключения auth уже может быть A4: сохраняйте
HOLD и доказательства, не откатывайте базу и не повторяйте `--apply` вслепую.

Исторический auth-only пример выше не разрешает новый history schema4→5 переход:
для него действует отдельный prospective контракт batch27 ниже, без combined auth/
operations upgrade и без запуска до coordinator GO.
Каждый app rollout, даже без миграции, ждёт idle, сохраняет recovery record,
закрывает admissions/останавливает writers, делает snapshot четырёх stores и
проверяет auth/ledger/history/quota на копиях. `--migrate` разрешает требуемое
изменение auth A2→A3 при старте нового API, а не отдельный live-migrate шаг.
После worker и API сравниваются stores, затем открывается web и публикуется receipt.
Этот порядок квалифицирован для указанного выше app rollout, не для любого будущего запуска.

## Локальные SQLite-снимки и архив

Обычный app rollout по-прежнему проверяет четыре хранилища на каждой фазе.
На APFS, если свежий манифест helper подтверждает тот же размер и SHA-256,
адаптер берёт файл из уже проверенной фазы этой же выкладки вместо повторной
передачи из Docker. Файлы независимы; при недоступности клонирования или при
изменении файла используется штатная передача. Для миграций и recovery эта
оптимизация не включена.

После успешной app-выкладки можно запустить ротацию:

```sh
node scripts/deploy-snapshot-offload.mjs
node scripts/deploy-snapshot-offload.mjs --apply --archive /Volumes/EncryptedBackups/diplom-snapshots.zip
```

Первая команда только показывает план: две последние обычные успешные
app-выкладки остаются локально, более старые попадают в кандидаты. Вторая
команда требует Python 3.11+ и локально доступный ZIP. Он может содержать
только выбранные деревья `.local-public-images/deploy-adapter-v1/<nonce>/snapshots/`
с сохранением этого префикса от корня ZIP — повторно архивировать весь стенд
не нужно. Создавайте отдельный ZIP для каждой партии; не дописывайте файлы
в уже подтверждённый ZIP, иначе изменится его SHA-256. Храните ZIP вне
репозитория на зашифрованном носителе; в облако загружайте только зашифрованную
копию и убедитесь, что она читается, прежде чем освобождать место. Скрипт не
отправляет данные в облако.

Под общим lock локальное дерево удаляется только после сверки размеров и SHA-256
всех его файлов в ZIP и записи отдельного подтверждения. Если дерево отсутствует
в ZIP целиком, оно остаётся локально; если оно присутствует, но неполно или
не совпадает, операция отказывает. Миграции, специальные recovery-снимки,
`llm-deployments`, Docker-тома, исходный `complete.json` и ссылки на образы не
меняются. Без явного `--apply` ничего не удаляется.

Для возврата копии остановите операции выкладки. Сверьте ZIP с `archiveSha256`
из `.local-public-images/snapshot-offloads-v1/<nonce>.json`. Извлеките **только**
нужный `snapshots/` в отдельный закрытый временный каталог на том же томе;
сверьте его файлы с `complete.json`, выставьте `0700` для каталогов и `0600` для
файлов. Верните готовое дерево целиком по прежнему пути, не заменяя другие
файлы и не копируя его содержимое в Docker-тома. Подтверждение архива сохраните,
затем проверьте `node scripts/deploy-snapshot-offload.mjs` и `pnpm deploy:status`.
Если план показывает `stagingPresent: true`, не повторяйте apply и не удаляйте
staging вслепую: сверяйте дерево и архив с соответствующим `complete.json`.

## Проверки и ошибки

Обычный pipeline предусматривает compilation/build, config и bounded health,
не полный test suite. `--verify` в текущем adapter повторно проверяет стабильность
source/config/OLD после validation; это не запуск Sol suites и не native acceptance.
`deploy:check` не введён.
Для app `--drain-timeout-ms` задаёт ожидание idle: 1..300000 ms, default 30000.
Adapter ограничивает единым бюджетом peer inspections, drain probe и sleep,
также учитывая оставшиеся operation/lease deadlines. Core ждёт завершения adapter
без конкурирующего timer/Promise.race и не освобождает lease при активном probe.
Увеличение времени не разрешает отменять чужую работу или обходить fencing.

CLI выдаёт безопасный JSON; exit 0 — успех либо план, 1 — отказ, 2 — занятый lock.
Смотрите `phase`, `code`, `state`, `lock`, `rollback`, `nextAction` у отказа.
- `DEPLOY_LOCKED`: остановиться; существующий lock не удалять, даже «старый».
- `DEPLOY_ADAPTER` / `DEPLOY_UNSUPPORTED`: проверить контракт/scope, не обходить guard.
- `DEPLOY_COMPATIBILITY`: согласовать app upgrade либо совместимый UI.
- `DEPLOY_MIGRATION_REQUIRED`: проверить scope, snapshot/recovery и явное согласие.
- Build/config/drain отказ: устранить причину; повтор допустим лишь после проверки
  отсутствия retained lock и неопределённого результата предыдущей операции.
- `recovery-required`, `publication-uncertain` или retained lock: сохранить journal/receipts и передать
  оператору для проверки точных контейнеров и БД; не запускать apply повторно.

## Что не происходит автоматически

Нет снятия чужого HOLD, очистки volumes/history/retained OLD images, восстановления БД назад,
настройки домена/TLS/mail, установки ключей или платных AI-проверок.
Не выводите env, credentials или сырые container configs при диагностике.
Ограниченный web rollback пересоздаёт только web из retained OLD image/recipe,
не восстанавливает прежний container ID; требует settled dispatch, проверенных
границ и health. Неизвестный dispatch или начатая publication исключают auto rollback.
App после попытки fencing сохраняет HOLD при отказе даже без миграции.
Универсальной recovery-команды нет; узкое историческое reconciliation ниже не восстанавливает сервисы или БД.
Prospective batch27 prestart continuation описано отдельно в конце документа: это не
разрешение применять его к старым attempts или к running/publication-uncertain фазам.
Наличие команды, успешная сборка и план не являются live/native acceptance.

## Reconciliation уже восстановленного OLD adapter attempt

`scripts/deploy-reconcile-web.mjs` завершает только проверенное восстановление, не выполняет его.
Три отдельные пары команд, без автоматического выбора или fallback:
- `check` / `apply`: остановлен только web, same OLD web уже восстановлен; backend epochs неизменны.
- `check-fenced-writers` / `apply-fenced-writers`: три writers восстановлены, helper clean retired,
  host export пуст; helper мог читать stores — это не доказательство отсутствия чтения БД.
- `check-exported-writers` / `apply-exported-writers`: сохранены четыре DB exports и два manifests;
  проверяются bytes/hash и integrity/logical fingerprints сохранённых копий, не live DB.
Для всех: точный journal без qualification/switch/migration/publication, historical intent отдельно
от current source, validated OLD identities/config/epochs, retained refs и health обязательны.
`check* --attempt '<id>' --historical-intent '<sha256>'` не снимает lock.
После независимого review и operator GO соответствующий `apply*` получает те же аргументы,
затем `--review '<review>' --source '<source>'` и ack: `--ack-reconcile-restored-web`,
`--ack-reconcile-restored-writers` либо `--ack-reconcile-exported-writers` соответственно.
Apply сохраняет evidence, пишет complete v2 `old-restored`, архивирует original lock и guard последним.
`WEB_ATTEMPT_RECONCILED` не означает новый deploy, completed snapshot или post-restart DB equality.
Неизвестный/частичный layout или отказ: HOLD, без retry/resume/ручного unlock; lifecycle здесь нет.

## Archive-only после подтверждённого restored-v6

`scripts/deploy-reconcile-restored.mjs` поддерживает только точный restored-v6 layout
с завершённым restore и его receipts; это не общий recovery, restore или deploy.
Нужны сохранённый historical restore source, проверенные audit/restore-review bindings,
независимое review актуального check и отдельный operator GO. Порядок флагов строгий.
Ниже шаблоны: замените placeholders проверенными значениями; реальные hashes не приведены.

```sh
node scripts/deploy-reconcile-restored.mjs check --audit '<audit-id>' --restore-review '<restore-review>' --restore-entry 'scripts/public-images-v6-restore-<id>.mjs'
node scripts/deploy-reconcile-restored.mjs apply --audit '<audit-id>' --restore-review '<restore-review>' --restore-entry 'scripts/public-images-v6-restore-<id>.mjs' --review '<check-review>' --source '<check-source>' --ack-archive-only
```

`check` читает evidence, source, Docker inventory и HTTP health, не изменяя lifecycle
или архив. Для `apply` берутся именно проверенные `review`/`source` из этого check;
apply повторяет проверки и сохраняет evidence при переносе incident и operation lock.
Отдельный archive guard создаётся до переносов и архивируется последним.
Нет build/switch/restart, migration, чтения live stores или содержимого secret-файлов;
сохранность stores опирается на прежние restore receipts, не на новое сравнение БД.
Успешный итог — `RESTORED_INCIDENT_ARCHIVED`, не rollout/native qualification.
Любой отказ: **остановиться, без retry/resume и ручного удаления guards**;
частичное архивирование требует отдельного review/operator решения. Уже архивированный
incident415 повторно не запускать. Не печатать env, секреты или raw container configs.

Отдельная offline проверка модуля (не часть обычного deploy и не live acceptance):

```sh
node --experimental-vm-modules --test scripts/test_deploy_reconcile_restored.mjs
```

## Batch27: отдельный history4→5 переход — ещё не rollout

Source: `server/api/src/llm/history-store.ts`, `history-init.ts`,
`scripts/deploy-core.mjs`, `deploy-adapter-stores.mjs`, `deploy-adapter.mjs`.
Это описание подготовленного контракта, не инструкция исполнить миграцию сейчас.

- Constructor понимает3/4/5 без upgrade. Исторический `--migrate-summary-schema`
  остаётся ровно3→4. Новая `--migrate-history-v4-to-v5` — отдельное явное согласие,
  не auth `--migrate`, не reset/init и не автоматически chained3→5.
- Static existing-file migrator проверяет schema/integrity/FK/все retained records,
  меняет только user_version4→5 в FULL IMMEDIATE transaction; valid5 — проверенный
  no-op. Deploy helper не переигрывается на5 ради нового4→5 receipt.
- До actual migration writers остановлены; B0 остаётся сохранён. Независимая relation
  B0→B1 разрешает только version4→5 при одинаковых schema и всех typed rows/rowids;
  auth/ledger/quota неизменны. После неё before-api/after-api равны B1 без waiver.
- Initial history transition ограничен API и optional web, без combined auth или
  operations upgrade. На5 обычный5→5 update не повторяет migration. Старый4 binary,
  header downgrade5→4 и восстановление stale B0/B1 не являются rollback этого scope.
- Ordinary schema4 summary GET поддержан новым reader, но held summary generation
  требует5. Наличие source flag не означает, что live e412… уже мигрировал.

Held slot удерживает69632 bytes до quota/send вместо прежней probe-with-rollback;
response65536/global64+2MiB/owner8+256KiB/DB8MiB/sidecars16MiB/free128MiB не увеличены.
GET не reclaim expired slots и не мигрирует. Только explicit same-scope acquisition
может reclaim expiry; после dispatch failure/unknown slot и accounting не становятся
refund. Equal-size FULL commit предшествует HTTP success; optional shrink failure
оставляет readable padded result. Абсолютный original generation deadline проверяется
после commit/finalization и прямо перед публикацией после durable reread. Late POST
может отказать, хотя committed result затем доступен fresh authorized GET без resend.
Это не гарантия успеха при произвольной corruption/power loss или extra writer.

## Batch27: prospective OS lease и узкий prestart continuation

Повторная инспекция03.11.2026 подтверждает wiring в source: CLI `deploy.mjs`
принимает `recover --audit` и exact `--checkpoint` для apply; app/recover apply
подключают OS supervisor. Core вызывает adapter `planRecovery/applyRecovery`,
а `checkpointPrestart` записывается после migration proof. Это supersedes раннее
наблюдение промежуточного unwired CLI, но **не доказывает independently qualified
end-to-end recovery** и не разрешает запуск. В run `15f1404e-40ec-460d-a335-b33b7ee9a3bd`
координатор заморозил source626 для независимых final tests/review. Docs lane сверила
SHA256 deploy CLI/adapter/authority/supervisor с626; это не результат всей квалификации.
Старое `recover:false` обозначает отсутствие общего recovery; narrow capability
не делает все стадии восстанавливаемыми. Перед использованием нужен final source
snapshot, независимые tests/review и отдельный coordinator GO.

Prospective контракт:

1. Новый supervisor держит OS flock через общий inherited open-file description
   supervisor/coordinator. Сохраняется inode lock-файла; файл не удаляется для unlock.
   Истечение timestamp/lease, исчезновение PID или read-only free observation сами
   по себе не разрешают adoption. Recovery требует собственной эксклюзивной OS lease
   после освобождения старой, exact lock identity и другой supervisor session.
2. Только заранее записанные protected checkpoint v3, authority и settled engine
   journal от исходной попытки. Source/entrypoints/config/recipes/immutable images,
   daemon/volumes/namespace/service control identities и sealed evidence совпадают.
   Нельзя задним числом создавать checkpoint для old attempts или считать JSON
   `preserved:true` авторитетным proof. Raw env/secrets/private payload не публикуются.
3. Единственный prospective positive branch — `v5-committed-prestart`: migration
   completion и helper removal доказаны, B0/B1 sealed, все web/API/worker stopped,
   нет pending dispatch, start/restore/publication submission. На apply независимо
   пересчитывается4→5 relation, новый current four-store snapshot должен равняться B1.
   Read-only plan сам не читает current stores и не заменяет этот gate.
4. Только forward suffix worker→readiness→fresh before-api equality→candidate API→
   after-api equality→preservation→web→health→publication→complete/archive. Нет повторной
   migration/build, старта old4 или overwrite прежних B0/B1. Новое evidence отдельно.
5. Unknown migration/helper, writer-start submission, running writers/web, publication
   uncertainty, changed evidence/identity, повторная recovery попытка — HOLD до
   отдельно проверенной процедуры. Нельзя применять B1 как restore image после новых
   пользовательских записей. Prestart recovery не решает late-phase failures.
6. Source626 сохраняет existing pinned CVE binding при reconstruction candidate model
   (`deploy-adapter.mjs`, `readRecovery`), а не требует `config.profile.cve===null`.
   Это supersedes прежнее промежуточное ограничение, но не разрешает refresh/provision/
   config transition и не доказывает end-to-end qualification pinned-CVE профиля.

Нужны доказательства single adopter/живого старого executor, crash/ack-loss и refusal
всех неподдержанных фаз; operational late-failure решение остаётся отдельным gate.
DIP-ARTF-607/610 квалифицируют предыдущую version-only migration, не этот новый path.
Новый test-lane DIP-ARTF-620 сообщает27/27 supervisor/authority/early-negative tests,
87/87 synthetic migration, final1/1 actual-adapter synthetic4→5 и2/2 migration-failure
HOLD. Полный adapter suite остановлен timeout60s — НЕ whole-suite PASS.
Source626 дополнительно сообщает38/38 scoped checks,2/2 focused adapters,4 finite CLI
cases и1/1 actual SQLite/flock recovery smoke с recreation adapter в одном Node process.
Это не killed/restarted-process positive. Полный persisted cross-process recovery,
valid-checkpoint adversarial matrix и pinned-CVE qualification переданы final infra_tests;
их окончательный результат требуется отдельно. Early rejection fixtures не заменяют
эти проверки. Ни эти тесты, ни live действия docs lane не запускала.
Контракт summary/citation меняет policy identity: historical summary bytes preservation
и current-policy GET404 проверяются отдельно. Qualified deployment B0/B1 original-store
preservation — отдельное достаточное evidence в своём scope; новый historical-row endpoint
не требуется. Exact404 `LLM_SUMMARY_MISSING` — current miss, не proof старой строки или
её удаления. Не обходить404 и не переиспользовать spent markers; новая separately authorized
summary1→chat1 с fresh paid consent — новая acceptance, не исправление истории.
Текущие blockers и checklist — в [final handoff](batch27-final-spec-handoff.md).
