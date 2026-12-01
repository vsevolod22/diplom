# Hot-path Performance Baseline

- Measured at: **2026-03-02 11:13:46 UTC**
- Environment:
  - OS: `Darwin 25.1.0 Darwin Kernel Version 25.1.0: Mon Oct 20 19:32:56 PDT 2025; root:xnu-12377.41.6~2/RELEASE_ARM64_T8132`
  - Node: `v22.15.0`
  - pnpm: `10.10.0`
- Область: baseline for hot-path screens, refreshed after `TASK-050` to keep reproducible metrics for follow-up regressions.
- Scenarios:
  - `meetings create` (`/meetings/create`)
  - `meetings view` (`/meetings/:id`)
  - `ai-chat` (`AskAiWidget` + `useAiChat`)

## Metrics Snapshot

| Metric ID | Value |
|---|---:|
| `CREATE_useListProjects` | 0 |
| `CREATE_useProjectUsers` | 0 |
| `CREATE_useListCompanyUsers` | 0 |
| `CREATE_editMeetingQuery` | 0 |
| `VIEW_useCurrentUser_calls` | 1 |
| `VIEW_useMeetingDetails_query` | 0 |
| `VIEW_useMeetingChat_calls` | 0 |
| `AUTH_userLoader_me_endpoint` | 0 |
| `AUTH_useCurrentUser_kubbCall` | 0 |
| `AI_useGetLatestThread` | 1 |
| `AI_useGetThreadMessages` | 1 |
| `AI_useSendAiMessage` | 1 |
| `AI_connect_callsites` | 0 |
| `AI_useAiChat_useEffect` | 7 |
| `AI_useAiChat_setMessages` | 8 |
| `AI_useAiChat_setThreadId` | 6 |
| `AI_AskAiWidget_useEffect` | 1 |
| `AI_AskAiWidget_memo_components` | 0 |
| `VIEW_MeetingPage_useState` | 5 |
| `VIEW_MeetingPage_useEffect` | 3 |
| `CREATE_request_entry_points_total` | 0 |
| `VIEW_request_entry_points_total` | 1 |
| `AUTH_me_request_sources_total` | 0 |
| `AI_request_entry_points_total` | 3 |

## Hotspot Files

- `src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts`
- `src/features/meetings/form/use-meeting-form-entities.ts`
- `src/pages/dashboard/meeting/view/MeetingPage.tsx`
- `src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts`
- `src/app/providers/Router/loader/userLoader.tsx`
- `src/features/auth/model/api/users/use-current-user.ts`
- `src/features/auth/model/api/users/current-user-query-options.ts`
- `src/features/ai-chat/model/useAiChat.ts`
- `src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx`

## Воспроизводимые команды

```bash
# create hot-path request entry points
rg -n "useListProjects\\(" src/features/meetings/form/use-meeting-form-entities.ts | wc -l
rg -n "useProjectUsers\\(" src/features/meetings/form/use-meeting-form-entities.ts | wc -l
rg -n "useListCompanyUsers\\(" src/features/meetings/form/use-meeting-form-entities.ts | wc -l
rg -n "rqClient\\.useQuery\\(" src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts | wc -l

# view hot-path request entry points
rg -n "useCurrentUser\\(" src/pages/dashboard/meeting/view/MeetingPage.tsx | wc -l
rg -n "rqClient\\.useQuery\\(" src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts | wc -l
rg -n "useMeetingChat\\(" src/pages/dashboard/meeting/view/MeetingPage.tsx | wc -l

# auth /auth/users/me/ source counters
rg -n "'/api/v1/auth/users/me/'" src/app/providers/Router/loader/userLoader.tsx | wc -l
rg -n "getApiV1AuthUsersMe\\(" src/features/auth/model/api/users/use-current-user.ts | wc -l
rg -n "getApiV1AuthUsersMe\\(" src/features/auth/model/api/users/current-user-query-options.ts | wc -l

# ai-chat request and reconnect entry points (target for TASK-050)
rg -n "useGetLatestThreadId\\(" src/features/ai-chat/model/useAiChat.ts | wc -l
rg -n "useGetThreadMessages\\(" src/features/ai-chat/model/useAiChat.ts | wc -l
rg -n "useSendAiMessage\\(" src/features/ai-chat/model/useAiChat.ts | wc -l
rg -n "ensureSocket\\(\\)\\.connect\\(" src/features/ai-chat/model/useAiChat.ts | wc -l

# render pressure counters
rg -n "useEffect\\(" src/features/ai-chat/model/useAiChat.ts | wc -l
rg -n "setMessages\\(" src/features/ai-chat/model/useAiChat.ts | wc -l
rg -n "setThreadId\\(" src/features/ai-chat/model/useAiChat.ts | wc -l
rg -n "useEffect\\(" src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx | wc -l
rg -n "^const .* = memo\\(" src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx | wc -l
rg -n "useState\\(" src/pages/dashboard/meeting/view/MeetingPage.tsx | wc -l
rg -n "useEffect\\(" src/pages/dashboard/meeting/view/MeetingPage.tsx | wc -l
```

## Baseline Notes

1. `me` endpoint now uses one shared source via `currentUserQueryOptions`; direct source counters in `userLoader` and `useCurrentUser` are `0`.
2. `MeetingPage` subtree keeps one `useCurrentUser()` subscription; meeting chat hook wiring is delegated to `MeetingCommentsArea`.
3. `useAiChat` has zero direct `ensureSocket().connect(...)` callsites and seven `useEffect` blocks after introducing signature-based connect dedup in `TASK-050`.
4. `useMeetingFormEntities` больше не содержит прямых вызовов `useListProjects`/`useProjectUsers`/`useListCompanyUsers`: зависимости вынесены в adapter-слой (`TASK-132`), поэтому direct create counters равны `0`.
5. This report is intended as reproducible post-optimization snapshot for future regression comparisons.

## Profiler Guidance (React + TanStack Query)

- React recommends using DevTools Profiler and `onRender` metrics (`actualDuration`, `baseDuration`, `commitTime`) for before/after comparison.
- For request duplication checks in TanStack Query, keep query keys stable and compare cache-reuse vs. cold fetch paths via `ensureQueryData` and matching `queryKey` strategy.
