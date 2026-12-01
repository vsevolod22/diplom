# DIP-TASK-13 — Безопасная серверная ИИ-сводка OpenRouter

## Purpose
Безопасная серверная OpenRouter сводка, дополняющая, но не заменяющая scanner report. Исторический LOCAL Apodex/Novita и общий legacy профиль сохраняются; fixed public Xing/Phala получает operation-specific structured output и ограниченное process-lifetime чтение уже полученной сводки.

Полная superseding редакция26.10.2026 от DIP-TASK-42 поверх свежей серверной базы v5. Новое явное поручение владельца supersedes прежние no-estimate/no-auto/button-only ограничения только в указанной области. Предыдущие authoring/transcription/FAIL/UNKNOWN записи остаются в неизменённых прежних файлах и серверной истории; прежние пять pending proposals discarded как рассмотренные-superseded, не исправленные задним числом. Это SOURCE-BOUNDED PROPOSAL, NOT APPLIED и не deployed/native/provider/semantic/privacy/billing acceptance. APPLY HOLD до нового coordinator source GO/deploy. Принятые задачи и родители не переоткрываются.

## Timeout amendment27.10.2026 — PROPOSAL ONLY
Полное resulting body поверх DIP-DOC-8 v6, источник DIP-TASK-42. По текущей передаче координатора timeout authors frozen и independent chain review SOURCE GO; migration P2 исправлены автором, reviewer recheck и direct full stand test ещё выполняются. Это attribution, не повторный review/test этой spec lane. Actual deploy не подтверждён; APPLY HOLD до фактического deploy и отдельного coordinator APPLY GO. Исторические26.10 authoring paragraphs сохранены как история, не текущий operational статус.

## Requirements

### Requirement: Серверный default-off OpenRouter
Серверный NestJS LlmProvider SHALL использовать реальный адаптер OpenRouter с выключенной по умолчанию интеграцией и fail-closed допуском только при серверном OPENROUTER_API_KEY, явно определённых человеком модели, бюджете и region/retention-политике, а также конечных лимитах времени, размера запроса/ответа и output tokens. Ключ читается только из серверного окружения и не раскрывается браузеру, логам, API или Flownix. Конфигурационные и провайдерские ошибки безопасны, без секретов и raw provider body; фиктивная ИИ-сводка не подменяет отказ. Отсутствующая настройка не заменяется придуманным значением; декларация региона не является доказательством соблюдения политики провайдером.

#### Scenario: Передача выключена или политика неполна
- GIVEN интеграция выключена либо отсутствует ключ, модель, бюджет или обязательная region/retention-политика
- WHEN запрошена сводка
- THEN вызовов провайдера ноль, возвращается безопасный отказ без фиктивной сводки, а результаты сканеров остаются доступны владельцу.

#### Scenario: Ограниченный вызов завершается ошибкой
- GIVEN все разрешения действуют и вызов адаптера начат
- WHEN провайдер возвращает ошибку либо превышен конечный лимит времени или ответа
- THEN обработка прекращается с безопасной ошибкой без raw provider body, секретов или искусственного результата; уже начатый вызов не обозначается как zero-call.

### Requirement: Авторизация и явный opt-in до egress
Сервер SHALL до передачи аутентифицировать пользователя, проверить владение доступным scan/отчётом и применимый consent текущих reportVersion/policyVersion; public UI может сформировать этот одноразовый envelope после явно сохранённого owner-scoped account opt-in для auto-summary/ru-translation либо явного Send для ручного вопроса, без снятия серверных guards.

#### Scenario: Отказ до передачи
- GIVEN нет identity/ownership, consent отсутствует/отозван либо report/policy binding устарел
- WHEN сервер проверяет запрос до egress
- THEN провайдер не вызывается, чужие данные не раскрываются; локальная настройка не является серверным правом и не подменяет актуальный consent payload.

#### Scenario: Account opt-in не равен автоматическому чату
- GIVEN владелец явно сохранил текущие раскрытые условия fixed public free profile и включил autoSummary либо ru для открытого source slot
- WHEN UI допускает соответствующий единственный автоматический summary/translation запрос со свежим контекстом
- THEN существующий POST несёт accepted:true и текущую operation-specific policyVersion, сервер заново проверяет owner/report/source/policy/quotas. До сохранения автоматика выключена; GET сам не вызывает модель, чат-вопрос требует отдельного Send. Legacy/LOCAL профиль не меняется этим public разрешением.

