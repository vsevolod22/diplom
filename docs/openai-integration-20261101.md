# Website batch и Direct OpenAI — актуальный handoff

## Последний фактический статус — READY

По latest handoff владельца; в этой docs-only правке runtime, исходники и проверки повторно не запускались. Этот раздел заменяет прежний offline-статус ниже, не удаляя его историю.

- **Текущий website batch `d638284da9710feaa0f6f73a5c8e98dd` — READY**; source `d41ce475b2a0b8206b9dd32ddd4ebd582350c9e1ba22d8a383b5b52ef7644ca4`, сверка **517/24**. По handoff: **API healthy, root HTTP200, anonymous auth401, четыре хранилища сохранены**. Native NONAI завершена: **подтверждены перечисленные ниже scoped checkpoints**, не full-clean/whole-website PASS.
- Предыдущий OpenAI deployment **`537a8e5a18ba50d4ff9a09e6c486ce73` — READY**; source `498a6189349e94aa6b811f18362d1c0a63d8219bbbbff66c857f3ee0ca6740ab`,513/24,8services/8networks. Именно к нему относятся две native AI-проверки ниже; они не перезапускались на новом batch.
- **OpenAI `gpt-5.4-mini-2026-03-17` активен, explicit uncapped**: локального денежного потолка нет, технические ограничения и accounting сохраняются. OpenRouter сохранён, автоматического fallback нет. Secret только server-side; значения и детали ключа здесь не фиксируются.
- Текущий structural OpenAI contract: каждый text начинается русской буквой, содержит **минимум три русские буквы**, только русский алфавит, обычные пробелы и разрешённую пунктуацию — **без латиницы, цифр, скобок и переносов строк**. Точные технические факты сервер берёт из процитированных findings для source cards каждого абзаца; bindings/citations остаются отдельными точными полями. Policy связывает prompts и schemas. Нет posttranslation, repair или retry; authority/receipt/commit-before-publication guards сохранены.

### Native NONAI на batchd638 — фактически проверенный scope

По последним комментариям TASK47, attempt `b5762101-d14a-44b6-bdba-390b14a98036`: **одна actual browser session/account, два native scan (normal + own cancel), cancel POST1, LLM POST0**. Сессия закрыта.

- **PASS:** list/create и keyboard на desktop1280/mobile375, overflow0; исключение optional `sessionStorage.getItem` не ломает форму и последующий запуск.
- **PASS:** active progress<100 и reload → completed100/all4checked, затем report reload; SBOM controls сохраняют DOM/focus/unapplied draft без неявного фильтра.
- **PASS:** own cancel200 → authoritative GET cancelled → reload cancelled без повторного/автоматического POST; logout скрывает cached email, `/me`401, собственный report недоступен.
- **Live NOT_VERIFIED:** lost-response cancel race и active SSE-close при logout — focused tests отдельно, не live proof. Исключения `setItem/removeItem` live также не проверены: эти действия их не вызывали.
- Две начальные ошибочные runner assertions до scan POST сохранены; continuation была в той же сессии, не новым journey. Исторический post-flow `unhandled=true` имеет **UNKNOWN cause**, не доказанный application bug. Последующие **offline runner8/8 PASS** — не повтор native journey и не основание объявлять его full-clean.

Evidence из TASK47: [actual scoped acceptance](../tests-e2e/non-ai-batch-b5762101-d14a-44b6-bdba-390b14a98036.md), [runner diagnosis и закрытие сессии](../tests-e2e/non-ai-batch-runner-diagnosis-b5762101-d14a-44b6-bdba-390b14a98036.md). Это атрибутированный результат Sol/координатора, не новый запуск этой docs lane; не приёмка всего сайта или всех задач.

### Две отдельные native AI-проверки на предыдущем deployment537a

| Scope | Подтверждённый результат по handoff | Accounting этой проверки |
| --- | --- | --- |
| Summary на собственном completed scan | **PASS:** ровно 1 POST → HTTP200, exact source cards; durable GET/reload без дополнительного POST | input **13489**, output **738**, estimate **$0.013438**, held **0** |
| Отдельный CHAT-ONLY run | **PASS:** summary POST **0**, chat POST **1** → HTTP200; настоящий NDJSON completed, history **1 turn**, reload без нового POST, source cards | estimate **$0.014098**, held **0** |

Это **не один combined run**, не подтверждение двух chat turns, legacy acceptance или готовности всего сайта. Estimates — не invoice. Held0 относится только к указанным проверкам: прежние guard/HTTP failures и их accounting сохранены; **57497 microUSD ранее неизвестной liability не очищены**. Глобальное отсутствие liabilities не заявляется. **Новых платных вызовов не выполнять.**

