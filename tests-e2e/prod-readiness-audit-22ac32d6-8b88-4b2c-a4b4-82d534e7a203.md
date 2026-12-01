# Что осталось до публичного production — bounded actual UX-аудит8081

Audit22ac32d6-8b88-4b2c-a4b4-82d534e7a203. Actual browser127.0.0.1:8081,375/1280x900, не mock и не full tests/security review. Цель — наблюдения и план, без реализации/deploy. Новый узкий runner понадобился для public/login/demo маршрутов и единственного own login; старые runner/production не менялись. Guard проверен offline до запуска.

## Границы и результат обхода

Один новый собственный account, один login того же account, один native scan. Пароль/cookies толькоRAM, значения не читались/не выводились в evidence. Никаких LLMPOST/paid calls, чужих данных, private screenshots/HAR/trace/storageState, секретов/private env,8080,Docker,CVE scheduler/full suites/cleanup/commit. Demo-навигация открывала публичные вымышленные fixtures, не чужие реальные записи. Сессия закрыта собственным finish; ответclosing=true, после2s точный own serve-process отсутствовал. Account/scan records не удалялись.

Последний полный captured checkpoint:423 GET=121API+302page/assets. ВнутриAPI16LLM GET и1SSE GET, не дополнительные запросы. POST5=register1+ownlogin1+eligibility2+scan1. LLMPOST0/cancelPOST0/blocked0/pageErrors0. Это checkpoint до close, не независимо записанный финальный wire-total. Повторные reload/cache-disabled routing делают эти counts непригодными для оценки обычной загрузочной производительности.

| Проверено actual | Наблюдение |
|---|---|
|Landing/nav/footer375/1280|H1/main/langru; anchors valid; demo CTA достижим клавиатурой с visible outline; footer/up-link работают; overflow0. Ниже зафиксированы содержательные/семантические долги|
|Login/register375/1280|Bad email блокируется browser validity безPOST; short password rejected; labels/keyboard иlayout работают. Inline alerts0/recoverylinks0. Ошибки backend429/5xx не провоцировались|
|Own register/login/account|201/200, account виден; automationoff; обе шириныoverflow0; операторский accountID prompt виден|
|Own empty/create/list|Empty state иCTA доступны; invalid external image target disables launch безPOST; populated own record открываетсяkeyboardEnter; обе шириныoverflow0|
|Один native scan|202;14stable active samples: wirepercentnull, DOMindeterminate, no fabricated percent, реальный наборchecks/outcomes совпал; max3durable outcomes observed while active. Terminalcompleted/all4checked|
|Saved report375/1280|Counts161vuln/0secret/1config/217packages совпали с опубликованнымstatus.375 heading520/counts604..798;1280 heading470/counts530..629; height900,overflow0. Default terminaldetails closed; explicitopen100% completed; closeagain; snapshot stable afterreload|
|Finding why/action/versions|Последовательные assertions visiblewhy/action и installed/reportedfix по server DTO выполнены: marker достигsource-assessments. Дополнительное сопоставление individual source assessments FAIL/UNCLASSIFIED. Case FAIL сохранён; full source-association НЕ VERIFIED и production bug не доказан|
|Errors|Собственный случайный nonexistent report даёт sanitized404, без previous-report leak, естьвыходксписку. Unknown public URL вместо404 redirect→/scans|

Новый actual active PASS относится только к этому run; прежние historicalUNKNOWN в других reports не переписаны. Блокер abovefold из прежней mocked приёмки не воспроизведён. Отдельная backend/API/paid/нагрузочная приёмка здесь не выполнялась.

## Приоритетные доработки: конкретные URL / шаги / ожидание / AC

### P1 — привести landing к реально работающему продукту

**Observed + source-confirmed.** URL `/`, обе ширины. Открыть первый экран, затем нижний CTA-блок. Видны утверждения «Настоящий запуск скана из браузера сейчас недоступен» и «реальный запуск Alpine/secret доступен только ...». В той же own-сессии реально выполнен node+secret/sbom/vuln/config scan202→completed.

