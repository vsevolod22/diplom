# Public timeout — FINAL HANDOFF: HOLD, сначала восстановить v1/30s

## Текущий STOP и приоритет этой записи

**Timeout config НЕ МИГРИРОВАН, 90s НЕ DEPLOYED, новых реальных LLM requests — 0. TASK42 остаётся blocked. Три timing proposals — HOLD / NOT APPLIED.**

Этот новый additive handoff **supersedes прежний working README и operational guidance для текущего HOLD**, включая ранние working/handoff/manifest/evidence формулировки RUNNING, NOT_RUN или READY. Он уточняет [предыдущую HOLD-запись](public-timeout-20261027-hold.md), не переписывая её или исторические receipts. Старые READY/no-HOLD в TASK42 и документах не являются текущим runtime verdict. Root README обновляет координатор; эта lane README не редактирует. Ни эта запись, ни старое разрешение ONE request не дают права слепо повторять recovery, config migration или запрос.

Область: `/Users/vsevolod/Documents/oldstartup/diplom`, Flownix `520a0059-d0f2-4f86-8d93-fc15035a5715`, `DIP-TASK-42`, существующие компоненты `DIP-COMP-1` / `DIP-COMP-3`. Перед записью заново прочитаны полный TASK42 с комментариями и policy: full / strict / approval=false / spec_first=false / parallel / direct. Статус, content, progress, references и компоненты не менялись.

**Provenance:** operational, review и test результаты ниже переданы пользователем/координатором. Эта docs lane не исполняла проверки engine/runtime, не читала private state, keys, lock/backups или raw helper/test logs и не делала HTTP probes. Сохранённые локальные manifest и предыдущий hold прочитаны. Это handoff evidence, не независимая повторная runtime-верификация. Filename27 — серия документации, не дата incident; отдельный текущий UTC timestamp записи не выдумывается, tracker comment получит серверное время.

## Фактическое состояние: existing CVE preservation HOLD

| Объект | Последняя передача координатора | Что из этого НЕ следует |
| --- | --- | --- |
| Первая timeout upgrade CLI попытка | **REFUSED до получения собственного owner operation lock** из-за уже существующего CVE scheduler HOLD | Это не timeout commit, не успешная migration и не повод повторить CLI |
| Config | **30s / descriptor v1**; timeout migration original/pending files отсутствуют | Отсутствие файлов timeout migration не означает отсутствие original CVE artifacts |
| Scheduler incident | **2026-10-26T21:42:53.939Z–2026-10-26T21:45:55.327Z**, phase=preservation, HOLD | Это UTC26, не27; HOLD не создан timeout migration |
| Public8081 | Probe **HTTP000** | Нет успешного ответа; 000 не HTTP status сервера и не доказанный provider отказ |
| Protected8080 | **HTTP200** | Не доказательство public readiness или завершённого preservation |
| Worker | Новый worker active | Не доказательство согласованного healthy stand |
| API/web | Старые API/web остановлены, clean exit0 | Они не объявляются running/READY; exit0 не объясняет helper failure |
| Gateways / init | Два gateways running; два init containers exited0 | Не доказательство восстановления или preservation/equality PASS |
| Timeout rollout / generation | **Нет 90s deploy; новых real LLM requests0** | Не refund и не обнуление historical UNKNOWN liabilities |

Original unfinished pair: **`refresh-ae36659bf3268f7e6cb93d8d070ac77d`**, paired deploy с тем же suffix **`ae36659bf3268f7e6cb93d8d070ac77d`**. Это текущий exact audit, не старый recovery route.

Два разных набора evidence нельзя смешивать:

1. **Original fenced6journals и durable four-store original присутствуют**, по координатору. Сохранить без overwrite, cleanup или подмены новым audit.
2. Неуспешная **before-API helper** попытка завершилась **exit73** и оставила **3journals**. Эти три journals — **не завершённый export и не equality proof**. Они не заменяют original retained set. По числу journals нельзя домысливать отсутствующий store или причину отказа.

**Root cause UNKNOWN. Recovery design pending — не permanent failure, не доказанная потеря данных и не уже выполненный fix.** Наличие сохранённых original artifacts не заменяет фактическую проверку сохранности при будущем восстановлении.

## Recovery: offline checker не является executor или разрешением

Новый `public-cve-completion.mjs` — **pure OFFLINE assertion checker**:

- Нет actual engine validation и нет executor.
- Его token **НЕ recovery permission**, не разрешение unlock/lifecycle/config действий.
- **48 tests PASS относятся только к receipt logic**; не live recovery, не current topology validation и не preservation acceptance.
- Реальное **mixed-generation recovery НЕ IMPLEMENTED**. Независимые flow **P1 requirements outstanding**, recovery **SOURCE GO отсутствует**.