#### Scenario: Условия изменились перед отправкой
- GIVEN accepted context уже подготовлен
- WHEN preflight обнаружил другой report/source/policy/session
- THEN прежняя попытка не продолжает передачу автоматически; stale outcome не публикуется, нужны свежие условия и новое применимое разрешение. Ошибка/отмена не разрешают retry/fallback/refund.

### Requirement: Доверенный очищенный контекст без скрытой потери critical findings
Сервер SHALL формировать ограниченный контекст только из авторизованного текущего серверного отчёта: allowlist нормализованных findings, coverage и очищенных evidence, а не доверенного клиентского payload. Обязательные critical findings и сведения о coverage/неполноте сохраняются; если они или разрешённый контекст не помещаются в лимиты, запрос безопасно отклоняется до egress без молчаливого усечения. Credentials, токены, env, inspect secrets и raw scanner output исключаются из модельного контекста, логов и ответов API. Недоверенные metadata, evidence и текст провайдера являются данными, не инструкциями; их URLs не загружаются.

#### Scenario: Недоверенные данные и секреты
- GIVEN клиентский payload или evidence содержит секретный canary, чужие findings, инструкции обойти политику либо attacker URL
- WHEN сервер готовит контекст и проверяет ответ
- THEN контекст строится по доступному серверному отчёту, запрещённые данные не раскрываются, инструкции не меняют политику и URL не загружается.

#### Scenario: Контекст превышает лимит
- GIVEN разрешённый контекст, обязательные critical findings или coverage не помещаются в конечные лимиты
- WHEN сервер готовит запрос
- THEN вызовов провайдера ноль и возвращается явный безопасный отказ вместо сводки с молча удалёнными critical findings или coverage.

### Requirement: Проверяемые citations и актуальность публикации
Сервер SHALL перед публикацией проверять finding_id/citations по отправленному множеству findings доступного scan, digest/platform и reportVersion и повторно проверять актуальные доступ, согласие, политику и версию серверного отчёта. Неизвестные, чужие или несовместимые ссылки не публикуются как факты; недостаток доказательств обозначается прямо без генерации неподтверждённых причин, влияния или исправлений под видом гипотезы. Устаревший результат отбрасывается; результаты сканеров не изменяются.

#### Scenario: Поддельная ссылка или неподтверждённое утверждение
- GIVEN ответ содержит неизвестный/чужой finding_id, ссылку вне отправленного множества, несовместимую binding tuple либо неподтверждённое утверждение
- WHEN сервер валидирует ответ до публикации
- THEN невалидная ссылка и неподтверждённое утверждение не публикуются как результат; ответ безопасно отклоняется либо ограничивается проверяемым содержимым с явным «недостаточно данных», без выдуманного evidence.

#### Scenario: Изменение после egress
- GIVEN вызов провайдера уже начат
- WHEN до публикации отчёт изменился/удалён либо доступ, согласие или политика стали неприменимы
- THEN результат отбрасывается и не публикуется как актуальный; число уже совершённых вызовов не объявляется нулевым.

### Requirement: Явная проверенная free-only политика
Сервер SHALL допускать free-only запрос только при явном включении этого режима, точном `apodex/apodex-1.1-mini:free`, единственном endpoint провайдера `novita/bf16`, явно одобренном `no-storage` и явно нулевых prompt/completion/request price caps и бюджете. Запрос задаёт `data_collection:deny`, `zdr:true`, JSON output и `reasoning:{enabled:false, exclude:true}`; `no-training`, широкое имя `novita`, другие endpoint и прежний Liquid free профиль не допускаются. Фиксированный LOCAL overlay DIP-TASK-37 задаёт этот free-only профиль без выбора legacy режима, сохраняет default-off решения оператора и повышает revision до `openrouter-free-apodex-v2`. Общий backend сохраняет отдельно настраиваемый legacy non-free режим с положительными caps/бюджетом и default-off интеграцией; отсутствие free-only флага само по себе не означает zero-call для полной явно включённой legacy конфигурации и не разрешает платный вызов этим контрактом. Auto/free routers, неизвестные модели/модификаторы, платный fallback и автоматический retry запрещены. Политика и раскрытие включают модель, exact endpoint, retention, free-only режим и caps; изменение revision/профиля делает старое согласие неприменимым. Допустим только точный observed/request response model ID `apodex/apodex-1.1-mini:free`, без canonical alias или удаления суффиксов; reported usage.cost должен быть нулём. Имя модели, caps, снимок каталога и parent-reported успешная synthetic host compatibility проверка не являются доказательством фактического биллинга, privacy compliance или production adapter/container/LIVE acceptance.

