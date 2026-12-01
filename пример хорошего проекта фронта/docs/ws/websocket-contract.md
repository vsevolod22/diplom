# Единый WebSocket-контракт

Дата: 2026-03-01

## 1) Scope и цели

Контракт задает единые правила для WebSocket-клиентов в:

- `src/features/ai-chat/model/ai-chat-websocket.service.ts`
- `src/features/notifications/model/notifications-websocket.service.ts`
- `src/features/meetings/comments/model/api/chat-websocket.service.ts`
- `src/features/meetings/media/model/hooks/use-web-socket-recorder.ts`

Цели:

- единый формат сборки WS URL;
- единые правила передачи токена;
- согласованные требования к reconnect-политике и ошибкам;
- запрет hardcoded доменов (`wss://...`) в runtime-логике.

## 2) Единый шаблон WS URL (target)

Единая формула:

`<WS_BASE_URL(normalized)> + <PATH> + ?access_token=<token>`

Требования:

- `WS_BASE_URL` берется из `API_CONFIG.WS_BASE_URL` (env-driven: `VITE_WS_BASE_URL` или вычисленный fallback от `VITE_API_BASE_URL`).
- База нормализуется (удаление хвостового `/`), path собирается через join (без двойных `/`).
- Динамические сегменты path (`threadId`, `meetingId`) кодируются через `encodeURIComponent`.
- Query собирается только через `URLSearchParams`.
- Если `WS_BASE_URL` отсутствует, клиент не использует hardcoded домен и возвращает контролируемую ошибку конфигурации.

Шаблоны path:

- AI chat: `/ws/chat/{threadId}`
- Notifications: `/ws/notifications/`
- Meeting chat: `/ws/meeting/{meetingId}/chat/`
- Recorder: `/ws/meeting/{meetingId}/record/`

## 3) Правила токена

- Для приватных каналов токен обязателен.
- Токен передается в query-параметре `access_token` через `URLSearchParams`.
- Прямая конкатенация `...?access_token=${token}` запрещена (из-за encode/маскировки/консистентности).
- В логах нельзя выводить полный токен или URL с полным `access_token`.

## 4) Reconnect и error policy (target)

Минимальные требования:

- Явный lifecycle-статус: `idle -> connecting -> connected -> reconnecting -> closed/error`.
- Ручное закрытие (`manual close`) отключает автопереподключение.
- При неожидаемом закрытии используется backoff-стратегия с верхней границей задержки.
- Для исчерпания быстрых попыток допустим degraded-режим с редкими retry (как в notifications).
- Ошибки отдаются через typed callback/payload (`code`, `message`, `details?`) без утечки секрета.

Best-practice reference (MCP Context7):

- `/felangel/web_socket_client`: backoff (binary exponential/linear/constant), явные connection states, reconnect lifecycle.

## 5) As-is сверка и расхождения

| Модуль | As-is | Расхождение с target | Покрытие задачами |
|---|---|---|---|
| `ai-chat-websocket.service.ts` | Есть локальный `buildChatUrl`; fallback на `window.location` и `wss://dev.autobrief.ru`; token в query; reconnect с cap | Hardcoded/fallback домен; не общий builder; `threadId` не кодируется через `encodeURIComponent` | `TASK-040`, `TASK-041` |
| `notifications-websocket.service.ts` | `WS_BASE_URL` обязателен; token через `URLSearchParams`; развитый reconnect/degraded | Нет shared builder (локальная сборка URL) | `TASK-040`, `TASK-043` |
| `chat-websocket.service.ts` | `WS_BASE_URL` обязателен; `meetingId` кодируется; token через `URLSearchParams`; очередь+reconnect | Нет shared builder (локальная сборка URL) | `TASK-040`, `TASK-044` |
| `useWebSocketRecorder.ts` | URL собирается строкой; fallback `wss://dev.autobrief.ru`; token через строковую конкатенацию | Hardcoded fallback; нет shared builder; нет `URLSearchParams`; `meetingId` не кодируется | `TASK-040`, `TASK-042` |
| Все WS модули | Встречаются debug/error логи с потенциальным контекстом URL/payload | Нужна единая санитизация логов/ошибок для исключения утечки `access_token` | `TASK-045` |

## 6) Coverage check по roadmap

Найденные расхождения полностью покрыты задачами:

- `TASK-040`: общий WS URL builder (база/path/query/token).
- `TASK-041`: миграция ai-chat на builder, удаление hardcoded fallback.
- `TASK-042`: миграция recorder на builder, удаление hardcoded fallback.
- `TASK-043`: миграция notifications на builder.
- `TASK-044`: миграция meeting chat на builder.
- `TASK-045`: санитизация WS-логов и ошибок (без утечки токена).

Итог: после выполнения `TASK-040..045` целевой контракт должен быть достигнут без изменения UI-контрактов.
