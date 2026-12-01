# DIP-TASK-16 — Безопасный чат и доставка завершённого ответа

## Purpose
Безопасный ручной чат текущего scan и конечная доставка уже проверенного полного ответа, не provider token streaming. Сохраняются NDJSON v1/JSON, durable history/CAS, receipt/accounting/authority и транспортные границы DOC8/11/14.

Полная superseding редакция26.10.2026 от DIP-TASK-42 поверх свежей серверной базы v4. Новое явное поручение владельца supersedes прежние no-estimate/no-auto/button-only ограничения только в указанной области. Предыдущие authoring/transcription/FAIL/UNKNOWN записи остаются в неизменённых прежних файлах и серверной истории; прежние пять pending proposals discarded как рассмотренные-superseded, не исправленные задним числом. Это SOURCE-BOUNDED PROPOSAL, NOT APPLIED и не deployed/native/provider/semantic/privacy/billing acceptance. APPLY HOLD до нового coordinator source GO/deploy. Принятые задачи и родители не переоткрываются.

## Рабочая timeout-редакция27.10.2026 — НЕ ПРЕДЛОЖЕНА
Полное working body поверх прочитанной DIP-DOC-15 v5, источник DIP-TASK-42. Local observation UTC: 2026-10-27T05:58:55.652779Z. Авторские source изменения ещё координируются; финальный freeze/independent GO/actual deploy этой lane не подтверждены. Это НЕ pending delta, не approved/applied contract и не deployed/native/provider acceptance. APPLY HOLD до независимого source GO, actual deploy и отдельного coordinator APPLY GO. Исторические26.10 authoring paragraphs ниже сохранены как история, не как текущий статус этой рабочей редакции.

## Requirements

### Requirement: Ручной чат текущего владельца и отчёта
Интерфейс SHALL начинать новую генерацию только по явному нажатию Send после видимого краткого раскрытия передачи вопроса и очищенного контекста текущего авторизованного scan, считая это одноразовым согласием без отдельного checkbox и сохраняя серверные consent/context/policy guards.

#### Scenario: Открытие и подтверждение
- GIVEN авторизованный завершённый отчёт и раскрытые текущие условия
- WHEN пользователь открывает чат и явно отправляет вопрос кнопкой Send без промежуточного checkbox
- THEN открытие только читает контекст/историю/usage; нажатие разрешает ровно этот запрос при свежих reportVersion, policyVersion, epoch/revision и mutationId, серверный consent payload сохраняется; stale preflight требует обновить раскрытие и нажать заново, mount/focus/reconnect/error не вызывают генерацию или retry.

#### Scenario: Недоступная генерация
- GIVEN генерация выключена либо настройки, согласие или текущий binding неприменимы
- WHEN пользователь обращается к чату
- THEN новая генерация запрещена; разрешённое чтение подтверждённой истории и отдельное сохранение пользовательского решения не подменяются вызовом модели.

### Requirement: Честная согласованная framed delivery
Сервер SHALL предоставлять opt-in NDJSON v1 на существующем POST `/api/v1/browser/scans/:scanId/llm/chat` как доставку завершённого ответа, сохраняя прежний JSON режим и отдельную сводку.

#### Scenario: Negotiation
- GIVEN запрос к существующему chat endpoint
- WHEN Accept выбирает `application/x-ndjson`, прежний JSON режим либо неподдерживаемое представление
- THEN поддержанный NDJSON выбирается явно, JSON остаётся доступным с безопасным error payload, неподдерживаемый Accept отклоняется до provider admission; новый endpoint и native token streaming не имитируются. Расширение error allowlist требует совместимого строгого клиента; старый клиент, понимающий только LLM_UNAVAILABLE, может fail-closed отвергнуть новые коды и не объявляется wire-compatible без проверки.

### Requirement: Проверенный успех до первого frame
Сервер SHALL формировать успешный поток только после проверенного receipt данной попытки, его durable учёта, полной проверки ответа/источников и durable commit подтверждённого turn.

