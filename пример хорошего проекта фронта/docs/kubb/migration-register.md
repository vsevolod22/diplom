# Kubb Migration Register

Updated: 2026-03-28
Task: `TASK-KUBB-001`
Source plan: `docs/rpd.refactoring.md`

## Goal

This register classifies the current manual server-state layer before the Kubb migration:

- `A` — direct codegen / re-export candidate
- `B` — thin feature wrapper should stay, but can be rebuilt on generated primitives
- `C` — manual orchestration must stay; only transport should migrate

Wave mapping follows `docs/rpd.refactoring.md`:

- Wave 2: low-risk reads (`A`/`B`)
- Wave 3: medium-risk read adapters (`B`/selected `C`)
- Wave 4: simple writes (`A`/`B`)
- Wave 5: complex writes and orchestration (`C`)

## Post-Baseline Note

This file remains the original migration-classification baseline from `TASK-KUBB-001`.

- Auth reads around `current-user` / `list-users` have since been migrated onto generated query options plus feature-local parsing.
- Company member CRUD wrappers and company page composition have since been simplified around generated Kubb hooks and feature-local flow ownership.
- Live post-migration state should be read together with `docs/kubb/post-migration-contract.md`, `docs/kubb/manual-api-audit.md` and current `docs/progress.md`.

## Cross-Cutting Findings

- Query keys are not uniform yet. The codebase currently mixes:
  - generated-style GET keys like `['get', '/api/v1/...', { params }]`
  - legacy domain keys like `['auth', 'users', 'me']`
  - legacy prefixes like `['meetings']`, `['project-meetings', projectId]`
  - local schema keys like `['notification-settings', 'schema']`
- `src/shared/api/query-key-utils.ts`, `src/features/company/model/api/company-query-keys.ts`, `src/features/projects/model/api/project-query-keys.ts`, and `src/features/meetings/core/model/api/meeting-query-keys.ts` are already acting as the compatibility layer and are the dependency gate for `TASK-KUBB-003`.
- A few API modules are not TanStack Query based at all and should not be forced into codegen migration prematurely:
  - `src/features/share/model/api/use-download-meeting-share.ts`
  - `src/pages/dashboard/meeting/view/model/hooks/useShareMeetingExport.ts`
  - `src/features/help-center/model/api/use-help-center-faq.ts`
- Two company write hooks are disabled stubs today, so they are not active migration targets until the backend contract is re-enabled:
  - `src/features/company/model/api/use-create-company.ts`
  - `src/features/company/model/api/use-update-company.ts`

## Class A — Direct Codegen / Re-export Candidates

These wrappers add no meaningful cache logic or transport shaping. They can be replaced by generated hooks or reduced to domain-named re-exports once query key strategy is fixed.

| Module | Current role | Target wave | Why A |
| --- | --- | --- | --- |
| `src/features/notifications/model/api/use-archive-notification.ts` | simple delete mutation | Wave 4 | no cache choreography, no payload shaping |
| `src/features/notifications/model/api/use-clear-all-notifications.ts` | simple mutation | Wave 4 | direct mutation wrapper only |
| `src/features/notifications/model/api/use-clear-info-notifications.ts` | simple mutation | Wave 4 | direct mutation wrapper only |
| `src/features/notifications/model/api/use-clear-notifications-group.ts` | simple mutation | Wave 4 | domain alias only, no extra behavior |
| `src/features/notifications/model/api/use-mark-notification-ack.ts` | simple mutation | Wave 4 | direct mutation wrapper only |
| `src/features/notifications/model/api/use-mark-notification-read.ts` | simple mutation | Wave 4 | direct mutation wrapper only |

## Class B — Thin Wrappers That Should Stay

These modules should migrate to generated `queryOptions` / generated hooks where possible, but keep the feature-local wrapper for domain names, `enabled`, `select`, parsing, error mapping, or light invalidation.

