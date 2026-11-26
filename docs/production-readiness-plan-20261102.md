# План вывода OCI / VISION в публичный production

Дата: 2026-11-02. Это результат аудита и предложение порядка работ, а не утверждённая спецификация новых функций и не разрешение на публикацию инфраструктуры.

## Вывод

Основной локальный пользовательский сценарий работает. Открытый интернет-запуск с самостоятельной регистрацией пока не готов: текущий deployment сознательно local-only, есть пробелы в аккаунтах, общей ёмкости, эксплуатации и содержании сайта. Не требуется переписывать сканер или весь интерфейс: нужны ограниченные доработки и отдельная квалификация публичного окружения.

Предпочтительный путь: устранить обязательные публичные blockers → небольшой пилот с управляемым доступом → открыть самостоятельную регистрацию после проверки аккаунтов, abuse/capacity и восстановления. Закрытый пилот не освобождает от HTTPS, сохранности данных и контроля расходов.

## Что и как проверено

- Sol 6.1: actual Chromium-обход `http://127.0.0.1:8081` на 375/1280×900: главная/демо/навигация, login/register/account, пустой список, создание, список, active scan, готовый отчёт, reload, отсутствующий отчёт и неизвестный маршрут.
- Один собственный тестовый аккаунт, один login, один scan. Никаких LLM POST, чужих данных, нагрузочных запросов, приватных screenshots, Docker lifecycle или изменений production. Аккаунт/скан оставлены, пароль/cookies были только в памяти, browser-session закрыта.
- Astra: независимое чтение frontend, backend/security и инфраструктуры; координатор сверил ключевые источники. Найденное по исходникам ниже отделено от наблюдённого в браузере.
- Инфраструктурный read-only контроль: deployment `deploy-81bed7594bde3be8a522ef7da38ee23c` READY; API healthy, `/` 200, anonymous `/api/v1/auth/me` 401. Сохранность четырёх stores при последнем rollout подтверждена receipt, а не disaster-recovery проверкой.
- Source deployment: `248b76d6c5cbb60b697a4c384f06695de2eea722b19bba6534921cdbaabbfb87`, 518 файлов / 24 execution modules.
- Browser evidence: `tests-e2e/prod-readiness-audit-22ac32d6-8b88-4b2c-a4b4-82d534e7a203.md`.

### Уже подтверждено, не нужно переделывать заново

- Регистрация/вход, пустая история, запуск и открытие собственного отчёта.
- В новом native run — 14 согласованных active-наблюдений: неизвестный процент показан indeterminate; реальные outcomes совпадают, до terminal наблюдались до трёх сохранённых исходов. Это закрывает конкретный пробел active UX в прежней проверке, не переписывая её исторический UNKNOWN.
- Completed/all four checks, 100% только внутри подробностей завершённой проверки.
- Итоговые числа совпадают с сохранённым status, сохраняются после reload. На мобильном counts расположены на y604–798, на desktop y530–629; горизонтального overflow нет.
- Последовательные проверки «Почему важно / Что сделать» и installed/reported-fix дошли до следующего этапа; полное сопоставление individual source assessments всё ещё NOT VERIFIED из-за assertion failure. Это не доказанный production-дефект.
- По source уже есть ownership/session fences, CSRF Origin-check, HttpOnly/SameSite cookies, durable accounting, ограничения размера/токенов/одновременности, изолированный egress и отсутствие автоматического provider fallback. План не заменяет их упрощёнными обходами.
- OpenAI уже подключён; прежнее native summary/chat evidence сохраняет значение. Этот обход не запускал новую генерацию и не доказывает заново качество ИИ. OpenRouter остаётся отдельным вариантом.

## Приоритеты

- **Обязательно до открытого запуска:** публичное окружение, доступ и abuse, работоспособность хранилищ/обновления CVE, восстановление и мониторинг, достоверная информация для пользователя.
- **До публичной беты:** удобство ошибок/аккаунта/отчёта, базовая доступность, закрытие конкретных acceptance gaps.
- **После первого выпуска:** функции, не необходимые для обещанного основного сценария.

