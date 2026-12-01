# Batch27 — acceptance и release checklist

## Статус и границы

Run `2c7679dd-b879-4303-92d3-dd489f465d81`, spec_docs work `a23a6a17-a1e9-4195-b66f-323b78816111`, agent `batch27:spec_docs`. База workspace: HEAD `472246e5ea1c28d0f3240c3058ab27362720136b`, многочисленные pre-existing/concurrent изменения сохранены. HEAD не идентифицирует dirty candidate. Это source/documentation snapshot, **не final freeze, deploy/native PASS или public production readiness**.

По handoff координатора live остаётся `e412479434bb16f97b1d7e4043214eb2`, history schema4. Docs lane не проверяла live, не запускала provider/browser/Docker, не читала secrets/private stores, не работала с protected port, не делала commits и не закрывала задачи. New batch27 не развёрнут и native accepted не объявляется.

## Контракт, подтверждённый чтением source

| Область | Source anchors | Ограничение |
| --- | --- | --- |
| Полные citations | `server/api/src/llm/chat-source-budget.ts:5–31`, `history-contract.ts:78–105,128–152`; browser `src/shared/api/scans/llmChatContract.ts` по независимому review609 | 7650 UTF-8 bytes на serialized source object с report binding; сумма объектов ≤65536, максимум32, OpenAI1–3. Не 32×7650; punctuation массива отдельно в completion proof. Нет обрезания finding/assessments/mandatory evidence. |
| Transport и history | `history-contract.ts`, `history-delivery.ts`, evidence605/609 | NDJSON line8192 включая LF, total196608, frames52, delta1024, delivery5s; chat completion padding102400 не увеличен. Проверяются все возможные citation subsets до reserve/send; optional reduction не выбрасывает mandatory findings. |
| Finite predicate | `provider-diagnostic.ts:23–27,77–105` | Только11 значений `X-LLM-Content-Predicate`, factory-bound к `content/invalid_content`, first cause. Не raw token/body, не новая body/frame schema и не объяснение прошлых несохранённых replies. |
| Schema5 | `history-store.ts:32–71,129–208`, `history-init.ts:11–23` | Constructor3/4/5 без auto migration; explicit init5. Исторический3→4 не chains to5. Explicit existing-file4→5 меняет только user_version после validation, valid5 — validated no-op. Ordinary4 GET совместим, held generation/mutation требует5. |
| Held summary | `history-store.ts:210–333`, `summary-reservation.ts` | До quota удерживается реальная69632-byte allocation с owner/scan/token/deadline и previous summary. Response65536; global64/2MiB, owner8/256KiB, DB8MiB/sidecars16MiB/free128MiB прежние. Full charge slot означает, что count cap не гарантирует возможность8 simultaneous holds. |
| Expiry/recovery | `history-store.ts:233–274,289–298`; `llm.service.ts:170–235` | GET не reclaim, startup не recover; только explicit same-scope acquisition reclaim expired slot. До dispatch attempted release; после dispatch fail/unknown удерживает slot. Old token не удаляет новый/committed result. Никаких refund/retry/доказательства общей transaction history+quota. |
| Commit/deadline | `llm.service.ts:111–146,216–235` | FULL equal-size commit до success, затем optional compaction. Абсолютный исходный expiry проверяется после synchronous finalization и после final durable reread прямо перед publication action. `Date.now() >= expiresAt` отклоняет POST независимо от timers; committed result остаётся доступен fresh GET. |
| Честный chat UX | `src/features/scans/ScanChatPanel.tsx:390–424,542–670` | Во время same-scope refresh лишь предыдущая подтверждённая история с warning; Send/prepare retry/decision отключены. Contradictory binding/failure clears; смена session/report не сохраняет приватный snapshot. Failed/interrupted не выдумывают причину; preparation копирует draft, не POST. |
| Prospective recovery | `scripts/deploy-supervisor.mjs`; `deploy-adapter.mjs:751–764,911–1038` | Повторное чтение CLI/core подтверждает recover dispatch и supervisor для app/recover apply; checkpoint v3/OS lease/narrow prestart path wired в source. Это supersedes ранний unwired snapshot, но не end-to-end qualification или final freeze. |

## Policy-qualified summary GET не является доказательством физической сохранности

`LlmService.readSummary` и `HistoryStore.readSummary` выдают только current owner/report/policy matching validated DTO. `openai-policy.ts:66–69` включает полный `CHAT_SOURCE_BUDGET` в общий summary/chat policy hash. Поэтому изменение chat contract может сделать историческую summary недоступной по текущему GET, не удаляя её строку.

