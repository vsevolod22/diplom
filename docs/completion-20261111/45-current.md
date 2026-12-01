# Текущее состояние — 17 ноября 2026

## Подготовленный frontend-кандидат — 17 ноября, НЕ опубликован

Рабочий корень: `/Users/vsevolod/Documents/diplom`. Обязательные React-скиллы
доступны из `~/.agents/skills`, Node v23.11.0 доступен; копирование из старой
папки не понадобилось. Flownix MCP отвечает, существующий `.flownix` разрешает
проект DIP; изменений трекера в этом проходе нет.

- Два агента с непересекающимися областями записи подготовили оформление
  ИИ-разбора и анимации пути проверок. Тёмная/лаймовая палитра сохранена.
  Шапка, пустое/ожидающее/готовое/ошибочное состояния, инертный текст модели,
  карточки источников и техническая диагностика визуально разделены.
- Условия передачи данных и ограничения остаются перед opt-in, включая
  неизвестную retention и до двух отдельно учитываемых ModuleAPI-запросов.
  Клиенты, backend и request/state fences не изменялись для оформления.
- Движение: ограниченное появление первых строк списков/находок, блоков запуска
  и отчёта; плавное раскрытие native details; pending-only индикаторы; плавное
  отображение настоящего прогресса. Reduced motion отключает движение.
  Числовой прогресс проверен отдельно на компоненте: HTTP parser сейчас его
  не предоставляет. ReportAccordion проверен как компонент, production caller нет.
- Независимое ревью и общая интеграция выявили и устранили влияние новой
  разметки источников на чат: `presentation="summary"` включает новый DOM только
  для разбора; исходный shared 44px link target сохранён. Golden hashes чата
  **не обновлялись**. Первый failed full UI receipt оставлен как failed.

### Финальная фактическая проверка

- UI: **96 файлов / 2311 PASS**, `full-ui-final.log`.
- API: **2350 PASS / 0 FAIL / 3 прежних opt-in SKIP**, sequential
  `--test-concurrency=1`, canonical `TMPDIR=/private/tmp`; `full-api.log`.
- Root/API typechecks, web/admin builds PASS; lint **0 errors / 6 прежних warnings**.
  Large-chunk warnings сохранены.
- Новый composed Chromium: **106/106**, 320/375/1280 × normal/reduced motion;
  промежуточные кадры, running animations/currentTime, реальные disclosure heights,
  16 armed synthetic POSTs без дублирования; stale owner/session/report/policy
  fences. Component-only probes явно отделены от маршрутов приложения.
  Evidence: `test-results/scan-polish-20261117/browser-2026-11-17T11-23-28-838Z/`.
- Совместимость чата/аккаунта: **60/60**, 3 synthetic chat POSTs,
  sourceStable=true, 0 denied/escaped API/pageErrors. Старый runner скопирован
  с изменением только evidence destination, старые receipts не перезаписаны.
  Evidence: `test-results/scan-polish-20261117/chat-account/run-2026-11-17T11-22-14-231Z/`.
- Независимое ревью: `test-results/scan-polish-20261117/review.md`; итоговых
  нерешённых findings нет. Headless Chromium не заменяет VoiceOver/физический телефон.

### Блокер публикации после переноса

`deploy.mjs status` и read-only `deploy.mjs web` отказали (`DEPLOY_STATUS` /
`DEPLOY_PREFLIGHT`), state unchanged, lock not-acquired, fence/switch/migration/
publish не начинались. При первом прогоне Docker desktop-linux daemon был недоступен. В активном
`.local-public-images/compose.cve.json` **5 bind-path значений** всё ещё ссылаются
на `/Users/vsevolod/Documents/oldstartup/diplom`, которого нет; выбранный release
есть под новым корнем. `readProfile` проверяет exact overlay, так что готовность
и web-only backend compatibility пока не установлены. Не переписывать bindings
или provenance автоматически: требуется согласованная процедура переноса
существующего стенда и повторный штатный preflight, затем только web-only apply,
если он разрешён. Новый/параллельный стенд не создавался.