#### Scenario: Успешная доставка
- GIVEN текущая допущенная попытка с проверенным полным ответом и сохранённым turn
- WHEN начинается NDJSON delivery
- THEN последовательность usage → citation → delta → done связана с одной версией протокола, mutation/turn, scan/digest/platform/reportVersion, epoch/revision и последовательными seq/index; provider остаётся `stream:false`, usage обозначает server-validated provider-reported данные, не invoice proof.

### Requirement: Ошибка только с доказанным состоянием попытки
Сервер SHALL различать ошибку с принятым receipt текущей попытки и ошибку без него, не выводя usage из прошлых counters, исключений или другого запроса.

#### Scenario: Accepted receipt и невалидный ответ
- GIVEN текущий receipt durably принят, но ответ невалиден и exact admitted turn безопасно перешёл в failed
- WHEN свежие проверки разрешают delivery
- THEN передаются только usage seq0 и безопасный error seq1 без citation/delta/done или невалидного содержимого; учтённые расходы не отменяются.

#### Scenario: Receipt отсутствует
- GIVEN текущая admitted попытка доказанно завершилась failed без accepted receipt
- WHEN свежие проверки разрешают delivery
- THEN передаётся только безопасный error seq0 с receipt unavailable, без fabricated zero или заимствованного usage.

#### Scenario: Admission либо доказательство failed head отсутствует
- GIVEN запрос не допущен либо exact pending/failed state и текущие полномочия не подтверждаются
- WHEN происходит ошибка
- THEN безопасный JSON отказ до заголовков либо прекращение уже начатой доставки не подменяются выдуманным framed outcome; различие JSON и framed delivery сохраняется.

### Requirement: Свежая authority каждого write
Сервер SHALL повторно проверять trusted session/access, report/policy и exact durable history head непосредственно при заголовках, каждом frame, end и после ожидания drain.

#### Scenario: Отзыв доступа во время backpressure
- GIVEN доставка ждёт drain
- WHEN сессия, политика, report или epoch/revision изменяются
- THEN последующий приватный write запрещён и соединение завершается без stale success/error disclosure; check-before-await не считается разрешением будущего write.

### Requirement: Конечные транспортные границы
Доставка SHALL ограничиваться 8192 UTF-8 bytes на строку, 196608 bytes суммарно, 52 frames с резервом terminal error, 1024 bytes на delta и абсолютным сроком 5000ms, сохраняя общую ёмкость 1 owner / 8 global до завершения или прекращения доставки.

#### Scenario: Лимит, stalled drain или finish
- GIVEN полный план слишком велик либо сокет не завершает drain/finish
- WHEN достигнут соответствующий предел
- THEN нет неограниченного буфера или ожидания; cleanup освобождает lease ровно один раз, не сбрасывая settled usage и не создавая повторный provider call.

### Requirement: Строгая клиентская сборка без partial publication
Клиент SHALL публиковать новый ответ только после bounded fatal-UTF8/LF разбора, правильных tuple/nonce/seq/index/count, done и чистого EOF, полной проверки ответа и свежего подтверждения того же полного turn в durable истории.

#### Scenario: Повреждённый или оборванный поток
- GIVEN неизвестный frame, несовместимый binding, дубликат, превышение byte/count, error, отсутствие LF/done/EOF или лишние данные после terminal
- WHEN клиент разбирает ответ
- THEN ответ не публикуется и запрос не повторяется автоматически; промежуточные delta не передаются в rich Markdown, copy или навигацию citations.

#### Scenario: Проверенная завершённость
- GIVEN полный success stream и свежие context/history/usage
- WHEN текущий сохранённый turn совпадает по question, reply, источникам и финальной revision
- THEN появляется подтверждённый по binding русскоязычный ответ по сохранённым фактам, без навязанного ярлыка гипотезы; несовпадение не превращается в optimistic success, а schema/receipt checks не доказывают семантическую истинность текста.

### Requirement: Изоляция отмены и устаревших callbacks
Интерфейс SHALL отменять ожидание и блокировать публикацию при смене scan, пользователя, поколения сессии или snapshot, явной отмене и конечном timeout, включая transport callbacks, игнорирующие abort.

