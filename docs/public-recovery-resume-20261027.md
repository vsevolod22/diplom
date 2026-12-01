# Продолжение восстановления 27.10 — проверки пройдены, host capacity вновь HOLD

## Итог

По новому явному поручению владельца «Заканчивай» продолжена подготовка exact CVE recovery. Runtime по-прежнему не восстановлен; успешной новой LLM generation нет. Не считать эту запись завершением задачи.

## Что выполнено

1. Исходный source selector `2cc8317b0f6198a12e5dde3eac03f15d9e808905e4e4c0067a421418f04c3797` был повторно подтверждён deep-byte verification. Public census сохранил исходный stopped API/web, running replacement worker, оба gateways/init и retained exit73 helper.
2. Fresh full read-only check подтвердил original baseline и mixed-generation topology, прошёл resource admission и вернул qualified observation. Это не fresh live-store capture и не сохранность после восстановления.
3. Первоначальное повторение трёх больших тестов снова встретило реальный capacity guard. Позднее exact command с `NODE_OPTIONS=--max-old-space-size=384`, `--test-concurrency=1` и pattern `^incident-size (real SQLite full executor|original core sidecars)` выполнил **3/3 PASS, 0 skipped**, за 127,134 секунды. Реальные disposable SQLite / fake Docker; production guards и тестовые data sizes не уменьшались. Старые FAIL сохранены как история. Это не полный исторический suite.
4. Одна CLI continuation с fresh runtime token отказала на `FULL_REVIEW_GATE` **до intent**. Немедленная проверка обнаружила только исходные восемь lock records и прежние public full IDs: helper create/API/web/lifecycle не выполнялись.
5. Автор воспроизвёл достаточную причину нестабильности токена в synthetic fixture: одинаковые допустимые Docker mounts в разном порядке меняли secretless control digest. Native causality этого отказа без обеих полных token-component projections не подтверждена. Исправление сортирует копию mounts по Destination, сохраняя все поля; TTL, token equality, acknowledgement, source/evidence/epoch/intent gates не ослаблены. 19 focused synthetic cases PASS, включая шесть новых regressions; независимый reviewer отдельно проверил permutation stability и отрицательные изменения полей.

## Новый независимо одобренный источник

```text
sourceManifestHash=24117a6f91848372c937290df732a241f46c7dba99a6826bb6ef72017a200ddf
```

Reviewer независимо пересчитал 449 файлов / 21 модуль / 170 edges и подтвердил SOURCE GO для read-only check, capture и full exact continuation. Только mount canonicalization отличает эти execution bytes от предыдущего одобренного `2cc831…`. Старый source selector и прежние runtime tokens больше не authority. Никакого нового mutation token нельзя подбирать или повторять вслепую.

## Дополнительная cache-only очистка

Соблюдалась новая координаторская граница: zero container/image/volume/network deletions; no restart; original lock bytes/identities и all-container/image-tag projections проверялись до/после каждой операции.

- По fresh positive allowlist 50 reclaimable/nonmutable `regular` BuildKit IDs удалены с anchored full-ID regex и exact type. Scoped `--all` не заменял filters; Docker сообщил **1,425 GB**. Shared cache references разрешены отдельно, но runtime image tags/IDs остались прежними.
- Отдельно reviewed narrow exception позволила удалить три reclaimable mutable `source.local` cache records (`cum3hqy8ca7gox7pebovmuaua`, `i5vd8upr0vsbmf0hu2ywlkk7x`, `98dsymzp6w0wyzki9xgs9x1jk`) — только эти IDs, exact source.local type. Docker сообщил **45,06 kB**. Это BuildKit context caches, не исходные host directories и не cache mounts. Родительские зависимости далее не преследовались.
- Все 32 контейнера и все image tag/ID bindings после этих двух cache-операций не изменились. Никакие app images, BusyBox, Trivy, retained actors, базы, keys, backups, capture journals или locks не удалялись.
- Ранее удалённые два base image tags описаны отдельно в `docker-cleanup-20261027.md`; их удаления не повторялись.

Docker logical reclaim не равен приросту host free bytes. Система показывает около 34 GB используемого swap; рост swap и колебание free space наблюдались, но точная причинность не установлена. OS swap-файлы не удалялись, приложения пользователя не завершались, VM disk вручную не менялся.

## Текущий блокер

После последней ограниченной очистки и ожидания `df` сообщил **3 657 312 KiB available**, то есть **3 745 087 488 bytes**. Это ниже обязательного **4 294 967 296 bytes**. Новый read-only check на revised source отказал `ADMISSION_HOST_CAPACITY` до intent. Ошибка чтения краткого stack была затем уточнена authenticated finite diagnostic; это не повтор lifecycle submission.

Проверка стабильности двух runtime tokens на actual revised bytes не завершена из-за capacity refusal; ни нового готового token, ни eligibility GO нет. Code review и три synthetic large-case PASS не отменяют host guard.

## Что не выполнено и не разрешено этой записью

- Fresh helper MAIN / new before-API or after-API capture.
- API recreate, web start, failed-helper retirement или archive/move/release original lock.
- Timeout config migration / 90s deployment.
- Apply трёх существующих timing proposals.
- Новые provider requests; prepared ONE summary attempt всё ещё не израсходован.
- Refund/reset historical UNKNOWN liabilities, paid fallback или смена fixed model/privacy.

Нужно освободить дополнительное unrelated host space и удержать запас выше 4 GiB на всём протяжении операции. Затем fresh independently-approved source match и full read-only eligibility / runtime token stability checks; только после них отдельно координаторская exact continuation. Guards не отключать, оригинальные данные для освобождения места не удалять. Task42 остаётся blocked, accepted tasks/parents не менялись, новых commits нет.
