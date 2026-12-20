# OCI / VISION в Dokploy

На VPS настроен проект `OCI / VISION`, окружение `production`, режим **Docker Compose**.
Имя Compose-проекта — `oci-vision`. В Dokploy выбран Git URL
`https://github.com/vsevolod22/diplom.git` и ветка `production`.
Репозиторий публичный, для клонирования токен не нужен.

## Как выпустить обновление

1. Отправьте изменения в `feat/dip-task-30-21st-components`. Право записи в эту ветку
   даёт возможность запустить код на VPS. Для миграций данных, изменений
   томов или сетей сначала выключите Auto Deploy и подготовьте отдельный план перехода.
2. В GitHub → Actions → OCI Vision проверьте `Web`, `API and scanners` и
   `Deployment checks`. Они запускаются также для pull request без публикации.
   Ветка `production` требует эти три проверки от GitHub Actions, запрещает force push
   и удаление. Окружение `production` разрешает деплой только из основной ветки.
3. `Deploy to Dokploy` сверяет вершину основной ветки и продвигает `production`
   до проверенного SHA без force через временный `GITHUB_TOKEN`. Только у этого задания
   есть `contents: write`. Секреты VPS и Dokploy в GitHub не нужны.
4. GitHub отправляет `POST /hooks/github/oci-vision`. Служба `oci-github-hook`
   проверяет HMAC-SHA256 тела, ID и имя репозитория, тип события, ветку и SHA.
   Только push в `production` пересылается на внутренний URL Dokploy. Повторные доставки
   того же тела подавляются на 24 часа в памяти процесса. Ответ `202` означает постановку
   в очередь, `204` — событие пропущено.
5. Actions ждёт до 12 минут, пока `GET /hooks/github/oci-vision` подтвердит `done`
   для нужного SHA, затем проверяет сайт, OpenAPI и отказ API без авторизации.
   При ошибке откройте `/admin` → Dokploy → Projects → OCI / VISION → production →
   OCI / VISION → Deployments. Проверьте также Settings → Webhooks → Recent Deliveries.
   Если ветка уже продвинута, повторный запуск Actions только сверит результат.
   При необходимости запустите Deploy в Dokploy вручную. Не выбирайте Fresh Volumes.

## Доступ пользователей

В `compose.public-llm.yaml` задан `SCAN_BROWSER_REGISTERED_ORIGIN` для
`https://diplomchik-doker.ru`. При точном совпадении с `AUTH_ORIGIN` и отключённых
`AUTH_ALLOW_INSECURE_LOCAL_HTTP` и `SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS`
публичный API разрешает каждому вошедшему пользователю создавать проверки, читать
свои отчёты и пользоваться ИИ. Это относится также к ранее созданным аккаунтам.
Управление сервером через `/admin` по-прежнему проверяет владельца отдельно.
Чтобы вернуться к списку `SCAN_BROWSER_ALLOWED_USER_IDS`, явно задайте
`SCAN_BROWSER_REGISTERED_ORIGIN=` в `stand.env` и пересоздайте API.

Для ИИ на VPS действует `LLM_QUOTA_LIFETIME_USER_COST_MICROS=5000000`:
общий лимит на весь срок жизни одного аккаунта — $5 (≈ 750 ₽ по условному курсу
интерфейса). Расходы и резервы учитываются по ID пользователя. Это не общий
лимит расходов сервера: регистрация открыта, подтверждения почты нет.
При необходимости ограничьте общие расходы также у провайдера.

При заданном `AUTH_ORIGIN` в `stand.env` на VPS предусмотрено 20 одновременных
запросов на подготовку образов Docker, по одному на пользователя. Для изменения
этого числа задайте `SCAN_PUBLIC_CREATE_LIMIT` от 1 до 20 и пересоздайте API.
Без настройки на локальном стенде действует прежний лимит 2. Совпадающие
по времени запросы проверяют одну и ту же базу уязвимостей совместно. После
завершения проверки результат не кешируется. В очереди и в работе допускается
до 30 заданий, до трёх на аккаунт.

В `compose.public-llm.yaml` при непустом `AUTH_ORIGIN` установлено
`SCAN_PUBLIC_WORKERS=10` и `SCAN_PUBLIC_WORKER_CPUS=1.5`. Первый параметр
задаёт предел одновременных заданий Docker внутри одного worker (1–10).
Второй задаёт общую квоту CPU контейнера и проверяется по cgroup при
запуске и во время работы. Допустимы `1` и `1.5`. Для возврата к прежним
лимитам задайте `SCAN_PUBLIC_WORKERS=5` и `SCAN_PUBLIC_WORKER_CPUS=1`,
затем пересоздайте worker после завершения активных заданий. Для
последовательной обработки задайте `SCAN_PUBLIC_WORKERS=1`.