Timing/deadline chain SOURCE GO, исправление трёх migration P2 и ONE-summary-only runner SOURCE GO не переносятся на recovery. Ни historical recovery token, ни новый offline token не разрешают продолжать этот exact audit. Следующее действие владельца сейчас — отдельно согласовать recovery design/implementation и независимую проверку outstanding P1, не запускать имеющуюся старую процедуру.

## Что разрешено и что запрещено сейчас

Сохранить existing **LOCK/HOLD, original backups, fenced journals и durable four-store original**. Timeout source frozen; новая документация не снимает freeze. Никаких app/script/test/closure edits этой lane.

**Сейчас НЕ выполнять:**

- Replay старого recovery/continuation/token/ack или ordinary up, restart, refresh, deploy.
- Retry config migration, в том числе потому, что original/pending timeout files отсутствуют.
- Delete/unlock/overwrite/prune/cleanup/rollback retained artifacts или обход coordinator/shared lock.
- Key/env/private-history/DB/lock-holder reads; accounting reset, quota refund или forgiveness UNKNOWN liability.
- Дополнительный реальный LLM/browser/native request, config test или автоматический запуск других generation операций.
- APPLY/approve/reject/discard/delete/update/re-propose/submit timing proposals; waiver, parent cascade, acceptance или task closure.

Это ограничения текущего HOLD, а не утверждение о невозможности дальнейшего восстановления.

## Source target и границы неизменности

Reviewed timing target, **не фактическая конфигурация**:

- Public API90s; public transport absolute90s включая CONNECT; CONNECT5s / TLS10s / response idle95s.
- Trusted dedicated gateway95s с `--public-90s`; public proxy100s **inter-read**, не absolute whole-response deadline.
- Generation client105s / whole generation UI120s; короткие read/metadata/decision timings не расширяются.
- Descriptor v2 exact timing `public-8081-90s-v1` связывает API90 и trusted flag. Prior v1 остаётся strict30s/no flag; legacy API ceiling30000 неизменён.
- Chat pending deadline: begin + max(40000ms, policy.timeoutMs +10000ms), то есть public90→100s / legacy<=30→40s; это не новый reservation/provider budget и не rewrite сохранённых deadlines.

Fixed OpenRouter / `xingchen-agi/xing4.0-29b-a4b:free` / Phala, exact approved enabled free/global/no-storage/all-zero profile и disclosure не меняются. Без budget/model/provider/privacy/price/token/byte/observation-reservation-receipt-window изменений; noRetry/noFallback, owner/session/report/source/policy/fresh consent/CAS/publication/accounting fences сохраняются. Timeout входит в policy hash: старые context/consent/cache bindings не дают authority новому профилю. Новые calls0 не превращают исторические FAIL/BLOCKED/UNKNOWN или неизвестный расход в zero.

Migration source имеет scoped independent GO после clearance3P2, но **не был успешно применён к actual config**. Будущая отдельно разрешённая migration должна сохранять reviewed двухфазную схему: read-only eligibility check под своим пустым shared lock **до intent**; затем exclusive exact intent, pinned read-only intent FD, exact prior bytes/source hashes/check receipt/config+directory identity fences через replace/postflight. Trusted `/usr/bin/python3 -I -S -B`, minimal fixed env; exclusive backup exact prior bytes сохраняется. После commit dispatch любая неопределённость означает **backup+lock+HOLD**, не blind retry/cleanup/rollback. Existing scheduler HOLD не обходится этой схемой.

## Evidence: точные scopes, не full historical PASS

Все результаты ниже — coordinator-reported, без rerun этой lane. Counts не складываются; overlap не установлен.

| Scope | Результат и предел |
| --- | --- |
| Config boundary / timing / CVE Node scope | **47 PASS**, не live incident recovery |
| Focused old normal + v2 stand validation | **20 PASS**, не весь historical suite |
| Два конкретных tempSQLite normal30→90 timing rollout cases | **2 PASS**, не actual config migration |
| LLM scoped suite | **178 PASS**, не provider generation acceptance |
| UI scoped suite | **384 PASS**, не live UI/semantic acceptance |
| Gateway scoped suite | **14 PASS**, не current stand readiness |
| Root tsc / lint / main+admin builds | **PASS** в переданном scope |
| Offline completion checker | **48 PASS receipt logic ONLY**, нет executor/engine validation/recovery GO |
| Direct historical full stand suite | **900s TIMEOUT / INCOMPLETE**, много отдельных PASS, но **НЕ whole-suite PASS** и не доказанный конкретный failed case |

