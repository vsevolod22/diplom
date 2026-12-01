# AI Chat интеграционный чек-лист

- Дата: 2026-03-29
- Область: `src/features/ai-chat/**` + key dashboard pages integrating AI chat (`/meetings/:id`, `/projects/:projectId`).
- Ограничения: без изменений UX/DOM/layout; документ синхронизирует post-refactor + follow-up hardening contract после `TASK-251`…`TASK-265` и не открывает новую form wave.

## Интеграционные сценарии (Ключевые AI Chat Pages)

### AICHAT-I1 — Meeting details page AI widget open/close and context wiring
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть meeting details page and click Ask AI button.
  2. Send message from widget and close/reopen widget.
  3. Проверить chat keeps meeting/project context and tenant scope.
- Ожидается:
  - page mounts `AskAiWidget` from feature layer;
  - widget receives `meetingId`, `projectId`, `tenantId` from page state;
  - open/close state is controlled in page layer without layout changes.

### AICHAT-I2 — Project details page AI widget with project-only context
- Маршрут: `/projects/:projectId`
- Шаги:
  1. Открыть project details and click Ask AI button.
  2. Send message and reopen widget from page.
  3. Проверить project context is preserved.
- Ожидается:
  - page mounts `AskAiWidget` with `projectId` and tenant context;
  - widget does not require meeting id to operate in project scope;
  - button/widget orchestration stays in page layer.

### AICHAT-I3 — Send message lifecycle (HTTP enqueue + WS subscribe/stream)
- Маршруты: `/meetings/:id`, `/projects/:projectId`
- Шаги:
  1. Отправить user message from widget input.
  2. Receive assistant stream (`chat_delta` -> `chat_done`).
  3. Retry last message and verify error branch behavior.
- Ожидается:
  - request body is built through `buildAiChatSendRequestBody`;
  - response thread targets are resolved through `resolveAiChatResponseThreadTargets`;
  - streaming subscription uses `AiChatSocket.subscribe(assistant_message_id)`.

### AICHAT-I4 — Threads tab, thread switch and new chat reset behavior
- Маршруты: `/meetings/:id`, `/projects/:projectId`
- Шаги:
  1. Открыть threads tab in widget.
  2. Select existing thread and then start new chat.
  3. Проверить active thread/session state transitions.
- Ожидается:
  - thread list loads through `useGetUserThreads` only when threads tab is active;
  - selecting thread switches back to chat view with selected thread id;
  - reset session creates forced new-thread branch without UX changes.

### AICHAT-I5 — Latest/history synchronization and context-scoped persistence
- Маршруты: `/meetings/:id`, `/projects/:projectId`
- Шаги:
  1. Открыть widget with existing latest thread.
  2. Switch context (meeting/project) and reopen widget.
  3. Проверить history loading and local storage behavior.
- Ожидается:
  - latest thread sync is gated by `enabled && syncLatest`;
  - history loads through `useGetThreadMessages(threadId, { enabled })`;
  - persisted key is context-scoped (`ai_chat_thread_id:<scope>`), avoiding cross-context leakage.

### AICHAT-I6 — Connection/error handling and boundary contracts
- Маршруты: `/meetings/:id`, `/projects/:projectId`
- Шаги:
  1. Simulate WS interruption and reconnect path.
  2. Simulate API error in send flow.
  3. Проверить user-facing errors and recovery controls.
- Ожидается:
  - websocket URL is composed via shared `buildWsUrl` + env-driven base URL;
  - reconnect policy is bounded (`MAX_RECONNECT_ATTEMPTS`) and surfaces translated error;
  - API error formatting stays inside `use-send-ai-message.ts` via `resolveAiChatSendErrorMessage` + auth public API `formatErrorMessage`, without restoring local ai-chat auth adapters.

## Локальные контракты и инварианты (`src/features/ai-chat/**`)