#### Scenario: A → B → A и timeout
- GIVEN запрос для A ещё выполняется
- WHEN пользователь меняет scope либо истекает timeout и поздний callback возвращается
- THEN старая беседа, согласие, receipt и ответ не восстанавливаются в новом scope; generation POST ограничен105s и вся generation operation120s по общему timing-контракту DOC8; отдельные read/decision requests сохраняют40s и их panel operations45s; отмена не означает refund или доказанную отмену уже начатой передачи провайдеру.

### Requirement: Инертный Markdown и точный code fallback
Интерфейс SHALL отображать разрешённый окончательный Markdown без raw HTML, исполняемых URL, изображений, Mermaid и непроверенных plugins/highlighter, используя лениво загружаемый renderer и точный plain-text fallback для опасного либо незавершённого текста.

#### Scenario: Незакрытый fence и опасная разметка
- GIVEN незакрытый fence, включая list/quote containers, script, raw HTML или javascript URL
- WHEN текст проверяется и отображается
- THEN ничего не исполняется и небезопасная ссылка не активна; незавершённый/опасный текст остаётся инертным, copy сохраняет исходный текст, а загрузка renderer не включает подсветку или исполнение кода.

#### Scenario: Завершённый code block
- GIVEN разрешённый законченный code block
- WHEN пользователь копирует код
- THEN копируется точный текст, результат copy сообщается отдельно от подписи кнопки; syntax highlighting остаётся выключенным до отдельной проверки.

### Requirement: Авторизованные источники и сохранный отчёт
Интерфейс SHALL проверять citation по finding ID, категории и binding авторизованного отчёта независимо от текущей UI страницы, сохраняя scanner coverage/findings отдельно от состояния чата.

#### Scenario: Исторический источник и другая страница
- GIVEN citation относится к последующей странице либо к прежней версии отчёта
- WHEN отображается ответ
- THEN текущий источник проверяется по доступным проекциям всех нужных страниц, прежний tuple остаётся historical/unresolved и не привязывается к новому отчёту только по совпавшему ID.

#### Scenario: Ошибка или квота
- GIVEN scanner report уже показан
- WHEN chat/context/usage недоступны, квота исчерпана, получен error-only stream или пользователь отменяет запрос
- THEN исходные findings и coverage остаются доступны; безопасное сообщение не показывает raw диагностику, фиктивный ответ или нулевой неизвестный usage и не объявляет непроверенное безопасным.

### Requirement: Конечные provider errors в JSON и NDJSON v1
Сервер SHALL передавать новый provider failure только как валидный конечный error payload той же доказанной failed-попытки, сохраняя receipt semantics, tuple, seq, authority checks и transport ceilings.

#### Scenario: Типизированная ошибка с receipt либо без него
- GIVEN exact admitted turn durably failed и имеется validated provider failure текущей попытки
- WHEN строится error frame
- THEN errorCode входит только в LLM_PROVIDER_RATE_LIMITED, LLM_PROVIDER_AUTH_FAILED, LLM_PROVIDER_UNAVAILABLE; generic LLM_UNAVAILABLE без metadata остаётся допустимым. Необязательный providerFailure содержит только kind, upstream integer status300..599 и допустимый retryAfterSeconds. При accepted receipt перед ним usage seq0, error seq1; без accepted receipt только error seq0 с receipt unavailable. Citation/delta/done/content отсутствуют, HTTP200 NDJSON не означает generation success. Error metadata не persist-ится как ответ модели и не создаёт новый history flow.

#### Scenario: Строгая согласованность классификации
- GIVEN providerFailure присутствует
- WHEN проверяются status, kind и errorCode
- THEN upstream429/503 допускают только kind=rate_limited и LLM_PROVIDER_RATE_LIMITED; upstream401 — только auth_failed и LLM_PROVIDER_AUTH_FAILED; остальные300..599 — unavailable и LLM_PROVIDER_UNAVAILABLE. rate_limited включает busy503, не доказывает точную причину отказа/лимит аккаунта. Unknown вложенные поля, несогласованные code/kind/status, строковые/дробные/неfinite значения и raw диагностика отвергаются. Без доказанного upstream status metadata не выдумывается.