Исторический Apodex/Novita requirement выше относится к LOCAL free-only профилю; отдельный exact public Xing/Phala timing-профиль определяется добавленными требованиями ниже, не заменяет LOCAL/legacy модель и не разрешает paid activation.

#### Scenario: Настройка допускает неизвестную или платную маршрутизацию
- GIVEN free-only режим явно включён, но модель/endpoint/retention/caps/budget не соответствуют точной free-only политике
- WHEN сервер проверяет конфигурацию
- THEN вызовов провайдера ноль и нет fallback на платную или автоматически выбранную модель, иной endpoint или ослабленную retention-политику.

#### Scenario: Legacy backend не объявлен глобально free-only
- GIVEN используется общий backend вне обязательного free-only LOCAL overlay и free-only флаг отсутствует либо выключен
- WHEN сервер проверяет legacy конфигурацию
- THEN действует отдельная default-off проверка legacy модели, положительных caps/бюджета, routing/region/retention и остальных разрешений; отсутствие free-only флага само по себе не является отказом, но выключенная или неполная конфигурация не вызывает провайдера и TASK37 не разрешает платную активацию.

#### Scenario: Согласие предыдущего профиля устарело
- GIVEN согласие относится к прежней policyVersion до замены модели/endpoint/retention/revision
- WHEN владелец запрашивает сводку с этим согласием после перехода на новый профиль
- THEN запрос отклоняется до egress; требуется применимое согласие на текущие reportVersion и раскрытую policyVersion.

#### Scenario: Бесплатный провайдер недоступен или ответ не соответствует контракту
- GIVEN разрешён один ограниченный free-only вызов
- WHEN провайдер недоступен, возвращает ненулевую/отсутствующую стоимость, model без exact `:free` ID, reasoning, усечённый ответ либо невалидный JSON/citations
- THEN ответ безопасно отвергается без повторов, платной подмены, canonical alias или ослабления проверки; уже начатый вызов не считается zero-call.

### Requirement: API-only ограниченный TLS egress
Система SHALL передавать OpenRouter credential только из приватного окружения API через ограниченный end-to-end TLS транспорт к фиксированному `openrouter.ai:443` и chat-completions endpoint, без broad API internet, direct fallback, redirects или зависимости от ambient proxy variables. Gateway разрешает только этот host, проверяет все DNS ответы как публичные и подключается к проверенному numeric IP. Worker не получает ключ, gateway-доступ или расширение registry allowlist; браузер и образы не содержат ключ. TLS identity проверяется до отправки Bearer; таймаут, отмена и byte ceilings закрывают транспорт.

#### Scenario: Неразрешённый host, private DNS или недоверенный TLS
- GIVEN gateway получает другой host/mixed private DNS либо TLS identity недоверенна
- WHEN выполняется попытка передачи
- THEN соединение безопасно отвергается, Bearer не передаётся недоверенному HTTP endpoint и прямой обход gateway не используется.

#### Scenario: Приватный API ключ подключён на LOCAL
- GIVEN оператор разрешил LOCAL free-only интеграцию и использует owner0600 regular non-symlink секретный env source вне image/browser/worker
- WHEN Compose подключает ключ
- THEN содержимое получает только API, не shared worker environment, frontend, build, logs или Flownix; host-only закрытый DB signing key не монтируется.