Параллельная обработка применяется к образам, которые сканируются в отдельных
временных каталогах. На десять мест в общем хранилище каждый образ с суммой
размеров слоёв по манифесту до 8 МиБ включительно занимает одно место,
свыше 8 и до 32 МиБ включительно — два. Более крупный образ после проверки манифеста
ждёт освобождения временного хранилища и использует его один до очистки.
Ожидание входит в срок подготовки архива. Лимиты распаковки, памяти, PID
и tmpfs сохраняются. При числе заданий больше пяти каждому процессу Trivy
передаётся `GOMAXPROCS=1`. Упрощённые проверки Alpine без CVE с общим кешем
выполняются отдельно. Порядок выдачи заданий и правила группировки GitHub
сохраняются. Эти параметры не управляют отдельным сервисом загрузки TAR.

## Конфигурация

В `Compose Path` указан `server/deploy/compose.public-images.yaml`.
Не сбрасывайте **Custom Command** к значению по умолчанию. В панели команда
задаётся без начального `docker`. Эквивалент для диагностики из корня checkout:

```sh
docker compose --parallel 1 -p oci-vision \
  --env-file /etc/dokploy/oci-config/stand.env \
  -f server/deploy/compose.public-images.yaml \
  -f server/deploy/compose.public-llm.yaml \
  -f server/deploy/compose.archive.yaml \
  -f /etc/dokploy/oci-config/compose.cve.json \
  -f /etc/dokploy/oci-config/https.yaml \
  -f /etc/dokploy/oci-config/preserve.yaml \
  up -d --no-deps --wait --wait-timeout 180 --build \
  egress llm-egress openai-egress archive-worker worker api web
```

Это профиль уже подготовленного VPS. `--no-deps` исключает повторный запуск
инициализаторов. Все пять томов объявлены внешними в последнем файле. Для первоначальной
настройки в `/etc/dokploy/oci-config` (root, 0700) помещены копии `stand.env`
без `COMPOSE_FILE`, `llm.env`, `compose.cve.json`, `https.yaml` с путём к этой
копии `llm.env` и `preserve.yaml` из этого каталога (файлы 0600). При обновлении
подписанных баз, конфигурации HTTPS и переменных синхронизируйте эти копии.
Секреты не помещаются в репозиторий или поля окружения проекта в панели.
Для офлайн-проверок Trivy с Java-архивами заранее подготовьте индекс той же версией
Trivy (`image --download-java-db-only --cache-dir <временный-каталог>`). Проверьте
`java-db/metadata.json` и целостность SQLite `java-db/trivy-java.db` через
`PRAGMA quick_check`. Размещайте проверенный каталог в `/opt/oci-vision/resources/trivy/java-db`
(root, 0555, обычные файлы 0444). `preserve.yaml` монтирует его только для чтения
в `/opt/trivy-java-db` у worker. Архивный обработчик видит тот же индекс в своём
каталоге ресурсов. Синхронизируйте `preserve.yaml` с копией в `/etc/dokploy/oci-config/`
перед деплоем. Обновляйте индекс вне активных заданий и пересоздавайте контейнер
worker после замены каталога. Подписанная база CVE обновляется отдельно.

Ключ ИИ остаётся в отдельном Docker volume. Не добавляйте Domains, Isolated Deployment
или общую сеть Dokploy: HTTPS и маршрутизацией управляет Caddy.

Шлюз владельца, приёмник вебхука, статические файлы Scalar, Caddy, базы сканеров
и сама панель обслуживаются отдельно. Сборка Go: `go test ./...` и
`CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o github-hook .`.
Служба получает через systemd LoadCredential закрытый JSON с полями `secret`
(секрет GitHub Webhook), `token` (токен внутреннего URL Compose), `repository`,
`branch` (`production`), `id` (числовой ID GitHub). После ротации обновите файл на VPS и
перезапустите `oci-github-hook`. Фрагмент `hook.caddy` находится в блоке основного домена.

Для GET служба читает `/run/oci-watch-input/snapshot.json`. Локальный сборщик
`oci-watch-collect` раз в минуту записывает `time` (Unix, секунды), `checkout`
(`git rev-parse HEAD` в каталоге Compose) и `deployments` от новых к старым.
Для каждой записи нужны `status` и `sha` из `Commit: <40 hex>` в поле `description`.
Наружу возвращаются только `sha` и `status` последнего деплоя. Снимок старше
150 секунд или несовпадение `done` с checkout даёт `503`. Сборщик и приёмник
обновляются на VPS отдельно от контейнеров приложения.

Для возврата приложения к совместимой версии используйте `git revert` и push.
Автоматический откат схемы БД и автоматическое восстановление данных не включены.
Не запускайте старый Compose параллельно с деплоем Dokploy.