Повторная read-only проверка после включения Docker пользователем: daemon
**28.0.4 доступен**, но штатные status/web-plan по-прежнему отказали до мутаций.
Изолированный вызов `readProfile` подтвердил именно exact overlay mismatch.
Точечный metadata-only inspect трёх существующих public-контейнеров показал:
**api/worker exited**, web running; bind mounts API/worker содержат старый корень
(часть путей с Docker Desktop `/host_mnt` prefix). Root8081 отвечает HTTP200,
что не доказывает доступности API. Shared operation lock отсутствует на момент
проверки; readiness и backend compatibility не установлены. Source manifest
проверенного UI-кандидата по-прежнему совпадает. Контейнеры не запускались и не
пересоздавались; сообщение «включил докер» не трактовалось как согласие менять
защищённые bind-paths. На следующем шаге пользователь явно разрешил подготовку
и проверку безопасной процедуры переноса (см. ниже).

### Подготовка переноса после user GO — 17 ноября

- Проанализированы существующие deploy/recovery функции: штатной generic-команды
  root relocation нет. Healthy-site admission обычного deploy и старые exact
  incident predicates **не ослаблялись** и не переназначались.
- Добавлены только новые `scripts/deploy-relocation-audit.mjs`,
  `scripts/deploy-relocation-audit-fs.py`, `scripts/deploy-relocation-audit.test.mjs`
  и `docs/deployment/relocation-audit.md`. Это **read-only аудит, не исполнитель
  переноса**; `--apply` и неизвестные аргументы отвергаются. Никакого cold recovery
  или разрешения мутаций успешный metadata-план не подразумевает.
- Источники и поведение прошли независимое ревью. Исправлены выявленные TOCTOU
  ancestor-read escape, вывод непроверенных имён и type coercion. FD-anchored
  Python-helper не следует symlinks, не читает JWT/env/key/payload/store contents;
  читаются только четыре разрешённых metadata-файла. Чужие state entries не
  исследуются и остаются отдельным блокером. Docker-проекция не содержит Env,
  healthcheck/container logs или сырых конфигураций; имена и порты ограничены
  существующим public namespace.
- Финальные проверки нового инструмента: **32/32 offline tests PASS**, scoped
  ESLint и JS syntax/Python AST PASS. Evidence независимого review с сохранением
  истории замечаний: `test-results/scan-polish-20261117/relocation-review.md`.
- Живой coordinator-only read-only прогон:
  `test-results/scan-polish-20261117/relocation-audit-live-20261117-r4.json`.
  **metadataStable=true**, narrow plan содержит **ровно5 read-only source changes**,
  все **8 контейнеров** соответствуют immutable image pins. API имеет2 старых bind,
  worker3. Обе роли **exited127**, не clean stop. Остальные runtime peers running,
  initializers exited0. При отдельной безопасной классификации runtime-error
  обнаружены mount-related признаки; это не доказательство сохранности DB.
- Не установлены: текущая целостность/idle и snapshot четырёх stores, signed CVE
  authenticity/freshness, полная custody/history/topology/provider authority,
  foreign consumers и владение OS lease. Существующий deploy эти проверки не
  пропускает, а новый audit их не подменяет. **Следующий этап — отдельный
  snapshot-preserving cold-relocation executor с offline qualification и review**,
  не прямой Compose. Только после его успешного исполнения возможен новый
  штатный web-only preflight/apply.
- Первый и промежуточные failed/blocked receipts сохранены. Последующая сверка
  подтвердила: active overlay по-прежнему равен прежним OLD bytes, shared operation
  lock не создан, UI source manifest совпадает с финальным Chromium-кандидатом.

**Новых публикаций, commits, provider calls, миграций, quota/UNKNOWN resets,
удаления данных или ресурсов Docker не было. Защищённый8080 не проверялся и не
менялся, scheduler не включался.** Ниже — исторические подтверждённые публикации,
не гарантия готовности перенесённого стенда.

## Последняя подтверждённая публикация — bounded summary correction, 14 ноября, 22:28 UTC

Штатный `deploy.mjs app --services web,api --apply` завершился **2026-11-14T22:28:45.383Z**: `new-healthy`, lock released, healthy=true. Миграций и изменения gateway/worker images нет; API/web/worker штатно временно прерывались. Последующие status: ready=true/locked=false, root HTTP200.

