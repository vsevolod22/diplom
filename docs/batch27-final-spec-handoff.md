# Batch27 final — spec handoff и release checklist

03.11.2026 · run `15f1404e-40ec-460d-a335-b33b7ee9a3bd` · work `1add05f8-8da9-4db9-b191-857215d57c0f` · agent `batch27final:spec_docs`.

**Не release GO. Batch27 не deployed/native accepted.** Live по handoff остаётся `e412479434bb16f97b1d7e4043214eb2`, history schema4. Никаких live/provider/Docker/8080/CVE действий, source/test/config/README edits, Git writes, apply/approval/closure эта lane не выполняла.

## Предложения — actual receipts

Полные текущие документы перечитаны; per-doc/source proposed списки проверены до создания. Существующие components/refs не менялись. Approved mapping: DOC8/15/17→TASK42, DOC9→TASK45, DOC14→TASK55. Прежний missing-mapping blocker из625 снят. Policy strict/full, approval=false, spec_first=false: внешний approval не требуется для подготовки, но coordinator-only apply/release сохраняется.

| Doc | Base | Source | Delta ID | Actual ops |
|---|---:|---|---|---|
| DIP-DOC-8 | 13 | DIP-TASK-42 | `6f18313e-d34c-4ea7-9fe1-55188fd97f7d` | 2 added + 1 unintended modified — HOLD |
| DIP-DOC-9 | 13 | DIP-TASK-45 | `baa9cf76-7f25-42c1-a382-4178124dc77d` | 2 added |
| DIP-DOC-14 | 6 | DIP-TASK-55 | `dbd3c00a-feff-4019-a710-3a1cf33c5fa6` | 4 added |
| DIP-DOC-15 | 9 | DIP-TASK-42 | `3b104468-5ba5-4607-9d80-990d379bb4bd` | 3 added |
| DIP-DOC-17 | 2 | DIP-TASK-42 | `0b7861eb-1890-4f21-bb36-85de0f80bb06` | 2 added |

Все пять state=proposed/review_status=pending на receipt, **ни одна не applied**. Removed/renamed0. Ни одного повторного proposal на документ.

### DOC8: выявленная transcription ошибка — не применять как есть

Полный intended body прошёл `validate_spec: valid=true`, но в proposal при повторной передаче историческая строка `WHEN фиксируется итог без новых вызовов` стала `WHEN фиксируется итог без новых вызововов`. Поэтому actual ops содержит modified requirement «Разделение deployed READY и результата генерации». Это моя опечатка, не согласованное изменение исторического текста; raw proposal не идентичен validated body. Не объявляю DOC8 preservation PASS. Точное исправление — убрать лишнее `ов`, сохранив весь остальной body.

Pending immutable; без отдельного разрешения эта lane не редактирует/удаляет/discard и не создаёт дубликат. Blocker записан в TASK42 comment `42b7d1c4-20be-4fc3-ac8b-3a72bfe49faa`. До корректировки DOC8 coherent spec set не ready for apply. Это не mapping или external-approval blocker.

### Actual added requirements

- DOC8: «Held summary admission прежде quota и actual send»; «Исходный deadline сохраняется после durable commit».
- DOC9: «Исторический summary результат не равен current-policy доступности»; «История чата при обновлении честно ограничена подтверждённым scope».
- DOC14: «Явная version-only history4→5 миграция»; «Реальный held slot при прежних storage ceilings»; «Token-bound equal-size completion и пассивная expiry»; «Prospective recovery только из sealed prestart authority».
- DOC15: «Полные immutable citations в общем bounded budget»; «Конечная content predicate без раскрытия rejected ответа»; «Failed turn не выдумывает причину и повтор не отправляет».
- DOC17: «Chat-source budget входит в общую OpenAI policy identity»; «Историческая preservation и новая native acceptance независимы».

## Контракт и пределы

- Полный serialized UTF-8 citation≤7650; сумма source objects≤65536, не32×7650. Shared максимум32 не расширяет OpenAI1–3. Full immutable facts не обрезаются; mandatory overflow — отказ до quota/send. Line8192 включая LF, total196608,52frames,delta1024,delivery5s,completion padding102400 остаются прежними.
- `immutable-full-citations-aggregate-v2` входит в общий OpenAI hash вместе с settings/prompts/schemas и меняет также summary policy identity; старый paid grant не переносится.
- Optional `X-LLM-Content-Predicate`: ровно11 значений `chat_shape/chat_binding/chat_citation_type/chat_citation_count/chat_citation_duplicate/chat_citation_unknown/chat_source_bytes/chat_sources_bytes/chat_text/chat_text_length/chat_narrative`; factory WeakMap, coarse content/invalid_content, first cause сохранена. Нет raw payload/IDs/нового body или frame.
- Held owner+scan slot69632 выделяется до quota/send. Response65536, global64/2097152, owner8/262144, DB8388608, sidecars16777216, free134217728 неизменны; entry count не гарантирует byte allowance.
- Explicit version-only4→5 при stopped writers: typed schema/rows/rowids/history/hash/lineage/padding и auth/ledger/quota сохранены. Constructor3/4/5 не мигрирует,3→4 отдельно, init5 только явно. Ordinary4 read совместим; held mutation/readiness требуют5. Нет chaining, header downgrade или старого4 binary rollback.
- Equal-size FULL commit до публикации, optional shrink failure оставляет readable padded result. Original service expiry проверяется после finalization/compaction и после final durable reread перед action; late POST503 deadline/timeout не удаляет committed результат, fresh GET может его прочитать. Нет resend/refund/reset.
- GET/startup не reclaim held expiry; только explicit same-scope acquire. Pre-dispatch cleanup пытается восстановить previous; после dispatch failure/unknown hold остаётся до допустимого expiry acquisition. Нет общей quota/history transaction promise.
- Same-scope chat refresh показывает лишь явно stale confirmed snapshot, отключает Send/retry-preparation/decision; failure/contradiction/scope change очищает. Durable failure без причины не получает выдуманный root cause. Подготовить повтор = draft+focus, отдельный Send может стоить денег. Read cancel не доказывает отмену provider работы.