**Capacity blocker текущего batch снят:** resource policy **total48/active32/archive16/batch8/refs128** развёрнута; catalog **33/48 = 24 active + 9 archived**, references **49/128**. Capacity scoped **18 PASS**, reviewer **168c GO**. Archive/deletion не выполнялись. Прежние catalog32 и требование maintenance перед этим rollout — исторический снимок, не текущий HOLD; это не разрешение на cleanup.

**DIP-DOC-17 v2 применён** по coordinator final GO: `9c7fa16b-d107-4f5f-a868-2c2df04cc5a8`, base1→v2, post-apply `validate_spec: valid=true`,7 modified/0 added/removed/renamed. Собственная superseded `f699bb75-0213-4eb5-bd21-c33c61993cee` discarded с сохранением истории. Применённое тело сохраняет датированный snapshot537a; его future capacity/reviewer-pending сведения уточняются текущим handoff выше и ниже. Прежние API1731/1737/UI1331 не объявляются latest full PASS; новых full checks или закрытия задач нет.

**Website fixes теперь включены в batchd638:** original-session enqueue/SSE fencing, committed replay перед новым CVE admission, missing-ledger503 вместо404, optional storage fallback, stable report controls/focus/SBOM draft, cancel unknown→manual GET и late-auth fresh reactive verification. Frontend **2d GO**, reactive P2 закрыт в scoped review; Sol **13 UX + 10 gate + 1 TS-fix PASS**, root typecheck PASS. Backend три исправления: **e2 GO, Sol16 PASS, API tsc PASS**. Это результаты координатора/reviewers, не запуски этой docs lane и не blanket acceptance TASK47/44/10/22/4.

Единственный нормативный пробел закрыт в **DIP-DOC-7 v4**, source TASK47: full delta **`c9a57823-6a85-45a9-adda-4df6e163aff1`**, base3→v4, **applied** по coordinator GO после exact source confirmation. Ops **1 added**, прежние requirements/body сохранены, pre-apply validation valid=true. Missing ledger для допущенного корректного status/Secrets read —503 SCANNER_UNAVAILABLE; genuine missing/foreign при доступном ledger —404. Это контракт, не live fault-injection proof. Остальные fixes уже покрыты DOC1/2/3/7, дополнительных дельт для них нет.

В DOC14 v4 нет нормативного deployment catalog limit32; history/cache bounds не заменяются новой deployment capacity policy. Native NONAI подтверждает только перечисленный выше scope; полная готовность сайта, TASK2/4 security и host-broker scope не объявляются. **Auth proxy-IP shared20** остаётся отдельным public multiuser hardening вне local batch. **Report export не обещан как feature.** Source/tests/runtime/paid calls в этой lane не выполнялись; task statuses/progress/parents не менялись.

## История — offline source-сверка 01.11.2026, до activation/rollout/native

Следующие сведения сохранены как прежний снимок, **не текущие блокеры или статус**; актуальный handoff выше имеет приоритет.

**HOLD: нет установленного real key, активации конфигурации, live OpenAI или v6 deployment.** Эта docs-only сверка читает исходники и Flownix, но не запускает приложение, тесты или инфраструктуру. Применение дельты DIP-DOC-17 — только после coordinator final-review GO. Задачи/родители не закрываются.

### Решение владельца и применимость (исторический снимок)

- Выбрана точная модель **`gpt-5.4-mini-2026-03-17`**, не прежний кандидат 4.1-mini. «Не ставь лимит пока что, но подготовь всю логику» означает explicit `uncapped`, не отсутствие конфигурации. Предложенные ранее $0.10 не утверждены и не являются бюджетом.
- В source-контракте OpenAI request/user/scan monetary limits и remaining — `null`; reserve/used/held/carried остаются числовыми estimates. Finite token/time/byte/concurrency/storage/receipt/observation bounds обязательны. Технический observation ceiling — не совокупный денежный лимит. `capped` остаётся подготовленным отдельным режимом.
- `LLM_PROVIDER=openai` выбирается явно. Отсутствующий selector сохраняет OpenRouter; неверная либо неполная выбранная OpenAI-конфигурация отказывает без fallback. Наличие кода или ключа ничего не включает.
- DOC17 уточняет только direct OpenAI summary/chat: прежние OpenRouter-only/free-only/model/zero-cost предположения DOC8/9 не переносятся на этот путь. Общие auth, owner/report, sanitized context, citations, durable commit и сохранность продолжают действовать. DOC16 translation остаётся отдельным OpenRouter-путём. Прежняя история не отменяется.

### Реализованные source-контракты (исторический снимок)