### Исправление summary и диагностики 409

- Для ModuleAPI разрешена ровно **одна** дополнительная попытка только после доверенного `content/invalid_json`, завершённого отклонения и сохранённого usage. Фиксированная серверная инструкция требует один полный JSON без Markdown; отвергнутый текст модели не передаётся повторно. Strict schema, модель и validators не ослаблены.
- Обе попытки используют один исходный общий deadline и тот же выбранный отчёт/находки/storage token, но разные prepared body/hash, quota reservations и observations. Первая попытка не возвращается в бюджет. HTTP/network/429/grounding/UNKNOWN/cancel/deadline не запускают коррекцию; перед вторым резервированием и фактической отправкой повторяются auth/report/policy/storage/deadline fences. Проверка времени после синхронных guard COMMIT закрывает отправку на границе истечения.
- На исходном service из HEAD изолированно воспроизведён немедленный второй POST409 `LLM_HISTORY_CONFLICT` после завершённого invalid_json. Теперь освобождается только exact-owned storage reservation доказанно завершённой операции с observed usage; UNKNOWN/in-flight holds сохраняются. **Точная причина присланного пользователем HTTP409 без errorCode по-прежнему не установлена.**
- UI показывает allowlisted код сервера отдельно от HTTP и диагностики провайдера, различает conflict/capacity/context/stale policy/stale report/no evidence. Браузер не повторяет POST автоматически; GET сохранённого результата не восстанавливает причину предыдущего отказа.
- Новая policy identity требует свежего согласия. До opt-in раскрыто: максимум два отдельно учитываемых ModuleAPI-запроса на разбор, узкое условие коррекции. Чат и другие провайдеры не получают автоматический retry.

### Фактическая проверка

- Full API: **2350 PASS / 0 FAIL / 3 прежних opt-in SKIP**, sequential concurrency1; оба typecheck PASS. Первый validation receipt сохранён failed: `env -i` без TMPDIR выбрал symlink `/tmp` и нарушил canonical-path guards. Повтор отличался только явным canonical `TMPDIR=/private/tmp`; guards/deadlines не менялись. Evidence: `test-results/readonly-api-validation-20261115-tmpdir-rerun/`.
- Full UI: **94 файла / 2285 PASS**, root typecheck, web/admin builds PASS, lint0 errors/6 прежних warnings; прежние large-chunk warnings остаются. Первый прогон сохранил один snapshot FAIL из-за Markdown Suspense fallback; controlled race воспроизвёл ровно тот же hash. Test-only ожидание реального Markdown до snapshot устраняет гонку без изменения ожидаемого DOM/hash. Evidence: `test-results/chat-parity-historical-investigation-20261115/`, `test-results/frozen-full-test-after-chat-parity-20261115/`.
- Независимое source review и повторная проверка трёх замечаний: unresolved findings нет; 56 service cases включают10 новых deadline-boundary regressions. Browser composed synthetic: **60/60 PASS**, sourceStable,0 escaped API/denied/pageErrors; `test-results/ui-polish-20261114-final/browser/run-2026-11-14T22-23-07-691Z/`.
- Новых реальных provider calls в этой поставке **нет**. Offline correction/учёт/diagnostic PASS и healthy deployment не доказывают успешность следующего реального ответа модели или точную причину исторического 409. Расходы/UNKNOWN/история не сбрасывались, CVE scheduler OFF.

## Предыдущая публикация — 14 ноября, 20:02 UTC

По следующему запросу пользователя выполнен отдельный UI polish и явное повышение lifetime cap **$5 → $10**. Guarded updater изменил ровно три nonsecret cap-поля в двух installed descriptors, сохранил оригиналы; прежние расходы, резервы и UNKNOWN не сбрасывались. Затем одна штатная публикация `deploy.mjs app --services web,api,openai-egress --apply` завершилась **2026-11-14T20:02:42.470Z**: `ok=true`, `new-healthy`, lock released, healthy=true, auth/history migrations=false/none. Worker image не обновлялся; gateway выбран из-за обязательного scope cap-only v7 transition, не для смены провайдера.

