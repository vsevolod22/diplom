# Dokploy: граница безопасного подключения

Дата оценки: 04.11.2026. Run `b86a62e8-8cd7-4e84-8b2d-c2efa8a23419`, work `a143fc96-827f-43b0-a1ec-be5023040087`.

**Статус: assessment готов; Dokploy не установлен, приложение не перенесено.**
Порядок владельца: сначала завершить текущую поставку и её acceptance, только затем
отдельно устанавливать Dokploy. Этот документ не даёт installation/deployment GO.
Сейчас изменён только этот Markdown; Docker, Swarm, VM, SSH, volumes, credentials,
порты и lifecycle не проверялись и не изменялись. Прочитаны исходники и публичные
официальные страницы; private runtime/config/secret files не открывались.

## 1. Решение и один вопрос владельцу

Dokploy подходит как будущая панель управления на **отдельном Linux-хосте со своим
Docker daemon**. Он не заменяет preserving deployment protocol этого приложения.
Известного согласованного Linux target сейчас нет. Нельзя выдумывать IP, SSH user,
домен, registry, имя VM или готовый Compose.

**Где после завершения текущей поставки размещаем Dokploy: в отдельной локальной
Linux-VM со своим daemon или на отдельном VPS?**

- Локальная VM подходит для изолированной проверки; доступность зависит от Mac,
  сна/выключения и сети. Не использовать внутреннюю VM Docker Desktop как новый
  сервер и не монтировать текущий Docker socket внутрь «изолирующего» контейнера.
- Отдельный VPS предпочтителен для постоянно доступного сервиса. Подходящий кандидат
  ОС — Ubuntu 24.04 LTS или Debian 12 из официального tested list; это рекомендация,
  не выбранный/созданный сервер. Покупка и расходы требуют отдельного решения.
- Официальный минимум Dokploy — 2 GB RAM / 30 GB disk — **не sizing приложения**:
  существующая worker-модель задаёт 4 GiB RAM без swap и tmpfs 2304 MiB. Нужен запас
  для API, web, gateways, Dokploy/Postgres/Traefik, SQLite, CVE release, OLD/candidate
  images, snapshots и build cache. Размеры дисков/RAM сначала согласуются по замерам.
  Наличие у пользователя диска 250 GB не означает согласие отдать его VM. Не создавать
  автоматически ни VM с диском 32 GiB, ни другую резервирующую ресурсы конфигурацию.

До ответа и отдельного GO после текущего delivery остаёмся на документации.

## 2. Почему не устанавливать на текущем Docker

