# Документация

## С чего начать

- [Пользовательский/dev/test guide](../README.md).
- [Архитектура](architecture/README.md), [backend/API](../server/api/README.md), [требования](TZ.md).
- [Deployment guide](deployment.md) и [operator runbook](../server/deploy/README.md).
- [ModuleAPI integration](moduleapi-integration.md), [PUBLIC CVE refresh](public-cve-refresh.md), [CVE tests и границы](public-cve-tests.md).
- [Runtime/broker operator boundary](../server/runtime/docs/operator-runbook.md).

## Текущая поставка и оставшаяся работа

- **[Материалы к защите OCI / VISION](diploma-submission.md)** — записка, презентация, сценарий показа и результаты приёмки.
- **[План завершения диплома по ИБАС](diploma-security-finish-plan.md)** — модель угроз, новые защитные функции, методика эксперимента и критерии приёмки.
- [JSON-паспорт решения о релизе](diploma-release-evidence.md) — экспорт, офлайн-сверка SHA-256 и ограничения свидетельства.
- [Рефакторинг NestJS: чтение отчётов](architecture/api-refactor-report-reader.md) — границы модуля и проверки эквивалентности.
- [Что осталось до сдачи диплома](finish-checklist.md) — список для защиты и отдельные требования к публичному стенду.
- [Поставка веба и API 25 ноября](../README.md#публикация-25-ноября-2026) — серверные настройки и проверка сохранности хранилищ на `8081`.

Далее — исторический срез, не текущий статус стенда.

**[Исторический итог — 14–17.11.2026](completion-20261111/45-current.md):**
последний UI polish **опубликован14 ноября в20:02:42Z**: web+API+provider gateway,
без миграций, new-healthy/lock released. Тёмные селекты, Enter/Shift+Enter,
анимация чата и реальный лимит$10≈1500 ₽ в профиле. Postflight:
ready/unlocked, HTTP200, настоящий browser39/39 PASS без login POST/генераций.
Подготовка: UI2206PASS/API2290PASS/3 opt-in SKIP, независимые reviews и browser checks.
Ошибка конкретного пользовательского summary POST не атрибутирована; модель
не выдана за имеющую web search и не переключалась без совместимого инструмента.
В сводке сохранены внешние ограничения и границы тестов; они не закрыты публикацией.

Это датированное evidence, не новая проверка runtime/freshness при чтении документа.
Причина исторического CVE GUARD остаётся UNKNOWN; scheduler OFF.
Ранние STOP/expired/backend-pending записи относятся к своим датам, не отменяют
новые source fixes и не разрешают повтор использованных recovery-команд.

- Датированные11 ноября [acceptance matrix](completion-20261111/07-acceptance-matrix.md) и [остаток по сайту](completion-20261111/36-remaining-site.md), не новая сверка tracker/runtime.
- [Root regression evidence](completion-20261111/09-regression-tests.md), [backend checks](completion-20261111/25-backend-final.md).
- [Operational gates46/50/55](completion-20261111/26-operational-gates.md).
- [Incident review32](completion-20261111/32-recovery-review.md), [датированный STOP44](completion-20261111/44-current-stop.md).
- [Schema5 refresh source/evidence42](completion-20261111/42-cve-refresh-schema5.md) и [independent review43](completion-20261111/43-schema5-refresh-review.md).

Incident32–44, failed attempts, original journals, recovery/baseline/ref artifacts
сохранены. Их более ранние STOP/NOT_APPLIED/READY формулировки относятся к своему
срезу; например,42§8 записывает более позднее applied wiring correction.
Ни индекс, ни исторический receipt не разрешают повтор lifecycle/refresh команды.

## Security, лицензии и дизайн

- [Модель угроз ИБАС и матрица проверок](diploma-threat-model.md), [исторический security-аудит](completion-20261111/02-security.md), [release boundaries](dokploy-readiness.md).
- [Magic Card notice](notices/magic-card.md), [Motion Primitives](notices/motion-primitives.md), [shadcn/21st](notices/shadcn-21st.md), [Spectrum UI](notices/spectrum-ui.md).
- [Изолированный прототип](ui-concepts/task-27-react/README.md), [его notices](ui-concepts/task-27-react/THIRD_PARTY_NOTICES.md), [pinned comparison и adaptation mapping](completion-20261111/24-provenance.md).
- [Веттинг refactor skill](completion-20261111/13-refactoring-skill.md); vendored instructions и LICENSE сохранены.

**A1 «Сигнал» уже выбран.** Совместимый pinned BlurFade source/license и точный
adaptation diff существуют, но не доказывают исходное скачивание29.09.2026.
Его historical receipt в проверенных docs/tests не найден; это не закрытие TASK27.

## Retired local spec mirrors

По явному user GO 13.11 удалены 48 устаревших generated spec-body mirrors,
preparation/static packets и docs-only assemblers, плюс автономный A/B/C HTML preview.
Действующие спецификации и история дельт остаются в [Flownix DIP](https://app.flownix.ru/projects/520a0059-d0f2-4f86-8d93-fc15035a5715).
Текущий документ и historical delta — разные версии; старое полное тело нельзя
использовать для замены текущего контракта или повторного APPLY.

Сохранённые exact application registries:

| Исторический пакет | Реестр / исходные receipts |
|---|---|
| DOC1v5→6, DOC2v7→8, DOC6v2→3 | [Reconciliation](public-spec-reconciliation-20261020.md), IDs8096b344…, b5a758c5…, e613a565… приведены полностью в нём |
| DOC15/16v2→3 | [Final-spec manifest](public-final-spec-manifest-20261025.md), deltas501162c5… /1eef696c… |
| DOC1v7, DOC2v9, DOC8v4, DOC9v3, DOC15/16v4 | [Progress manifest](public-progress-20261025-spec-manifest.md), [raw receipts](public-progress-20261025-reconciled-receipts.json) |
| DOC8v4→5, delta39e2a254-d3d4-4a86-834e-ba107d726bab | [Diagnostic handoff](public-progress-20261025-finish-diagnostic-handoff.md), [raw receipt](public-progress-20261025-finish-diagnostic-receipt.json) |
| DOC2v10, DOC8v6, DOC9v4, DOC15/16v5 | [Selected-five APPLY manifest](public-automation-20261026-apply-manifest.md), [raw receipts](public-automation-20261026-apply-receipts.json) |

Raw JSON receipts, recorded SHA-256, failures и application IDs не переписаны.
Их `full_body_path`, `base_local_mirror` и похожие поля — исторические имена
retired локальных копий, не обещание существующего файла и не runtime input.
Исторические hashes идентифицируют прежние bytes; это не новые hashes текущих docs.
Удаление mirrors не является удалением/применением дельт или закрытием задач Flownix.

Точный [deletion manifest](../test-results/docs-cleanup-20261111/deletions.json)
и [SHA-256 список](../test-results/docs-cleanup-20261111/deletions.sha256) сохранены
в ignored `test-results/docs-cleanup-20261111/`; это локальный audit, не shipped assets.
Операционные recovery receipts, owned-documents manifest, notices/licenses,
исходники React-прототипа и task28 screenshots не удалялись.
