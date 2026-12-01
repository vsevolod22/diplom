# Batch27 — подготовленные amendments для существующих DOC8/9/14/15/17

## Purpose
Подготовить source-grounded OpenSpec additions без изменения прежних документов и исторических receipts. **Этот файл НЕ full-body replacement и НЕ payload для propose_doc_delta.** Для регистрации каждого предложения нужно перечитать полный current doc, сохранить его целиком, добавить только соответствующий раздел ниже, validate_spec полного результата и list_doc_deltas по doc/source перед proposal. Нельзя заменить существующий документ этим файлом или одним разделом. Source mapping запрошен у координатора; зарегистрированных delta IDs этот файл не утверждает.

Прочитанные базы: DIP-DOC-8 v13, DIP-DOC-9 v13, DIP-DOC-14 v6, DIP-DOC-15 v9, DIP-DOC-17 v2. Proposed lists по каждому документу и TASK42/TASK55 пусты на момент подготовки. Component/ref sets не меняются. Run2c7679dd-b879-4303-92d3-dd489f465d81, HEAD472246e с dirty/concurrent source. Live e412479434bb16f97b1d7e4043214eb2/schema4 — handoff, не проверка docs lane. Новый batch НЕ deployed/native accepted. Все будущие дельты только proposed, никакого apply/approve/task closure.

## Requirements

## Target DIP-DOC-8 v13 — summary lifecycle и publication

Применимость: после отдельного coordinator reconciliation эти additions supersede лишь прежнюю rollback-probe как admission mechanism новой held generation и недостаточную postcommit deadline границу. Retention, provider-specific DOC17 applicability, consent, sanitization, source validation, accounting и исторические PASS/FAIL/UNKNOWN сохраняются. Исторические source/deployed authoring labels не делают новый batch deployed. Полный storage/migration контракт — target DOC14 ниже.

### Requirement: Held summary admission прежде quota и actual send
Сервер SHALL для новой public summary удерживать schema5 owner+scan storage reservation до quota admission и actual guarded provider send, сохраняя token/deadline и свежие session/access/report/policy fences.

#### Scenario: Storage отказ до внешней попытки
- GIVEN новый запрос имеет применимое согласие, но69632-byte slot не помещается либо schema не5
- WHEN выполняется summary admission
- THEN quota reserve/provider send не происходят, прежняя summary/history не вытесняются; нет fallback на rollback-only probe или volatile result. Проверка до credential lookup не заменяет actual-send fence после accounting dispatch и synchronous quota wait.

#### Scenario: Неизвестный исход после dispatch
- GIVEN actual dispatch notification уже произошла
- WHEN generation отказала, прервана или её результат неизвестен
- THEN storage hold сохраняется до отдельно допустимого explicit same-scope expiry acquisition; released-only cleanup до dispatch не переносится на этот случай. Accepted receipt/unknown liability не refund/reset, нет resend/repair/posttranslation; held storage не является quota receipt или общей cross-database transaction.

### Requirement: Исходный deadline сохраняется после durable commit
Сервер SHALL отвергать success publication generating POST при Date.now()>=original expiresAt после synchronous commit/finalization и непосредственно после final durable reread перед HTTP action, независимо от timer scheduling и cleanup.

#### Scenario: Commit успел а публикация опоздала
- GIVEN validated summary FULL committed, но compaction/finalization либо поздний publication callback пересёк исходный expiry
- WHEN POST пытается вернуть или записать success
- THEN generation action не выполняется, выдаётся безопасный LLM_REQUEST_ABORTED с factory-bound deadline/timeout; committed ordinary result и receipt/liability сохраняются. Fresh authorized current-policy GET может вернуть exact durable result без generation deadline от прежнего POST, quota/provider call или повторной генерации.

## Target DIP-DOC-9 v13 — honest current UI и recovery meaning

Применимость: дополнить существующие source/owner/session/policy guards, не менять порядок scanner-first layout, completed-only summary/translation, ручной chat Send, paid disclosure или historical receipts. Технический предел storage не объясняется размером вопроса без evidence.

### Requirement: Исторический summary результат не равен current-policy доступности
Интерфейс SHALL отличать сохранность исторического результата от его доступности по свежему summary GET с текущим policy binding.

#### Scenario: Policy изменилась после старой успешной summary
- GIVEN source-budget revision входит в новый policy hash, а прежний результат относится к старой policy
- WHEN fresh passive GET вернул exact404 LLM_SUMMARY_MISSING
- THEN UI не показывает старый cached result как текущий, не сообщает доказанную потерю данных и не считает404 доказательством сохранности старой строки. Нет обхода policy, очистки attempt marker или autoretry; только отдельная первоначальная generation по прежним applicable opt-in/marker/fresh guards, не replay или waiver storage fault.

