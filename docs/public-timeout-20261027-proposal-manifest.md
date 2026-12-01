# Timeout proposals27.10.2026 — prepared, NOT APPLIED

> Текущее additive evidence update от2026-10-27T07:28:51.465293Z: [public-timeout-20261027-evidence-update.md](public-timeout-20261027-evidence-update.md). Migration re-review cleared3P2/SOURCE GO; chain и ONE-summary-only runner SOURCE GO. Historical full stand timeout900s/INCOMPLETE — НЕ whole-suite PASS; focused20/47 PASS только в своих scopes, два конкретных tempSQLite normal30→90 cases ещё RUNNING. Actual migration/runtime NOT_RUN; три proposals неизменны, APPLY HOLD. Preparation/review-running формулировки ниже — датированная история, не текущий статус этих проверок.

## Результат

Свежие full MCP bases DOC8v6/DOC15v5/DOC16v5 и policy full/strict/approval=false/spec_first=false/parallel/direct прочитаны. Doc8/15/16 + source TASK42 proposed lists дважды пусты до первого proposal, включая повтор после всех трёх полных validation calls. Созданы **ровно три** недублирующих полных предложения в существующих документах, все от DIP-TASK-42:

| Документ / base | Delta ID | Full raw MCP validation до proposal | Server ops |
| --- | --- | --- | --- |
| DIP-DOC-8 /6 | `0bf837d8-7f2b-4c4b-abb6-ad5832cc1f10` | `valid:true` |1modified+4added;0removed/renamed |
| DIP-DOC-15 /5 | `c75ee239-0a00-475b-9fd5-fd2e254bb8a6` | `valid:true` |1modified+1added;0removed/renamed |
| DIP-DOC-16 /5 | `8dbc48ae-0d0b-468d-9035-962e388b259f` | `valid:true` |1modified;0removed/renamed |

Все state=proposed / review_status=pending. **APPLY НЕ вызывался. DOC8v6/15v5/16v5 остаются текущими. DOC9v4 не изменён, его дополнительная дельта не создавалась.** При approval=false pending не вводит новый обязательный human approval gate; explicit coordinator APPLY HOLD остаётся обязательным независимо от этого.

Local preparation actual UTC **2026-10-27T06:31:56.123608Z**. MCP proposal receipts actual UTC: DOC15 **06:35:33.519875Z**, DOC16 **06:36:29.617955Z**, DOC8 **06:37:53.844041Z**. Это реальные timestamps этой подготовки, не время исторических26.10 attempts.

## Полные resulting bodies

- `docs/public-timeout-20261027-doc8-reconciled-full.md` —49191UTF-8 bytes,16requirements/39scenarios.
- `docs/public-timeout-20261027-doc15-reconciled-full.md` —30208bytes,15/26.
- `docs/public-timeout-20261027-doc16-reconciled-full.md` —36137bytes,16/23.

Каждый **целиком**, включая неизменённые требования, Non-goals и historical review, реально передан в `validate_spec(doc_slug, body)` отдельно, не через saved-base validation и не изменённым фрагментом. Все три ответа `{valid:true}` получены **до** первого proposal. Далее ровно эти полные resulting bodies переданы в `propose_doc_delta`; server base/source/ops/full body echoes просмотрены, ожидаемые identities сохранены. Validation IDs/hashes сервер не возвращает; local SHA256 в receipts не называется machine-remote digest proof.

`docs/public-timeout-20261027-proposal-receipts.json` — ID/base/source/state/timestamps/full-validation/ops/hashes ledger. Ранние `working-full`, `preparation.json`, `full-validate-inputs.json` и `handoff.md` остаются историей первой НЕ ПРЕДЛОЖЕННОЙ стадии; новые `reconciled-full` и настоящий manifest supersede только её operational status, не переписывают старые файлы или Flownix applied history.

## Reconciliation с фактическим source

Read-only проверены policy/runtime/transport/history, exact descriptor/env/command selection, Python config coordinator, public gateway/nginx и client/panel timer literals. Новых чисел или ослабленных профилей не придумано:

- Exact enabled+approved free Xing/Phala/global/no-storage/all-zero policy: API<=90000, public transport absolute90000 от CONNECT до полного body, CONNECT5000/TLS10000/послеTLS idle95000. Legacy API ceiling30000/transport30000-responseidle10000 сохраняются.
- Trusted public gateway `--public-90s`:95/95; default shared/no-flag30/35, header10/dial5 без расширения authority. Descriptorv2 exact timing `public-8081-90s-v1` одновременно binds API90+flag;v1 strict30/no flag; extra fields/mismatch/implicit downgrade/key rotation запрещены.
- Public proxy_read_timeout100s — **inter-read**, не absolute response100; ровно существующие summary/chat/translation locations. Summary GET делит100s location с POST, но browser read35s не увеличен. Generation client105s / whole generation UI120s, shorter metadata/read/decision timings сохранены. Chat completed-answer NDJSON writer5s/bytes/frames/capacity неизменны.
- Pending new chat deadline: begin+max(40000,policy.timeoutMs+10000), public90→100000/legacy<=30→40000; не новый provider/reservation/receipt/replay budget и не rewrite existing stored deadlines.
- Новая migration **двухфазна**: при своём пустом shared lock read-only check до intent проверяет exact prior bytes/отсутствие backup+pending и выдаёт config+directory identity receipt. После успешного check coordinator эксклюзивно создаёт exact intent, commit получает pinned **read-only intent FD**, source hashes и check receipt. Проверяет FD/path/content identity, exact lock contents, config/directory identities через replace+postflight; exact original backup retained.
- Child запускается доверенным fixed `/usr/bin/python3 -I -S -B` с OS-owned interpreter fences и фиксированным минимальным env. Нет PATH-selected shim/site/ambient authority. Migration source recheck не означает реального изменения config этой lane.
- Исправлена неточность прежнего draft: детерминированная ineligibility до commit dispatch **не** объявляется partial-commit HOLD и не создаёт intent. Собственный неизменённый пустой lock может быть снят; чужой/изменённый не удаляется. После commit dispatch любая неопределённость сохраняет backup/shared lock/HOLD; no blind retry/cleanup/rollback/unlock.

Не меняются model/provider/prices/budget/privacy/tokens/bytes/observation-reservation-receipt windows, noRetry/noFallback, account preference/exact disclosure/server consent/owner/session/report/source/policy/CAS/publication, unknown dispatched liability. Timeout входит в policy hash: нужны свежие context/consent/bindings, старые summary cache/attempt keys не дают stale authority. Данные провайдера/реальный русский ответ/semantics/billing/privacy не объявлены проверенными.

## Handoff/review/deploy границы

**Передача владельца**, не собственный rerun: timeout authors frozen, independent chain SOURCE GO; три migration P2 author-fixed, reviewer recheck и direct full stand test ещё идут. Это отражено в authoring banner всех трёх proposals, не названо migration test PASS. Actual coordinator deploy не подтверждён, поэтому **APPLY HOLD**. Непосредственно перед будущим apply нужны финальные migration/review/test результаты, actual reviewed deploy/preservation и fresh policy/full current docs/full deltas/base/source сверка. Изменение base/source требует reconciliation, не stale replacement. Отдельный coordinator APPLY GO обязателен; эта сессия ничего не активирует.

ONE уже разрешённый real request остаётся отдельно координатору; здесь **0 provider/browser/native requests**, без расходов этой попытки. Один запрос не доказывает успешные summary+два chat+translation одновременно. Historical FAIL/UNKNOWN, включая application deadline503/upstreamUNKNOWN, не переписываются, unknown consumption не refund/reset.

## Scope

Только новые `docs/public-timeout-20261027-*` и TASK42 progress-comment; app/scripts/runtime/private/Git не менялись и не запускались. Terminal использован только для docs-only reconciliation/hash/structural receipts; app suites/builds/migration/helper/runtime не исполнялись. Нет native work claims, task status/content/progress changes, accepted task reopen/cascade, новых doc nodes, submit/apply/approve/discard. TASK42 остаётся blocked.
