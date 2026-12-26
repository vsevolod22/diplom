# OCI / VISION: от кнопки «Запустить проверку» до отчёта

**Что будет, если я закрою вкладку, а автор образа обновит тег `latest`?** Если сервер уже подтвердил запуск, задание останется в SQLite. Обработчик проверит ту версию образа, которую сервер закрепил при приёме запроса. После входа можно снова открыть проверку по её номеру.

[Устный доклад](#доклад-на-полторы-минуты) · [Маршрут по файлам](#маршрут-по-файлам) · [Таблицы SQLite](#5-что-связывает-записи-в-sqlite) · [Разбор отчёта](#как-читать-частичный-отчёт) · [Вопросы на защите](#вопросы-на-защите) · [Семь автономных тестов](#семь-автономных-тестов)

## Доклад на полторы минуты

Представьте, что я хочу проверить образ Alpine, прежде чем запускать его на сервере. Образ — это файлы программы, её зависимости и настройки запуска. Для анализа запускать саму программу не требуется.

**Сначала открою [browser-scans.controller.ts](../../server/api/src/scans/browser-scans.controller.ts#L226-L239).** Сюда попадает запрос из браузера. Сервер определяет пользователя по сессии, проверяет его доступ и выясняет, какую версию образа он выбрал. Тег `latest` может указывать на разные сборки. Поэтому сервер запоминает цифровой отпечаток конкретного манифеста — `digest`.

**Затем [ledger.ts](../../server/api/src/ledger/ledger.ts#L632-L661).** В одной транзакции сервер сохраняет проверку и ставит её в очередь. Пользователь получает номер `scanId` и ответ `202 Accepted`. В этот момент работу уже приняли, а результаты ещё могут быть не готовы.

**Теперь [outbox-consumer.ts](../../server/api/src/worker/outbox-consumer.ts#L355-L429).** Отдельный процесс забирает задание на ограниченное время. Он проверяет выбранные настройки, ищет признаки секретов, составляет список пакетов и сверяет версии с базой известных уязвимостей. По мере работы он сохраняет промежуточные результаты.

**Наконец, [scan-report-reader.ts](../../server/api/src/scans/scan-report-reader.ts#L57-L80).** Когда браузер узнаёт об изменении статуса, он запрашивает актуальные данные. Сервер проверяет владельца и возвращает нужную страницу отчёта.

Откроем [учебный отчёт Alpine](https://diplomchik-doker.ru/demo/scans/partial-demo). Из трёх проверок результат дала одна. Есть возможный секрет высокой опасности, а про уязвимости пока ничего сказать нельзя. Так видно, почему сначала важно посмотреть, **что удалось проверить**, и только потом считать находки.

## Маршрут по файлам

Пример ниже — запуск из браузера под своей учётной записью для публичного образа Docker Hub. Отчёт принадлежит этому пользователю. В схеме показан один возможный порядок событий при действующей сессии и доступных проверках. Обработчик может забрать задание ещё до того, как браузер откроет подписку.

```mermaid
sequenceDiagram
    participant UI as Браузер
    participant API as NestJS API
    participant Hub as Docker Hub
    participant DB as SQLite
    participant W as Обработчик
    UI->>API: POST …/images/eligibility
    API->>Hub: Проверить доступность образа
    Hub-->>API: Метаданные образа
    API-->>UI: Выбор допустим
    UI->>API: POST /api/v1/browser/scans
    API->>Hub: Запросить индекс или манифест
    Hub-->>API: Описание доступных вариантов
    API->>Hub: Получить данные варианта linux/amd64
    Hub-->>API: Манифест и конфигурация
    API->>DB: Одна транзакция — scans, outbox, событие queued
    API-->>UI: 202 Accepted и scanId
    UI->>API: GET …/:scanId/events — подписка SSE
    W->>DB: Забрать задание на время, записать running
    DB-->>W: Репозиторий, digest, платформа, проверки
    W->>Hub: Получить манифест по digest, конфигурацию и слои
    loop Для каждой выбранной проверки
        W->>DB: Сохранить результат текущей попытки
    end
    W->>DB: Опубликовать отчёт, итоговый статус и событие
    API->>DB: Прочитать события после последнего известного
    API-->>UI: Событие scan по открытому соединению SSE
    UI->>API: GET статуса и нужных разделов
    API->>DB: Прочитать снимок с проверкой владельца
    API-->>UI: Статус и страницы отчёта
```

### 1. Какой запрос уходит из формы

На `/scans/new` [форма](../../src/features/scan-create/useScanCreate.ts#L188-L199) передаёт управление `submitScanCreate`. Если адрес корректен и выбрана хотя бы одна проверка, [задача предварительной проверки](../../src/features/scan-create/model/useCreateEligibility.ts#L172-L208) ждёт две секунды после изменения выбора. Затем клиент может отправить `POST /api/v1/browser/scans/images/eligibility`. На этом этапе [сервер уже обращается к реестру](../../server/api/src/scans/scans.service.ts#L267-L301), но задание ещё не создаёт.

При нажатии кнопки [submitScanCreate](../../src/features/scan-create/model/submitScanCreate.ts#L168-L236) может однократно использовать [положительный ответ моложе 30 секунд](../../src/features/scan-create/model/eligibilityPreview.ts#L32-L50) для того же выбора и сессии. Если требуется перепроверка, форма сначала обновляет доступность. Перед запуском она сохраняет ключ повтора и вызывает [транспорт браузера](../../src/shared/api/scans/httpScanTransport.ts#L216-L230). Если сохранить ключ не удалось, запрос на запуск не отправляется.

Пример тела `POST /api/v1/browser/scans` с вымышленным ключом:

```json
{
  "imageReference": "registry-1.docker.io/library/alpine:latest",
  "scope": "image",
  "checks": ["secret", "sbom", "vuln"],
  "idempotencyKey": "f8ba87f7-46fd-4c41-9784-a932e95d90b5"
}
```

`idempotencyKey` передаётся **в JSON**. [Парсер запроса](../../server/api/src/scans/scan-request.ts#L12-L40) принимает ключ из 8–128 символов `A–Z`, `a–z`, `0–9`, `_`, `-`. [Порядок в массиве](../../server/api/src/scans/scan-checks.ts#L1-L15) фиксирован: `secret`, `sbom`, `vuln`, `config`. Можно выбрать подмножество. Если выбран `config`, обработчик выполнит его первым.

### 2. Где сервер проверяет доступ

Согласно [схеме развёртывания](../../server/deploy/dokploy/README.md#L113-L117), HTTPS обслуживает Caddy. [nginx](../../server/deploy/public-stand.nginx.conf#L391-L403) передаёт запрос в API. [Точка входа NestJS](../../server/api/src/oci/public-image.main.ts#L21-L26) загружает `PublicImageModule`. В [фабрике модуля](../../server/api/src/oci/public-image.module.ts#L65-L72) видно важное для отладки решение: контроллер запрашивает `ScansService`, а получает `PublicImageScansService`.

1. [BrowserScansController.create](../../server/api/src/scans/browser-scans.controller.ts#L226-L239) принимает POST. На этом маршруте nginx удаляет заголовок `Authorization` и ограничивает тело запроса одним КиБ. [browserIdentity](../../server/api/src/llm/browser-identity.ts#L63-L98) проверяет cookie, источник запроса, формат и размер тела, устанавливает владельца `subject` и права.
2. [ScansService.create](../../server/api/src/scans/scans.service.ts#L138-L231) проверяет `scan:create`, допустимость образа и набора проверок, ищет повтор. Для новой работы проверяет лимиты, готовность обработчика и, при выборе `vuln`, [выпуск базы уязвимостей](../../server/api/src/scans/scan-service-database.ts#L14-L45).
3. Получение метаданных занимает время. Перед постановкой в очередь [browserScanSession.guard](../../server/api/src/scans/browser-scan-session.ts#L27-L39) повторно проверяет исходную сессию. Если пользователь успел выйти, задание не появится. Попытка допуска к этому моменту уже могла быть учтена.

В DevTools → Network у запроса на запуск полезно посмотреть код ответа. `401` означает отсутствие действующей сессии, `403` — запрет доступа или недопустимый браузерный запрос. При `429 SCAN_CAPACITY` [контроллер](../../server/api/src/scans/browser-scans.controller.ts#L194-L213) передаёт срок ожидания в заголовке `Retry-After`, например `60` секунд.

### 3. Почему повтор запроса не создаёт второй скан

[ScanAdmission.existing](../../server/api/src/scans/scan-service-admission.ts#L43-L57) ищет ключ **у конкретного владельца** и сверяет отпечаток исходного запроса: ссылка, набор проверок и область проверки.

| Ситуация | Результат |
| --- | --- |
| Ответ потерялся, тот же владелец повторил уже принятый запрос с тем же ключом и параметрами | Сервер вернёт исходный `scanId`. Повторно разрешать тег не требуется. |
| С тем же ключом отправили другой допустимый образ или изменили проверки | `409 IDEMPOTENCY_CONFLICT`. |
| Пользователь намеренно начал новую проверку с новым ключом | Сервер заново проверит допуск и текущую версию образа. |

Два запроса могут прийти почти одновременно. Поэтому [enqueue](../../server/api/src/ledger/ledger.ts#L632-L683) повторяет поиск внутри транзакции. При конфликте [recover](../../server/api/src/scans/scan-service-admission.ts#L60-L82) сверяет первоначальный запрос ещё раз. Это важно, даже если за время обработки тег уже успел поменяться.

### 4. Как `latest` превращается в конкретный образ

[resolveTarget](../../server/api/src/scans/public-image-scans.service.ts#L103-L130) вызывает [inspectPublicImage](../../server/api/src/oci/public-image-inspection.ts#L344-L354). Если тег указывает на индекс с вариантами образа, [selectChild](../../server/api/src/oci/registry-resolver.ts#L38-L60) выбирает единственный подходящий вариант `linux/amd64`. [resolveManifest](../../server/api/src/oci/registry-resolver.ts#L62-L174) проверяет контрольные суммы манифеста и конфигурации. Реестр доступен через [сетевой шлюз](../../server/deploy/gateway/proxy.py#L20-L78).

Перед записью сервер снова проверяет готовность, а при выборе `vuln` — ещё и актуальность базы уязвимостей. [ledger.enqueue](../../server/api/src/scans/scans.service.ts#L197-L227) получает `digest` выбранного манифеста: `sha256:` и 64 шестнадцатеричные цифры. Исходный тег сохраняется для отображения. Обработчик [повторно получает метаданные](../../server/api/src/oci/archive-metadata.ts#L24-L74) уже по `digest`.

### 5. Что связывает записи в SQLite

В браузере один запуск обозначен `scanId`. В базе это `scans.id`. На него ссылаются `outbox.scan_id`, `scan_events.scan_id` и `scan_checkpoints.scan_id`. [Ограничение UNIQUE](../../server/api/src/ledger/ledger-migrations.ts#L154-L167) защищает пару `(subject, idempotency_key)`. Таблица `outbox` и есть очередь.

| Момент | Что записано | Где открыть код |
| --- | --- | --- |
| Приём | `scans`: владелец, образ, проверки, состояние. `outbox`: задание. `scan_events`: событие `queued`. | [immediate](../../server/api/src/ledger/ledger.ts#L570), [enqueue](../../server/api/src/ledger/ledger.ts#L632), [queueScan](../../server/api/src/ledger/ledger.ts#L805) |
| Захват | В `outbox` меняются `attempts`, `lease_token`, `lease_until`; в `scans` и `scan_events` появляется `running`. | [claim](../../server/api/src/ledger/ledger.ts#L819-L864), [nextClaim и claimAttempt](../../server/api/src/ledger/ledger-outbox.ts#L22-L58) |
| После отдельной проверки | `scan_checkpoints`: номер запуска, попытка, токен аренды, имя проверки и промежуточные данные. | [insertCheckpoint](../../server/api/src/ledger/ledger-checkpoints.ts#L36), [checkpointArchive](../../server/api/src/ledger/ledger.ts#L941) |
| Публикация этого примера | В `scan_archive_results.report` сохраняется JSON с результатами анализа слоёв. Если проверяли `config`, её результат записывается отдельно в `scan_check_results`. | [finishArchive](../../server/api/src/ledger/ledger.ts#L1440-L1525), [saveConfig](../../server/api/src/ledger/ledger-image-writes.ts#L149) |

Приём задания, захват и публикация — три отдельные транзакции. При постановке в очередь `BEGIN IMMEDIATE` объединяет запись проверки, задание и первое событие. После фиксации [квитанция](../../server/api/src/scans/scan-names.ts#L7-L11) уходит в браузер с кодом `202`. Если форма ещё открыта в исходной сессии, [клиент переходит](../../src/features/scan-create/model/submitScanCreate.ts#L238-L258) на `/scans/<scanId>`. Браузер берёт из квитанции только `scanId` и строит адреса через `/api/v1/browser/scans`: поля `statusUrl` и `eventsUrl` относятся к внутреннему интерфейсу `/api/v1/scans`.

### 6. Кто выполняет работу и что будет при сбое

[worker.main.ts](../../server/api/src/worker/worker.main.ts#L1) запускает [runWorker](../../server/api/src/worker/worker-runtime.ts#L203-L230). Этот процесс обновляет признак готовности раз в секунду и делает паузу 500 мс после итерации. [consumeOne](../../server/api/src/worker/outbox-consumer.ts#L80-L115) забирает старейшее доступное задание. Несколько проверок разных образов могут выполняться одновременно, если позволяет конфигурация.

**Аренда** — временное право конкретной попытки сохранить результат. [monitorLease](../../server/api/src/worker/outbox-consumer.ts#L153-L193) проверяет его каждые 100 мс без продления срока. При заданном в коде `timeoutMs = 60 000` [расчёт](../../server/api/src/worker/outbox-consumer.ts#L96-L104) даёт `3 × 60 + 27 = 207` секунд для Alpine без `vuln`. Для нашего архивного варианта с `vuln` срок составляет 627 секунд. Если добавить `config`, [срок увеличится](../../server/api/src/ledger/ledger-outbox.ts#L44-L57) ещё на 31 секунду.

Если обработчик остановился, после истечения аренды задание может забрать другой исполнитель. Он получит новый токен, удалит промежуточные записи предыдущей попытки и начнёт проверки заново. [Проверка перед записью](../../server/api/src/ledger/ledger.ts#L1440-L1455) остановит запоздавшую попытку. Если пользователь успел отменить задание до повторного захвата, [сервер опубликует доступные промежуточные результаты](../../server/api/src/ledger/ledger.ts#L1210-L1237).

Так можно увидеть повторный захват в учебной базе SQLite. Здесь `:scanId` — параметр запроса. Токены аренды и содержимое отчёта для демонстрации не нужны.

```sql
SELECT s.state, o.attempts,
       (SELECT count(*) FROM scan_checkpoints WHERE scan_id = s.id) AS checkpoints,
       (SELECT group_concat(state, ' → ') FROM (
          SELECT state FROM scan_events WHERE scan_id = s.id ORDER BY seq
       )) AS history
FROM scans s JOIN outbox o ON o.scan_id = s.id
WHERE s.id = :scanId;
```

Сразу после повторного захвата возможен такой ответ: `running | 2 | 0 | queued → running → running`. Два события `running` при одном `scanId` означают две попытки выполнить одно задание.

Для нашего примера [imagePlan](../../server/api/src/worker/outbox-archive.ts#L49-L77) выбирает общий путь анализа архива, поскольку запрошена проверка уязвимостей. [Подготовка образа](../../server/api/src/oci/bounded-image-archive.ts#L149-L206) скачивает слои, проверяет их и собирает временный `image.tar`. [Планировщик](../../server/api/src/oci/archive-capacity.ts#L8-L18) учитывает суммарный размер сжатых слоёв. До 8 МиБ включительно он резервирует 1 из 10 условных мест, свыше 8 до 32 МиБ — 2, свыше 32 МиБ — все 10. По этому правилу нельзя предсказать длительность скана.

### 7. Что именно проверяется

В [consumeClaimed](../../server/api/src/worker/outbox-consumer.ts#L381-L428) настройки запуска обрабатываются отдельно. Затем [scanArchiveChecks](../../server/api/src/worker/archive-scan-worker.ts#L357-L415) последовательно выполняет выбранные проверки файлов. [runArchiveProcess](../../server/api/src/worker/archive-process.ts#L25-L46) передаёт локальный архив Trivy с отключённым обновлением баз.

| Проверка | Как получается результат | Где пользователь его видит |
| --- | --- | --- |
| `config` — права запуска | [runImageConfig](../../server/api/src/worker/image-config-runner.ts#L61-L90) читает объявленный в образе `USER`. Фактические права работающего контейнера могут отличаться. В нашем JSON эта проверка не выбрана. | Данные `config` в статусе |
| `secret` — возможные секреты | [parseSecretFindings](../../server/api/src/worker/secret-findings.ts#L138-L166) оставляет идентификатор находки, хешированный идентификатор правила, номер строки при наличии и ссылку на свидетельство. Путь к файлу и значение секрета скрыты. | `/results` |
| `sbom` — состав | [parseImageSbom](../../server/api/src/worker/cyclonedx-components.ts#L455-L474) разбирает инвентаризацию в формате CycloneDX: ОС, пакеты и версии. [Граф связей](../../server/api/src/worker/sbom-dependency-graph.ts#L37-L41) доступен, если удалось подтвердить зависимости. | `/sbom`, `/sbom/dependencies` |
| `vuln` — известные уязвимости | [Обработчик](../../server/api/src/worker/archive-scan-worker.ts#L366-L414) сверяет выпуск локальной базы до и после анализа, [нормализует находки](../../server/api/src/worker/vuln-findings.ts#L338-L400). Для этого шага не нужен успешный предыдущий экспорт SBOM. | `/vuln` |

У Alpine без `vuln` есть [отдельный путь](../../server/api/src/worker/outbox-consumer.ts#L433-L461). Обработчики получают образ по `digest` напрямую из реестра. Тогда [finishCombined](../../server/api/src/ledger/ledger.ts#L1708-L1736) вызывает [saveCombined](../../server/api/src/ledger/ledger-image-writes.ts#L242-L279): секреты попадают в `scan_results` и `scan_findings`, состав — в `scan_sbom_results` и `scan_sbom_components`. Эта ветка хранит перечень пакетов без графа. Поэтому при отладке сначала выясните, какой обработчик записал результат.

### 8. Как результат возвращается в браузер

1. [persistArchive](../../server/api/src/worker/outbox-archive.ts#L185-L203) передаёт результат в `finishArchive`. В [одной транзакции](../../server/api/src/ledger/ledger.ts#L1484-L1525) закрывается запись очереди, сохраняются данные, обновляется статус и добавляется событие.
2. Для активной проверки браузер открывает `GET /api/v1/browser/scans/:scanId/events` через [EventSource](../../src/shared/api/scans/httpScanTransport.ts#L232-L302). По этому соединению сервер передаёт события (SSE). [Сервер](../../server/api/src/scans/scan-service-events.ts#L80-L145) проверяет сессию и читает новые строки `scan_events` сразу и затем раз в секунду. Раз в 15 секунд он посылает служебный сигнал, одно соединение длится до 120 секунд. При автоматическом переподключении после получения события браузер передаёт [Last-Event-ID](../../server/api/src/scans/browser-scans.controller.ts#L321-L325).
3. По событию [React Query](../../src/features/scan-status/model/useScanStatusHints.ts#L49-L101) помечает данные устаревшими и инициирует [GET статуса](../../server/api/src/scans/browser-scans.controller.ts#L256-L260). На видимой странице активной проверки действует также [опрос раз в две секунды](../../src/features/scan-status/model/statusQueryOptions.ts#L167-L170). После подтверждения конечного состояния [страница](../../src/pages/scans/detail/useScanDetail.ts#L46-L74) прекращает следить за прогрессом.
4. [Транспорт разделов](../../src/shared/api/scans/httpReportTransport.ts#L75) запрашивает нужные страницы. Например, `GET /api/v1/browser/scans/:scanId/vuln?view=report-v1&limit=25&sort=severity%3Adesc`. [ScanReportReader](../../server/api/src/scans/scan-report-reader.ts#L57-L138) проверяет владельца и читает согласованный снимок. Сначала ищет нужный раздел в [архивном отчёте](../../server/api/src/ledger/ledger-image-reports.ts#L131-L148), при его отсутствии обращается к отдельным наборам данных. `cursor` продолжает выборку. Право доступа при каждом запросе проверяется заново.
5. [ScanReportBody](../../src/pages/scans/detail/ScanReportBody/ScanReportBody.tsx#L109-L147) собирает настройки, находки, покрытие проверок и при доступности панель ИИ.

Пример [кадра SSE](../../server/api/src/scans/scan-event-format.ts#L14-L16) с условными идентификаторами. `id` нумерует событие, `scanId` связывает его с заданием. `percent: null` означает, что точный процент готовности неизвестен.

```text
id: 11
event: scan
data: {"scanId":"550e8400-e29b-41d4-a716-446655440000","state":"running","percent":null}

```

## Как читать частичный отчёт

В [демоданных Alpine](../../src/shared/api/scans/fixtureScanTransport.ts#L11-L29) есть три выбранные проверки. Это учебный пример, он не описывает текущее состояние образа на Docker Hub.

| Проверка | Что вернулось | Какой вывод допустим |
| --- | --- | --- |
| Секреты | `checked`, [одна находка `high`](../../src/shared/api/scans/fixtureScanTransport.ts#L65-L74) | Возможный секрет требует ручной проверки. |
| Состав | `failed / SCAN_FAILED` | Перечень пакетов получить не удалось. |
| Уязвимости | `failed / SCAN_UNAVAILABLE` | Данных для вывода об уязвимостях нет. |

Для серверного сканирования образа [итог зависит от числа успешных проверок](../../server/api/src/ledger/ledger.ts#L1515-L1522): `completed` — все выбранные проверки дали результат, `partial` — только часть, `failed` — ни одна либо задание в целом завершилось ошибкой. При [отмене](../../server/api/src/ledger/ledger.ts#L1195-L1237) получается `cancelled`. Возможны и `completed` с опасными находками, и `cancelled` с доступными результатами.

**Когда можно сказать «найдено ноль»?** Для конкретной проверки должны быть [одновременно `outcome: checked` и `findingCount: 0`](../../src/shared/api/scans/fixtureScanTransport.ts#L32-L38). Отказ проверки и [ответ `404` для чужого или отсутствующего отчёта](../../server/api/src/scans/scan-report-pagination.ts#L22-L27) такого вывода не дают.

## Где расходятся Docker Hub, GitHub и файл с компьютера

| Источник | Запуск | Дальнейший путь |
| --- | --- | --- |
| Docker Hub | `POST /api/v1/browser/scans` | Тег → `digest` манифеста → `scans` и `outbox` → анализ образа. |
| Публичный GitHub | [POST /api/v1/browser/github-scans](../../server/api/src/github/github-scans.controller.ts#L65-L91) | Сервер фиксирует [SHA коммита](../../server/api/src/github/github-commit-reference.ts#L12-L38) и использует общую очередь. Ветка [`github-commit`](../../server/api/src/worker/outbox-consumer.ts#L363-L366) ведёт к [scanGitHubCommit](../../server/api/src/github/github-source-worker.ts#L119-L174). Обработчик проверяет файлы без сборки проекта. Итоговый JSON попадает в [scan_archive_results](../../server/api/src/ledger/ledger-github.ts#L174-L195). |
| Файл `.tar` с компьютера | [POST /api/v1/browser/archive-scans](../../src/features/archive-upload/model/uploadArchive.ts#L10-L48) | [ArchiveService](../../server/api/src/archive/archive.service.ts#L94-L175) передаёт поток через Unix-сокет `/run/oci/archive.sock` [отдельному обработчику](../../server/api/src/archive/worker.ts#L35-L110) [без доступа к сети](../../server/deploy/compose.archive.yaml#L22-L32). Этот маршрут обходит `outbox` и сохраняет состояние в `archive_reports` отдельной базы `archives.sqlite`. |

У GitHub в JSON три обязательных поля: `commitUrl` с полным 40-значным SHA, `authorized: true` и `idempotencyKey` формата UUIDv4. Ответ `202` подтверждает приём заявки. Получение архива ещё может завершиться ошибкой. Для [проверки зависимостей](../../server/api/src/github/github-dependency-checks.ts#L323-L355) нужны поддерживаемые файлы с зафиксированными версиями пакетов, а для поиска уязвимостей — ещё и доступная база.

Для TAR клиент отправляет `multipart/form-data`: обязательны `imageReference` и `archive` до 256 МиБ. Можно добавить `dockerfile` до 128 КиБ и `signature` до 16 КиБ. [Лимиты](../../server/api/src/archive/contract.ts#L1-L4) относятся к отдельным файлам. Если приёмник занят, запрос вернёт `429`. При перезапуске [сервер помечает незавершённые проверки архивов как неудачные](../../server/api/src/archive/archive.service.ts#L34-L49).

## Когда подключается ИИ

Сканеры могут подготовить отчёт без ИИ. Для генерации нужны доступная модель, разрешение пользователя и доступная квота. Перечисленные ниже пути продолжают `/api/v1/browser/scans/:scanId/llm`.

| Действие | Где искать |
| --- | --- |
| Прочитать или создать сводку | [GET /summary](../../server/api/src/llm/llm.controller.ts#L38) читает сохранённый результат без вызова модели. [POST /summary](../../server/api/src/llm/llm.controller.ts#L58) может начать [новую генерацию](../../server/api/src/llm/llm.service.ts#L237-L278); [validateReply](../../server/api/src/llm/response.ts#L81-L110) проверяет привязку ответа к отчёту и находкам. |
| Спросить о находке | [POST /chat](../../server/api/src/llm/llm.controller.ts#L104-L117) → [HistoryService.generate](../../server/api/src/llm/history.service.ts#L364) → [проверка цитат](../../server/api/src/llm/history-contract.ts#L239-L291). [Точный повтор с тем же `mutationId`](../../server/api/src/llm/history.service.ts#L230-L255) подтверждает дубликат и состояние записи без новой генерации. Сам ответ читается через `GET /history`. |
| Зафиксировать решение | [POST /history/decision](../../server/api/src/llm/llm.controller.ts#L95-L103) сохраняет текст пользователя и снимки выбранных находок. Решение попадает в [контекст чата](../../server/api/src/llm/history-context.ts#L89-L110), результаты сканирования остаются прежними. |
| Перевести описание | [GET /translation/context и POST /translation](../../server/api/src/llm/translation.controller.ts#L14-L45) → [TranslationService.generate](../../server/api/src/llm/translation.service.ts#L388) → [проверка языка и идентификаторов](../../server/api/src/llm/translation-contract.ts#L294). Постоянного кеша переводов нет. |

**К чему привязано объяснение?** `scanId` обозначает запуск, `digest` — версию образа, `findingId` — конкретную находку. [reportVersion](../../server/api/src/llm/report-version.ts#L53-L78) — SHA-256 снимка с владельцем, запуском, образом, платформой, статусом и упорядоченными страницами отчёта. Время постановки `createdAt` из верхнего уровня статуса исключено. Прежние записи остаются в истории, а новый запрос с устаревшей версией отклоняется.

**Когда возможен расход?** Для публичной сводки нужны [находки и актуальная версия политики](../../server/api/src/llm/summary-request.ts#L60-L85), [согласие и указание режима запуска](../../server/api/src/llm/summary-request.ts#L15-L46). Автоматическая сводка дополнительно требует [настройки `autoSummary`](../../server/api/src/llm/llm-summary-access.ts#L71-L101). До отправки запроса модели [сервер резервирует квоту](../../server/api/src/llm/llm-summary-dispatch.ts#L81-L117). После отправки ошибка выдачи ответа пользователю сама по себе не возвращает уже учтённый расход.

**Где хранятся данные?** В `llm-history.sqlite` есть [llm_summary](../../server/api/src/llm/history-schema.ts#L9-L12) и [history_head](../../server/api/src/llm/history-schema.ts#L66-L70). В пределах одной истории допускается [до 256 обменов и 128 решений](../../server/api/src/llm/history-contract.ts#L25-L34). В `llm-usage.sqlite` отдельно хранятся [quota_meta и quota_attempt](../../server/api/src/llm/quota-database.ts#L118-L132). [GET /usage](../../server/api/src/llm/llm.controller.ts#L33-L37) показывает расход в контексте проверки, а [GET /api/v1/auth/ai-usage](../../server/api/src/auth/account-llm-usage.controller.ts#L13-L28) относится к аккаунту.

## Вопросы на защите

**Почему `USER 0` и `USER root` дают разные результаты?** [evaluateUser](../../server/api/src/image-config/user-rule.ts#L8-L25) распознаёт числовой UID 0 и отсутствие `USER`. Чтобы истолковать имя `root`, потребовалось бы разрешить имя пользователя внутри образа. Это ограничение отмечается как `unsupported / USER_NOT_RESOLVABLE`.

**Может ли сканер принять тестовую строку за настоящий ключ?** Да. Срабатывание означает, что данные соответствуют признакам правила. [Обработчик](../../server/api/src/worker/secret-findings.ts#L138-L166) не пытается авторизоваться найденным ключом. Результат требует проверки владельцем.

**Что доказывает пустой список уязвимостей?** При успешной проверке — отсутствие совпадений в проверенной области для использованного выпуска базы. [Парсер](../../server/api/src/worker/vuln-findings.ts#L395-L399) отклоняет результат без подтверждённого покрытия ОС. Неизвестные уязвимости и поведение программы во время выполнения остаются за пределами такого анализа.

## Семь автономных тестов

После установки зависимостей запустите команды из корня репозитория. Подойдут Node.js 24.11.1 и собранный для неё `better-sqlite3`. Тесты используют локальные данные и временные базы. Docker Hub, запущенный сайт, Trivy и ключи провайдеров не требуются.

```bash
cd server/api
node --import tsx --test \
  --test-name-pattern='^(atomic idempotency|two POSTs resolving|review: browser revoke|checkpoint commits|archive result is atomically|safe result|partial terminal)' \
  src/ledger/ledger.test.ts src/ledger/ledger.checkpoint.test.ts \
  src/ledger/ledger.archive.test.ts src/ledger/ledger.result.test.ts \
  src/scans/scans.replay.test.ts src/scans/scans-session-review.test.ts \
  src/scans/scans.events.test.ts
```

| Что показать | Тест |
| --- | --- |
| Повтор после перезапуска, изоляция владельцев | [ledger.test.ts](../../server/api/src/ledger/ledger.test.ts#L18) |
| Два одновременных POST видят разные версии одного тега, но сохраняют одно исходное задание | [scans.replay.test.ts](../../server/api/src/scans/scans.replay.test.ts#L114) |
| Выход из учётной записи во время получения метаданных предотвращает постановку в очередь | [scans-session-review.test.ts](../../server/api/src/scans/scans-session-review.test.ts#L124) |
| Промежуточный результат переживает перезапуск и отмену | [ledger.checkpoint.test.ts](../../server/api/src/ledger/ledger.checkpoint.test.ts#L117) |
| История состояний `queued → running → partial`, повторная публикация отклонена | [ledger.archive.test.ts](../../server/api/src/ledger/ledger.archive.test.ts#L87-L108) |
| Устаревшая попытка и чужой пользователь не получают доступ к результату | [ledger.result.test.ts](../../server/api/src/ledger/ledger.result.test.ts#L19) |
| Событие `partial` завершает поток при повторном подключении | [scans.events.test.ts](../../server/api/src/scans/scans.events.test.ts#L102) |
