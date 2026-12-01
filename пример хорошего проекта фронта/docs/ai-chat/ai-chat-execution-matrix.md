# AI Chat Execution Matrix (`TASK-251` -> `TASK-265`)

- Дата: 2026-03-29
- Scope: `src/features/ai-chat/**`, `src/pages/dashboard/meeting/view/MeetingPage.tsx`, `src/pages/dashboard/project-details/ProjectDetailsPage.tsx`, `docs/ai-chat/**`, `tests/features/ai-chat/**`, `tests/docs/ai-chat/**`, `tests/pages/dashboard/task-083-ai-chat-integration-contract.test.ts`.
- Dependency gate: initial matrix work started from `TASK-251` after `TASK-250` reached `done`; `TASK-261` added the bounded Zustand flow store, `TASK-262` removed the giant `useAiChat` entrypoint, `TASK-263` completed owner-placement cleanup, `TASK-264` localized live API drift, and `TASK-265` closes the final docs/tests/progress verification wave.
- Execution mode: subagent tooling is unavailable in this CLI run, so the role-loop `implementer -> validator -> tester -> debugger` is executed sequentially by one agent without pretending parallel subagents exist.

## Global decisions

- `ai-chat` gets one bounded feature-local `Zustand` wave in this track: shared client-only thread/session orchestration moved into `src/features/ai-chat/model/store/**`, while widget-local state (`activeTab`, copy success, open state in pages, transient textarea value inside `ChatInput`) stays local.
- `ai-chat` does **not** get a new `RHF` / `Zod` wave in this track: there is no product form boundary here, and introducing one would violate the ownership rules from `AGENTS.md`.
- `TanStack Query + generated Kubb` remain the canonical owner of read-server state, query identity and transport pipeline.
- Transport/session work is limited to bounded `send` / websocket / lifecycle modules plus the feature-local flow store; no page-level glue facade, faux API layer or shadow store is justified.
- Route consumers stay thin: pages open the widget and pass route-specific ids only.

## Wave mapping

| Next wave | Scope owner | Why it exists |
| --- | --- | --- |
| `TASK-252` | Read query boundary | Convert ai-chat read hooks into thin wrappers over generated Kubb hooks and localize thread/message normalization once. |
| `TASK-253` | Send + websocket transport | Keep HTTP send and websocket modules thin while removing duplicated transport/session plumbing from `useAiChat`. |
| `TASK-254` | Feature composition | Reduce `useAiChat` mega-ownership and keep `AskAiWidget` as the feature container without pushing orchestration into pages. |
| `TASK-255` | Cleanup + surface audit | Remove near-identity or stale surface (`auth-boundary.ts`, duplicated transport types, stale comments/adapters) and keep the root barrel narrow. |
| `TASK-256` | Docs/tests sync | Bring docs/checklists/tests in line with the post-refactor ownership model and explicitly document the skipped store/form waves. |
| `TASK-257` | Final verification | Run final typecheck/build/regression summary once the refactor waves above are complete. |
| `TASK-258` | UI owner cleanup | Remove mixed `ui/model/**` and colocate widget-only helpers/types with real UI owners. |
| `TASK-259` | `useAiChat` hardening | Split the giant lifecycle hook into bounded conversation/thread/history/transport/send owners while keeping services thin. |
| `TASK-260` | Follow-up verification | Re-sync docs/tests/progress and rerun typecheck/build/regression checks for the hardening layer. |
| `TASK-261` | Zustand flow store | Introduce a feature-local Zustand store for shared client-only thread/session orchestration without mirroring Query-owned server snapshots. |
| `TASK-262` | Giant-hook removal | Delete `useAiChat.ts` and switch feature consumers to bounded composition owners and store-backed thread/session actions. |
| `TASK-263` | Owner placement cleanup | Move widget-specific hooks next to `useAskAiWidgetView`, store-specific logic into `model/store`, and remove the generic `model/modules` bucket. |
| `TASK-264` | Live API contract alignment | Localize latest-thread/history drift and project-scope send requirements in one API-boundary/store-owner layer. |
| `TASK-265` | Final hardening verification | Sync docs/tests/progress with the Zustand/useAiChat/API waves and rerun final repo verification. |

## Hotspot matrix