| Module | Current role | Target wave | Why B |
| --- | --- | --- | --- |
| `src/features/auth/model/api/users/current-user-query-options.ts` | current-user query options | Wave 2 | custom staleTime and legacy auth key |
| `src/features/auth/model/api/users/use-current-user.ts` | current-user adapter | Wave 2 | parses response and adds localized error text |
| `src/features/auth/model/api/users/use-list-users.ts` | users lookup query | Wave 2 | custom key, parsing, enabled gate, error mapping |
| `src/features/auth/model/api/login/use-login.ts` | login mutation | Wave 4 | simple auth write with feature-facing contract |
| `src/features/auth/model/api/register/use-register.ts` | register mutation | Wave 4 | simple write plus error formatting |
| `src/features/auth/model/api/password-recovery/use-password-recovery.ts` | request recovery code | Wave 4 | simple write plus error formatting |
| `src/features/auth/model/api/password-recovery/use-reset-password.ts` | reset password | Wave 4 | simple write plus error formatting |
| `src/features/auth/model/api/password-recovery/use-verify-code.ts` | verify recovery code | Wave 4 | simple write plus error formatting |
| `src/features/auth/model/api/refresh-token/use-refresh-token.ts` | refresh token mutation | Wave 4 | simple mutation with auth-facing contract |
| `src/features/company/model/api/use-company-details.ts` | company detail query | Wave 2 | domain mapper and feature query key helper |
| `src/features/company/model/api/use-list-company-users.ts` | company users query | Wave 3 | enabled gate, response narrowing, feature key helper |
| `src/features/help-center/model/api/use-submit-support-request.ts` | support request mutation | Wave 4 | raw transport can be generated, form-data wrapper stays |
| `src/features/integrations/model/api/use-integration-creds.ts` | provider creds read/write | Wave 2 / 4 | provider-specific routes, error mapping, domain API |
| `src/features/ai-chat/model/api/use-get-latest-thread.ts` | latest thread query | Wave 2 | enabled gate and custom thread query key |
| `src/features/ai-chat/model/api/use-get-user-threads.ts` | threads list query | Wave 2 | enabled gate and custom thread query key |
| `src/features/ai-chat/model/api/use-get-thread-messages.ts` | thread messages query | Wave 2 | enabled gate and custom thread query key |
| `src/features/ai-chat/model/api/use-send-ai-message.ts` | send message mutation | Wave 4 | request-body normalization and auth error formatting |
| `src/features/notifications/model/api/use-notifications-query.ts` | notifications list query | Wave 2 | `select`, `enabled`, custom result adapter |
| `src/features/notifications/model/api/use-notification-counters-query.ts` | counters query | Wave 2 | `select` adapter only |
| `src/features/notifications/modules/settings-notifications/model/api/use-notification-settings-query.ts` | settings query | Wave 2 | thin queryOptions wrapper |
| `src/features/notifications/modules/settings-notifications/model/api/use-notification-settings-schema-query.ts` | schema query | Wave 3 | custom normalization of nonstandard response |
| `src/features/projects/model/api/use-list-projects.ts` | projects list query | Wave 2 | feature key helper and error mapping |
| `src/features/projects/model/api/use-get-project.ts` | project detail query | Wave 2 | feature key helper and error mapping |
| `src/features/projects/model/api/use-project-users.ts` | project users query | Wave 3 | enabled gate, response narrowing, feature key helper |
| `src/features/projects/model/api/use-create-project.ts` | create project mutation | Wave 4 | simple list invalidation only |
| `src/features/projects/model/api/use-update-project.ts` | update project mutation | Wave 4 | detail/list invalidation, still thin |
| `src/features/projects/model/api/use-add-project-users.ts` | add users mutation | Wave 4 | simple related invalidation, no rollback |
| `src/features/projects/model/api/use-delete-project-user.ts` | delete project user mutation | Wave 4 | simple related invalidation, no rollback |
| `src/features/projects/model/api/use-update-project-user-role.ts` | update member role mutation | Wave 4 | simple related invalidation, no rollback |
| `src/features/meetings/core/model/api/use-create-meeting.ts` | create meeting mutation | Wave 4 | invalidates lists, but no optimistic cache work |
| `src/features/meetings/core/model/api/use-update-meeting-summary.ts` | summary mutation | Wave 4 | transport can be generated; wrapper keeps domain contract |
| `src/features/upload-meeting/model/api/use-upload-meeting-file.ts` | upload pipeline hook | Wave 5 | generated transport can replace steps, wrapper must stay |
| `src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts` | meeting detail page adapter | Wave 3 | page-specific mapper and localized placeholders |
| `src/pages/dashboard/project-details/model/useProjectDetailsData.ts` | project detail + project meetings adapter | Wave 3 | infinite query adapter plus UI mapping |
| `src/pages/dashboard/projects/ProjectDetailsPage/hooks/useProjectMeetings.ts` | legacy project-meetings adapter | Wave 3 | page-level filtering over generic meeting list |
| `src/pages/dashboard/meeting/settings/model/hooks/use-meeting-settings-page-model.ts` | edit meeting page adapter | Wave 3 | owns page-specific enabled logic and form prefill |
| `src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts` | create/edit meeting page adapter | Wave 3 | owns page-specific query + form prefill orchestration |
| `src/pages/dashboard/settings/model/hooks/useUpdateUser.tsx` | profile update mutation | Wave 4 | simple user cache invalidation |
| `src/pages/dashboard/settings/model/hooks/useUploadAvatar.tsx` | avatar upload mutation | Wave 4 | local cache patch + invalidate current user |