Ожидание: главная не противоречит доступному сервису и честно различает demo, permission/profile restrictions и запущенные проверки.

**AC:** единое актуальное описание supported flow/ограничений на hero/outro/register/account; разрешённый own account может понять путь к проверке; anonymous понимает путь входа; unavailable показывается по реальной недоступности, а не вечной заглушкой. Не обещать проверку неподдерживаемых Dockerfile/IaC или абсолютную безопасность.

Source: `src/pages/home/HomePage.tsx:139–142,388–390`.

### P1 — публичные сведения об операторе, данных и поддержке

**Observed absence UI; содержание/юридическая достаточность NOT TESTED.** `/` footer:0policy/terms/contact/support anchors; footer содержит brand/«Дипломный проект»/up-link. Registration собирает реальные credentials, account/report рассказывают о внешнем ИИ, но с главной не видно оператора/канала помощи/политик. Это не утверждение, что документы нигде не существуют или доказано нарушение закона.

**AC:** доступные ссылки из footer/register/account на оператора/контакт поддержки, правила использования и сведения об обработке/сроках хранения account/scan данных; явное описание внешней передачи/платности там, где включается ИИ. Реальный content и сроки согласованы владельцем продукта; keyboard/mobile доступность, корректные маршруты. Политики не заменяют explicit paid consent.

Source: `src/pages/home/HomePage.tsx:400–405`, `src/pages/auth/DemoAuthPage.tsx:149–163`.

### P1 для открытой регистрации — определить recovery и жизненный цикл аккаунта

**Observed:** `/login` recoverylink0 на375/1280. **Code-inferred:** в `ScanRoutes.tsx` нет recovery/verify/delete UI маршрутов; backend/email delivery/ручные процедуры не аудировались. Нельзя из этого заключать, что серверный recovery отсутствует.

**AC:** либо рабочий owner-safe reset flow с одноразовым ограниченным по времени подтверждением и одинаковыми внешними ответами для защиты от enumeration, либо до открытой регистрации явно указан проверенный канал восстановления/поддержки. Решить подтверждение email, смену пароля/выход из сессий и удаление account/data; покрыть privacy/abuse правилами. Для invite-only pilot допустим согласованный ручной процесс, не молчаливое отсутствие пути.

### P2 — нормальная страница для неизвестного публичного маршрута

**Observed + source-confirmed.** Открыть `/audit-not-found-<случайныйUUID>`: URL меняется на `/scans`; anonymous попадает в gate сканов,404 heading отсутствует. Битая ссылка выглядит как необходимость входа.

**AC:** понятная not-found page без переадресации в unrelated protected flow, ссылки домой/назад; URL сохраняется для диагностики, корректный title. Private missing/foreign reports по-прежнему не раскрывают существование/владельца. Direct-navigation HTTP semantics отдельно согласовать с SPA hosting.

Source: `src/app/routes/ScanRoutes.tsx:31–32`.

### P2 — убрать стендовую операторскую инструкцию из обычного account

**Observed + source-confirmed.** `/account`: ID аккаунта и инструкция «для разрешения доступа к сканам» на основном экране; intro смешивает account UX со стендовым режимом. Сам ID не объявляется секретом или уязвимостью.

**AC:** основной экран объясняет пользователю доступ/настройки и следующий шаг; ID/диагностика — в дополнительных details/help; при реальном запрете есть понятная причина и канал обращения. Не убирать auth/permission fences и не обещать права только из факта входа.

Source: `src/pages/auth/DemoAuthPage.tsx:108–113,133–137`.

### P2 — branding, базовая семантика и полезные ошибки формы

**Observed:** public title=«Диплом»; footerElement/contentinfo0; skip-link отсутствует; native validation работает, inline alerts после malformed input0. **Code-inferred:** index единственный title без product meta; это не полный WCAG/SEO аудит и не доказательство, что native validation недоступна screenreader.