## A. Обязательные работы

### A1. Отдельный публичный профиль развёртывания

**Доказано:** текущий профиль использует loopback HTTP origin, `AUTH_ALLOW_INSECURE_LOCAL_HTTP` и local-all-accounts. Известен только порт 127.0.0.1:8081; внешний хост, домен, TLS edge не подтверждены. Просто открыть этот порт наружу нельзя.

**Источники:** `server/deploy/compose.public-images.yaml:60–61,84`; `scripts/public-image-stand.mjs:143–145`; `server/api/src/llm/browser-identity.ts:17–28`.

**Работа:** определить hosting/domain, separate public origin/admission profile и TLS termination, безопасное получение секретов, обновление сертификата. Не расширять local-only исключения ради работы HTTPS. Backend/worker/gateways не публиковать.

**Приёмка:** на целевом HTTPS-домене работают регистрация/вход/выход/реальный scan; cookies Secure/HttpOnly/SameSite, запросы с чужим Origin отвергаются; из интернета доступен только утверждённый ingress; есть проверенная процедура обновления сертификата. Подтвердить отзыв ранее опубликованного API-ключа оператором — provisioning не доказывает ротацию, ключ не читать/печатать.

### A2. Доверенный client IP и защита дорогих операций

**Доказано по source:** auth берёт `req.socket.remoteAddress`; за nginx это общий proxy IP. Лимит 20 попыток/action/15 минут делят клиенты. Есть email-limit и durable counters, но нет согласованного trusted-proxy client-IP контракта.

**Источники:** `server/api/src/auth/auth.controller.ts:61,75`; `auth.store.ts:78–97`; `server/deploy/public-stand.nginx.conf:341–349`.

**Дополнительный gap:** scan `create()` выполняет дорогие DB/registry preflight до помещения в очередь. Лимиты 3 active/subject, 30 global и 6 attempts/min/subject не ограничивают суммарную конкурентную подготовку множества subjects. AI имеет per-owner/scan quotas и concurrency, но нет общего временного admission-бюджета всей аудитории.

**Источники:** `server/api/src/scans/scans.service.ts:123–140`; `scans/ledger.ts:39–41,455–471`; `worker/vuln-db-bundle.ts:146–155`; `llm/quota-ledger.ts:122–175`; `llm/llm.service.ts:207–209`.

**Работа:** очищать forwarding headers на ingress, доверять только известным hops; отдельный permit до дорогой подготовки; агрегированный admission/метрики/аварийное отключение новых AI dispatch.

**Приёмка:** два клиента не блокируют друг друга как один proxy, поддельный forwarding header не обходит limiter; тесты с заглушками доказывают потолок дорогого preflight и освобождение permits; 429/503 понятны, отказ не создаёт повторную работу. Не включать безусловный trust-proxy. Денежный cap не устанавливать без отдельного решения: uncapped остаётся выбранным режимом; anti-abuse и concurrency — другая задача.

### A3. Публичные аккаунты, восстановление и управление доступом

**Доказано:** auth API содержит register/login/logout/me, но не verification/reset/change-password/revoke-all. Новая регистрация сама по себе не определяет production admission scan/AI: текущие варианты — local-all-accounts либо allowlist.

**Источники:** `server/api/src/auth/auth.controller.ts:52–111`; `auth.store.ts:41–46,100–107,123–139,181–184`; `llm/browser-identity.ts:17–28`. В браузере `/login` без recovery link, `/account` предлагает передавать служебный ID, но не даёт законченный путь запроса доступа.

**Работа:** выбрать invite/allowlist для пилота либо подтверждённую самостоятельную регистрацию; добавить восстановление/смену пароля и выход со всех устройств, понятный статус доступа и действующий канал поддержки. Email verification — рекомендуемая часть открытого email-based onboarding, а не доказательство, что её отсутствие уже является обходом auth.

**Приёмка:** пользователь может восстановить доступ; reset tokens одноразовые/хешированные/с TTL и лимитами; reset-response не раскрывает наличие email; смена/reset/revoke-all делают старые сессии недействительными. Недопущенный аккаунт видит причину и следующий шаг, а не круг account↔scans. Для закрытого пилота допустима явно описанная и реально проверенная ручная поддержка вместо полного self-service, но не её отсутствие.