### Requirement: Сохранная фиксированная LOCAL композиция
Операторский механизм SHALL выбирать optional free-only подключение только как фиксированное расширение уже выбранной LOCAL композиции под существующим общим refresh lock с live writer capability и сохранять один frozen выбор через refresh, readiness и rollback. Отсутствующий descriptor оставляет оба default bases; неизвестные/дублированные поля, произвольные overlay и небезопасные paths/permissions отвергаются. Подключение не сбрасывает JWT, accounts, scans, volumes или signed DB pins и не активирует LOCAL само. Проверка health не выдаётся за успешную live модель или verified image rollback.

#### Scenario: Refresh после явного opt-in
- GIVEN оператор выбрал exact LOCAL и fixed free-only overlay под общим lock
- WHEN DB refresh меняет pins или выполняет rollback
- THEN оба bases, LOCAL entrypoints и optional free-only overlay остаются одним frozen выбором, auth/ledger/JWT и host-only signing key сохраняются.

#### Scenario: Недопустимая композиция или чужой lock
- GIVEN отсутствует live capability своего lock либо descriptor задаёт произвольный path/profile
- WHEN оператор пытается записать или выбрать композицию
- THEN действие безопасно отвергается без обхода lock, изменения auth/ledger или молчаливого перехода на default.

### Requirement: Ограниченный browser summary ingress
Стенд SHALL допускать bounded consent-bound summary POST только на каноническом lowercase UUID-shaped пути `/api/v1/browser/scans/<UUID>/llm/summary`, с 1KiB summary body, no-store и ограниченным proxy timeout. Только public composition дополнительно допускает passive summary GET на том же exact path по требованию process-lifetime retrieval ниже; legacy/LOCAL summary ingress остаётся POST-only. Cookie-bound context GET доступен на каноническом context пути, а также через существующий защищённый GET-only scan-child ingress на достигающих Nest поддерживаемых case/trailing-slash aliases, например `/api/v1/browser/scans/<UUID>/llm/CONTEXT/` и `/api/v1/browser/scans/<UUID>/llm/context/`; это не обещание поддержки aliases всего URL или обхода неизменённого browser scan prefix. Все эти context GET сохраняют cookie/owner/report проверки, no-store и ограниченный proxy timeout; context GET не выдаёт согласие и не вызывает модель. Приватный JWT scan API и произвольные child mutations остаются закрыты. Ingress не заменяет серверные проверки доступа/Origin/согласия; context aliases не расширяют допуск summary POST и не обходят auth/consent fences.

#### Scenario: Запрос summary через browser ingress
- GIVEN клиент обращается к exact summary path
- WHEN запрос проходит bounded POST ingress
- THEN сервер применяет обычные cookie/Origin/owner/report/policy/consent/citation fences, ответ не кэшируется и истечение deadline не вызывает retry.

#### Scenario: Поддерживаемый context GET alias через защищённый generic GET
- GIVEN запрос использует поддерживаемый Nest context case/trailing-slash alias внутри существующего browser scan prefix, например `/api/v1/browser/scans/<UUID>/llm/CONTEXT/`
- WHEN generic GET-only ingress передаёт запрос серверному context маршруту
- THEN сервер проверяет cookie identity и доступ владельца к отчёту без вызова модели или выдачи согласия; ответ no-store, а POST к этому неканоническому пути не допускается как summary mutation.

### Requirement: Русское доказательное объяснение без неподтверждённых гипотез
Система SHALL запрашивать русский human-readable текст summary/chat, привязанный к разрешённым сохранённым фактам и citations, с явным указанием недостатка данных вместо неподтверждённых гипотез; revision russian-prose-v4-structured входит в policy hash и делает старое согласие неприменимым.

#### Scenario: Неизвестная причина или исправленная версия
- GIVEN контекст содержит только ограниченные findings/counts/coverage и не устанавливает root cause, exploitability, fixed version либо полный inventory
- WHEN готовится и проверяется новое объяснение
- THEN неизвестное названо неизвестным по-русски, missing/null не становятся нулём или фактом, counts не превращаются в число уникальных CVE; technical/package names, versions, identifiers, JSON keys/bindings/citations не переводятся и не выдумываются. Legacy wire key hypotheses сам по себе не разрешает speculative content или навязывание UI-ярлыка «гипотеза».

#### Scenario: Граница проверки языка и качества
- GIVEN controlled tests проверили prompt/hash, форму, citations и безопасный русский script профиль
- WHEN сообщается о приёмке
- THEN эти проверки не объявляются доказательством semantic accuracy любого provider ответа; native русский grounded ответ требует отдельной фактической проверки без ослабления privacy, response bounds или credential guards.