#### Scenario: Retry hint и различие JSON transport
- GIVEN валидная rate_limited metadata и необязательный retry hint
- WHEN передаётся failed JSON либо framed delivery
- THEN retryAfterSeconds только integer0..86400 и только для rate_limited; исходный Retry-After разбирается по bounded seconds/HTTP-date правилам DOC16, malformed hint отсутствует,0 не означает autoresend. Для JSON rate_limited HTTP status429/503 совпадает с upstream, auth_failed возвращает HTTP503, unavailable с metadata — HTTP502; при JSON429/503 и наличии hint заголовок Retry-After равен body seconds. Framed delivery может оставаться HTTP200 и передаёт подсказку в terminal frame без обещания HTTP Retry-After. Старый generic LLM_UNAVAILABLE остаётся без providerFailure.

#### Scenario: Неизвестное потребление и повтор
- GIVEN failed admitted attempt имеет receipt unavailable либо позднюю accounting observation
- WHEN UI показывает категорию/числовой status/негарантированную подсказку ожидания
- THEN unknown usage не становится0, HTTP отказ не authorizes refund/reset, failed content не публикуется. UI предлагает сначала обновить историю; новая генерация возможна только отдельным явным действием с новым применимым согласием. Нет automatic retry/fallback или новой передачи от reconnect/error/countdown; source scanner report сохраняется.

### Requirement: Русский grounded ответ и честное отсутствие evidence
Система SHALL запрашивать русский человекочитаемый chat reply, объясняющий только разрешённый сохранённый контекст/citations и явно называющий недостаток данных вместо неподтверждённых причин, exploitability, fixed versions или гипотез под видом результатов.

#### Scenario: Вопрос выходит за доступные данные
- GIVEN сохранённый разрешённый контекст не устанавливает ответ, root cause или исправленную версию
- WHEN создаётся новый chat request
- THEN prompt требует прямо сообщить о недостатке данных по-русски, не выдумывать upgrades/mappings/источники; supplied names/versions/CVE/TEMP, keys и binding/citations не переводятся. Counts остаются persisted rows, null остаётся unknown, subset не называется полным report.

#### Scenario: Revision и новая отправка
- GIVEN policy hash включает russian-prose-v4-structured либо показанные условия устарели
- WHEN пользователь отправляет вопрос
- THEN прежний policy hash не разрешает egress; новое раскрытие и fresh context требуют нового явного Send без checkbox, не autoresend. Legacy JSON/wire имена не навязывают hypothesis semantics, native русский/grounded результат всё ещё требует отдельной фактической проверки.

### Requirement: Diagnostic headers failed chat без нового frame
Сервер SHALL использовать для текущего failed chat только optional X-LLM-Failure-Phase/X-LLM-Failure-Reason с закрытыми enum и absence semantics DOC8, не расширяя body/frame schema и не заменяя authority/receipt/accounting.

#### Scenario: JSON и NDJSON отказ
- GIVEN текущий failed outcome имеет factory-bound finite диагностику
- WHEN отправляются headers JSON либо failed NDJSON delivery
- THEN headers ограничены DOC8 enum, raw/private данные не выходят наружу; NDJSON200 остаётся failed по прежнему error frame, body не получает diagnostic payload. При отсутствии допустимой диагностики headers не выдумываются; поздняя ошибка после headers не обещает новых HTTP headers, usage/unknown liability и limits сохраняются.

### Requirement: Немедленно доступный composer при read-only подключении
Интерфейс SHALL позволять вводить черновик вопроса сразу при GET-подключении context/history/readiness и независимо от autoSummary/языкового opt-in, сохраняя ручную отправку и все server admission guards.

#### Scenario: Идёт GET либо генерация ещё недоступна
- GIVEN авторизованная панель чата монтируется или читает context/history/sources/usage/readiness
- WHEN пользователь печатает вопрос до окончания чтения
- THEN textarea доступна; Send остаётся disabled до свежих согласованных context/history/CAS/readiness и валидного текста; usage/quotas повторно проверяются при отправке, их чтение не доказывает доступность модели. Ни GET, ни ввод, ни autoSummary/ru preference не отправляют вопрос; только явный Send создаёт одноразовый consent. Во время chat/decision mutation ввод может блокироваться, scope change отменяет stale draft/callback. Прямая подписка и свежая identity preference snapshot ограждают callbacks при Save/отзыве; explicit chat/history не требуют autoSummary либо ru флага, но старый snapshot не разрешает публикацию после изменения настроек.