- HTTP200 + strict DTO + exact historical DTO hash подтверждает доступность этого DTO, не independently measured raw-row equality.
- Exact404 `LLM_SUMMARY_MISSING` означает отсутствие matching current result в healthy authority; существование/сохранность конкретной старой строки **UNKNOWN по этому endpoint**, не data-loss proof и не preservation PASS.
- Storage fault не miss. Другой404/extra keys/malformed DTO/неверный hash — refusal, не исключение.
- Нельзя обходить404, менять policy старой строки, считать локальный baseline hash доказательством postdeploy preservation, очищать failed turns/markers или создавать summary ради исправления history evidence.
- DIP-ARTF-617 намеренно удерживает старый batch26 runner на этом gate. Его command fingerprint из613 superseded; повторно не запускать spent attempt.
- Если отдельно разрешённая новая batch27 acceptance предусматривает одну свежую summary и затем один chat с текущим consent, это **другой** сценарий: сначала нужны независимое сохранение исторических summary/двух failed turns/accounting и отдельное coordinator GO. Новая summary replacement не доказывает сохранность прежней DTO и не отменяет prior liability. Ни сценарий, ни GET не являются разрешением этой lane на provider call.

## Evidence ledger — результаты других lanes, не наши запуски

| Artifact | Что подтверждает в своём scope | Чего не подтверждает |
| --- | --- | --- |
| DIP-ARTF-601 | Source held-slot/schema5 lifecycle; scoped lint/TypeScript | Не deploy, saturation или полный regression PASS |
| DIP-ARTF-605 |29/29 focused; actual440 replay selected35/35 backend/browser, full citations/reopen, byte/control cases | Не exact root cause unsaved live replies; adjacent33/34 был исторический policy-hash assertion failure |
| DIP-ARTF-607 |Purpose correction2/2; adapter16/16, core11/11, historical migration5/5 | Не полный прежний87-case green и не forward recovery |
| DIP-ARTF-609 |Frozen12-file chat/UI source slice acceptable; capture P2 найден | Не release GO; P2 downstream closure отдельно617 |
| DIP-ARTF-610 |Migration version-only relation/exact helper bounded source acceptance | Recovery missing на том inspected freeze; новые recovery edits не покрыты этим review |
| DIP-ARTF-612 |Selected API203PASS/0FAIL/1SKIP, twice; genuine3/4/5 fixture reconciliation | Private replay skipped; до614, не latest whole suite |
| DIP-ARTF-614/615/616 |614 fix;615 scoped GO clears611 deadline P2;616 exact old6FAIL→new10PASS, combined23PASS | Fake-clock/real temp store evidence, не measured power loss/native/deploy; прежние failures сохранены |
| DIP-ARTF-617 |Replacement capture46PASS, all11 producer→capture→disk finite predicates and accepted receipt before parser failure;404 refusal | Не new native success, не authoritative old-row preservation по404, не разрешение нового paid call |
| DIP-ARTF-620 / infra_tests run output |27/27 supervisor/authority/early recovery refusals;87/87 synthetic migration;final1/1 adapter4→5 +2/2 failure HOLD | Full adapter suite timeout60s; eligible full recovery/concurrent adoption/late publication unqualified; WIP FILE_CHANGED из619 не текущий confirmed defect |
| Batch27 ui_tests run output |Final103/103 в3 suites; scoped ESLint/diff-check; два stale test files reconciled без production edits | Не fullUI/native/SR/release PASS; production panel hash8c0818b3… unchanged в этой lane |
| Batch27 acceptance run output |32/32 synthetic tests; inert source-only fingerprint, new adapter-driven core | adapterQualified=false, executable browser adapter и accounting/semantic integration не завершены; native NOT_RUN, no coordinator GO |

## Checklist единого выпуска — все пункты требуют отдельного evidence

### Source и offline acceptance
- [ ] Все шесть lanes завершены/согласованы; source manifest включает dirty/untracked candidate, tests/runner и deployment entrypoints. Зафиксированы точные hashes после последнего concurrent edit.
- [ ] Independent security review на **этом** final freeze, включая новый OS supervisor/checkpoint/adoption/CLI. Старые609/610/615 verdicts не переносятся на изменённый source.
- [ ] Миграция реальной disposable SQLite4→5: exact schema и все typed rows/rowids сохранены; auth/ledger/quota неизменны. Old4 reader/cached writer refusal, normal5→5 no migration и исторический3→4 отдельно.
- [ ] Held slot: multiprocess contention, default8MiB fill, previous escaping overflow, equal-size completion, failed compaction/reopen, stale token/expiry, passive cold/cached GET, actual-send auth/deadline fence. Источник/фаза каждого PASS указаны; crash не power-loss proof.
- [ ]614 deadline regression на final source: before/equal/after expiry во время compaction, после await/finally и final reread; timed-out POST не публикует, fresh GET не dispatch и retains accounting.
- [ ] Citation7650/65536 C/C+1, Unicode/escaping, largest permitted subset, full immutable source facts, OpenAI≤3, browser/durable/manual/NDJSON congruence; обязательное overflow отказывает до reserve/send, transport/padding не расширены.
- [ ] UI privacy/race/read failure/cancel/draft-only retry tests сохранены; obsolete «К источнику» assertion reconciled по actual accessible sourcecard, не удалением guards или weakening assertions. Final UI/browser suite привязана к freeze; ручной SR не выдан за автоматический PASS.
- [ ] Finite predicate capture tested through actual replacement runner persistence до body/authoritative parser; private/raw sentinels отсутствуют, first cause не перезаписан.

