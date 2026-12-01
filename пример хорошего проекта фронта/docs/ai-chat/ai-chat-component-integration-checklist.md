# AI Chat component stack интеграционный чек-лист

- Дата: 2026-03-29
- Область: `src/features/ai-chat/**` + key route integrations in `/meetings/:id` and `/projects/:projectId`.
- Ограничения: без изменений UX/DOM/layout; документ фиксирует post-refactor widget/model/public API contract после `TASK-251`…`TASK-265`.

## Интеграционные сценарии (AI Chat Component Stack)

### AICOMP-I1 — Meeting details page keeps Ask AI widget orchestration and context wiring
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть meeting details page and click Ask AI button.
  2. Close and reopen widget from floating action button.
  3. Проверить meeting/project/tenant context is passed to widget.
- Ожидается:
  - page keeps `AskAiButton` + `AskAiWidget` orchestration in page layer;
  - widget open state remains local (`isAskAiOpen`) without layout changes;
  - widget receives `meetingId`, `projectId`, `tenantId` from meeting page state.

### AICOMP-I2 — Project details page keeps Ask AI integration for project-scope chat
- Маршрут: `/projects/:projectId`
- Шаги:
  1. Открыть project details page and click Ask AI button.
  2. Close and reopen widget.
  3. Проверить project-scope context and tenant routing.
- Ожидается:
  - page keeps `AskAiButton` + `AskAiWidget` orchestration in project page layer;
  - widget receives `projectId` + `tenantId` from project page state;
  - no meeting id is required for project-scope AI chat route.

### AICOMP-I3 — Widget tab lifecycle keeps thread query gating and tab-to-chat transitions
- Маршрут: `/meetings/:id`, `/projects/:projectId`
- Шаги:
  1. Открыть widget and switch between `chat` and `threads` tabs.
  2. Select thread from threads tab.
  3. Инициировать `new chat` action from threads tab.
- Ожидается:
  - thread list query is enabled only when `open && activeTab === 'threads'`;
  - selecting thread switches tab back to chat view;
  - starting new chat calls reset-session flow and returns to chat tab.

### AICOMP-I4 — Widget actions keep helper-based popover/clipboard/retry/reset interactions
- Маршрут: `/meetings/:id`, `/projects/:projectId`
- Шаги:
  1. Открыть widget and trigger copy/retry/new-chat actions.
  2. Hover/focus popover triggers for copy/new-chat tooltips.
  3. Проверить popover autofocus does not steal focus from widget controls.
- Ожидается:
  - action controls are routed through `ActionButtons` contract (`onCopy`, `onRetry`, `onReset`);
  - popover visibility handlers come from shared helper `createAiChatPopoverVisibilityHandlers`;
  - autofocus prevention stays delegated to `preventAiChatPopoverAutoFocus`.

### AICOMP-I5 — Widget model composition keeps S1/S2 boundary + decomposition outcomes
- Маршрут: internal feature contract (`src/features/ai-chat/**`)
- Шаги:
  1. Проверить auth/user context comes through auth feature public API without ai-chat adapter/port.
  2. Проверить widget state composition remains delegated to `useAskAiWidgetView` + bounded lifecycle helpers.
  3. Проверить message derivation and thread preview/textarea helpers remain centralized.
- Ожидается:
  - `AskAiWidget` consumes user context via `useCurrentUser` from `@/features/auth`;
  - widget model composition stays delegated to `modules/AskAiWidget/use-ask-ai-widget-view.ts`, while chat lifecycle stays split across colocated owners (`useAiChatSend`, `useAiChatThreadSession`, `useAiChatThreadHistory`, `useAiChatTransport`) and hooked together through grouped `conversation`/`session` controllers instead of raw callback bags;
  - UI derivations stay in `src/features/ai-chat/modules/ChatConversation/chat-conversation-view.ts` plus module-local helpers in `src/features/ai-chat/modules/ChatConversation/*.helpers.ts`, `src/features/ai-chat/modules/ChatComposer/*.helpers.ts` and `src/features/ai-chat/modules/ChatThreads/*.helpers.ts`.

### AICOMP-I6 — No rollback of `TASK-138/139` contracts in route-level integrations
- Маршрут: `/meetings/:id`, `/projects/:projectId`, `src/features/ai-chat/**`
- Шаги:
  1. Проверить no direct widget dependency on `features/auth` internals.
  2. Проверить boundary/decomposition helper modules remain imported and used.
  3. Проверить page-level integrations mount widget directly from `@/features/ai-chat`.
- Ожидается:
  - boundary contract from `TASK-138` stays stable: auth access uses auth public API only, without restoring an ai-chat local adapter;
  - decomposition contract from `TASK-139` stays stable: helper logic is not inlined back to widget and no new mega-owner hook appears;
  - route integrations use the feature public `AskAiWidget` export without introducing new deep imports, store glue or form boundaries.

## Локальные контракты и инварианты (`src/features/ai-chat/**`)