## Class C — Manual Orchestration Must Stay

These modules depend on polling, rollback, optimistic updates, multi-step flows, or cross-query choreography. Generated transport is useful, but the feature/page adapter must remain the source of behavior.

| Module | Current role | Target wave | Why C |
| --- | --- | --- | --- |
| `src/features/meetings/core/model/api/use-delete-meeting.ts` | delete meeting mutation | Wave 5 | optimistic removal, rollback snapshots, cross-query invalidation |
| `src/features/meetings/core/model/api/use-update-meeting.ts` | update meeting mutation | Wave 5 | multi-query invalidation plus project-context lookup |
| `src/features/meetings/core/model/api/use-meeting-summary.ts` | summary polling query | Wave 3 | custom 425 semantics, polling, retry loop, payload normalization |
| `src/features/meetings/model/api/chat/chat-query-adapter.ts` | meeting chat cache adapter | Wave 5 | direct `queryClient.setQueryData` orchestration |
| `src/features/meetings/comments/model/api/chat-websocket.service.ts` | live chat transport | Out of wave scope | websocket/event orchestration, not HTTP query migration |
| `src/features/projects/model/api/use-delete-project.ts` | delete project mutation | Wave 5 | cross-domain invalidation of projects + meetings caches |
| `src/pages/dashboard/meeting/create/model/hooks/use-meeting-mutations.ts` | page submit orchestrator | Wave 5 | chooses create vs update and assembles payloads |
| `src/pages/dashboard/meeting/upload/model/hooks/use-meeting-mutations.ts` | upload-meeting submit orchestrator | Wave 5 | create/update + upload + compensating delete on failure |
| `src/pages/dashboard/meeting/view/model/hooks/useShareMeetingExport.ts` | export/share actions | Out of wave scope | manual fetch state machine, no TanStack Query |
| `src/features/share/model/api/use-send-meeting-share-email.ts` | share email mutation | Wave 5 | domain payload assembly via share boundary |
| `src/features/share/model/api/use-download-meeting-share.ts` | direct file download flow | Out of wave scope | browser download orchestration, no query cache |

## Audited Support Modules

These files are not migration entrypoints by themselves, but the register includes them because they define compatibility rules or are colocated with query modules in the audited folders.

| Module | Role |
| --- | --- |
| `src/shared/api/query-key-utils.ts` | shared GET-key compatibility helpers for generated/manual coexistence |
| `src/shared/api/request-client.ts` | single transport boundary that must remain source-of-truth |
| `src/shared/api/schema-compat.ts` | shared type boundary used by manual wrappers |
| `src/features/company/model/api/company-query-keys.ts` | company query key contract and predicate matching |
| `src/features/company/model/api/utils/invalidate-company-queries.ts` | company invalidation helper built on predicates |
| `src/features/projects/model/api/project-query-keys.ts` | project query key contract including legacy project-meetings support |
| `src/features/projects/model/api/meeting-query-key-adapter.ts` | bridge between project invalidation and meetings query keys |
| `src/features/meetings/core/model/api/meeting-query-keys.ts` | meetings query key contract and legacy key compatibility |
| `src/features/notifications/model/api/notification-clear-group-mapper.ts` | enum/domain mapping helper for notifications clear-group mutation |
| `src/features/auth/model/api/utils/format-error.ts` | auth error formatting helper reused by thin wrappers |
| `src/features/company/model/api/format-company-error.ts` | company error formatting helper |
| `src/features/projects/model/api/format-project-error.ts` | projects error formatting helper |
| `src/features/upload-meeting/model/api/format-upload-meeting-error.ts` | upload error adapter |
| `src/features/meetings/model/api/upload-meeting-file/use-upload-meeting-file.ts` | re-export bridge to feature upload hook |
| `src/features/help-center/model/api/use-help-center-faq.ts` | local constant hook, not server-state |
| `src/features/auth/model/api/index.ts` | barrel only |
| `src/features/auth/model/api/refresh-token/refresh-token-response.ts` | refresh-token response helper |
| `src/features/auth/model/api/users/auth-user-response.ts` | shared auth-user response parser reused by current-user/list-users reads |
| `src/features/auth/model/api/users/list-users-response.ts` | users-list parser |