**AC:** понятный product/route title, public description; semantic footer/contentinfo, keyboard-visible skip-link с реальным focus target; field-specific русские сообщения с привязкойaria-describedby/errormessage, focus на ошибке без потери введённых данных. Проверить screenreader/contrast отдельно; уже работающие labels/focus/overflow не регрессировать.

Source: `index.html:7`, `HomePage.tsx:68–85,400–405`, `DemoAuthPage.tsx:149–155`.

### Отдельный verification gap — source assessments

**NOT VERIFIED, не production defect.** Actual report почему/действие/installed/fix assertions дошли до source-assessments, затем этот дополнительный check упал. Не объявлять данную область полностью принятой. Перед релизом отчётных source-links провести один isolated deterministic/source-assessment check с безопасным error-stage, включая несколько оценок одного источника/разные provenance. Не требуется новая матрица или автоматический scan, не смешивать с nativeAI quality.

## P0 release gates — не findings этого UX-аудита

Публичный internet-production нельзя разрешить только по happy-path8081. Следующие пункты **NOT TESTED здесь** и требуют доказательства, не являются заявлениями о найденной дыре:

1. Целевой domain/HTTPS, redirect/HSTS policy, session cookie/CSRF/origin protection, logout/revocation и isolation; проверить на разрешённых собственных accounts, не чужих данных.
2. Abuse/capacity: registration/login throttling по корректному client identity за proxy, native scan quotas/concurrency/queue/cancellation/resources, допустимые target profiles, предсказуемые429/503 без дублирования работ.
3. Хранение/эксплуатация: restore-rehearsal backup, retention/delete policy дляaccount/scans, redacted logs, metrics/alerts, disk/queue/CVE DB freshness monitoring, deploy/rollback runbook. Ничего из этого аудит не менял/не запускал.
4. AI может оставаться выключенным/заfeatureflag до отдельной приёмки consent/cost caps/provider timeout/качества/grounding на согласованном budget. В этом обходе LLMPOST0; GET readiness/history не доказывает качество/денежную безопасность nativeAI.
5. На production hosting отдельно замерить performance/Core Web Vitals и пройти screenreader/контраст.423auditGET не является performance regression finding.

## План выпуска

**Шаг1 — определить режим запуска:** controlled/invite pilot без AI или открытый публичный сервис; назначить ответственных за auth/abuse/data/ops gates. У каждого P0-gate должен быть evidence/owner, а не фраза «проверили сайт».

**Шаг2 — закрыть P1-пользовательские препятствия:** актуальный landing, operator/privacy/support, recovery strategy; подготовить понятный путь «вход→образ→проверка→итог» с реальными ограничениями.

**Шаг3 — короткая P2 UX-полировка:**404, account diagnostics, title/landmarks/skip link, field feedback. Source-assessment verification gap закрывать отдельно, не переписывая auditFAIL вPASS.

**Шаг4 — приёмка выбранного release scope:** повторить только затронутые targeted tests и один bounded own-account smoke после rollout; зафиксировать go/no-go отдельно от полного production/security/paidAI acceptance. Никакого авто-deploy или новой native попытки этим планом не разрешено.

Итог: core native flow выглядит пригодным для controlled pilot по наблюдённому scope. Готовность к открытому production НЕ подтверждена; основные видимые долги — доверие/навигация/аккаунт/public info, а основные непроверенные риски — operational/security/abuse и optional paidAI.

## Изменения этого аудита

Созданы только `tests-e2e/prod-readiness-audit.mjs` (необходимый isolated bounded browser runner) и этот Markdown. Production/старые runner/test suites/исторические artifacts не менялись. Native/private screenshots не создавались; credentials уничтожены с завершением собственного runner процесса. Реализация/задачи в tracker/деплой не выполнялись.