Официальные [Installation](https://docs.dokploy.com/docs/core/installation) и
[Manual Installation](https://docs.dokploy.com/docs/core/manual-installation)
описывают Linux/root installation; manual script отказывает на Darwin и при
`/.dockerenv`. Документированный специальный LXC-вариант не делает обычный контейнер
на Mac подходящим target для этой работы.

Публичный [installer](https://dokploy.com/install.sh), прочитанный как текст,
и manual script содержат операции:

- `docker swarm leave --force`, затем `docker swarm init`;
- `docker network rm -f dokploy-network`, затем создание attachable overlay;
- создание `/etc/dokploy` (в прочитанном script также `chmod 777`);
- создание Docker secrets, persistent Postgres и Dokploy services;
- предоставление панели доступа к Docker socket; Traefik также получает socket;
- публикацию 80/tcp, 443/tcp и udp, 3000/tcp; загрузку images и, если Docker отсутствует,
  установку Docker. Автоматический выбор версии/`latest` может меняться.

**Никогда не выполнять этот installer на daemon текущего приложения.** Свободные
порты, другой Compose project, новая директория или альтернативный порт панели
не изолируют daemon-wide Swarm/network mutations. Даже manual вариант для existing
Swarm не является разрешением присоединить текущий daemon к Dokploy.

Порт **8080 защищён: не inspect/manage/переназначать его и не останавливать его
владельца**. Текущий public-image стенд документирован на loopback 8081; это другая
граница. Порты 80/443/3000 здесь только будущие требования отдельного target, не
разрешение открывать их сейчас. Документ намеренно не содержит install one-liner.
Перед будущей установкой оператор фиксирует release и повторно проверяет именно
его installer; публичный script не является неизменяемым артефактом.

## 3. Что известно о текущей поставке

По входному handoff координатора, **не по live-проверке этой lane**:

- Docker снова доступен; deployment status сообщал READY и отсутствие lock.
- Read-only app preflight для web/API с history4→5 остановился на
  `IMAGE_REFERENCE_CAPACITY` до lock/fence/mutation. Это не rollout и не миграция.
- Retained-reference policy ограничена 128. Новый Dokploy не устраняет этот отказ;
  нельзя поднять лимит или prune images/evidence ради успешной кнопки Deploy.
- Текущая full-site/native acceptance ещё не завершена; offline PASS отдельных
  suites и READY прежней поставки не дают согласия начать установку Dokploy.

Исторический baseline и prospective migration описаны в
[deployment.md](deployment.md) и [batch27 handoff](batch27-final-spec-handoff.md).
Они датированы; состояние после дальнейшей работы координатора здесь не угадано.
При будущем переносе нужен новый проверенный final baseline, а не сохранённое в
этом документе предположение о live schema.

## 4. Реальные зависимости и сохраняемое состояние

Основания: `server/deploy/compose.public-images.yaml`, `compose.public-llm.yaml`,
`openai-deployment.md`, `scripts/public-llm-source-build.mjs`,
`deploy-adapter.mjs`, `deploy-adapter-stores.mjs` и API runtime sources.
Base Compose **недостаточен**: он содержит local defaults, отключённые LLM-функции
и не заменяет выбранные runtime overlays/receipts. Не импортировать его как
готовую production конфигурацию.

### Четыре SQLite stores — не четыре volumes

| Store | Путь в приложении | Persistent volume / пользователи |
|---|---|---|
| Accounts/auth | `/auth/auth.sqlite` | `dip-public-images_auth_accounts`, API |
| Scan ledger/reports | `/data/ledger.sqlite` | `dip-public-images_scan_ledger`, API + worker |
| LLM history | `/auth/llm-history.sqlite` | тот же auth volume, API |
| LLM quota/accounting | `/auth/llm-usage.sqlite` | тот же auth volume, API |

History authority — `single-api-quiesced-terminal-v1`. Нужны один API authority
и один согласованный worker, без autoscaling, active-active или start-first
перекрытия старого/нового API. Local volumes не превращаются в распределённую БД
при включении Swarm. Перенос на другой daemon не сохраняет volume identity даже
при одинаковом имени: требуется явное сопоставление source→destination и proof.

Сохраняются accounts/sessions/JWT binding, reports, history/lineage, pending/held
reservations, quota usage и failure/unknown liabilities. Нет reset/refund для
удобства переноса. Runtime history/quota не должны создавать отсутствующую БД:
`history-init.ts` и `quota-init.ts` — отдельные operator-only действия, не обычный
start/healthcheck. `auth-volume-init`/`scan-volume-init` в Compose лишь задают owner
65532:65532; они не восстанавливают данные. Нельзя повторять initializers поверх
existing state вместо qualified preserving transfer.

При выбранном OpenAI v6 сохраняется отдельный `openai-secrets` read-only/nocopy
mount **только API**, а также прежний OpenRouter key-volume binding. Секреты не
включать в images, registry, `.env` панели, build ARG, logs или архив документации.
Никаких чтений/экспорта ключей этой lane. На новом хосте отдельная secret-author
процедура должна быть согласована и квалифицирована; наличие volume не доказывает
валидность credentials. Модель/provider/rates/uncapped policy не меняются молча.

### Сети и процессы

- Web — nginx с собранным React/Vite; публичный ingress направляется только в web.
  API слушает внутренний 3001, worker и gateways не публикуют порты.
- `auth_internal` соединяет web/API; `scan_internal` — API/worker/registry gateway.
  Registry gateway один соединяет scan-сеть с `registry_uplink`.
- `llm_internal`/`llm_uplink` выделены OpenRouter gateway; OpenAI v6 добавляет
  `openai_internal`/`openai_uplink`, причём на внутренней стороне только API/gateway.
- CONNECT policy сохраняет точные hosts/TLS/public-IP/DNS/redirect проверки:
  registry gateway — `registry-1.docker.io`, `auth.docker.io`,
  `production.cloudfront.docker.com`, `hub.docker.com`; OpenRouter — `openrouter.ai`;
  OpenAI — `api.openai.com:443` (application transport ограничивает API path).
  Это не разрешение прямого internet-доступа API/worker или generic HTTP proxy.
- У приложения нет Docker socket/privileged/host-network mounts. Socket у control
  plane Dokploy означает host-root trust boundary, а не безопасный доступ для scanner.
- Non-root UID, read-only rootfs, cap-drop, no-new-privileges, cgroup CPU/RAM/PIDs,
  tmpfs/noexec и logging limits сохраняются. Нельзя выдать worker общий uplink,
  чтобы исправить connectivity в панели.

Dokploy Domains автоматически дописывает labels/networks. Его Isolated Deployments
изолирует проекты, но **не доказывает** изоляцию ролей внутри этого проекта.
Future rendered Compose проверяется целиком; общая `dokploy-network` для API,
worker, gateways и БД запрещена. Подключение Traefik даже только к web меняет
проверенную topology и требует нового контракта, не guard bypass.

Нынешний nginx содержит narrow route allowlist и default-off runtime ingress.
Не направлять домен прямо на API и не открывать private JWT API. Для публичного
HTTPS отдельно задаются exact `AUTH_ORIGIN`, Secure-cookie policy, enrollment и
trusted proxy/rate-limit rules; loopback all-local-accounts override переносить
нельзя. SSE/stream timeouts и no-buffering тоже проверяются end-to-end.

### Scanner archives, CVE и retained evidence

Worker — Node 24.11.1 + Trivy 0.69.3; API использует native `better-sqlite3`.
Нужна проверка target architecture/ABI, не перенос Mac `node_modules`.
Текущий public-image профиль принимает `linux/amd64` targets; это не автоматическое
подтверждение архитектуры нового сервера. Operations-v2 требует native zstd support.
Архивы приобретаются bounded transport, проверяются digest/diffIDs и сканируются
через archive input без Docker-daemon fallback/распаковки произвольного rootfs на host.

`server/api/src/oci/public-image-policy.ts` задаёт до 256 MiB compressed/layer,
768 MiB compressed total, 800 MiB wire, 1 GiB expanded total, 2 GiB scratch и
180 s preparation deadline. Это caps, не обещание такого времени на VPS. Отдельно
сохраняются scanner stage/attempt budgets и worker memory/tmpfs envelope.

Если выбран CVE release, необходимы его immutable identity, signed manifest,
read-only DB/trust mounts и freshness verification. Не копировать signing private
keys и не подменять профили generic Trivy auto-update/download.

Не смешивать временные scanner attempts с сохранёнными deployment/recovery
артефактами. `layer.tar.gz`, B0/B1 snapshots, OLD/candidate references, failure,
unknown, engine journals и retention receipts не удаляются и не отправляются
в registry/backup автоматически. Archive-only reconciliation не доказывает
безопасность удаления retained images: active и archived ссылки учитываются
общей политикой. Capacity blocker требует отдельного preservation review.

## 5. Конкретная граница интеграции: один владелец lifecycle

**Сейчас автоматического Dokploy adapter нет.** `scripts/deploy-adapter.mjs`
жёстко требует `desktop-linux`, локальный Unix endpoint, фиксированный project,
точные container/image IDs, bridge network membership, volume consumers,
source/config pins и receipts. Он не разрешает remote TCP/SSH daemon/overlay
networks либо произвольный Compose project. `deploy-supervisor.mjs` требует
persistent owner-only state и inherited Python/fcntl OS lease на том же inode.
Копирование `.local-public-images`, переименование context в `desktop-linux` или
смена root на Linux не создаёт новую authority и не делает adapter portable.

Для будущей интеграции выбирается **один** qualified executor, а не два:

1. До handover текущий guarded pipeline остаётся единственным владельцем текущего
   runtime. Dokploy не получает credentials/socket/кнопку Deploy к этому daemon.
2. На отдельном Linux target квалифицируется preserving executor с явным host/daemon,
   project, volume/network и release mapping. Это новая реализация/qualification,
   не предложенная здесь shell-обёртка старого adapter.
3. Dokploy может стать UI для запроса **ручного** approved release только если
   выбранная версия действительно умеет передать запрос этому executor и исключить
   свои независимые mutations. Нельзя считать generic pre-deploy hook достаточным:
   lock должен охватывать всё переключение, writers, migration и публикацию.
4. Если такую границу нельзя обеспечить, stateful stack остаётся вне direct Dokploy
   lifecycle. Альтернатива — отдельно квалифицировать Dokploy как единственный
   executor и лишь затем передать ему ownership. Не запускать обычные Dokploy
   Deploy/Stop/Delete/Rebuild/Rollback параллельно guarded pipeline.

Auto-deploy/webhooks, scheduled deploy, auto-migration/restore/cleanup и replicas
для stateful stack выключены до qualification. Built-in Compose custom command
начинается с `docker`; это не готовый интерфейс произвольного Node coordinator.
Stack mode не поддерживает `build`, а rolling service semantics не эквивалентны
Compose depends-on/one-shot init и нынешним ID-bound guards. Для первичной
qualification предпочтителен single-host Compose, но и он пока не принят.

## 6. Как сделать поставку быстрее без потери корректности

Целевая схема, **ещё не настроенная**:

**reviewed source → isolated cached build → immutable images/registry → manual GO →
preserving executor → health + four-store receipt → web last.**

- Собирать release один раз, вне окна остановки writers, используя существующие
  явные Dockerfiles/source closure, frozen pnpm lock и qualified Node/Trivy runtime.
  Registry хранит только images, не state/config/keys/recovery artifacts.
- Manifest связывает source/config contract с digest каждого выбранного service,
  platform и local pulled image content ID. Не использовать mutable `:local` или
  `:latest` как release identity; перенос local ID между daemon сам по себе не
  подтверждает registry provenance. Registry ещё не выбран; новый token не создан.
- Сохранить Docker dependency layers: текущие Dockerfiles копируют manifests до
  source, поэтому source-only edits могут переиспользовать install layer. Нужны
  стабильные base digests и bounded BuildKit cache с отдельной retention policy;
  cold pull, apt/pnpm install, TypeScript/Vite compilation и architecture emulation
  остаются затратами. Cache/private image access — отдельные будущие permissions.
- Текущий adapter всё ещё выполняет source qualification и `docker build --pull=false`
  для выбранных targets. Он **не умеет уже сейчас** принимать registry release.
  Image-only candidate acceptance потребует новой проверки provenance/closure и
  сохранения guard semantics, не отключения validation ради скорости.
- Для UI-only change после compatibility proof обновляется только web; worker,
  gateways, provider и stores не перезапускаются автоматически. Новый UI с новым
  backend contract требует coherent app delivery, не произвольного web-only bypass.
- Измерять отдельно build/cache hit, pull, idle/drain, snapshot/qualification,
  migration, service health и publication. Документация не даёт measured speedup.
  Dokploy не ускоряет автоматически compilation, четыре SQLite snapshots,
  сохранение liabilities или обязательный drain.

## 7. Ручная migration/restore граница и будущий acceptance

После текущего delivery и отдельного operator GO последовательность такая:

1. Зафиксировать final accepted baseline и отсутствие unresolved dispatch/HOLD.
   Выбрать target/resources/registry, согласовать cost и maintenance window;
   проверить отдельный daemon, CIDR, storage capacity и архитектуру. До этого
   ничего не provision/install и не читать SSH/private configuration.
2. Установить pinned Dokploy только на согласованный изолированный Linux target.
   Отдельно защитить control plane: admin 2FA/passkey, HTTPS/VPN, least privilege,
   panel 3000 не public. Учесть обход UFW Docker-published ports — нужен проверенный
   provider firewall/DOCKER-USER equivalent. Не открывать Docker TCP socket.
3. Проверить topology/permissions/start ordering сначала на disposable nonsecret
   fixtures и isolated stores. Никаких production credentials или copied private
   browser state в preview deployment. Проверить отказ при чужом writer, drift,
   unknown dispatch, failed snapshot и перезапуске executor.
4. Отдельно разрешить transfer: fence admissions, дождаться idle, исключить
   schedulers/refresh и остановить API/worker writers под одной authority. Получить
   согласованные SQLite backups всех четырёх stores с учётом WAL, integrity и
   logical fingerprints. Не копировать только main `.sqlite` во время записи.
   Проверить restore на новых isolated volumes без изменения source volumes.
5. First bootstrap пустого стенда и preserving transfer existing stores — разные
   действия. Init нельзя добавлять в каждый deploy/start. При необходимости
   history4→5 — отдельное явное согласие, B0 сохранён, real constructors дважды на
   copies, exact version-only B0→B1 relation; auth/ledger/quota неизменны. Не chaining
   с auth/operations migration. После попытки миграции failure означает HOLD, не
   возврат старого4 binary/header downgrade/stale snapshot.
6. Проверить native cgroups/tmpfs/egress denial/TLS, выбранный CVE release и passive
   health/GET, JWT/session и four-store before/after proofs. Не делать paid AI
   requests как implicit healthcheck; fresh native/provider acceptance — отдельно.
   Web/новый ingress открываются последними, после preservation receipt.
7. В согласованный cutover существует только один live writer authority; прежний
   стенд не продолжает обслуживать mutations параллельно новой копии. Точный
   host/schema/image/volume mapping фиксируется новым receipt, старые evidence не
   редактируются. При неизвестном исходе — HOLD; не повторять Deploy автоматически.

Dokploy [Volume Backups](https://docs.dokploy.com/docs/core/volume-backups) поддерживает
named volumes, но предупреждает об inconsistent backup при работающем контейнере.
Опция остановить **один** контейнер недостаточна для shared API+worker volume и
четырёх связанных stores. Требуются quiesced set и restore rehearsal. Generic
restore-инструкция удалить существующий volume **не применяется** к текущим данным.
Восстановление идёт в новые isolated volumes, затем отдельно reviewed cutover;
quota liabilities и history lineage не обнуляются. Ни S3 destination, ни schedule,
ни auto-backup/key export сейчас не создаются.

Installation готовность не равна application migration готовности: первый GO
разрешает только инфраструктуру нового target; direct deployment остаётся закрыт
до qualified executor/restore/network proofs. Последующий rollout приложения —
ещё одно явное решение. Никаких обещаний zero-downtime/automatic SQLite rollback.

## 8. Проверенные официальные публичные источники

Страницы и script прочитаны 04.11.2026; команды из них не исполнялись. Это внешние
изменяемые документы, поэтому перед installation необходимо повторное release review.

- Installation, tested Linux ОС, минимум ресурсов и порты:
  https://docs.dokploy.com/docs/core/installation
- Manual Installation, Linux/root checks, destructive Swarm/network operations,
  вариант Existing Docker Swarm:
  https://docs.dokploy.com/docs/core/manual-installation
- Фактический публичный installer, прочитан только как текст:
  https://dokploy.com/install.sh
- Production hardening, socket trust, network isolation, HTTPS/2FA и ответственность:
  https://docs.dokploy.com/docs/core/guides/production-hardening
- Remote-server security и Docker/UFW caveat:
  https://docs.dokploy.com/docs/core/remote-servers/security
- Docker Compose/Stack различия, env-file и custom-command semantics:
  https://docs.dokploy.com/docs/core/docker-compose
- Compose domains и автоматически добавляемые labels/networks:
  https://docs.dokploy.com/docs/core/docker-compose/domains
- Docker registry image source (описан для single applications, не готовая
  интеграция preserving multi-service stack):
  https://docs.dokploy.com/docs/core/Docker
- Dockerfile/build types/cache-related build settings:
  https://docs.dokploy.com/docs/core/applications/build-type
- Named-volume backup/restore и риск hot backup:
  https://docs.dokploy.com/docs/core/volume-backups

## 9. Проверки этой документной lane

Сопоставлены source contracts, Compose/Dockerfiles, init и snapshot/migration paths,
а также официальные ссылки. Не запускались build/tests, Docker/status/inspect,
инсталляция, provisioning, lifecycle или provider/network probes приложения.
Статическая проверка Markdown/локальных ссылок выполняется отдельно; она не является
runtime acceptance. Handoff координатору: сначала завершить текущий delivery;
затем получить ответ на один вопрос из раздела 1, без преждевременной установки.