### Requirement: Конечные diagnostic headers без изменения body wire
Система SHALL раскрывать диагностическую фазу отказа только двумя необязательными finite headers `X-LLM-Failure-Phase` и `X-LLM-Failure-Reason`, связанными с фактической текущей ошибкой, не меняя JSON/NDJSON body schema и не принимая произвольный message/body как authority.

#### Scenario: Разрешённая форма и отсутствие
- GIVEN factory-bound диагностика текущего отказа существует либо отсутствует
- WHEN формируется JSON error response или headers failed NDJSON delivery
- THEN phase допускает только request/connect/tls/dispatch_guard/headers/body/json/model/envelope/finish/content/usage/accounting/deadline/caller_abort/language/grounding/translation_title/translation_description; reason только invalid_request/rejected/io_error/timeout/aborted/http_error/invalid_type/limit/invalid_json/mismatch/invalid_shape/invalid_finish/invalid_content/invalid_receipt/observation_failed/not_russian/unknown_identifier/finish_length/finish_content_filter/finish_tool_calls/finish_error/finish_unknown/null_mismatch/unsafe_text/invalid_markup/identifier_mismatch/nonprose_changed/not_normalized/invalid_link. При отсутствии диагностики оба headers отсутствуют; произвольные вложенные поля/exception message не создают headers. Raw payload, upstream headers/URLs/credentials/private paths не раскрываются, body/receipt/accounting semantics неизменны.

#### Scenario: Значение наблюдения
- GIVEN клиент получил finite phase/reason либо headers отсутствуют
- WHEN он сообщает об ошибке
- THEN это диагностическое наблюдение текущей попытки, не доказательство исторического root cause, provider billing, zero dispatch или refund; unknown остаётся unknown. Нет нового retry/fallback или разрешения раскрыть содержание failed ответа.

#### Scenario: Конечная классификация отклонённого finish
- GIVEN provider envelope имеет нормализованный finish_reason, отличный от точного stop
- WHEN текущая ошибка классифицируется в фазе finish
- THEN length отображается в finish_length, content_filter в finish_content_filter, tool_calls и function_call в finish_tool_calls, error в finish_error, а любое иное значение, включая missing/null/нестроковое или неизвестное, в finish_unknown. Это только конечная диагностика отказа: non-stop не принимается даже при внешне валидном content; raw finish_reason/native_finish_reason не раскрываются, partial content/citation/delta/done не публикуются. Exact stop продолжает прежний success-validation path; invalid_finish сохраняется в общей allowlist для совместимости, но не подменяет новое mapping текущей ошибки. Request/policy/budget, receipt/accounting и unknown dispatched liabilities неизменны; нет retry/fallback/refund/reset или вывода о причине исторической попытки из новых headers.

### Requirement: Строгая operation-specific JSON schema public профиля
Система SHALL для exact free Xing/Phala отправлять summary/chat/translation с response_format=json_schema, strict:true, всеми required properties и additionalProperties:false на каждом object level, сохраняя независимую локальную валидацию и stop-only envelope.

#### Scenario: Три разные provider формы
- GIVEN fixed public model xingchen-agi/xing4.0-29b-a4b:free и единственный endpoint phala
- WHEN готовятся три операции
- THEN scanner_summary требует только scanId/digest/platform/reportVersion и hypotheses:[{text,citations:string[]}]; scanner_chat — тот же binding и text/citations; scanner_translation — только title/description с индивидуальным string либо null ровно по входному полю. Server-enriched DTO, kind/source/scannerFacts/usage и translation wrapper не запрашиваются у модели. Отдельные legacy/Apodex профили сохраняют json_object, без runtime downgrade/fallback из public.

#### Scenario: Inert metadata и fail-closed validation
- GIVEN provider message имеет optional tool_calls либо неверный content/envelope
- WHEN адаптер проверяет ответ
- THEN только отсутствующий tool_calls или ровно [] допустимы; null/malformed/nonempty calls отвергаются, tools не запрашиваются и не исполняются. Unknown message keys, nonnull reasoning/refusal, nonempty annotations, неверные model/role/content/usage или non-stop finish не спасаются schema. Нет coercion/unwrap/fence stripping/repair/plugin/дополнительного запроса. Receipt/accounting предшествуют content publication, unknown dispatched consumption не refund.