### A4. Ёмкость истории и сохранённых ИИ-отчётов

**Доказано по source:** `HistoryStore.snapshot()` вызывает `read()`, который создаёт запись при отсутствии; это происходит и по GET. Общий предел — 128 owner/scan scopes и 8 MiB history, durable summary — 64 записи и 2 MiB. Это не текущая измеренная заполненность и не гарантия, что лимит достигнут: это общий конечный потолок для всей аудитории.

**Источники:** `server/api/src/llm/history-store.ts:188–201`; `history.service.ts:75–85`; `history-contract.ts:12–16`; `summary-record.ts:13–14`.

**Работа:** пустое чтение не должно резервировать вечный scope; явная политика распределения ёмкости, масштабирования/архивации, предупреждений и безопасного удаления. Сохранить revision/epoch/owner fences и commit-before-publication; не просто убрать верхние границы.

**Приёмка:** многократные GET пустой истории не расходуют постоянный пул; заполнение одним владельцем не вытесняет историю другого; предельный случай даёт честную ошибку до платного dispatch; сохранённые данные переживают restart/migration; новые ограничения/миграция согласованы и проверены на копиях.

### A5. Возобновить надёжное обновление базы уязвимостей

**Доказано по source и inventory:** refresh admission требует меньше 16 active LLM deployments; на проверенном стенде 25. Новая общая deployment capacity не устранила этот отдельный порог. Scheduler OFF по handoff; текущий возраст базы этим аудитом не измерялся, просроченной её не объявляем.

**Источники:** `scripts/public-cve-bridge.mjs:75–83`; `scripts/public-cve-bridge-capacity.mjs:23–39`; `server/api/src/worker/cve-db-policy.mjs:44–51`.

**Работа:** согласовать refresh с текущей ресурсной политикой, безопасно обработать сохранённый partial отдельной разрешённой процедурой, проверить актуальность/подпись/публикацию базы; затем настроить периодическое обновление и alerts. Простое включение scheduler не решит admission blocker.

**Приёмка:** успешный контролируемый refresh с сохранением данных; повтор по расписанию проходит; свежесть видна оператору, предупреждение приходит до истечения допуска. Никаких обходов signature/freshness или удаления retained partial/evidence ради освобождения места.

### A6. Backup/restore, ёмкость, наблюдаемость и runbook

**Есть:** four-store preservation и локальные snapshots/retained images. **Не доказано:** off-host backup и восстановление после потери хоста. Сохранность при обновлении не заменяет disaster recovery.

**Доказано:** контейнерные json-file logs без max-size/max-file; текущий healthcheck проверяет anonymous401, не полноту worker/CVE/backup готовности. Внешняя доставка alerts не подтверждена. Текущий каталог 25 active/9 archived/34 total, retained refs54/128, около12.29GiB свободно на host filesystem; Docker VM headroom отдельно не доказан. Эти числа — snapshot, не постоянная ёмкость сервиса.

**Источники:** `scripts/public-llm-stand.mjs:1036–1092`; `server/deploy/compose.public-images.yaml:69`; `server/deploy/openai-deployment.md:53–61`. Legacy-инструкции в `server/deploy/README.md:5–15` не использовать вместо текущей v6-процедуры.

**Работа:** согласованные RPO/RTO, защищённые внешние backups и isolated clean-host restore drill; bounded/redacted logs; alerts downtime/worker queue/CVE freshness/storage/disk/held liabilities/HOLD; один runbook release/maintenance/recovery. Проверить совместимость восстановления с более новыми paid/unknown обязательствами, не делать слепой rollback ledger.

**Приёмка:** независимое окружение восстанавливается из backup, а не из работающих volumes; сравнение stores и обязательств проходит; тестовый alert реально доставлен; журналы ограничены по размеру и не содержат secrets/payload; превышение capacity предотвращается до отказа сервиса. Нагрузочная проверка небольшого согласованного числа пользователей проводится на staging, не на рабочем 8081.

