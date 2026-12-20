# OCI / VISION в Dokploy

На VPS настроен проект `OCI / VISION`, окружение `production`, режим **Docker Compose**.
Имя Compose-проекта — `oci-vision`. В Dokploy выбран Git URL
`https://github.com/vsevolod22/diplom.git` и ветка `feat/dip-task-30-21st-components`.
Репозиторий публичный, для клонирования токен не нужен.

## Как выпустить обновление

1. Проверьте изменения и тесты перед push. Право записи в эту ветку даёт возможность
   запустить код на VPS. Не давайте его посторонним. Для миграций данных, изменений
   томов или сетей сначала выключите Auto Deploy и подготовьте отдельный план перехода.
2. Push вызывает `POST /hooks/github/oci-vision`. Служба `oci-github-hook`
   проверяет HMAC-SHA256 исходного тела запроса, ID и имя репозитория, тип события,
   ветку и SHA. Подписанный push пересылается на внутренний URL Dokploy. Остальные
   ветки, удаление ветки и ping не запускают сборку. Повторные доставки того же тела
   подавляются на 24 часа в памяти процесса.
3. В `/admin` выберите Dokploy → Projects → OCI / VISION → production →
   OCI / VISION → Deployments. Сверьте SHA и статус. Ответ вебхука `202` означает
   постановку в очередь. Dokploy клонирует актуальную вершину ветки при запуске задачи;
   несколько быстрых push могут привести к сборке последней версии несколько раз.
4. Если GitHub не доставил событие, проверьте Settings → Webhooks → Recent Deliveries.
   Повторить сборку актуальной ветки можно кнопкой Deploy. Не выбирайте Fresh Volumes.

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
`branch`, `id` (числовой ID GitHub). После ротации обновите файл на VPS и
перезапустите `oci-github-hook`. Фрагмент `hook.caddy` находится в блоке основного домена.

Для возврата приложения к совместимой версии используйте `git revert` и push.
Автоматический откат схемы БД и автоматическое восстановление данных не включены.
Не запускайте старый Compose параллельно с деплоем Dokploy.