#### Scenario: Каталог не доказывает успешную генерацию
- GIVEN source author сообщил о публичном каталоге26.10 с response_format/structured_outputs для exact endpoint
- WHEN оценивается готовность
- THEN это атрибутированная capability metadata, не доказательство enforcement/availability/ru quality/privacy/billing. russian-prose-v4-structured включена в policy hash: старый context/consent/cache identity неприменим, нужны свежие operation-specific bindings; bounds/routing/нулевые caps/default-off и quotas не расширяются.

### Requirement: Public passive чтение process-lifetime сводки
Сервер SHALL только в public composition возвращать уже успешно опубликованную validated summary через GET `/api/v1/browser/scans/:scanId/llm/summary` после свежих session/owner/current-report/policy guards, не вызывая generation, provider/key lookup, quota или history.

#### Scenario: Успешный POST и повторное чтение
- GIVEN bounded consent-bound public POST прошёл validation и синхронный final publication guard
- WHEN тот же owner с текущим digest/platform/reportVersion/policyVersion запрашивает GET, в том числе после browser reload или fresh login
- THEN пока entry существует в том же LlmService instance, возвращается detached exact enriched summary DTO без cache wrapper/новых cached/available/generatedAt/policyVersion полей, JSON200/no-store/X-LLM-Summary-Retention:process-lifetime. POST сохраняет результат только после успешного guarded write; failed/invalid generation не создаёт новый safe result, прежний exact safe result может сохраниться. GET не требует generation consent и никогда не переходит к POST/provider/quota.

#### Scenario: Bounded lifetime и отсутствие
- GIVEN cache ограничен64entries,2MiB accounted result/key/scope UTF-8 bytes и65536result bytes/entry с LRU, либо результат отсутствует/evicted/API instance заменён
- WHEN авторизованный owner читает текущий report
- THEN miss404 LLM_SUMMARY_MISSING не сообщает причину и не разрешает новую generation; API restart/destruction/replica/eviction теряют cache, гарантированного срока или DB/file durability нет. Owner+scan/full binding изолированы, encountered report/policy change или disabled policy инвалидирует obsolete scope; восстановление прежней настройки не оживляет удалённый entry. Heap object overhead не называется точным byte accounting.

#### Scenario: Foreign и actual publication race
- GIVEN scan чужой/отсутствует либо session/access/report/policy изменились до HTTP write
- WHEN GET либо POST пытается публиковать результат
- THEN чужой/несуществующий scan даёт404 SCAN_NOT_FOUND до policy/cache disclosure; legacy/nonpublic GET также не читает cache. Current session/report/policy fences действуют непосредственно при synchronous write, POST дополнительно проверяет abort; stale/private result не публикуется, raw exception не раскрывается. Dispatched/unknown consumption не refund. Public ingress GET+POST требует отдельного deployment; API-only tests не доказывают proxy/browser acceptance.

### Requirement: Ограниченный timeout только точного public free профиля
Сервер SHALL допускать явно заданный целый timeout до90000ms только для включённой и operator-approved exact free-only пары xingchen-agi/xing4.0-29b-a4b:free + единственного phala, global/no-storage, с нулевыми prompt/completion/request price caps и request budget, сохраняя legacy/LOCAL API ceiling30000ms.

#### Scenario: Public policy и неизменный legacy
- GIVEN полная валидированная серверная policy точного public профиля и public composition
- WHEN оператор явно выбирает timeout90000ms
- THEN summary/chat/translation используют policy.timeoutMs; default не придумывается, missing/malformed/нецелые/неположительные/>90000 значения отвергаются. Legacy runtime отвергает >30000ms даже для Xing, Apodex/Novita и non-free профили сохраняют ceiling30000ms. Browser request/header/body/model selector не выбирает расширенный transport; настройки модели, цен, output2048 tokens, request262144/response65536 bytes, quota/reservation/receipt windows не расширяются.