### Migration и prospective recovery
- [ ] Отдельное разрешение `4→5`, не auth `--migrate`; initial scope API/optional web, no combined auth/operations transition.
- [ ] B0 schema4 → sealed B1 schema5: independent relation меняет только user_version; subsequent before/after API сравнения exact B1, без постоянного migration waiver.
- [ ] Новый process после checkpoint может однократно продолжить только proven prestart при released OS lease, exact source/config/recipe/image/daemon/volume/namespace/control identities, all writers stopped, settled engine journal, helper removed, sealed B0/B1 и fresh current=B1.
- [ ] Negative cases: live original executor/concurrent adopter, missing/old checkpoint, changed source/identities/evidence, pending dispatch/start/publication, second recovery attempt. Никакого backfill для старых attempts или lease-timeout-as-authority.
- [ ] Crash/ack-loss after helper/start/health/publication/complete/archive: unsupported phases сохраняют HOLD и evidence. Есть отдельно проверенная operational процедура позднего сбоя либо coordinator явно оставляет rollout HOLD; prestart success не покрывает running writers/publication uncertainty.
- [ ] Current source restriction `config.profile.cve===null` оценена координатором относительно нужного deployment scope **без изменения CVE данных/config для обхода**. Recovery plan не делает SQL/current-store proof и не равен apply authorization.

### Deployment, native и specs
- [ ] Explicit coordinator GO на один coherent preserving deployment после offline/review gates. Ни один subagent/lane completion не является GO.
- [ ] Фактический deployment receipt: exact candidate/source, schema5, B0/B1/before/after evidence, retained current authorities и liabilities; actual READY отдельно от native result. Health/publication повторная validation сохранённых snapshots не называется новым снимком writing site.
- [ ] Независимый historical summary/failed-turn/accounting preservation receipt, не вывод из current-policy404. Если нет qualified interface — acceptance HOLD, без fabricated bypass.
- [ ] Отдельный fresh paid native GO с точным scan/attempt/dispatch budget и reviewed new batch27 runner; максимум одна summary затем один chat только если так разрешено. Stops на failure, без retry/translation/fallback/repair. Existing spent slots/evidence неизменны.
- [ ] Current native result классифицирован по strict JSON/NDJSON, receipt/current mutation, durable confirmed turn/reload; HTTP200 failed stream не PASS. Estimates не invoice; unknown/held не0. Semantic accuracy и public production readiness не выведены из одного bounded success.
- [ ] DOC8/9/14/15/17 reread + proposed/source deltas reconciled; только FULL preserved-body payload, validate_spec и no unintended removals. Final apply/closure исключительно координатором после отдельного GO; никакого apply из этой lane.

## Текущие blockers и handoff

1. **Recovery qualification:** повторное source чтение подтверждает CLI/core/adapter/supervisor wiring. Требуются final freeze/review и full eligible prestart recovery, valid-checkpoint running-writer/concurrent-adopter refusal, late-phase HOLD/операторская процедура. DIP-ARTF-620 ограничен своими проверками; full adapter timeout60s не PASS. Отсутствие qualification не объявляется найденным source defect.
2. **Source identity for spec proposals:** run input не содержит `source_node_ids`/утверждённого per-doc mapping. Запрошено подтверждение DOC8/15/17→TASK42, DOC9→TASK45, DOC14→TASK55 в TASK42 comment `012373a8-1c91-4adc-90de-456e6d1c3db8`. Идентификаторы не выдуманы и новые задачи не создавались.
3. **Final native gate:** new batch not deployed/native accepted; old-summary404 не доказывает preservation. Acceptance lane завершила только inert orchestration core, без qualified executable browser adapter/accounting reconciliation/semantic proof. Нужны отдельная qualification и coordinator GO;32 synthetic PASS не снимают blocker.
4. **Specs:** прочитаны полные DOC8v13/DOC9v13/DOC14v6/DOC15v9/DOC17v2; proposed lists пусты. До получения source mapping и final reconciliation не выдавать amendment-only текст за применимый full-body delta и не применять его вместо базы. Unapplied registration status фиксируется в handoff отдельно.

Ни один из этих blockers не является разрешением сбросить данные, принять старый binary поверх5, переписать историю failures, ослабить consent/privacy или объявить public production ready.