### A7. Публичные security headers и release hygiene

**Observed на8081:** отсутствуют CSP/HSTS/nosniff/frame/referrer/permissions policies. Неизвестный внешний HTTPS edge не проверен; отсутствие HSTS на HTTP loopback не объявляется TLS-уязвимостью.

**Работа:** совместимая CSP с frame-ancestors, nosniff/referrer policy, HSTS только на HTTPS edge, осмысленная permissions policy. Проверить lockfiles, runtime dependency risk и происхождение/notice используемых UI-компонентов перед распространением; конкретное нарушение лицензии или CVE зависимости этим аудитом не установлено.

**Приёмка:** политики есть на целевых HTML/API/error responses и не ломают SPA/SSE; зависимости и third-party notices проверены без необоснованного массового обновления; immutable artifact однозначно соответствует проверенному source.

### A8. Оператор сервиса, данные и удаление

**Observed:** на главной нет ссылок на поддержку/условия/политику данных. **Source:** нет законченного account deletion lifecycle; история сохраняется до отдельно разрешённой операторской процедуры (`history-contract.ts:56–59`). Это gap процесса/продукта, не юридический вывод о конкретном нарушении.

**Работа:** определить оператора и контакт; описать, что хранится, сроки, внешних AI-получателей и удаление; связать страницы с footer/register/account. Реализовать либо для пилота формализовать исполнимую операторскую процедуру удаления с проверкой личности. Перед открытой регистрацией предпочтителен self-service.

**Приёмка:** запрос удаления реально обрабатывается по всем связанным stores и documented backup lifecycle; сессии отзываются; новые операции запрещены; учёт расходов/unknown liabilities сохраняется отдельно от удаляемого контента. Документы описывают фактическое поведение, а не обещание «ничего не храним».

## B. Доработки сайта до публичной беты

### B1. Главная и onboarding — самая быстрая видимая поправка

**Observed + source:** `/` заявляет «Настоящий запуск скана из браузера сейчас недоступен», Secrets «разрабатывается», внизу только Alpine/secret. В том же обходе реально прошёл четырёхкомпонентный scan Node-образа.

**Источники:** `src/pages/home/HomePage.tsx:38,140–141,388–390`; `src/pages/scans/ScanCreatePage.tsx:550–575`.

**Работа/AC:** единое актуальное описание на landing/register/account/create: публичные Docker Hub образы, какие проверки включены, ограничения, «Запустить проверку» и отдельно обозначенное вымышленное демо. Не обещать поддержку private registries/runtime scans или доказательство безопасности. Стендовые ID и инструкции — в дополнительных сведениях; при закрытом доступе понятный запрос/контакт.

### B2. Отчёт и ИИ — довести информативность, не возвращать техническую стену

1. Показать **объём контекста модели**: DTO содержит total/selected/omitted, но UI готового summary это не сообщает. Если отобрана часть находок, видимое «Модель получила X из Y, Z не включены» с объяснением отбора и ссылкой на полный отчёт. Для legacy без этих полей не заявлять полноту. Источники: `src/shared/api/scans/llmSummaryClient.ts:89–104,138–158`; `src/features/scans/ScanSummaryPanel.tsx:555–583`.
2. Различать несколько уязвимостей одного пакета: короткий CVE/TEMP ID рядом с названием либо понятное краткое обозначение; подробные hashes/provenance оставить внутри details. Поиск по пакету/уязвимости — если добавлять, то с честной глобальной областью, не только текущая страница. `src/pages/scans/VulnAdvisoryCard.tsx:70–86,114–119`.
3. У чата сейчас silent disabled при invalid text: лимит2048UTF-8bytes и запрещённые конструкции. Добавить конкретное русское объяснение и счётчик длины, aria-describedby, сохранение draft. Не ослаблять sanitization. `src/features/scans/ScanChatPanel.tsx:600–626`; `src/shared/api/scans/llmChatContract.ts:41–49`.
4. При partial/unsupported явно кратко объяснять недоступность AI/перевода, не включать генерацию для неподдерживаемого исхода. Не смешивать отдельный перевод advisory с нативным русским summary/chat.
5. Закрыть оставшуюся проверку source-assessment association сначала deterministic fixture с несколькими assessments одного источника. Не менять production на основании UNCLASSIFIED runner failure и не запускать платную генерацию для отладки selectors.