| Область | Прочитанный источник / граница |
| --- | --- |
| Policy/accounting/runtime — TASK48 | `server/api/src/llm/openai-{policy,usage,environment}.ts`, `provider-runtime.ts`: явные rates и согласованный mode; exact BigInt estimate с округлением вверх; unknown не превращается в cost0. Общий user+scan ledger сохраняет исходные окна/liability и exactly-once settlement. Смена provider не сбрасывает квоты. |
| Backend integration — TASK49 | `openai-prepared-request.ts`, `openai-provider.ts`, `llm.service.ts`, `history.service.ts`: один и тот же immutable prepared payload для sizing/reserve/dispatch; receipt до проверки/публикации результата, durable commit до success. GET/reload не генерирует; JSON/NDJSON не raw token stream. Русский ответ сразу, без posttranslation/repair/retry. |
| Concurrency fix | `provider-runtime.ts`: resolver-wide admission для summary/chat, owners и config rotations; минимум текущего/исходного/активных limits, до чтения credential; освобождение в `finally`. Не обещание распределённого multi-process limiter. |
| Paid UI — TASK51 | `reportPreferences.ts`, `reportAutomation.ts`, `OpenAiDisclosure.tsx`: старый free opt-in не разрешает paid; fresh exact policy/disclosure/mode grant, deep clone/freeze grant/disclosure/prices. Chat только Send. Uncapped явно показан как платный режим без локального денежного потолка. |
| Translation | `translation.service.ts`, `provider-browser-contract.ts`: отдельный owner-first GET `/api/v1/browser/scans/:scanId/llm/translation/readiness`, OpenRouter metadata, без вызова модели. Не зависит от выбранного summary/chat provider; при uncapped несовместима (`quota-policy-incompatible`), без reset/counter split. |
| Secret/gateway/v6 — TASK50 | `openai-key-environment.ts`, `server/deploy/openai-secret-bootstrap.mjs`, `scripts/public-llm-stand.mjs`; подробный интерфейс — [openai-deployment.md](../server/deploy/openai-deployment.md). Новый explicit `up-openai`, 8 services/8 networks, сохранённые v1–v5 и four-store fences, web last. Код есть, rollout не выполнен, independent v6 review не завершён. |

Runtime authority — только server `OPENAI_API_KEY`. Отдельно разрешаемый bootstrap читает API-only readonly защищённый volume, строго проверяет payload/ownership/modes и инжектирует ключ в ENV API-процесса через execve. Это не provider key-file fallback: ambient key не спасает плохой volume. Нет ключа в Docker `Config.Env`, Compose env/env_file, image/build, worker/browser/gateway или отчётах. Здесь не читались и не сохранялись secret/ENV contents; provisioning не выполнялся.

### Цены — справка, не активация и не invoice (исторический снимок)

[Официальная страница модели](https://developers.openai.com/api/docs/models/gpt-5.4-mini) прочитана 01.11.2026: standard input **$0.75**, output **$4.50** за 1M токенов; cached input **$0.075**. Для обычных input/output это 750000/4500000 microUSD per million, **не defaults и не установленная конфигурация**. Core считает cached input по полной input rate консервативно; completion counts включают reasoning. `server-estimated-configured-rates-not-invoice` не является счётом или гарантией списания. Дополнительные категории/fees и regional uplift не разрешаются автоматически. `no-training`, `store:false` и operator approval не доказывают ZDR, регион либо соблюдение провайдером.

### Evidence и оставшиеся gates на момент offline-сверки (история)

- API **1731/1731** из TASK52 и UI **1331/1331** из handoff — более ранние offline snapshots, **не latest full PASS** после последующих fixes. В частности, mutable grant, concurrency/rotation, translation readiness и поздние usage/send изменения требуют итоговой независимой сверки. Эта lane тесты не перезапускала.
- TASK50 сообщает scoped offline v6 checks; полный stand suite ранее timed out, historical backup/schema fixture failure не объявлен исправленным. Нужны independent full v6 fake-engine/negative review и Linux/Node24 bootstrap/image/ownership qualification.
- Сообщённый координатором 8081 `136… READY` здесь **не перепроверялся**. Ранее NONAI native 8/8 с нулём LLM calls не доказывает OpenAI. Старые provider FAIL/UNKNOWN и legacy acceptance остаются историей.
- До эксплуатации: final coordinator review, совместимый финальный source snapshot и регрессии, reviewed nonsecret config/rates/data handling/finite technical limits при выбранном uncapped; отдельные GO на hidden provisioning, preserving deployment и bounded native OpenAI. Не запускать старые free-only writers/rollback поверх paid rows. No migration/reset/cleanup подразумевается.
- Protected8080, accounts/reports/history/quotas/JWT/volumes/networks, retained CVE partial и scheduler OFF не затрагивались. BUG2/TASK42/TASK46 и TASK48–52 не принимаются автоматически.