#### Scenario: Автоматика другого контура
- GIVEN владелец разрешил summary/translation в account settings
- WHEN сводка или открытый advisory автоматически обрабатываются
- THEN chat не получает автоматических вопросов/ответов и не требует включения autoSummary; ручные history/decision возможности остаются отдельными. Structured public provider JSON определяется DOC8, но success/error JSON/NDJSON, durable turn/receipt/CAS/authority и transport ceilings этого документа не меняются.

### Requirement: Pending chat grace зависит от admission policy timeout
Сервер SHALL задавать recovery deadline нового pending chat head как begin + max(40000ms, policy.timeoutMs + 10000ms), не расширяя provider execution deadline, reservation/receipt window или replay authority.

#### Scenario: Public90 и legacy30
- GIVEN новый pending head допущен с policy.timeoutMs90000ms либо legacy<=30000ms
- WHEN проверяется pending expiry во время valid generation
- THEN grace равен100000ms для public90 и40000ms для legacy<=30; на прежней отметке40s public90 работа не становится expired только по времени. Begin-time/current-head CAS, access/session/report/policy guards и recovery predicates остаются обязательными; после deadline применяется прежний guarded recovery, не автоматический replay/resend. Existing stored deadlines не переписываются, DB migration не нужна, unknown dispatched consumption не refund.

## Non-goals
- Native provider token streaming, output cache и экономия provider calls не реализуются этим контрактом.
- DIP-DOC-14 остаётся authority для durable owner+scan памяти, CAS, mandatory context, private fingerprints и prepared-context cache; DIP-DOC-11 — для quota/accounting. Сводка DIP-DOC-8/9 не переписывается.
- Приёмка исходных критериев TASK16 использует проверенную реализацию, controlled cookie/Nest/SQLite/adapter evidence и frontend/browser evidence с synthetic transport. Она не является подтверждением production nginx/main topology, initialized native history store, доступности/биллинга/privacy реального провайдера или сохранности старых данных. Новое error расширение от TASK42 не пересматривает эту историческую приёмку.
- Native activation требует отдельной проверки topology/init/ingress и разрешения оператора; принятие документа ничего не активирует. Исторические STOP/HOLD сохраняются как датированные факты; новое owner authorization H7 заменяет прежний STOP только в явно разрешённом scope. Spec lane не выполняет provider/browser/lifecycle операции.
- Владелец 2026-10-16 снял оставшиеся ручные UI/SR/keyboard/visual проверки как условие закрытия. Это waiver, не запись manual PASS и не снятие security/runtime требований.
- Не новый endpoint/history store/migration, не paid route, не изменение accepted task status/content/closure и не source-review/provider-quality PASS.

## Исторический review и последующее применение
Следующий раздел сохранён из серверной базы как историческое authoring evidence, не текущая policy или source/runtime GO. Текущая revision требований выше — russian-prose-v4-structured; новый APPLY HOLD не снят.

Сравнены актуальные DOC15v2/DOC16v2/DOC8v3/DOC9v2 и doc/source-TASK42 proposed deltas. Новое error wire расширение реально присутствует в frozen source: history delivery использует failure payload, browser strict enum расширен; это не только улучшение текста UI. Публикация нового error формата требует проверки paired backend/frontend candidate, не обещания совместимости старого strict клиента. Accepted success/receipt/accounting/authority/transport правила сохранены.

H7 exact work540f464b-7984-41ae-96f5-c2a16529ce8d / agent h7-spec: только read-only source/spec inspection, новые public-final-spec-* файлы, validation/proposal и разрешённые progress comments. Tests/provider/lifecycle/keys NOT_RUN. Source GO и фактическая provider/ru quality/preservation квалификация принадлежат координатору/другим участникам. APPLY HOLD до отдельного coordinator approval после source GO; перед apply перечитать policy/full current doc/delta/base, не применять stale replacement. Source данного amendment — DIP-TASK-42, не принятая DIP-TASK-16; task statuses/content/progress/closure и исторические applied revisions не меняются.
