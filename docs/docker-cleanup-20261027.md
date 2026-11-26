# Точечная Docker-очистка — 27.10.2026

## Разрешение и границы

Владелец явно запросил удалить лишние контейнеры и образы для освобождения места. Выполнена новая оценка текущего Docker-контекста `desktop-linux`; старые разрешения и сценарии очистки не переиспользовались.

Все 32 найденных контейнера относятся к текущим public/local стендам или retained auth/preservation/history/key/old-API материалам. **Контейнеры не удалялись и не останавливались.** В частности, исходный public before-API helper exit73 оставлен для отдельно проверенного recovery; его статус не является признаком ненужности.

Не использовались system/image/container/volume prune, удаление networks, Docker restart, raw disk manipulation, принудительное удаление образов или контейнеров. Volumes, scanner caches, cache mounts, базы, keys, backups, histories и operation evidence не трогались. Контейнеры protected-профилей не inspect/exec/cp.

## Фактически удалённые образы

Перед каждым удалением повторно проверены точный тег, immutable ID, единственный RepoTag и успешный all-lifecycle `ancestor` census с нулём ссылок. Удаление — по конкретному тегу, без force, с `--no-prune`.

| Тег | Проверенный ID |
| --- | --- |
| `nginxinc/nginx-unprivileged:stable-alpine` | `sha256:15c994d10d6d78658721c3bcafff14cb281fba2a4bdf9d5ba92c416a472516e3` |
| `python:3.13.7-slim` | `sha256:5f55cdf0c5d9dc1a415637a5ccc4a9e18663ad203673173b8cda8f8dcacef689` |

Оба удаления завершились успешно с Untagged/Deleted. Текущее приложение и recovery используют другие сохранённые pinned application images. Python — также вход будущих gateway-сборок и отдельного disposable-теста: он может потребовать повторной загрузки. Mutable-теги не гарантируют восстановление прежних байтов при последующей загрузке. `nginx-unprivileged:stable-alpine` не является текущим web Dockerfile input.

**Trivy сохранён** после независимой read-only проверки: его отдельный точный image ID закреплён в standalone qualification runner. Также сохранены все public/local application images, BusyBox, восемь старых HOLD images, history/R10 base и их aliases.

## Кэш сборки

Свежая инвентаризация BuildKit: 114 записей, приблизительно 3,26 GB. Положительный allowlist допускал только `regular` / `source.local`, одновременно `Reclaimable=true`, `Mutable=false`, `Shared=false`. Найдена 71 подходящая запись, все типа `regular`.

Перед dispatch точный набор ID и свойства проверены повторно. Использован один ограниченный по типу и anchored-ID-regex вызов `buildx prune`: это только удаление выбранного кэша, не общий Docker prune. Cache mounts и все остальные типы не выбирались. `--force` применялся только как пропуск интерактивного подтверждения cache-команды, не как обход in-use защиты engine.

Docker сообщил **Total: 2.203 GB**. Число cache records уменьшилось 114 → 57; после операции осталось около 1,057 GB. Отдельная последующая точечная попытка удалить одну повторно проверенную unshared regular-запись `w4p373q82hgx61cle9kwyu7sn` вернула **Total: 0B** и не изменила число записей. Она не объявлена успешным освобождением; дальнейшего расширения области, `--all`, удаления зависимых объектов или циклического retry не было.

Cached build steps/source snapshots — воспроизводимые ускорители, а не runtime volumes. Их удаление может замедлить будущую сборку или потребовать network downloads; оно не даёт разрешения запускать сборку, pull или исторические проверки.

## Проверки до/после

Один координатор проверял до и после каждого шага:

- одинаковые full container IDs / names / states / image references — все 32 без изменений;
- все прочие image IDs / tags без изменений, кроме двух явно выбранных тегов;
- ровно восемь original operation-lock records с теми же inode, size, nanosecond stamps и SHA-256;
- текущий Docker context и успешное завершение всех reference/eligibility запросов.

После очистки Docker сообщил:

| Ресурс | Результат |
| --- | --- |
| Images | 20, active 18; 9,928 GB |
| Containers | 32, active 6 |
| Local volumes | 29, active 15; без операций удаления |
| Build cache | 57 записей; 1,057 GB |

Host capacity непосредственно перед удалением: **4 283 768 832 bytes available**. Последующая own-проба: **6 332 137 472 bytes available**, около **6,3 GB / 5,90 GiB**. Наблюдаемый прирост host free space — около 2,05 GB; он не складывается с Docker logical reclaim totals. Docker Desktop/shared layers и прочая активность влияют на учёт. Это наблюдения разных моментов, не гарантия постоянного свободного места.

Проверки HTTP после основной очистки: public8081 по-прежнему без HTTP ответа (`HTTP000`), protected8080 HTTP200. Очистка **не восстановила сайт** и не завершила CVE preservation.

## Что остаётся

Исходный CVE HOLD остаётся; no recovery intent, новых helpers, API/web start/recreate, retirement, archive, timeout migration, 90s deployment или provider requests эта операция не выполняла. LLM остаётся v1/30s; prepared ONE-summary request не израсходован. Сохранённые исходники, backups и pending spec proposals не менялись.

Результат обновляет только capacity observations в [предыдущей передаче](public-cve-recovery-20261027-capacity-hold.md). Нужны повторная проверка свободного места, три incident-sized теста на финальных байтах и fresh native eligibility перед отдельно контролируемым восстановлением. SOURCE GO не заменяет эти шаги.