- `AICOMP-C1`: route-level integrations mount widget through the feature public export `@/features/ai-chat`.
- `AICOMP-C2`: auth user context is consumed only through auth public API (`useCurrentUser` in widget, `useAuthStore` / `formatErrorMessage` in bounded model owners); local ai-chat adapter/port layers stay deleted.
- `AICOMP-C3`: widget helper contracts from `TASK-139` remain explicit and module-local in `src/features/ai-chat/modules/ChatConversation/action-buttons.helpers.ts`, `src/features/ai-chat/modules/ChatComposer/chat-input.helpers.ts` and `src/features/ai-chat/modules/ChatThreads/threads-pane.helpers.ts`.
- `AICOMP-C4`: widget-local UI state (`activeTab`, copy success) remains local to `AskAiWidget`, while thread listing query remains tab-scoped and open-scoped in `useAskAiWidgetView` (`open && activeTab === 'threads'`).
- `AICOMP-C5`: message rendering derivation remains centralized in `deriveAiChatConversationView`, and lifecycle ownership remains split across `useAskAiWidgetView`, `useAiChatConversationState`, `useAiChatThreadSession` and `AiChatTransportSession`.
- `AICOMP-C6`: ai-chat keeps `Zustand` limited to the feature-local thread/session flow owner (`src/features/ai-chat/model/store/zustand/store.ts` + `src/features/ai-chat/model/store/zustand/use-ai-chat-thread-session.ts`), while widget composition still avoids `RHF` / `Zod`, route pages stay thin and the root public barrel remains narrow.

## Company-aligned ownership summary (`TASK-251`…`TASK-265`)

- `AskAiWidget` stays a feature container: it owns only local widget UI state and delegates data/lifecycle composition to `useAskAiWidgetView`.
- `useAskAiWidgetView` composes `useGetUserThreads`, model lifecycle hooks and `deriveAiChatConversationView` from `src/features/ai-chat/modules/ChatConversation/chat-conversation-view.ts` without rebuilding generated query identity.
- Feature-local `Zustand` is present only for shared thread/session flow state and remains isolated to `src/features/ai-chat/model/store/zustand/**`; the pure session machine now lives beside it in `src/features/ai-chat/model/store/session-machine/chat-session-machine.ts`, and widget-local tab/copy state and page open/close state are not lifted into that store.
- Mixed `ui/model/**` owner-layer stays deleted: widget shell keeps only `AskAiWidget`-specific props, while reusable helpers/types live beside real owners in `src/features/ai-chat/modules/ChatConversation/**`, `src/features/ai-chat/modules/ChatComposer/**`, `src/features/ai-chat/modules/ChatThreads/**` and `src/features/ai-chat/modules/ChatHeader/**`.
- `useAskAiWidgetView` coordinates feature behavior, while bounded owners handle conversation state, thread session persistence, history sync, websocket transport runtime and send/retry flow.
- Route consumers in meeting/project pages remain thin integration points and keep `isAskAiOpen` locally instead of introducing a shared store.
- Root public API stays narrow and explicit: `src/features/ai-chat/index.ts` exports `AskAiWidget` only.
- This track keeps `Zustand` bounded to shared client-only flow/session state and still keeps `RHF` / `Zod` out of ai-chat because there is no product form boundary here.

## Дельта сценариев (до/после company-aligned refactor)

| Сценарий | До (pre-`TASK-251` baseline) | После (`TASK-251`…`TASK-265`) |
|---|---|---|
| Route-level integration visibility | Boundary and decomposition changes were validated locally, but post-refactor owner boundaries were implicit | `/meetings/:id` and `/projects/:projectId` widget integration expectations are explicitly documented and regression-covered |
| Widget tab/action lifecycle guarantees | Threads/query gating and helper usage existed in code without explicit ownership wording | Tab transitions, reset/select flows, and helper-based action behavior are fixed as feature-owned contracts |
| Auth/public API cleanup protection | Legacy adapter/port layers could be inferred from older docs even after cleanup | The checklist now documents direct auth public API usage, narrow root barrel and explicit bounded-store/no-form decisions |
| Widget owner split | A mixed `ui/model/**` helper layer could obscure which module owned widget derivation and UI helpers | Follow-up hardening keeps helper ownership explicit in dedicated `modules/Chat*` owners and leaves no fallback `ui/model/**` directory |

## Доказательная база (автотесты)

- `tests/features/ai-chat/task-138-ai-chat-component-boundary.test.ts`
- `tests/features/ai-chat/task-139-ai-chat-component-internal-decomposition.test.ts`
- `tests/features/ai-chat/task-140-ai-chat-component-integration-contract.test.ts`
- `tests/features/ai-chat/task-193-ai-chat-ui-stack-decomposition.test.ts`
- `tests/pages/dashboard/task-083-ai-chat-integration-contract.test.ts`
- `tests/docs/ai-chat/task-140-ai-chat-component-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for floating-widget focus handling and popover interactions across breakpoints.
- Long assistant streaming sessions still need staging verification for smooth auto-scroll and animation behavior.
- Multi-tab localStorage thread-state races remain possible and require environment-level validation.