**Приёмка:** пользователь понимает, что модель рассмотрела и чего не рассмотрела; может различить похожие находки; причины disabled actions видимы; точные версии/источники не теряются; reload не создаёт новый POST и paid disclosure остаётся доступным. Не менять выбранную модель/uncapped или выключать уже работающий AI этим аудитом.

### B3. Список проверок — история должна оставаться удобной при росте

**Source:** повторные проверки одного образа выглядят одинаково («точная сборка» без различимого ID/даты); list DTO не содержит perCheck, а панель сообщает, что результаты пока недоступны. List transport до первого ответа последовательно читает все страницы (до100×100) и повторяет обход при polling активного скана.

**Источники:** `src/pages/scans/ScanListPage.tsx:29–36,108–134`; `src/shared/api/scans/httpScanTransport.ts:81–96`; `src/features/scans/ScanProgressPanel.tsx:31–33`.

**Работа/AC:** различимые строки: образ/tag, дата при поддержке backend, короткий ID/digest в уместном вторичном тексте; для completed «Подробности в отчёте», а не ожидание несуществующих в DTO данных. Первая страница отображается без загрузки всей истории, дальше явная пагинация; активные записи обновляются отдельно, ошибка следующей страницы не уничтожает уже загруженную. Owner/session fences сохранить.

### B4. Ошибки, навигация и доступность

- Unknown public route сейчас redirect в `/scans`, а не понятная404. Добавить публичный not-found, не менять privacy-preserving404 для чужих отчётов.
- Lazy routes имеют Suspense, но не Error Boundary для rejected chunk import. Добавить восстановимый экран без автоматического повтора POST.
- Заголовок вкладки «Диплом» одинаковый; нет skip-link, semantic footer и проверенной route-focus политики. Добавить route titles/landmarks/skip-link; не перехватывать focus при polling/filters.
- Field validation: русские inline причины и примеры вместо сырых ошибок Zod/необъяснимо выключенной кнопки; сохранить браузерную валидацию.
- Короткая отдельная проверка screen reader, zoom/контраста и загрузки на целевом hosting. Общие performance-цифры по audit request counts не вычислять: runner делал reload и отключал cache.

**Источники:** `src/app/routes/ScanRoutes.tsx:4–31`; `src/main.tsx:9–13`; `src/app/providers/AppProviders.tsx:7–12`; `index.html:6`; `src/pages/scans/ScanCreatePage.tsx:485`.

**Приёмка:** offline/chunk failure/404/401/403/429/503 дают понятный следующий шаг без потери draft/чужих данных/повторных операций; клавиатурный проход и screenreader labels корректны.

## C. Что не блокирует первый выпуск

- PDF/CSV export и сравнение двух отчётов — полезные отдельные функции, сейчас не обещаны.
- Команды/организации, billing-планы, SSO, private registries и runtime-container анализ — отдельные product scopes, не нужно включать ради слова production.
- Новые анимации/полный визуальный редизайн — ниже исправления содержания и надёжности.
- Горизонтальное масштабирование/Kubernetes/смена БД — только после согласованной нагрузки и измерений. Текущие process-local лимиты учитывать, но не заменять систему заранее.
- Точный процент сканирования требует измеримой backend telemetry. Не возвращать таймерный процент ради плавности: действующий честный indeterminate уже принят в новом native run.

## Порядок выполнения и владельцы