| Path | Current owner/evidence | Verdict | Next wave | Boundary decision |
| --- | --- | --- | --- | --- |
| `src/features/ai-chat/model/useAiChat.ts` | Former feature-facing coordinator over thread/session/history/transport/send owners. | `remove` | done in `TASK-262` | Giant lifecycle entrypoint is deleted; `useAskAiWidgetView` now composes bounded owners directly without recreating a mega-hook. |
| `src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx` | Feature container owns auth/user lookup, thread-tab gating, local tab/copy UI state and presentational composition via `useAskAiWidgetView`. | `keep` | done in `TASK-258` / `TASK-259` | Keep it as the widget screen owner; `activeTab` and copy feedback remain local, while non-UI orchestration stays outside the component. |
| `src/features/ai-chat/model/api/use-get-user-threads.ts` | Thin wrapper over the generated Kubb pipeline with boundary normalization localized outside the hook body. | `keep` | done in `TASK-252` | Preserve consumer contract without reconstructing `queryKey`, `queryFn` or `QueryFunctionContext` locally. |
| `src/features/ai-chat/model/api/use-get-thread-messages.ts` | Thin wrapper over generated Kubb query options plus shared thread/message normalization boundary. | `keep` | done in `TASK-252` | One explicit normalization owner remains responsible for thread/history response shaping. |
| `src/features/ai-chat/model/api/use-get-latest-thread.ts` | Thin generated-hook wrapper preserving gating and return shape without query-key drift. | `keep` | done in `TASK-252` | Latest-thread sync stays on Query/Kubb and feeds the bounded thread-session owner. |
| `src/features/ai-chat/model/api/use-send-ai-message.ts` | Thin HTTP send boundary and error-formatting bridge. | `keep` | done in `TASK-253` / `TASK-259` | Preserve it as the send transport owner; do not solve lifecycle issues by moving transport state to pages/store. |
| `src/features/ai-chat/model/auth-boundary.ts` | File removed; auth access now comes directly from `@/features/auth` public API in the bounded owners that need it. | `remove` | done in `TASK-255` | Keep the deleted near-identity adapter deleted. |
| `src/features/ai-chat/model/ai-chat-websocket.service.ts` | Bounded websocket transport owner with URL resolution, reconnect and subscribe logic. | `keep` | done in `TASK-253` / `TASK-259` / `TASK-263` | Service stays thin and transport-owned; widget lifecycle composes it through `AiChatTransportSession` without duplicating reconnect/session plumbing. |
| `src/features/ai-chat/index.ts` | Root public barrel stays narrow and exports only `AskAiWidget`. | `keep` | done in `TASK-255` | Preserve the narrow public API; do not widen the root surface during refactor. |
| `src/pages/dashboard/meeting/view/MeetingPage.tsx` | Thin route consumer with local `isAskAiOpen` and route-specific ids passed into `<AskAiWidget />`. | `keep` | rechecked in `TASK-265` | Page stays a thin integration point; no ai-chat page model/store/facade is needed. |
| `src/pages/dashboard/project-details/ProjectDetailsPage.tsx` | Thin route consumer with local `isAskAiOpen` and project/tenant context passed into `<AskAiWidget />`. | `keep` | rechecked in `TASK-265` | Same rule as meeting page: keep local open state in page, not in ai-chat/global store. |

## Supporting feature matrix

