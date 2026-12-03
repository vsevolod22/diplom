---
name: diplom-kubb-contract
description: >-
  Сверяй браузерный HTTP-контракт диплома OCI / VISION и переноси один подтверждённый вызов на Kubb/OpenAPI. Используй для listPage, request-client, cache key, runtime-парсера, выбора generated client или React Query hook и проверки дрейфа схемы. Не применяй для переноса JSX, замены SSE/потока чата или изменения backend API.
---

# Проверить одну операцию от экрана до сетевого ответа

Начни с действия, **метода и браузерного пути**, а не с установки Kubb. Открой [инвентарь API и разбор пилота](../../../docs/architecture/sol-frontend-api.md); для второго уже подключённого GET готовности сброса пароля см. [план, §5](../../../docs/architecture/sol-frontend-refactor.md). Рабочий каталог — `diplom`, не вложенный пример.

1. Проверь `package.json`, `pnpm-lock.yaml`, `contracts/browser/openapi.json`, `kubb.config.ts` и `scripts/browser-api-codegen.mjs`. На базе `ecd7687` `api:generate` и `api:check` — реальные корневые scripts; `api:snapshot` **отсутствует**: OpenAPI JSON уже единственный редактируемый вход. `clean` принадлежит только `src/shared/api/generated/browser/`. Не правь generated вручную, не обходи wrapper голым Kubb CLI и не бери контракт или авторизацию из вложенного примера.
2. Заполни одну строку: `caller → фактически вызываемая функция → метод/path/query/body → обработчик → сериализованный ответ/ошибка → runtime-проверка → кеш/видимый результат`. Укажи источник отдельно для frontend и backend. JWT-маршрут `/api/v1/scans` — не cookie-маршрут `/api/v1/browser/scans`; тест соседнего контроллера не закрывает пробел. Не выводи публичный DTO из таблиц БД. Если нет подтверждённой локальной схемы — останови переключение клиента: опиши недостающие поля/ответы и проверку у владельца API. Если запрошена подготовка схемы, вынеси её и тест фактического browser-ответа в отдельный шаг без смены UI.
3. Выбери уровень замены. Оставь `useQuery`/контроллер и подставь generated **функцию**, если ключ включает поколение, до кеша нужен строгий парсер или feature управляет обходом. Прямой generated **hook** допустим только при совпадении ключа, формы данных в `QueryCache`, обработки ошибок, сигнала, retry и момента refetch. `select` преобразует данные для наблюдателя, не очищает ответ до записи в кеш. SSE статуса, поток NDJSON чата, подтверждение квитанций и полный экспорт не переписывай как обычный JSON GET.

**Контрольный пример — `ScanTransport.listPage` (только шаг 4).** Проследи `src/features/scan-history/model/useScanListPages.ts` → `src/shared/api/scans/httpScanTransport.ts#createAuthorizedScanTransport` → `server/api/src/scans/browser-scans.controller.ts` → `src/shared/api/scans/scanTransport.ts#parseCurrentList`. Проверь также timeline, compare и `src/features/scan-create/findActiveScan.ts`. На чистом `ecd7687` шаг `planned`: метод вызывал ручной `request`. В просмотренном рабочем diff шаг `current`: `listPage` вызывает `src/shared/api/generated/browser/client/listBrowserScans.ts` с `sessionBoundClient` из `httpScanTransport.ts`; тот использует прежний `request` в режиме `'envelope'`. На другом дереве сверяй реально достижимый production-вызов. Generated-файл или подставной порт сами по себе не доказывают переключение; `current` не подтверждает прохождение gate.

## Что остаётся ручным в `shared`