| Этап | Пакет | Зависимости | Критерий выхода |
|---|---|---|---|
|0|Зафиксировать domain/hosting, режим доступа, оператора/контакт, ожидаемую стартовую нагрузку и RPO/RTO|Решения владельца|Понятен target environment и объём первого запуска|
|1, параллельно|B1/B2/B3/B4 — пользовательские доработки|Можно начать без публикации|Согласованные тексты, полезные действия, targeted UI/browser evidence|
|1, параллельно|A1/A2/A3/A7 — публичный доступ и безопасность|Для end-to-end нужны этап0 и HTTPS staging|Публичный профиль работает без local-only исключений; multi-client/auth flows приняты|
|1, параллельно|A4/A5/A6/A8 — данные и эксплуатация|Deletion согласуется с account и accounting; CVE/infra операции отдельно разрешаются|Нет скрытого исчерпания пула, refresh работает, restore и alerts доказаны|
|2|Один staging release candidate|Завершены относящиеся к выбранному режиму обязательные работы|Build/source зафиксирован; targeted regressions + независимый review|
|3|Короткая приёмка и ограниченный пилот|Этап2, recovery/monitoring готовы|Фактические критерии ниже, без ложного full-PASS|
|4|Открытая регистрация|Пилот выдержал согласованную нагрузку, account/privacy/abuse готовы|Явное go/no-go владельца|

Распределение: Astra — frontend/backend/infra реализация с непересекающимися write sets; другой Astra — независимое ревью; Sol6.1 — targeted тесты и воспроизведение; координатор — контракты и freeze; один infra-оператор — rollout. Не запускать full suites после каждой правки и не превращать план в бесконечное перепланирование.

## Финальный go/no-go checklist

- [ ] Реальный домен/HTTPS; cookie/Origin/forwarding-header контракт проверен с двух клиентов.
- [ ] Регистрация и разрешение scan/AI не зависят от local-only флага; recovery/support и отзыв сессий работают.
- [ ] Register → scan → progress → report → reload → logout проходит на375/1280; controlled cancel/error/partial и чужой report проверены без утечек/автоматических повторов.
- [ ] AI context coverage/source association/consent/recovery проверены. При необходимости одна отдельно разрешённая live summary/chat приёмка на целевом профиле; не повторять платные вызовы ради runner diagnostics. Предыдущий успешный live evidence не стирать.
- [ ] Global expensive-work admission и store-capacity проверены на заглушках/staging; выбранный uncapped режим и существующие liabilities сохранены.
- [ ] Подписанная CVE DB актуальна по принятой политике, refresh и оповещения доказаны.
- [ ] Off-host backup восстановлен в изолированном окружении, RPO/RTO зафиксированы, paid ledger не откатывается вслепую.
- [ ] Действуют alerts/ограниченные логи/retention runbook, есть оператор для инцидента.
- [ ] Главная/условия/поддержка соответствуют функциям и фактической политике данных.
- [ ] Есть проверяемый release artifact и краткий receipt; известные остаточные ограничения явно приняты владельцем.

## Связь с существующим Flownix

Новых задач-дубликатов этим аудитом не создано; статусы/исторические спецификации не переписывались. Прочитаны дерево и существующие планы; semantic search возвращает также старые snippets/statuses, поэтому на них не основывается готовность.

- UI/onboarding/list/report — продолжение `DIP-PLAN-6`, существующих `DIP-TASK-22/23`, `DIP-TASK-44/45/47`; фактический scope каждого уточнять до реализации, done-историю не превращать задним числом в незавершённую.
- Публичный auth/deploy — направление `DIP-PLAN-7`; `DIP-TASK-32` — кандидат для проверки существующего внешнего deployment scope, не новая доказанная готовность и не повод трогать старый защищённый8080.
- AI context/accounting/persistence — согласовать с текущими `DIP-TASK-46/48/50/51/52` и `DIP-PLAN-9`, не создавать второй «подключить OpenAI».
- Email recovery/deletion, public capacity, off-host DR и CVE capacity reconciliation — предложения отдельных новых инкрементов только после проверки пересечения с существующими задачами и фиксации нужных контрактов. Этот план сам по себе их не запускает.

## Что не менялось

Production source/config/deploy/provider/лимиты не менялись. Денежный cap не установлен. Секреты не читались и не переносились,8080 не затронут, CVE scheduler/refresh не запускались, retained partial/evidence/DB/images не удалялись. В рамках обхода добавлены только audit runner/evidence; этот файл сохраняет итоговый план.

