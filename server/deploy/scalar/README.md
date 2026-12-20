# Scalar-документация публичного API OCI / VISION

Каталог содержит только генератор и проверки; бандл Scalar в репозиторий не коммитится.
Готовые файлы выкладываются на VPS в `/srv/oci-docs/`:

- `index.html` — точка входа Scalar (относительные `./standalone.js` и `./openapi.json`);
- `openapi.json` — 56 операций, 49 путей, 89 схем;
- `standalone.js` — `@scalar/api-reference` 1.89.0 (собранный `dist/browser/standalone.js`);
- `LICENSE` — MIT-лицензия пакета `@scalar/api-reference`.

Публичные адреса: [Scalar](https://diplomchik-doker.ru/docs/) и
[OpenAPI JSON](https://diplomchik-doker.ru/docs/openapi.json). Caddy отдаёт
статические файлы по префиксу `/docs/`. Генератор не меняет конфигурацию сервера.

## Сборка и локальная проверка

```bash
set -eu
work=$(mktemp -d)
npm pack --ignore-scripts --pack-destination "$work" @scalar/api-reference@1.89.0
tar -xzf "$work/scalar-api-reference-1.89.0.tgz" -C "$work" \
  package/package.json package/dist/browser/standalone.js package/LICENSE
node server/deploy/scalar/build.mjs \
  --out "$work/site" \
  --scalar-package "$work/package"
```

Генератор (`build.mjs` + `openapi.mjs`) проверяет:

- каждую операцию по реальным NestJS-контроллерам `PublicImageModule` / `AuthModule`;
- полноту покрытия: все публичные контроллерные маршруты описаны, приватные и
  недоступные явно исключены (JWT `/api/v1/scans`, runtime, `POST .../review`);
- доступность каждой операции через `server/deploy/public-stand.nginx.conf`
  (exact/regex/prefix precedence, `limit_except`, `if ($request_method ...)`,
  отключённые ingress-блоки, запрет query там, где его нет);
- что две базовые операции и схемы взяты из `contracts/browser/openapi.json`;
- русские summary/description, относительные URL, отсутствие внешних CDN/шрифтов,
  `hideTestRequestButton: true`, `hideClientButton: true`, отключённые телеметрия,
  ИИ-агент и MCP;
- версию и целостность бандла Scalar 1.89.0.

## Покрытие

| Тег | Операций |
| --- | ---: |
| Авторизация и аккаунт | 14 |
| Сканы образов | 12 |
| Архивные сканы | 4 |
| История сканов | 1 |
| GitHub-сканы | 12 |
| ИИ и переводы | 13 |

Исключено намеренно: приватный JWT API `/api/v1/scans/*`, runtime-маршруты
`/api/v1/browser/runtime*` (в public-конфигурации nginx возвращают 404),
`POST /api/v1/browser/scans/{scanId}/vuln/{findingId}/review` (не проходит
GET-only префикс nginx). Чтение ревью `GET .../review` включено.

## Копирование на VPS

Копировать нужно только четыре файла в `/srv/oci-docs/` с правами чтения для
пользователя Caddy (каталог 755, файлы 644).