900s — timeout тестового harness, не product deadline. Source evidence: deadline chain SOURCE GO, migration re-review cleared3P2/SOURCE GO, ONE-summary-only runner SOURCE GO. Ни один из этих verdicts не означает actual90s deploy, восстановление mixed generation, successful summary/ru translation/history или privacy/billing/semantic fidelity PASS.

## Три существующих full proposals — оставить неизменными

| Документ / base | Delta ID | Зафиксированное full-body validation evidence |
| --- | --- | --- |
| DIP-DOC-8 /v6 | `0bf837d8-7f2b-4c4b-abb6-ad5832cc1f10` | Полное raw resulting body отдельно передано MCP validate_spec: **valid:true** до proposal |
| DIP-DOC-15 /v5 | `c75ee239-0a00-475b-9fd5-fd2e254bb8a6` | Полное raw resulting body отдельно передано MCP validate_spec: **valid:true** до proposal |
| DIP-DOC-16 /v5 | `8dbc48ae-0d0b-468d-9035-962e388b259f` | Полное raw resulting body отдельно передано MCP validate_spec: **valid:true** до proposal |

По сохранённому manifest: все state=proposed/review_status=pending, **NOT APPLIED**, source TASK42; removed/renamed requirements0. Три полных validation результата — authoring evidence, не actual deployment/acceptance. DOC9v4 untouched. В этом финальном docs-only шаге remote deltas/full bases заново не перечитывались и proposals не мутировались; таблица не выдаётся за новый remote read-back.

Полные bodies и receipts: [proposal manifest](public-timeout-20261027-proposal-manifest.md), [proposal receipts](public-timeout-20261027-proposal-receipts.json), [DOC8 full](public-timeout-20261027-doc8-reconciled-full.md), [DOC15 full](public-timeout-20261027-doc15-reconciled-full.md), [DOC16 full](public-timeout-20261027-doc16-reconciled-full.md). Сохраняются целиком без rewrite. При approval=false pending не добавляет обязательный human gate сервера, но **explicit coordinator APPLY HOLD остаётся обязательным**.

## Безопасная последовательность будущего владельца — не команды к исполнению

1. **Сейчас сохранять HOLD и artifacts.** Зафиксировать exact original audit/pair и переданное mixed-generation состояние без overwrite. Никакого запуска из этой записи.
2. **Отдельно авторизовать recovery work.** Спроектировать/реализовать recovery именно для этого audit/pair и фактического retained state, закрыть outstanding independent flow P1, получить независимый review/SOURCE GO и actual engine validation в разрешённом scope. Offline receipt token недостаточен. Execution authority остаётся у координатора, не у docs/checker lane.
3. **Сначала восстановить и проверить coherent original v1/30s stand.** В рамках отдельно одобренной recovery procedure доказать original four-store preservation/equality, фактическую согласованность generation/topology, public readiness и сохранность protected side. Никакой timeout upgrade внутри recovery. Сейчас этот результат отсутствует.
4. **Только после успешного v1 восстановления — свежий отдельный migration/deploy GO.** Заново проверить source freeze/closure, config/profile/descriptor, точные prior bytes и отсутствие конфликтующего HOLD/lock согласно reviewed eligibility, сохранность artifacts и fixed free guards. Затем координатор может выполнить **одну новую** отдельно разрешённую30→90 config migration и reviewed deployment. Не безусловно повторять первый CLI: actual retained state и eligibility должны быть проверены заново. Любая uncertain commit ситуация — сохранить backup/lock/HOLD, не вторая попытка.
5. **Specs применять только после actual reviewed deployment/preservation и explicit APPLY GO.** Непосредственно перед APPLY перечитать fresh policy, полные current DOC8/15/16 bases и полные existing deltas, сверить source/base/body. Stale base/source не заменять старым body; при несовпадении остановиться за согласованием. Не создавать дубликаты и не менять нынешние proposals в этом handoff.
6. **ONE summary-only real request — отдельный последующий gate.** Даже после readiness нужны текущая coordinator authority, свежие context/consent/profile/owner/source bindings и исключение другой automation. Никакого запроса сейчас; failure/timeout/unknown означает STOP, не retry/fallback/refund. Один summary не квалифицирует одновременно chat/history/translation/semantic quality.

## Итог этой docs lane

Создан **только новый** `docs/public-timeout-20261027-final-handoff.md`; после fresh TASK42/policy read добавляется один `[blocker]` comment. Не меняются существующие docs/README/source/closure/proposals/status/content/progress/parents. Нет waiver/cascade, native work claim, app/private/runtime/provider/Git операций или новых tests/config checks. Эта запись не подтверждает выполненное recovery, actual timeout migration или successful generation.