- `AICHAT-C1`: ai-chat keeps boundary contract from `TASK-081` (no deep imports from unrelated feature internals).
- `AICHAT-C2`: auth access uses only auth feature public API (`useCurrentUser`, `useAuthStore`, `formatErrorMessage`); local `auth-boundary.ts` is removed and must not come back.
- `AICHAT-C3`: read server state stays on TanStack Query + generated Kubb hooks through thin wrappers `useGetUserThreads`, `useGetLatestThreadId`, `useGetThreadMessages`, while response normalization stays localized in `model/api/thread-query-boundary.ts`.
- `AICHAT-C4`: chat lifecycle is split across bounded owners `modules/AskAiWidget/use-ask-ai-widget-view.ts`, `useAiChatThreadSession`, `useAiChatConversationState`, `AiChatTransportSession`, `chat-session-machine.ts` and `transport/thread-flow.ts`; `useAiChatConversationState` owns message/error reporting, while `useAiChatSend` and `useAiChatTransport` consume grouped `conversation`/`session` controllers instead of raw callback fan-out.
- `AICHAT-C5`: route integrations stay thin and use the narrow public API `@/features/ai-chat` -> `AskAiWidget`; page open/close orchestration remains local to meeting/project pages.
- `AICHAT-C6`: ai-chat keeps `Zustand` limited to the feature-local flow owner (`src/features/ai-chat/model/store/zustand/store.ts` + `src/features/ai-chat/model/store/zustand/use-ai-chat-thread-session.ts`) for shared thread/session orchestration; widget-local tab/copy/input concerns stay local, server state stays in Query/Kubb, and `RHF` / `Zod` are still intentionally absent.

## Company-aligned ownership summary (`TASK-251`…`TASK-265`)

- `TanStack Query + generated Kubb` own read-server state, query identity and transport pipeline.
- Feature-local `Zustand` owns only shared client flow/session state (`threadId`, new-thread intent, last user message, session version) through `src/features/ai-chat/model/store/zustand/store.ts`; it is not a shadow cache for thread lists, message history or mutation echoes.
- Pure session transitions are isolated in `src/features/ai-chat/model/store/session-machine/chat-session-machine.ts`; the Zustand owner composes that state machine instead of mixing send/request helpers into the store actions.
- `thread-query-boundary.ts` is the single explicit owner for thread/history response selection and normalization; that logic is not duplicated in query wrappers or widget lifecycle hooks.
- Mixed `ui/model/**` owner-layer stays deleted: widget shell keeps only `AskAiWidget` props, while reusable UI contracts/helpers now live beside their owners in `src/features/ai-chat/modules/ChatConversation/**`, `src/features/ai-chat/modules/ChatComposer/**`, `src/features/ai-chat/modules/ChatThreads/**` and `src/features/ai-chat/modules/ChatHeader/**`.
- `use-send-ai-message.ts` and `ai-chat-websocket.service.ts` remain thin transport-owner modules; `transport/thread-flow.ts` keeps only send/transport thread-resolution helpers, while `useAskAiWidgetView` composes bounded conversation state, thread session, history sync and transport lifecycle owners instead of reimplementing those concerns inline.
- `AskAiWidget` stays the feature container and uses `useAskAiWidgetView` plus local widget state (`activeTab`, copy success); shared thread/session flow lives in the bounded feature-local store, while page open/close state stays local to route consumers.
- Root public API stays narrow: `src/features/ai-chat/index.ts` exports `AskAiWidget` only.
- This hardening track keeps `Zustand` bounded to client-only flow/session state and still skips `RHF` / `Zod` waves because ai-chat has no product form boundary.

## Live API drift decisions (`TASK-264`)

- `GET /api/v1/threads/by-user/{user_id}/latest`: live backend can answer `404 Thread not found` when the current context has no latest thread, while the current OpenAPI/Kubb snapshot still suggests an empty `200` payload; ai-chat keeps that drift localized in `src/features/ai-chat/model/api/use-get-latest-thread.ts` + `src/features/ai-chat/model/api/thread-query-boundary.ts`, where the wrapper preserves the generated query pipeline but converts that specific not-found drift into `{ thread_id: null }` for session sync.
- `GET /api/v1/threads/{thread_id}/`: live backend can return messages with `updated_at: null`, while generated `AiChatMessage.updated_at` is still required; ai-chat keeps the normalization in `src/features/ai-chat/model/api/thread-query-boundary.ts`, where valid history messages fall back to `created_at` instead of being dropped deeper in UI/hooks.
- `POST /api/v1/messages`: project-scope sends require `project_id` even when `meeting_id` is absent; ai-chat keeps that requirement in one request-builder owner `src/features/ai-chat/model/transport/thread-flow.ts` instead of sprinkling project-context guards across widget/UI code.
- Manual ai-chat DTOs in `src/features/ai-chat/model/types.ts` stay limited to send + websocket transport only; read-server contracts keep reusing generated Kubb types and hooks.

### Repro checklist for live audit