## Low-Risk Candidates For First Migration Waves

Priority candidates for Wave 2 and early Wave 4:

1. Auth reads:
   - `src/features/auth/model/api/users/current-user-query-options.ts`
   - `src/features/auth/model/api/users/use-current-user.ts`
   - `src/features/auth/model/api/users/use-list-users.ts`
2. Notifications reads:
   - `src/features/notifications/model/api/use-notifications-query.ts`
   - `src/features/notifications/model/api/use-notification-counters-query.ts`
   - `src/features/notifications/modules/settings-notifications/model/api/use-notification-settings-query.ts`
3. Company / project simple reads:
   - `src/features/company/model/api/use-company-details.ts`
   - `src/features/projects/model/api/use-list-projects.ts`
   - `src/features/projects/model/api/use-get-project.ts`
4. Notifications simple writes:
   - every class `A` notifications mutation listed above
5. Auth simple writes:
   - login / register / password recovery / refresh-token hooks

These are low-risk because they do not require optimistic cache behavior and mostly need only generated transport/query primitives plus stable query keys.

## High-Risk Modules And Why Direct Generated Hooks Are Unsafe

| Module | Risk reason |
| --- | --- |
| `src/features/meetings/core/model/api/use-delete-meeting.ts` | optimistic removal from list and infinite caches, rollback snapshots, detail cache eviction, project-aware invalidation |
| `src/features/meetings/core/model/api/use-update-meeting.ts` | coordinated invalidation of meeting detail/list plus project meetings, depends on persisted project context |
| `src/features/meetings/core/model/api/use-meeting-summary.ts` | nonstandard 425 behavior, custom retry and polling semantics, payload repair for partial summary states |
| `src/features/projects/model/api/use-delete-project.ts` | invalidates project list and multiple meetings cache families together |
| `src/pages/dashboard/meeting/upload/model/hooks/use-meeting-mutations.ts` | multi-step create/update + upload pipeline with compensating delete on upload failure |
| `src/features/upload-meeting/model/api/use-upload-meeting-file.ts` | pre-signed URL request, storage upload, and finish call are a single business transaction |
| `src/features/meetings/model/api/chat/chat-query-adapter.ts` | live cache writes are driven by websocket/chat events, not by a single generated query/mutation |

## Spot Checks Completed

The following modules were manually reviewed against implementation, not classified by filename alone:

1. `src/features/auth/model/api/users/use-current-user.ts`
   - class `B`: wraps `currentUserQueryOptions()`, parses DTO into domain user, adds localized error text.
2. `src/features/notifications/model/api/use-notifications-query.ts`
   - class `B`: custom `select`, `enabled`, and notifications adapter on top of a simple GET request.
3. `src/features/company/model/api/use-company-details.ts`
   - class `B`: uses feature query keys and maps DTO into company domain model.
4. `src/features/meetings/core/model/api/use-delete-meeting.ts`
   - class `C`: snapshot/rollback logic plus multi-cache optimistic update.
5. `src/features/projects/model/api/use-list-projects.ts`
   - class `B`: simple list query with feature query keys and error mapping.
6. `src/features/meetings/core/model/api/use-meeting-summary.ts`
   - class `C`: manual polling and status normalization make direct generated query unsafe.

## Follow-Up Notes For Next Tasks

- `TASK-KUBB-002`: keep `request-client` as transport source-of-truth and avoid generating unnecessary public surface.
- `TASK-KUBB-003`: close query-key divergence first; the main conflicts are auth keys, notification schema keys, and legacy meetings/project-meetings prefixes.
- Inline page-level queries still exist outside `model/hooks` and should be extracted later if they become migration blockers:
  - `src/pages/dashboard/main/MainPage.tsx`
  - `src/pages/dashboard/meeting/list/MeetingsPage.tsx`