### Requirement: История чата при обновлении честно ограничена подтверждённым scope
Интерфейс SHALL при same-scope read показывать только предыдущую подтверждённую историю с явной пометкой устаревания и блокировать Send, подготовку повтора и сохранение решения до свежей проверки.

#### Scenario: Refresh против смены identity
- GIVEN у текущей mounted session/report есть confirmed snapshot и начато чтение
- WHEN read ещё ожидается либо получены contradictory binding/epoch/policy, read failure или смена session/report
- THEN во время совместимого pending read допускается лишь помеченный previous snapshot; contradiction/failure/scope change очищает его и stale callback не восстанавливает приватные данные. Отмена read останавливает локальное ожидание, не отменяет прежний provider запрос; GET не создаёт POST и не заменяет consent.

## Target DIP-DOC-14 v6 — held storage и explicit schema4→5

Применимость: только после отдельного apply these requirements supersede «held schema не поставлена», прежний summary rollback-probe admission и schema4 как достаточную версию новой generation. Сама оставшаяся `assertSummaryWritable` probe по-прежнему НЕ reservation. Исторический3→4 contract, passivity, validated-empty accounting, owner/global bounds и existing history/CAS/accounting сохраняются. Не переименовывать schema4 live в5.

### Requirement: Явная version-only history4→5 миграция
Операторский механизм SHALL выполнять переход existing validated history4→5 только отдельным явным действием с остановленными writers, сохранёнными B0/B1 и independent typed preservation proof до serving нового API.

#### Scenario: Узкий transition и отдельно исторический3→4
- GIVEN исходная authority4 прошла schema/integrity/FK/record validation и migration отдельно разрешена
- WHEN выполняется FULL IMMEDIATE transition
- THEN меняется только user_version4→5, без изменения schema objects, typed rows/rowids/content/hash/incarnation/epochs/revisions/padding, auth/ledger/quota; file/directory sync следуют проверке. Constructor не upgrades, initialize создаёт5 только явно; исторический migrateSummarySchema остаётся3→4 и не chains to5. Static valid5 no-op не разрешает replay deploy-helper или новое4→5 receipt; malformed/missing/unknown/3 input для нового перехода отказывает.

#### Scenario: Ordinary read4 и held mutation5
- GIVEN новый binary открыт на compatible3/4/5 без автоматической миграции
- WHEN выполняются ordinary summary GET, held generation или readiness
- THEN ordinary summary4 может читаться с прежними current bindings, но held acquire/guard/release/write требуют fresh5; readiness не мигрирует и не объявляет4 готовой к held generation. Прежние3/4/5 passive history paths сохраняют validation без recovery; old4 binary поверх5 не считается совместимым rollback.

### Requirement: Реальный held slot без расширения storage ceilings
Система SHALL до summary quota reserve выделять и удерживать ровно69632 encoded UTF-8 bytes для owner+scan, включая scoped checksum, UUID token, scanId, finite deadline и previous ordinary result, с прежними logical/physical caps.

#### Scenario: Допуск и сохранение предыдущей summary
- GIVEN healthy schema5 и deadline в пределах120000ms от acquisition
- WHEN slot проходит owner/global/physical admission
- THEN сохраняется реальная allocation до completion; response≤65536, global≤64/2097152bytes, owner≤8/262144bytes, history DB≤8388608, sidecars≤16777216 и free floor≥134217728 остаются прежними. Previous unpadded bytes сохраняются exact; у padded ordinary row можно снять только allocation trailing whitespace перед nesting с сохранением результата/recomputed hash. Escaping overflow отказывает до quota/send без truncation или удаления previous result; наличие count allowance не гарантирует byte allowance.

### Requirement: Token-bound equal-size completion и пассивная expiry
Система SHALL завершать допущенную summary equal-size UPDATE существующего held row под fresh token/deadline и authority fences, с FULL commit до освобождения owner lifecycle и HTTP success.

#### Scenario: Completion и optional shrink
- GIVEN current owner/scan/token/deadline допускают validated result
- WHEN запись завершается
- THEN нет нового INSERT либо повторного owner-capacity admission; deadline повторно проверяется после synchronous UPDATE, commit завершён до optional compaction. Shrink failure оставляет readable padded ordinary result после reopen, не missing/hold. Postcommit service/publication deadline остаётся обязательным по DOC8; capacity hold не гарантирует успех при corruption, stale authority или power loss.