| Path | Verdict | Next wave | Notes |
| --- | --- | --- | --- |
| `src/features/ai-chat/model/ai-chat-connection-signature.ts` | `keep` | done in `TASK-253` | Small pure helper with a clear transport-only purpose. |
| `src/features/ai-chat/model/store/session-machine/chat-session-machine.ts` | `keep` | follow-up hardening cleanup | Pure session state transitions are isolated beside the Zustand owner instead of sharing a file with send/transport helpers. |
| `src/features/ai-chat/model/transport/thread-flow.ts` | `keep` | follow-up hardening cleanup | Request building and thread-resolution helpers stay in the transport owner, not in the Zustand/session machine owner. |
| `src/features/ai-chat/model/conversation/use-ai-chat-conversation-state.ts` | `keep` | follow-up hardening cleanup | Conversation owner now absorbs message builders, patching and user-facing error reporting so send/transport hooks depend on grouped controllers instead of raw callback bags. |
| `src/features/ai-chat/model/store/zustand/store.ts` | `keep` | follow-up hardening cleanup | Zustand owner is isolated in its own folder together with selectors and the thread-session hook. |
| `src/features/ai-chat/model/store/zustand/use-ai-chat-thread-session.ts` | `move` | follow-up hardening cleanup | Persisted thread selection and latest-thread sync now live inside the explicit Zustand owner folder. |
| `src/features/ai-chat/model/conversation/use-ai-chat-thread-history.ts` | `move` | follow-up owner cleanup | History query wiring now stays under the explicit conversation owner instead of the model root. |
| `src/features/ai-chat/model/transport/use-ai-chat-transport.ts` | `move` | follow-up owner cleanup | Websocket/runtime coordination stays under the transport owner while transport classes remain thin. |
| `src/features/ai-chat/model/transport/use-ai-chat-send.ts` | `move` | follow-up owner cleanup | Send/retry orchestration now lives under the transport owner and still composes the thin HTTP boundary. |
| `src/features/ai-chat/model/chat-transport-session.ts` | `move` | done in `TASK-263` | Transport session class is now colocated with the websocket service instead of the generic `model/modules` bucket. |
| `src/features/ai-chat/model/types.ts` | `keep-zone` | remaining keep-zone | Explicit UI/websocket contract types remain feature-local; avoid widening them into a faux adapter layer or duplicating Query-owned DTOs. |
| `src/features/ai-chat/modules/ChatConversation/ActionButtons.tsx` | `keep` | follow-up reuse cleanup | Presentational surface; now isolated from the widget shell so it can be reused by other ai-chat containers. |
| `src/features/ai-chat/modules/ChatConversation/AnimatedAssistantText.tsx` | `keep` | none | Pure view concern. |
| `src/features/ai-chat/modules/ChatComposer/ChatInput.tsx` | `keep` | follow-up reuse cleanup | Local input value remains local component state; no RHF boundary is justified. |
| `src/features/ai-chat/modules/ChatHeader/HeaderBar.tsx` | `keep` | none | Pure presentational composition. |
| `src/features/ai-chat/modules/ChatConversation/MessagesPane.tsx` | `keep` | follow-up reuse cleanup | Presentational consumer of feature/model state. |
| `src/features/ai-chat/modules/ChatThreads/ThreadsPane.tsx` | `keep` | follow-up reuse cleanup | UI list surface; query ownership stays outside in feature/model layer. |
| `src/features/ai-chat/modules/ChatConversation/chat-conversation-view.ts` | `keep` | follow-up reuse cleanup | UI-only derivation moved out of the widget shell into a reusable conversation owner. |
| `src/features/ai-chat/modules/ChatConversation/action-buttons.helpers.ts` + `src/features/ai-chat/modules/ChatComposer/chat-input.helpers.ts` + `src/features/ai-chat/modules/ChatThreads/threads-pane.helpers.ts` | `keep` | follow-up reuse cleanup | Helper logic is split by owner concern inside dedicated chat modules instead of a widget catch-all. |
| `src/features/ai-chat/modules/AskAiWidget/ask-ai-widget.types.ts` + dedicated `Chat*/*.types.ts` | `keep` | follow-up reuse cleanup | Widget shell keeps only shell props; reusable UI contracts now live in module-local type files. |

## Docs and tests coverage