### Что изменилось

- Сняты runtime-container controls и связанный лишний текст на странице создания; backend capture не удалён и не включён.
- Категория находок и фильтры отчёта используют единый тёмный Radix Select вместо системного popup; клавиатура, pending focus, draft/query/session guards сохранены. Два найденных независимым review P2 — stale query commit и latent typeahead — исправлены с regressions.
- Убраны видимые controls «Решения». Сохранённые решения и исторические вопросы/ответы не удалены и продолжают участвовать в прежнем контексте.
- Enter отправляет сообщение, Shift+Enter добавляет строку; IME/key229/repeat, pending и consent guards сохранены. Hover иконки отправки стал спокойнее, touch target44px сохранён.
- Плавное открытие/закрытие чата: retained DOM/preload, немедленные inert/aria-hidden и возврат фокуса; reduced-motion без анимации. Исторический Escape/reopen rootfix сохранён.
- Финансовые labels, counters и warnings убраны из landing/create/report/chat; external-data/privacy consent остаётся. В профиле — реальный account-level read-only GET `/api/v1/auth/ai-usage`, прогресс used/held/remaining и **≈1500 ₽** для $10. Это внутренняя эквивалентность150 ₽/$1, не live FX или платёжный баланс. Точные USD и пояснения свёрнуты в профиле.
- Account и LLM используют один `LlmQuotaRuntime` на композицию; найденное при full regression дублирование DI устранено во всех трёх module graphs.

### Проверки и состояние после публикации

- Full UI: **94 файла / 2206 PASS**,24 snapshots matched; root typecheck и web/admin builds PASS; lint0 errors/6 прежних warnings.
- Full API: **220 файлов / 2290 PASS,0 FAIL,0 cancelled,3 прежних opt-in SKIP**, оба typecheck PASS. Последовательный прогон201.710s; production deadlines и parent timeout30s не повышались.
- Isolated composed browser: **60/60 PASS**,320/375/1280. Зелёные исходники frozen, все **1775 pinned files** сверены перед operator apply. Evidence: `test-results/ui-polish-20261114-final/`.
- Live postflight: status **ready=true,locked=false**, root **HTTP200**, authenticated browser **39/39 PASS** на320/375/1280, loginPosts0/fenceViolations0/page errors0. Real owner-bound GET подтвердил cap10000000, арифметику used/held/remaining и соответствие профилю. Evidence: `test-results/ui-polish-20261114-postdeploy/run-2026-11-14T20-12-47-776Z/result.json`.
- Первые две postflight receipts сохранены failed: matcher неверно распространял запрет financial UI на старые сообщения. Диагностика доказала TRANSCRIPT_ONLY/BUDGET_WORD при чистом static UI. Последующий runner проверяет именно static UI; отдельно подтверждает неизменённую историю. Product redeploy для этого не выполнялся, сообщения не редактировались.

### Не выдавать за исправленное

**По следующему сообщению пользователя ошибка локализована:** POST summary502, `content/invalid_json` — разбор `choices[0].message.content`, уже после успешных outer/model/usage/finish checks. Конкретное старое содержимое и внутренняя причина на стороне провайдера неизвестны; GET404 их не восстанавливает. При самой публикации provider calls не выполнялись.

После отдельного user GO «хоть много запросов» координатор выполнил **7 реальных синтетических диагностических запросов**, без пользовательских отчётов, текущих DB, публикации результатов или сброса расходов. Current full strict — **3/3** валидных summary, simple strict — **3/3**, `json_object` — **0/1**, plain text. Все четыре A/B запроса на25 findings с одинаковым output4096 прошли. Это **не воспроизведение исходного strict-сбоя и не доказательство его исправления**; на том диагностическом этапе менять production на json_object, ослаблять local validators или вводить retries оснований не было. Узкая коррекция выше добавлена позже по отдельному прямому запросу пользователя, не как вывод об успешности этих probes. Рабочие source/model/schema не менялись, новой выкладки для диагностики не было. Все7 usage observations сохранены; configured-rate estimate41321 microUSD, retained reserve charge170475 microUSD, не invoice. Evidence: `test-results/moduleapi-json-live-20261114-representative/results.md` и `summary.json`; исходные journals/freeze/failed observations сохранены. После серии statusready/unlocked; дальнейшие запросы остановлены.