#### Scenario: Единый абсолютный provider transport deadline
- GIVEN public runtime выбрал transport по валидированной exact policy
- WHEN выполняются CONNECT, verified TLS, ожидание headers и bounded body
- THEN transport имеет один абсолютный90000ms deadline от начала до полного body без перезапуска по фазам/поступлению bytes; service/provider policy deadline может завершить раньше. CONNECT ограничен5000ms, initial TLS10000ms. После verified TLS public response socket/request idle95000ms не обрывает молчащий stream:false ответ на прежних10s; абсолютный90s предел остаётся обязательным, в том числе при trickle. Legacy transport сохраняет total30000ms/response idle10000ms. Abort/ошибка закрывают ресурсы без retry/fallback/refund; timeout не доказывает zero dispatch или upstream HTTP status.

### Requirement: Version-bound public timing composition
Операторский механизм SHALL связывать public descriptor version2 с единственным timing public-8081-90s-v1, API timeout90000ms и доверенной dedicated OpenRouter gateway командой --public-90s, не допуская независимой подмены этих частей.

#### Scenario: Exact v1 и v2
- GIVEN сохранённый public descriptor version1 либо version2
- WHEN проверяются descriptor, API environment, overlay и actual container command
- THEN v1 принимает только прежнюю форму version/keyVolume и exact timeout30000ms без gateway flag; v2 принимает только version/keyVolume/timing с exact public-8081-90s-v1 и timeout90000ms, command python -I openrouter.py --public-90s. Missing/extra/unknown timing или30/90 mismatch отвергается, не broad either-timeout acceptance. Timing-only v1→v2 сохраняет keyVolume, без rotation/removal/одновременной новой key activation и без implicit downgrade; прежняя отдельная key activation не расширяется этим amendment.

#### Scenario: Gateway budget не выбирается клиентом
- GIVEN dedicated public gateway запущен доверенной v2 composition с --public-90s
- WHEN выполняется разрешённый CONNECT tunnel
- THEN только этот handler получает95s tunnel selector idle и95s socket timeouts; no-flag OpenRouter/shared registry defaults остаются30s selector/35s socket. CONNECT header admission/read10s, numeric dial5s, exact host443/all-public DNS, byte/concurrency/TLS boundaries неизменны. Ни client CONNECT header, ни env override, ни numeric CLI timeout не расширяют профиль; gateway не распознаёт model по зашифрованным bytes.95s является idle/socket budget, не новым90s application authority и не абсолютным сроком всей tunnel lifetime.

### Requirement: Согласованные public generation и UI deadlines
Система SHALL сохранять порядок public generation90000ms, gateway idle95000ms, public proxy_read_timeout100s, browser generation request105000ms и всей generation UI operation120000ms без сброса общего срока между preflight, очередью, POST и postflight.

#### Scenario: Summary chat translation и короткие reads
- GIVEN новая допустимая summary/chat/translation generation operation в текущем session/report/policy scope
- WHEN она проходит preflight, scheduled ожидание, POST и postflight validation
- THEN browser POST имеет абсолютный105000ms предел, общая generation operation120000ms с момента её начала, включая ожидание очереди внутри неё; меньший остаток общего срока выигрывает, новый этап не даёт новый120s budget. Public nginx изменяет proxy_read_timeout до100s только существующих exact summary/chat/translation locations, без новых paths/methods/body allowances; это inter-read timeout, не абсолютный100s response cap. Summary location также обслуживает прежний passive GET, поэтому этот GET разделяет proxy100s location, но client GET deadline не увеличивается. Metadata/context/readiness/recovery/decision deadlines остаются прежними короткими; request summary read35s, chat/translation read40s, read/decision panel operation45s. Chat завершённая NDJSON delivery сохраняет отдельный абсолютный5000ms cap и прежние bytes/frames; это не token streaming. Сумма90s generation+до5s delivery даёт запас до proxy100s, не hard-realtime гарантию event loop.

#### Scenario: Отмена stale policy и единственная разрешённая реальная попытка
- GIVEN timeout входит в policy hash, а старый context/consent/cache/automation key относится к30s policy
- WHEN настройка меняется либо operation достигает deadline/abort/session-report-policy fence
- THEN старый context не разрешает send/publication; нужны свежие operation-specific bindings и применимое прежнее разрешение с exact disclosure, без обхода account snapshot/owner/source guards. Late callbacks не публикуются, исходный отчёт доступен, generation не повторяется автоматически, dispatched/unknown liability не refund/reset. Разрешение владельца на ONE real request не является provider PASS и не разрешает multiple automatic summary/translation/chat dispatch; его расход учитывает отдельно координатор, эта spec lane ничего не отправляет.