## Progress addendum — 2026-11-02, docs/tracking lane

Исторический аудит выше сохранён; следующие сведения описывают более поздний исходный код и комментарии авторов, не новый rollout/native acceptance и не закрытие всего сайта.

- После поиска пересечений и проверки родителей созданы ровно две новые backend leaf-задачи с `DIP-COMP-3` и единственным tier `tier:deep`: **DIP-TASK-54** под **DIP-PLAN-7** — смена пароля/revoke-all и безопасный recovery/reset-контракт; **DIP-TASK-55** под **DIP-PLAN-4** — пустые history GET без создания scopes и bounded history/summary capacity без silent eviction. Созданы в backlog; реализация и приёмка здесь не заявлены. Остальные lanes продолжаются в TASK2/4/22/45/47 без новых дублей.
- Прочитанный image source: `public-hub-resources-v2` / `trivy-0.69.3-public-archive-v2`, transfer **256 MiB на слой / 768 MiB суммарно / 800 MiB delivered bodies**, прежние expanded/scratch/worker bounds. Добавлены bounded zstd/raw, старые согласованные v1 receipts читаются по прежним пределам. Safe `failureDetail` необязателен; `resource` необязателен только для `RESOURCE_LIMIT`. Typed preflight detail не означает durable worker diagnostics до receipt: такие runtime ошибки остаются generic, schema migration не добавлена. Новый public create permit — **2 на API process / 1 на subject**, после committed replay и до дорогого preflight; это не cluster-global или trusted-proxy решение.
- DOC1 **base v7**: полный source proposal **`5c800d33-371f-4fef-9d65-966f0d2d0bdc`**, `proposed/pending`, **не applied**. Полный draft прошёл OpenSpec validation; четыре новых требования сохраняют старые bounds/history через явную version applicability. Собственная ошибочная предыдущая попытка `29be9ee1-86fa-4eae-b0c6-f72900bb7285` discarded с причиной, не применялась. Fresh policy strict / approval=false / spec-first=false; отдельный coordinator APPLY GO всё равно обязателен по поручению.
- B1–B4 source и последние TASK22/45/47 handoffs: актуальный landing/create, public404/lazy error boundary/route-only focus; первая страница списка limit50 и явное продолжение вместо обхода всей истории, максимум5 GET загруженных active записей за цикл; видимый summary contextSelection/legacy unknown, CVE/TEMP и source assessment ordinal, русские причины отклонения chat/decision и UTF-8 counters без изменения validator. Поздние P2 исправили optional RESOURCE_LIMIT.resource и failed-only status/report DTO. Сообщённые Sol **58 PASS/145 SKIP + mocked375/1280**, затем отдельная P2 matrix **69 PASS/3 SKIP** — разные scoped проверки, не full suite/native. Evidence: `tests-e2e/website-b-focused-sol-20261102-1353.md` и `tests-e2e/website-b-p2-failure-detail-sol-20261102-1400.md`; эта docs lane их не запускала.
- **Оставшаяся документная работа:** DOC2 v13 требует полного предложения для новых bounds, safe-error UI, list paging/active refresh и navigation; DOC9 v11 — видимого context selection и CVE/TEMP, DOC15 v8 — input feedback при необходимости отдельного нормативного уточнения. Эти proposals пока не созданы и не применены; наличие source/комментариев не объявляется актуализированной спецификацией.
- **Внешние gates остаются:** hosting/domain/HTTPS target и доверенные proxy hops, режим публичного доступа, mail transport/sender, оператор и действующий support/privacy contact, RPO/RTO/off-host backup/isolated restore и доставка alerts. Они не заданы и не настроены этой работой. TASK54 не обещает отправку reset-письма без mail transport; локальное сохранение четырёх stores не считается DR. Не объявлены установленными scheduler, публичный multi-client hardening или полный account deletion lifecycle.

В этой docs/tracking lane нет production/test/source/git/deploy/runtime/provider изменений или запусков, применения спецификаций и закрытия задач/родителей. Локально изменён только этот addendum.
