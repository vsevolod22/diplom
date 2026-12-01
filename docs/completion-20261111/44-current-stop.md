# Финальное состояние по поручению «заканчивай»

## Публикация не завершена

Последнее подтверждённое состояние: API/web не восстановлены, original shared operation lock удерживается. Обычный deploy status отказывает из-за retained snapshot helper в строгом census; это не подтверждение нового падения worker. Никаких force/unlock/DB rollback/миграций не выполнялось.

## Что действительно установлено и проверено

1. Фактический очищенный headline original worker readiness: `Vulnerability DB bundle preflight failed`, Node24.11.1.
2. Подпись descriptor, metadata coherence и pin binding проверены на том же worker. `UpdatedAt=2026-10-28T01:21:08.391884645Z`; наблюдение `2026-11-11T08:41:01.118Z`. Данные вышли за14дневный предел. Политика корректно блокирует CVE admission; TTL не ослаблялся. Полная payload integrity этой observation не заявлена.
3. Exact OLD-compensation остановилась в первом snapshot export. Helper `3d8eaf746954f885b55279e31ecbbf031d51d32375cfa7dd115d584fa37168bc` полностью соответствует production reservation validator, exited73/PID0/Restart0/noOOM. Его keeper истёк до export failure. OLD API/web не запускались.
4. Partial files сохранены: auth118784, ledger32505856; они не accepted snapshot. Original sizes: auth118784 / ledger100401152 / history618496 / quota172032.
5. Подготовлен и независимо принят быстрый proof: fresh native backup main-files сравниваются полностью по SHA256+size с sealed ORIGINAL, без chunk transfer/normalization/fallback. Native WAL0/SHM32768 проверяются отдельным строгим FD/path/metadata/content protocol; любой payload WAL/journal или drift — отказ.
6. Current frozen source получил58 focused PASS, включая actual-size native/coordinator/mismatch. Helper elapsed12.849/12.557/12.836s при том же300s keeper и280s host budget. Это offline evidence, не successful live restoration.

## Последний фактический отказ до любых новых операций

Единственный разрешённый readonly check новой continuation вернул `EXPORT_CONTINUATION_SUPERVISOR_LOCK`. Новый continuation child не создавался, retirement/start/archive не выполнялись.

Boolean-only admission packet установил:
- owner bytes/hash, inode, uid/mode/nlink/size/mtime/ctime совпадают;
- owner record shapes совпадают;
- device ID (`st_dev`) не совпадает у supervisor/operation directory/owner с retained authority;
- Number/BigInt metadata текущей generation согласованы;
- canonical signed32/unsigned32/sign-extended64 объяснение не подтвердилось: oldSafeInteger=true, old/current canonical projections различаются.

Причина изменения device identity не установлена. **Не исправлять это игнорированием dev, перезаписью receipts, новым nonce или повтором consumed token.** Нужен отдельно принятый операторский current-filesystem authority/recovery plan с сохранением исходных доказательств, затем новый check/token. Это не подтверждённая shape-ошибка кода.

## Что подготовлено, но не применено

- Schema5-compatible CVE refresh helper:77/77 PASS, независимый review43. Wiring patch ещё не применён: ждёт successful OLD compensation/owned unlock.
- SBOM pending-focus P2 fix: TEMP candidate/regression24/24 и existing controls122/122, production не изменён из-за held source guards.
- Postdeploy runner: подготовлен, но NOT RELEASED; browser/login/live smoke после новой публикации не выполнялись.

## Что принято ранее

App frontend root:89files/2088PASS, unhandled0; typecheck/buildPASS. Selected backend168PASS иAPItypesPASS. Реализованы Create/Chat/discovery refactors, рабочее открытие чата через «Задать вопрос», тихие live-counts.14tasks+PLAN1/FEAT1 приняты. Это не all-site completion и не текущая working deployment.

Открытые site/release gates и две незавершённые функциональные ветки описаны в36-remaining-site.md. Ручной SR/native, Linux broker, optional advisory translation, public TLS/security/provenance/preservation/capacity reconciliation не объявлены выполненными.

## Frozen executable для следующего оператора

- `scripts/deploy-compensate-af1327-export-continuation.mjs`: `25dec2351f8053c1420a9bae5faf4f4949491623f99185da0a4b023785e8bac1`
- CLI: `3e7943c1f71dc6c0d8a533f062b131100c4674a14449ea4d2ef0905c1be3545c`
- Source review и actual operations: report32§29–31; physical evidence: report41 и `test-results/completion20261111-compensation-af1327-zero-wal-tests/zero-wal-final-integrity.json`.

Не повторять команды apply/continue/check из старых grants. Сохранить original, failed forward, failed compensation, pending journals980/19/1116, partial snapshots и exact exited helper. Последующее разрешение не должно описывать retained device identity как совпадающую с текущей.