#### Scenario: GET и stale cleanup
- GIVEN slot активен либо expired и содержит previous ordinary result или null
- WHEN GET/startup либо cleanup старого token выполняется
- THEN GET раскрывает лишь current-policy validated previous result либо healthy miss без token, reclaim или mutation; startup не recover. Only explicit same-scope acquisition может reclaim expired slot. Старый token release/finish не удаляет replacement/new token/committed result; storage expiry не refund/cleanup accounting liabilities. Pre-dispatch release может восстановить previous, cleanup failure conservatively оставляет hold.

### Requirement: Prospective recovery не расширяет authority старого attempt
Будущий квалифицированный coordinator recovery SHALL разрешать только заранее sealed v5-committed-prestart checkpoint с новой эксклюзивной OS lease после освобождения предыдущей и независимым current=B1 доказательством.

#### Scenario: Разрешён только проверенный prestart suffix
- GIVEN исходный supervised attempt имеет exact checkpoint/engine journal, sealed B0/B1, migration completion/helper removal, те же source/config/recipe/images/daemon/volumes/namespace/control identities и все writers stopped без pending dispatch/start/publication
- WHEN отдельно разрешённая recovery заново проверяет authority и typed4→5 proof
- THEN продолжается только validated forward suffix без migration/build replay, overwrite B0/B1 или старта old4. Plan не является apply authority/current-store proof. Release OS lease не достигается удалением inode lock; timestamp expiry не доказывает прекращение предыдущего executor.

#### Scenario: Нет prospective evidence или уже стартовали writers
- GIVEN old attempt без checkpoint, unknown helper/dispatch, любой start/publication submission, running writers, source drift либо уже начатая recovery
- WHEN запрашивается continuation
- THEN HOLD и evidence сохраняются без backfill, rerun migration, downgrade, stale snapshot restore или ручного удаления lock. Late-phase recovery требует отдельной квалификации; source presence/один prestart PASS не объявляются универсальным recovery/deployment GO.

## Target DIP-DOC-15 v9 — whole citations, finite diagnostic, manual retry UX

Применимость: расширяется лишь per-source budget вместо старого2048, не aggregate/transport/completion allocation; дополнительный header уточняет прошлое ограничение «только два», не body/frame protocol. Historical failures/turns/waivers не переписываются. DOC17 OpenAI prose/schema/paid consent остаются обязательны.

### Requirement: Полные immutable citations в общем bounded budget
Система SHALL принимать citation как полный server-derived sanitized finding с exact report binding при serialized UTF-8 размере≤7650 bytes на объект и сумме объектов≤65536 bytes, сохраняя maximum32 и OpenAI maximum3 без truncation/подмены evidence.

#### Scenario: Все возможные subsets проходят до dispatch
- GIVEN immutable prepared report содержит mandatory и optional findings
- WHEN подготавливаются новый chat, manual decision, durable head или framed/browser response
- THEN один contract проверяет каждый полный source и worst permitted citation subset до reserve/send; mandatory overflow отказывает без silent drop, optional reduction остаётся deterministic с omissions. Array punctuation отдельно входит в completion proof;8192-byte line включая LF,196608 total,52frames,1024 delta,5s delivery и102400 completion padding не увеличиваются. Старые admissible≤2048 sources читаются без rewrite, но old reader не объявляется compatible с новыми большими citations.

### Requirement: Конечная content predicate без раскрытия rejected ответа
Сервер SHALL выдавать optional X-LLM-Content-Predicate только из закрытой привязки текущей ошибки content/invalid_content с first-cause preservation.

#### Scenario: Одиннадцать значений и отсутствие metadata
- GIVEN текущая ошибка factory-bound либо произвольная forged ошибка
- WHEN headers формируются или переносятся между ошибками
- THEN допустимы только chat_shape/chat_binding/chat_citation_type/chat_citation_count/chat_citation_duplicate/chat_citation_unknown/chat_source_bytes/chat_sources_bytes/chat_text/chat_text_length/chat_narrative. Forged properties, raw text и другое phase/reason не создают predicate; prior deadline/другая причина не переименовывается. Body/NDJSON, receipt и unknown liability неизменны, rejected prose/IDs/secret fragments не сохраняются как diagnostics.