**Модель не переключалась:** публичная документация ModuleAPI не подтверждает встроенный OpenAI web search. Текущий adapter не исполняет web tools; строка модели не добавляет интернет. Актуальный поиск репозиториев/тегов Docker Hub остаётся отдельным discovery, не scanner proof или автоматическим запуском образа. Общий web search требует отдельного adapter/tool accounting и разделения web-источников от report findings. CVE scheduler OFF и прочие внешние ограничения ниже не сняты.

## Предыдущая публикация — 14 ноября, 17:41 UTC

После запуска Docker пользователем штатный `deploy.mjs app --services web,api --apply` завершился **2026-11-14T17:41:21.694Z**: `ok=true`, `state=new-healthy`, `lock=released`, `healthy=true`. Обновлены web и API; штатно временно прерывались API/web/worker. Auth/history migrations и operations upgrade не выполнялись; worker image и gateway images не обновлялись. Provider credentials и CVE scheduler не менялись.

До apply: status `ready=true, locked=false`, read-only plan PASS, все **1710 pinned files** совпали с проверенным кандидатом. После apply: status **ready=true, locked=false**, `http://127.0.0.1:8081/` — **HTTP200**. Настоящий authenticated browser postflight собственного retained тестового аккаунта: **20/20 PASS** на375/1280, `loginPosts=0`, `fenceViolations=0`. Evidence: `test-results/refactor-final/run-2026-11-14T17-41-45-034Z/result.json`. Новые сканы, генерации и paid provider calls не запускались. Это публикация на существующий loopback-стенд, не новый internet/TLS deployment.

Подготовка выполнена параллельно по десяти направлениям, затем изменения прошли независимые UI и operational reviews. Принятые A1/OCI VISION и лендинг сохранены.

### Что вошло в эту версию

- **SBOM:** безопасный возврат фокуса после завершения pending-фильтра, с сохранением native blocking, черновика и query/session guards. Это не обещание отсутствия временного blur во время native disable.
- **Редактор чата:** инструменты не обрезаются на 320 px; `Alt+F10` переводит к форматированию, Escape с toolbar возвращает текст и выделение; Tab/Shift+Tab сохраняют вложенность списков.
- **Повторное открытие чата:** устранена воспроизведённая гонка Escape → reopen. Widget перехватывает принадлежащий ему Escape до отложенного Tiptap blur, без таймеров и принудительных повторных focus. Меню, composition, info dialog, черновики и preload сохранены.
- **CVE refresh:** исправлен доказанный ложный GUARD из-за порядка ключей JSON; drift значений/массивов/ID/epoch по-прежнему отклоняется. Историческая причина B712 остаётся UNKNOWN. Scheduler OFF.
- **Релиз:** устранён exact7/8 mismatch с явными версиями и native admission исторических6/7 и текущих8 entries. Независимый review обнаружил и проверил исправление comment-decoy parser defect; неизвестные формы отказывают, общий JS-parser не заявляется.
- **История/AI:** тесты согласованы с реальными ограничениями, aggregate source budget и актуальными prompt/policy contracts. Summary capacity остаётся **557056 bytes = 8 × 69632**; UNKNOWN liabilities не удаляются и не возвращаются в квоту.
- **Очистка:** добавлен `scripts/release-retention-audit.mjs`: только dry-run по явным sanitized manifests, без удаления, Docker discovery или чтения DB payloads. Старая полная CVE-база по-прежнему HOLD.

### Фактическая проверка кандидата

