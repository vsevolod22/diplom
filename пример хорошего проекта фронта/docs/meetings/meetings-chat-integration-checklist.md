# Волна C/Meetings Chat Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/features/meetings/comments/**` + page integration in `/meetings/:id`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-129` + `TASK-130`.

## Интеграционные сценарии (Meetings Chat Stack)

### MCHAT-I1 — Meeting details page wiring for chat sidebar and chat hook shell
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть meeting details page and trigger comments sidebar button.
  2. Проверить `CommentsArea` creates chat state and forwards it into sidebar.
  3. Close/open sidebar repeatedly and verify wiring remains stable.
- Ожидается:
  - `CommentsArea` initializes `useMeetingChat` with `meetingId`, `enabled`, and `currentUser`;
  - page-level shell passes `chat`, `pendingQuote`, highlight callbacks, and navigation target props into `CommentsSidebar`;
  - sidebar toggle does not break meetings review section rendering or save bar contracts.

### MCHAT-I2 — Quote-to-chat bridge from insights tabs into comments composer
- Маршрут: `/meetings/:id`
- Шаги:
  1. Select quote from insights tab and send it to chat.
  2. Проверить sidebar opens and quote preview appears in composer area.
  3. Отправить comment and verify quote clear path is applied.
- Ожидается:
  - `handleQuoteToChat` in `MeetingPage` sets `pendingQuote` and opens sidebar;
  - `MeetingInsightsTabs` forwards quote callbacks/tokens into `EditReviewTabs`;
  - `CommentsSidebar` sends quote payload through `addComment` and clears quote/highlight only on successful submit branch.

### MCHAT-I3 — Reverse quote navigation from comments sidebar back to source tab highlight
- Маршрут: `/meetings/:id`
- Шаги:
  1. From comment quote, request navigation to source.
  2. Проверить page sets highlight state and increments navigation token.
  3. Проверить sidebar closes and highlight is preserved for navigation cycle.
- Ожидается:
  - `handleQuoteNavigate` updates `highlightedQuote` and increments `quoteNavigationToken`;
  - `preserveHighlightOnClose` gate prevents premature highlight reset during navigation handoff;
  - insights tabs consume `highlightedQuote` + `quoteNavigationToken` contracts consistently.

### MCHAT-I4 — Deep-link comment target routing via location state/search params
- Маршрут: `/meetings/:id?targetCommentId=...&targetReplyToId=...`
- Шаги:
  1. Открыть meeting details page with comment/reply target in location state or query.
  2. Проверить sidebar opens automatically and target request id increments.
  3. Проверить sidebar resolves primary/fallback target and scrolls to visible node.
- Ожидается:
  - `MeetingPage` normalizes target ids from state/search and produces request signature guard;
  - navigation target payload is passed to sidebar as `targetCommentId`, `targetReplyToId`, `targetRequestId`;
  - `CommentsSidebar` uses `resolvePendingCommentTarget` + `resolvePendingCommentHighlight` to pick scroll/highlight target.

### MCHAT-I5 — Chat connection lifecycle and optimistic command orchestration
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть chat with valid token and observe connect lifecycle.
  2. Execute add/edit/delete actions for comments.
  3. Инициировать refresh and verify tree request fallback behavior.
- Ожидается:
  - `useMeetingChat` attaches adapter with token, status handlers, and reconnect-safe refresh;
  - optimistic add/edit/delete commands flow through `meetingChatCommands` and adapter `send` actions;
  - initial loading and connecting status contracts are computed by `meeting-chat-state` helpers.

### MCHAT-I6 — S1/S2 boundary and decomposition contracts remain stable in chat module
- Маршрут: internal module contract (`src/features/meetings/comments/** + chat hooks/ui`)
- Шаги:
  1. Проверить auth token comes from the auth public API inside `useMeetingChat`.
  2. Проверить sidebar target/highlight logic stays in extracted `model` helper.
  3. Ensure no rollback of boundary/decomposition outcomes from `TASK-129` and `TASK-130`.
- Ожидается:
  - `useMeetingChat` does not import deep auth-store internals directly;
  - `CommentsSidebar` depends on `MeetingCommentQuote` contract and avoids edit-review internals;
  - `meeting-chat-state` and `comments-sidebar-target` remain the single source for derived state/target logic.

## Локальные контракты и инварианты (`src/features/meetings/comments/** + chat hooks/ui`)

- `MCHAT-C1`: boundary contract from `TASK-129` remains stable: chat auth token is obtained via `useAuthStore` from `@/features/auth`.
- `MCHAT-C2`: boundary contract from `TASK-129` remains stable: comments sidebar uses chat quote contract (`MeetingCommentQuote`) and avoids edit-review internals.
- `MCHAT-C3`: decomposition contract from `TASK-130` remains stable: query key/status/loading derivations live in `meeting-chat-state`.
- `MCHAT-C4`: decomposition contract from `TASK-130` remains stable: target normalization/highlight resolution live in `comments-sidebar-target`.
- `MCHAT-C5`: page-level integration contract remains stable: `pendingQuote`/`highlightedQuote`/`quoteNavigationToken` bridge is coordinated by `MeetingPage`.
- `MCHAT-C6`: deep-link navigation contract remains stable: `targetCommentId` + `targetReplyToId` + monotonic `targetRequestId` are routed into sidebar for deterministic highlight attempts.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-129/130` baseline) | После (`TASK-131`) |
|---|---|---|
| Route-level visibility for chat interactions | Boundary/decomposition contracts existed, but page-level chat flows were implicit | Route-level interactions for quote bridge, sidebar navigation, and deep-link targets are documented and regression-covered |
| Quote round-trip stability | Quote-to-chat and reverse navigation logic existed as implementation details | Quote bridge lifecycle is fixed as explicit S3 integration scenarios with verifiable expectations |
| Deep-link target behavior | Target parsing/highlight logic existed without dedicated integration checklist | Location-state/query-driven target resolution and request-id invariants are captured for regression control |
| Connection and command orchestration visibility | Adapter/socket/optimistic command logic existed in module-level code | End-to-end chat lifecycle expectations are linked to meeting page integration and checklist evidence |

## Доказательная база (автотесты)

- `tests/features/meetings/task-129-meetings-chat-boundary.test.ts`
- `tests/features/meetings/task-130-meetings-chat-internal-decomposition.test.ts`
- `tests/features/meetings/task-131-meetings-chat-integration-contract.test.ts`
- `tests/docs/meetings/task-131-meetings-chat-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for drawer animation/timing differences between desktop and mobile viewports.
- Unstable network conditions can still produce environment-specific websocket reconnect timing and delivery order variance.
- Large comment trees combined with quote navigation require staging validation for scroll/highlight performance on low-end devices.