| Path/group | Verdict | Next wave | Notes |
| --- | --- | --- | --- |
| `docs/ai-chat/ai-chat-integration-checklist.md` | `keep` | rechecked in `TASK-265` | Evidence doc reflects the bounded Zustand flow owner, deleted `ui/model/**` layer, bounded lifecycle owners and explicit no-form decisions. |
| `docs/ai-chat/ai-chat-component-integration-checklist.md` | `keep` | rechecked in `TASK-265` | Checklist reflects the actual widget/model/public API ownership after the bounded store wave, `useAiChat` removal and owner-placement cleanup. |
| `tests/features/ai-chat/model/api/*.test.ts` | `keep` | `TASK-252` / `TASK-253` | These tests are the main regression guard for read/send transport contracts. |
| `tests/features/ai-chat/model/useAiChat.test.ts` | `keep` | rechecked in `TASK-263` | Lifecycle contract guard now protects direct bounded composition after `useAiChat` removal. |
| `tests/features/ai-chat/task-081-ai-chat-boundary.test.ts` | `keep` | rechecked in `TASK-265` | Boundary assertions now guard direct auth public-API usage, the absence of the removed ai-chat auth adapter, bounded Zustand ownership and the absence of unnecessary form imports. |
| `tests/features/ai-chat/task-138-ai-chat-component-boundary.test.ts` | `keep` | `TASK-254` / `TASK-256` | Keep route/widget boundary assertions, then sync wording with final ownership model. |
| `tests/features/ai-chat/task-139-ai-chat-component-internal-decomposition.test.ts` | `keep` | rechecked in `TASK-265` | Decomposition guard remains useful after the follow-up hardening split. |
| `tests/features/ai-chat/task-140-ai-chat-component-integration-contract.test.ts` | `keep` | rechecked in `TASK-265` | Protects public feature import and route-level integration contract after the hardening layer. |
| `tests/features/ai-chat/task-193-ai-chat-ui-stack-decomposition.test.ts` | `keep` | rechecked in `TASK-265` | Guards container-only widget shape, extracted types/components and the continued absence of `ui/model/**`. |
| `tests/docs/ai-chat/task-083-ai-chat-integration-checklist.test.ts` + `tests/docs/ai-chat/task-140-ai-chat-component-integration-checklist.test.ts` | `keep` | rechecked in `TASK-265` | Docs-contract tests are synced with the refreshed checklists, bounded store boundary and final follow-up ownership decisions. |
| `tests/pages/dashboard/task-083-ai-chat-integration-contract.test.ts` | `keep` | rechecked in `TASK-265` | Page integration must stay direct and thin. |

## Explicit keep-zones and skip-zones

- Keep widget-local `activeTab`, copy-success feedback and textarea input local; they do not belong in the feature-local flow store.
- Keep page-local `isAskAiOpen` in `MeetingPage.tsx` and `ProjectDetailsPage.tsx`; route consumers remain thin integration points.
- Keep `useAiChat.ts` removed; do not reintroduce a feature-facing coordinator that collapses bounded conversation/thread/history/transport/send owners back into a giant hook.
- Keep presentational split in `modules/AskAiWidget/**`; do not collapse helper logic back into `AskAiWidget.tsx`.
- Keep `src/features/ai-chat/ui/model/**` absent; do not reintroduce a neutral mixed owner layer for widget helpers or types.
- Skip any RHF/Zod introduction: the ai-chat widget is not a product form boundary.
- Keep `Zustand` limited to shared thread/session flow state; skip any store that mirrors thread lists, latest-thread snapshots, message history or other Query-owned server data.

## Evidence sampled during `TASK-251` and rechecked in `TASK-265`

The matrix above was checked directly against runtime/docs/tests code in at least these files:

- `src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx`
- `src/features/ai-chat/model/api/use-get-user-threads.ts`
- `src/features/ai-chat/model/api/use-get-thread-messages.ts`
- `src/features/ai-chat/model/api/use-get-latest-thread.ts`
- `src/features/ai-chat/model/api/use-send-ai-message.ts`
- `src/features/ai-chat/model/conversation/use-ai-chat-conversation-state.ts`
- `src/features/ai-chat/model/store/zustand/use-ai-chat-thread-session.ts`
- `src/features/ai-chat/model/conversation/use-ai-chat-thread-history.ts`
- `src/features/ai-chat/model/transport/use-ai-chat-transport.ts`
- `src/features/ai-chat/model/transport/use-ai-chat-send.ts`
- absence check: `src/features/ai-chat/model/auth-boundary.ts`
- absence check: `src/features/ai-chat/ui/model/**`
- `src/features/ai-chat/model/ai-chat-websocket.service.ts`
- `src/features/ai-chat/model/types.ts`
- `src/features/ai-chat/index.ts`
- `src/pages/dashboard/meeting/view/MeetingPage.tsx`
- `src/pages/dashboard/project-details/ProjectDetailsPage.tsx`
- `docs/ai-chat/ai-chat-integration-checklist.md`
- `docs/ai-chat/ai-chat-component-integration-checklist.md`
- `tests/features/ai-chat/model/useAiChat.test.ts`
- `tests/features/ai-chat/task-140-ai-chat-component-integration-contract.test.ts`
- `tests/docs/ai-chat/task-083-ai-chat-integration-checklist.test.ts`
- `tests/docs/ai-chat/task-140-ai-chat-component-integration-checklist.test.ts`
- `tests/pages/dashboard/task-083-ai-chat-integration-contract.test.ts`