## Recovery: source626, не универсальная квалификация

Coordinator нового run заморозил626; историческое source-lane «not coordinator freeze» в626 описывает момент доставки, а не текущий handoff. `test-results/batch27-infra-source/readiness.md` содержит final hashes; `interface.md` содержит ранние WIP hashes.

Проверены current SHA256 пяти файлов, все совпали с frozen handoff:

| Path | SHA256 |
|---|---|
| scripts/deploy.mjs | `4391363bdc113ec828365ccd38bc65fa8c2793bad3f90a0e53829ff958e4cf5b` |
| scripts/deploy-adapter.mjs | `85f8b665f621db7beb2314a300c38c8c7bce617e19075111b7aa24d8a975e293` |
| scripts/deploy-authority.mjs | `07ab2a29d9c0c120af8a1f0662d95a20825bd3b183329cd367d9a12ffee1ad11` |
| scripts/deploy-supervisor.mjs | `c0ce63556a67df5f71fac9c8726f5444bc6385f2ee1858a419e22a7dbe585590` |
| server/api/src/llm/llm.service.ts | `557670e14695e45866991f0bf9f0c39917ebca6db9e759e013befd36a4c137ac` |

CLI/core narrow recovery wired; checkpoint v3 после B1/helper removal и до writer submission. Новый exclusive inherited flock на том же persistent inode после освобождения прежнего lease; timestamp/PID не authority. Exact source/config/recipes/images/daemon/volumes/namespace/control identities, settled journal, stopped writers; independent4→5 proof и fresh current four-store=B1 до forward suffix. Нет migration/build replay, backfill old attempts, stale restore, manual unlock или повторного recovery. Late start/publication/uncertain/helper/pending-dispatch phases остаются HOLD.

`readRecovery` source626 сохраняет существующий pinned CVE model, **не требует CVE=null**. Ни refresh, ни config transition не добавлены. Старое CVE-null ограничение в раннем checklist/spec-amendments — superseded промежуточный snapshot; сами прежние файлы этой final lane не переписаны. Pinned-profile end-to-end qualification остаётся отдельным требованием.

626 сообщает38/38 scoped tests,2/2 focused adapters,4 CLI finite cases и1/1 in-process recreated-adapter SQLite/flock smoke; это атрибуция, не запуск docs lane. Smoke не killed/restarted-process proof.620 timeout60s не full-suite PASS. Final persisted cross-process positive/adversarial/pinned-profile результаты нужны от infra_tests и независимого review.

## Короткий acceptance/release checklist — для coordinator, не команды запуска

- [ ] Исправить DOC8 transcription по разрешённому workflow; проверить full body, base и actual ops без изменения исторических requirements. Перед apply всех пяти вновь сверить bases и отсутствие drift.
- [ ] Сопоставить все шесть lane outputs с final frozen hashes; принять security re-review recovery и нового executable browser adapter. Source delivery не release GO.
- [ ] Получить full persisted cross-process recovery positive и valid-checkpoint adversarial/pinned-CVE matrix; документировать late-phase operational HOLD без обещания универсального recovery.
- [ ] Разобрать broader frontend regression/lint failures. UI lane нового run сообщает1283PASS/324FAIL (36/26 files), typecheckPASS, lint7errors в unowned API tests; это не all-green. Coordinator root buildPASS не заменяет suite. Не чинить чужие tests массовым ослаблением assertions.
- [ ] Отдельно разрешить coherent preserving deployment; сохранить original-store B0/B1 и exact4→5 relation, JWT/accounts/reports/history/quotas/volumes/сетевые bindings. Никакого schema5 claim до receipt.
- [ ] Отдельно разрешить fresh summary1→chat1 paid/native acceptance: exact model/current uncapped disclosure, fresh grant, новые irreversible attempt markers, route allowlist, usage/receipt, current DTO/source cards, durable history/reload с noPOST. Без404 fallback, replay или старого spent marker.
- [ ] Разделить current-policy availability и historical preservation:200 exact DTO hash не raw-row proof; exact404 LLM_SUMMARY_MISSING не доказательство удаления/сохранности. Qualified deployment B0/B1 — отдельное достаточное preservation evidence; новый public historical-row endpoint не требуется. Fresh summary не доказывает сохранность прежнего результата.
- [ ] Только после explicit final GO coordinator решает apply/release/task acceptance; эта lane не закрывает задачи. Public production readiness, universal semantic accuracy и provider privacy/billing compliance не выводятся из этих checks.

## Проверки этой lane и scoped files

Full raw `validate_spec` выполнен для всех пяти intended bodies: valid=true. DOC9/14/15/17 proposal ops только additive, без removed/renamed/modified; DOC8 имеет описанное расхождение после validation. App/UI/browser/live suites здесь NOT_RUN. Scoped diff/UTF-8/LF checks выполняются отдельно от OpenSpec validation.

Изменён `docs/deployment.md`: source626 freeze, pinned-CVE restriction correction и ссылки на текущий handoff. Добавлен только этот новый `docs/batch27-final-spec-handoff.md`. Предыдущие `batch27-acceptance-release.md`/`batch27-spec-amendments.md` и artifacts622–625 сохранены как исторические snapshots; amendment-only624 нельзя применять как full document.