### Requirement: Failed turn не выдумывает причину и повтор не отправляет
Интерфейс SHALL различать pending/completed/failed/cancelled/interrupted по durable state и при отсутствии сохранённой причины явно сообщать это вместо догадки о provider ошибке, стоимости или возможности безопасного retry.

#### Scenario: Подготовка нового вопроса после failed turn
- GIVEN fresh guards допускают действия и показан failed/cancelled/interrupted turn без confirmed reply
- WHEN пользователь выбирает подготовку повтора
- THEN копируется только исходный вопрос в draft с focus; новое отдельное Send требует fresh context/history/CAS/consent/readiness и может быть платным. Нет POST от подготовки/GET/reload/focus, старый failed turn не удаляется; статус не доказывает zero spend/refund. Pending не предлагает повтор, read/generation cancellation означает остановку ожидания, не гарантированную остановку внешней работы.

## Target DIP-DOC-17 v2 — policy binding и scoped acceptance

Применимость: сохраняются все семь исходных requirement identities, весь provider/secret/rates/uncapped/prose/receipt contract и отдельные исторические summary/chat PASS. Новый source/deployment/native increment ими не принят. Model/caps/consent не меняются из-за documentation.

### Requirement: Chat-source budget входит в общую OpenAI policy identity
Система SHALL связывать OpenAI policy version с полной immutable-full-citations-aggregate-v2 revision, citationBytes7650 и sourcesBytes65536 вместе с settings, обоими prompts и обеими полными response schemas.

#### Scenario: Изменился citation contract
- GIVEN старая policy не содержала новый source budget либо одно из его значений изменилось
- WHEN строится новый context или проверяется старое согласие/сохранённая summary
- THEN old grant не разрешает новый dispatch, нужен fresh paid disclosure/применимое явное consent. Exact current-policy summary GET может дать healthy404 несмотря на сохранённые old bytes; GET не retags result и не генерирует. Provider/model/uncapped/null semantics, request/token/transport bounds и paid/unknown liability остаются прежними; structural chat prose≤600chars/citations1–3 не расширяется shared32.

### Requirement: Историческая preservation и новая native acceptance независимы
Команда SHALL подтверждать historical summary/failed-turn/accounting preservation отдельно от current-policy result availability и отдельно от нового bounded native summary/chat success.

#### Scenario: Current endpoint не доказывает старую строку
- GIVEN новая policy даёт exact LLM_SUMMARY_MISSING, а локально имеется только predeploy DTO hash
- WHEN решается вопрос о новой paid acceptance
- THEN hash/404 не выдаются за postdeploy raw-row preservation proof и не открывают bypass. Нужен independently qualified authoritative preservation receipt/interface или HOLD. Один новый отдельно разрешённый summary затем chat с fresh current consent — новый сценарий, не исправление old evidence, не право удалить failed turns/unknown liabilities или переиспользовать spent attempt.

#### Scenario: Source GO при live schema4
- GIVEN code/review615 и independent616 deadline regression успешны в своём scope, но live handoff остаётся e412479434bb16f97b1d7e4043214eb2/schema4
- WHEN docs или harness lane завершаются
- THEN batch27 не объявляется deployed/native accepted, historical separate summary/chat PASS не превращаются в combined current journey PASS. Требуются final frozen-source independent security, migration/recovery qualification, coherent deployment и отдельный paid/native GO; estimates не invoice и source/mocked success не public production readiness.

## Evidence и незавершённая регистрация

Source anchors и acceptance checklist: `docs/batch27-acceptance-release.md`. Read artifacts601/605/607/609/610/612/614/615/616/617; их tests/GO атрибутированы авторам, не запускались этой lane. Исторический611 deadline P2 cleared615/616;609 capture gap addressed replacement617, но404 gate остаётся. Deployment source moving: повторное чтение CLI/core подтверждает supervisor/recover wiring; ранний unwired snapshot superseded. DIP-ARTF-620 даёт27/27 supervisor/early-negative,87/87 migration,1/1+2/2 focused adapter; full adapter timeout60s и full eligible recovery остаются qualification gaps. Эти additions намеренно не обещают qualified end-to-end recovery. Batch27 ui_tests сообщает103/103 scoped PASS; acceptance lane —32/32 synthetic, но adapterQualified=false/native NOT_RUN.

До регистрации source mapping должен быть подтверждён координатором, затем full-body сборка на свежих базах и validation. Не выдавать validation этого amendment pack за validation/создание пяти full-body deltas. Не создавать дубликаты если другой автор уже зарегистрировал соответствующие deltas; pending/approved body не переписывать. No apply/no closure.