| Проверка | Результат | Evidence в `test-results/release-20261114-final/` |
|---|---|---|
| Root Vitest, весь include | **89 файлов / 2129 PASS**, 24 snapshots matched | `release-candidate/`; общий freeze sourceStable=true на1710 files. Предыдущий failed freeze в `frontend-final/` сохранён отдельно |
| Весь API suite | **216 файлов / 2277 PASS, 0 FAIL, 3 SKIP** | `backend-v2/`; sourceStable=true, оба API typecheck PASS |
| Root TypeScript / lint / web+admin builds | **PASS**, lint 0 errors / 6 retained warnings | `release-candidate/`; web large-chunk warning сохранён |
| Browser UI, 320/375/1280 | **63/63 groups, 24 journeys PASS** | `browser/browser-ux.md` |
| Быстрые Escape → reopen | **45/45 cycles + 9/9 setup PASS**, recoveries=0, editor blur calls=0 | `browser-reopen/run-2026-11-14T11-17-47-107Z/result.json` |
| Menu/composition edge probes | **6/6 PASS** | `browser/escape-edges-2026-11-14T11-23-07-724Z/result.json` |
| Native/custody focused pack | **444/444 PASS** | `native-parser-goals-final/report.md`; independent `review-ops-final.md` |
| Retention audit | **74/74 PASS** | `../release-final-20261114/retention-audit.md`; также повторён координатором |

Общий контроль после остановки всех source-writers хранится в `test-results/release-20261114-final/release-candidate/`. Его `sourceStable=true` и exit-коды обязательны: первоначальный failed freeze не переименован в PASS. API/app/source bindings повторно сверяются с отдельными receipts; пересекающиеся focused suites не складываются в выдуманное число тестов. Три API skip — существующие opt-in replay tests без `NODE_DLA_REPLAY_DIR`, не скрытые failures. Новые AI, broker и realtime integration tests используют disposable/fake transport, а не live provider/scanner/Engine.

### Что НЕ закончено и не закрывается этими тестами

1. **Операционная приёмка:** штатный CVE refresh/current runtime и периодический запуск остаются неквалифицированными; scheduler не включать. App rollout14 ноября успешно прошёл штатные обязательные preservation/health gates и отдельный browser postflight; это не квалификация periodic CVE refresh.
2. **Security:** нужна nonsecret provider-side отметка отзыва ранее раскрытого credential (UTC/event), без значения ключа, prefix/hash/env. Успешный новый вызов не заменяет отзыв старого.
3. **Ручная и native проверка:** VoiceOver/native phone, настоящие nginx+scanner combined/standalone/resource/DB-expiry rows и bounded provider-quality testing остаются отдельными; платные вызовы и новые реальные сканы здесь не разрешались.
4. **Scope двух веток:** advisory translation требует совместимой provider/accounting policy; live-container capture — изолированного Linux Engine API1.47 и real-chain acceptance. Нынешний broker остаётся default-off; image scanning от него не зависит. Ветки не удалены и не объявлены готовыми.
5. **Публичный сайт:** сервер/домен/HTTPS, client-IP/rate controls, backup/restore и monitoring не настроены; текущий Docker Desktop не является согласованной площадкой для Dokploy.
6. **Данные и tracker:** удаление прежней полной CVE-базы требует разрешённого metadata-only foreign bind-overlap census. Нормативное Flownix capacity amendment требует полного актуального тела вместо устаревшего262144; historical migration/download provenance нельзя изготовить заново. Все исходные задачи и зависимости не объявлены закрытыми.

По отдельному явному запросу пользователя выполнена одна согласованная публикация проверенных web/API14 ноября. Оставшиеся external gates не выданы за завершённые, optional `--verify` не запускался повторно вместо уже выполненного suite. Никаких новых commits/branches, rollback, миграций, quota reset или удаления пользовательских данных в этом проходе не было.

## Последняя фактическая публикация — 13 ноября 2026 (исторические данные)

Штатный `deploy.mjs app --services web,api --apply` завершился **2026-11-13T17:45:07.340Z**: `ok=true`, `state=new-healthy`, `lock=released`, `healthy=true`. Последние web и API опубликованы согласованно, без auth/history migrations. Во время операции штатно прерывались API, web и worker; обновление worker image этим не заявляется.

После публикации:
- `deploy.mjs status`: **ready=true, locked=false**.
- `http://127.0.0.1:8081/`: **HTTP 200**.
- Настоящий браузерный postflight: **20/20 PASS** на 375 и 1280 px; page errors, fence violations и login POST — 0.
- Evidence: `test-results/refactor-final/run-2026-11-13T17-45-30-595Z/result.json`.