- `src/shared/api/browser/request-client.ts` — типы порта и fail-closed default без сети. Явный клиент шага 4 обслуживает только same-origin GET списка без тела: `limit=50`, на первой странице без `cursor`, на следующей — исходный курсор кодируется один раз. Сохрани `signal`, cookie, `cache: 'no-store'`, `redirect: 'error'` и проверку владельца/поколения до запроса, после заголовков и после чтения тела. Не превращай 401/403, временный сбой или невалидный JSON в пустую историю.
- `src/shared/api/scans/scanTransport.ts#parseCurrentList` и проверки `listPage` остаются до кеша: допустимые строки, необязательный не-nullable `createdAt`, обязательный `nextCursor`, `null` в конце, лимит и продвижение. У `useScanListPages` остаются ключ (scope сессии, экземпляр, поколение чтения, курсор), межстраничные проверки, повторы и фокус. `null` в ключе не означает `cursor=null` в URL.
- Не меняй `list()` (обход по 100), `get`, чтение/экспорт отчётов, discovery/eligibility, create/cancel и квитанции, SSE, потоки чата или runtime. `src/shared/api/auth/` (`/me` и сессия в том числе), `src/shared/api/preferences/`, fixture/unavailable, demo и admin не входят в шаг 4. Другие ручные границы — в [инвентаре API](../../../docs/architecture/sol-frontend-api.md).

## Реальные shell-команды и gate

Команды ниже — из корня `diplom`, с установленными зависимостями из lockfile. `pnpm api:generate` — только для намеренного обновления SDK: заменяет generated-поддерево, не обновляет вход OpenAPI. Для проверки используй не переписывающий репозиторий `pnpm api:check`: две чистые генерации во временных каталогах, сравнение путей и байтов с рабочим деревом, включая лишние и отсутствующие файлы. Без смены схемы/конфига в шаге 4 регенерация не нужна. Для статического аудита ничего не генерируй.

```sh
pnpm api:check
node --test scripts/browser-api-codegen.test.mjs
pnpm --filter @diplom/scan-api exec tsx --test src/scans/browser-scans.list.http.test.ts
pnpm exec vitest run tests-vite/ui/scans/refactor/browserRequestClient.test.ts tests-vite/ui/scans/scanTransport.test.ts tests-vite/ui/scans/websiteBList.test.tsx tests-vite/ui/scans/scanListReloadRetry.test.tsx
pnpm exec vitest run tests-vite/ui/scans/ScanTimelinePage.test.tsx tests-vite/ui/scans/scanComparisonScope.test.tsx src/features/scan-create/findActiveScan.test.ts src/features/scan-create/ui/ActiveScanHint/ActiveScanHint.test.tsx
pnpm typecheck
pnpm exec playwright test -c tests-e2e/playwright.config.ts auth.demo.spec.ts -g 'confirmed history'
```

Для рабочего diff есть дополнительная команда `pnpm exec vitest run tests-vite/ui/scans/refactor/listPageWireParity.test.ts`; чтобы сравнить с базой, используй те же assertions с одинаковыми, но раздельными моками. Playwright-команда — UI на перехваченном HTTP, не тест сервера или всех веток курсора. Перед запуском проверь `testMatch`, loopback и разрешение `webServer.cwd`; ошибку старта отметь как блокер. Не обращайся к внешним endpoint, не читай `.env` или секреты, не переключайся на live при сбое фикстуры.

**Gate:** отдельно сравни старый и новый вызовы на одинаковых синтетических ответах: URL/опции и число GET, первая/следующая/последняя страницы, классы ошибок, тело при отмене или `A → B` / `A → выход → A`, фактическая проекция в кеше, retry/focus, ноль сети в demo. Тест порта не заменяет тест реальной сериализации, а JWT-тест не заменяет browser HTTP. Отчитайся: `операция; источник схемы; planned/current; ручные границы; наблюдавшиеся результаты команд до/после; пробелы`. Не принимай переключение без доказательств.

**Rollback:** верни только чтение в `listPage` к ручному `request(path, signal)`, сохрани парсер, pager и ключи. Snapshot/SDK можно оставить неиспользуемыми. Не отправляй старый запрос после ошибки generated-клиента.