- `GET /api/v1/auth/users/me/`: `curl -H "Authorization: Bearer $AICHAT_ACCESS_TOKEN" "$VITE_API_BASE_URL/api/v1/auth/users/me/"`
- `GET /api/v1/threads/by-user/{user_id}`: `curl -H "Authorization: Bearer $AICHAT_ACCESS_TOKEN" "$VITE_API_BASE_URL/api/v1/threads/by-user/$AICHAT_USER_ID?tenant_id=$AICHAT_TENANT_ID"`
- `GET /api/v1/threads/by-user/{user_id}/latest`: `curl -H "Authorization: Bearer $AICHAT_ACCESS_TOKEN" "$VITE_API_BASE_URL/api/v1/threads/by-user/$AICHAT_USER_ID/latest?tenant_id=$AICHAT_TENANT_ID&project_id=$AICHAT_PROJECT_ID"`
- `GET /api/v1/threads/{thread_id}/`: `curl -H "Authorization: Bearer $AICHAT_ACCESS_TOKEN" "$VITE_API_BASE_URL/api/v1/threads/$AICHAT_THREAD_ID/"`
- `POST /api/v1/messages`: `curl -X POST -H "Authorization: Bearer $AICHAT_ACCESS_TOKEN" -H "Content-Type: application/json" "$VITE_API_BASE_URL/api/v1/messages" -d '{"tenant_id":"'$AICHAT_TENANT_ID'","user_id":"'$AICHAT_USER_ID'","project_id":"'$AICHAT_PROJECT_ID'","message":"ping"}'`

## Дельта сценариев (до/после company-aligned refactor)

| Сценарий | До (pre-`TASK-251` baseline) | После (`TASK-251`…`TASK-265`) |
|---|---|---|
| Route integrations | Widget wiring on key pages existed, but post-refactor owner boundaries were implicit | `/meetings/:id` and `/projects/:projectId` integrations remain thin and are documented against the narrow `AskAiWidget` public API |
| Read query ownership | ai-chat history/latest-thread access previously mixed generated pipeline details with feature wrappers | Read hooks are documented as thin wrappers over generated Kubb hooks with one normalization boundary owner |
| Lifecycle ownership | `useAiChat` historically accumulated thread/session/send/WS responsibilities | The contract now documents bounded lifecycle owners composed by `useAskAiWidgetView`, and the giant `useAiChat` entrypoint stays removed |
| UI owner split | A mixed `ui/model/**` layer could hide where widget helpers and types really belonged | Follow-up hardening keeps widget helpers inside explicit `modules/AskAiWidget/**` owners and records that the mixed `ui/model/**` layer stays deleted |
| Store/form decisions | Store/form symmetry could have been inferred by analogy | The contract now records a bounded feature-local `Zustand` flow owner for shared thread/session orchestration, while widget-local UI stays local and `RHF` / `Zod` remain intentionally absent |

## Доказательная база (автотесты)

- `tests/features/ai-chat/task-081-ai-chat-boundary.test.ts`
- `tests/features/ai-chat/model/api/use-get-user-threads.test.ts`
- `tests/features/ai-chat/model/api/use-get-latest-thread.test.ts`
- `tests/features/ai-chat/model/api/use-get-thread-messages.test.ts`
- `tests/features/ai-chat/model/api/use-send-ai-message.test.ts`
- `tests/features/ai-chat/model/modules/chat-thread-flow.test.ts`
- `tests/features/ai-chat/model/useAiChat.test.ts`
- `tests/features/ai-chat/model/ai-chat-websocket.service.test.ts`
- `tests/features/ai-chat/model/ai-chat-connection-signature.test.ts`
- `tests/features/ai-chat/task-140-ai-chat-component-integration-contract.test.ts`
- `tests/features/ai-chat/task-193-ai-chat-ui-stack-decomposition.test.ts`
- `tests/pages/dashboard/task-083-ai-chat-integration-contract.test.ts`
- `tests/pages/dashboard/task-105-dashboard-boundary.test.ts`
- `tests/docs/ai-chat/task-083-ai-chat-integration-checklist.test.ts`
- `tests/docs/ai-chat/task-140-ai-chat-component-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for long streaming sessions and focus/scroll behavior in the floating widget.
- Multi-tab concurrency for localStorage thread state can still produce rare race conditions and requires staging verification.
- Real backend latency/retry jitter (HTTP enqueue + WS reconnect overlap) needs end-to-end validation outside unit-level contracts.
- Repository-level verification (`pnpm run typecheck`, `pnpm run build`) is completed in `TASK-265`; remaining follow-up risk is browser/runtime only.