Проверены свой аккаунт и сохранённый отчёт, загрузка пяти ответов до открытия чата, открытие по «Задать вопрос», фокус редактора, кнопка-иконка отправки, отсутствие refresh/stop, сохранение черновика, модалка и возврат фокуса, источники, по семь CVE на страницах 1/2 и сохранение клавиатурного фокуса. Новые сканы и provider-generation не выполнялись.

## CVE и сохранность данных — подтверждённый срез 13 ноября

Активна новая проверенная база `9d570840823a4fbd0004ccdd251e89dd59d91aa093df55bc541d493eca406ad0`. После сохранительного B712 Variant-A forward: `siteServing=true`, `cveReady=true`, `hold=false`, `locksArchived=true`.

Полная byte/hash equality четырёх native snapshots относительно исходного fenced baseline доказана до и после запуска API. Аккаунты, scan ledger, история и квоты не откатывались. Исходные partials, journals и оба recovery attempts сохранены в incident archive; временные helpers квалифицированы и удалены. Recovery не выполнял миграций или перезапуска worker.

Обычный refresh ранее остановился на GUARD; его первопричина остаётся **UNKNOWN**. Forward не выдаётся за успешное завершение того refresh (`ordinaryRefreshCompleted=false`). Scheduler не включался: периодическое обновление не квалифицировано. Старые recovery tokens и terminalized commands не повторять.

## Очистка

- Удалены **49 устаревших файлов**: 48 локальных spec mirrors/preparation packets/docs-only generators и один старый HTML preview. Лицензии, текущие контракты, application receipts и recovery evidence сохранены.
- Удалён точный недокачанный CVE layer: **132213568 bytes**, а также два опустевших staging-каталога. Active release и пользовательские stores не затронуты.
- README сокращён до краткого руководства; `docs/README.md` — единый указатель.
- Deletion manifests: `test-results/docs-cleanup-20261111/deletions.json` и `test-results/public-cleanup-20261111/download-deletion.json`.
- Прежняя база `b2809ce135ac38d5bc6d76a8ada8b5ad3800d15684ac83cefb9ce0708715959f` (**1813269383 bytes**) пока сохранена. Она больше не выбрана текущим профилем, но полнота отсутствия чужих Docker bind-пользователей не доказана при запрете inspect защищённого 8080. Удаление требует отдельного разрешения на metadata-only overlap census остальных контейнеров; никакого общего prune не выполнялось.

## Проверки и границы предыдущего выпуска — 13 ноября

- Full root Vitest: **89 файлов / 2109 PASS**, unhandled errors 0. Обёртка frozen-run вернула exit1 исключительно из-за параллельного изменения operational bridge; UI/test bytes не менялись. Это не all-green whole-wrapper claim.
- Последнее изменение numbered pagination: независимые **136/136 PASS**.
- Normal deployment snapshots: реальный native producer/transfer/fsync четырёх disposable stores размером `118784 / 100401152 / 618496 / 172032` bytes, все три фазы; keeper300 сохранён. При модели200ms/RPC полный lifetime109.561/107.098/109.067s. Это offline qualification, не live benchmark.
- Current namespace, schema5 preservation и exact forward прошли отдельные source-bound regression/independent reviews; подробности и неудачные попытки — в report42 и соответствующих `test-results/` receipts. Их числа не складываются в выдуманный общий suite.

Это завершение согласованного web/API выпуска и узкого рефакторинга Create/Chat/discovery, не приёмка всего проекта. Ручной screen-reader/native-phone review, публичный TLS, Linux broker, provider quality, periodic CVE refresh и прочие исходные external gates остаются отдельными. В этой публикации pre-existing candidate-reuse exact7/8 proof mismatch ещё не был исправлен; свежий rollout без history migration этот путь не использовал. Исправление и offline qualification нового кандидата14 ноября описаны выше и не приписываются старому deployment.

Ранние STOP/expired/backend-pending документы относятся к своим датированным срезам. **Текущая сводка — этот файл; старые события не переписаны в PASS.**