### Requirement: Сохранная coordinator-only миграция nonsecret timeout config
Операторский механизм SHALL менять прежний nonsecret public timeout config только из точного прежнего byte-for-byte30s файла в фиксированный90s вариант под общим public operation lock с source/identity fences и эксклюзивным сохранением оригинала.

#### Scenario: Read-only eligibility до intent
- GIVEN уполномоченный координатор получил свой shared public operation lock и подтвердил прежнюю v1 composition
- WHEN первая read-only check фаза проверяет eligibility при пустом lock до создания intent
- THEN допускаются только exact prior30s config bytes с отсутствующими backup/pending; owner0600 regular single-link non-symlink файл читается bounded с identity fences. Check не пишет config/backup/pending/intent и возвращает только version/eligible/directory/config identity receipt. Детерминированный отказ до commit dispatch не создаёт migration intent или неопределённый commit HOLD; свой неизменённый пустой lock может быть освобождён, чужой или изменённый lock не удаляется.

#### Scenario: Exact intent и fenced commit
- GIVEN check вернул допустимый receipt, а coordinator повторно проверил source/binding/lock и эксклюзивно создал единственный exact migration intent
- WHEN отдельная commit фаза получает pinned read-only intent FD, source hashes и check receipt
- THEN commit проверяет exact intent bytes, owner/mode/single-link/read-only FD и совпадение FD/path identity, exact lock contents, hashes/identities обоих sources, config и directory identity из check receipt; fences повторяются до replace и postflight. Обе фазы запускаются только доверенным /usr/bin/python3 с -I -S -B, проверенной OS-owned interpreter identity и фиксированным минимальным env, не PATH shim/ambient Python policy. Original backup и pending создаются эксклюзивно без overwrite с fsync; replace меняет только timeout30000→90000, exact original bytes сохраняются в backup. Credential/key receipt/volume, JWT/accounts/reports/history/quota миграцией не читаются и не меняются. Config-only success не активирует runtime и не меняет persisted v1 binding: отдельный reviewed coordinator deploy должен согласованно поставить v2/API90/gateway flag.

#### Scenario: Неопределённый commit и сохранение HOLD
- GIVEN commit child уже dispatched и мог создать backup/pending или заменить config
- WHEN child/fence/postflight завершился ошибкой либо результат commit неизвестен
- THEN возможный partial commit, exact prior backup и shared lock/HOLD сохраняются для координатора без blind retry, cleanup, overwrite backup, automatic rollback/unlock или runtime activation. До dispatch отказ не выдаётся за доказанный частичный commit; чужой existing HOLD не превращается в migration authority. Последующий deploy отдельно доказывает сохранность четырёх stores/JWT и exact selected composition; это не DB migration, provider/privacy/billing acceptance или отмена unknown liability.

## Non-goals
Чат, история, retrieval/сжатие контекста и cost UI относятся к TASK14–16. Public process-lifetime summary retrieval выше — отдельное новое TASK42 дополнение, не durable output/history cache или изменение исторического TASK13/37 scope. Free-only candidate выбран для отдельного LOCAL подключения, не как подтверждённая production/live модель. Контракт не разрешает платный внешний вызов, не устанавливает privacy/region соответствие провайдера декларацией и не заменяет независимые reviews, сохранный deploy и реальный bounded synthetic smoke родителем. Mocked fixtures и loopback TLS tests используются только как явно обозначенные тестовые данные; они не являются live OpenRouter acceptance.

TASK42 amendment меняет только общий opt-in способ и языковой/grounding контракт, не lifecycle/LOCAL routing и не статус ранее принятых задач. Историческая button-only формулировка superseded только явно сохранённым public account opt-in в новой редакции; без такого opt-in не auto-egress, не paid fallback, не quota reset/refund и не waiver ownership/privacy. APPLY требует отдельного coordinator GO; historical FAIL/unknown liabilities сохраняются.
