# Cleanup Execution Matrix

Updated: 2026-03-25

Purpose:

- close `TASK-KUBB-015` with an explicit execution artifact for the cleanup track;
- close `TASK-KUBB-022` with a final post-cleanup verification contract;
- map each cleanup wave from [`docs/rpd.refactoring.md`](../rpd.refactoring.md) to concrete files and current consumers;
- separate safe remove/collapse targets from layers that must stay because they carry schema-gap, domain mapping, or infrastructure semantics.

Inputs:

- [`docs/reports/KUBB_FIRST_PORTS_ADAPTERS_MAPPERS_AUDIT.md`](../reports/KUBB_FIRST_PORTS_ADAPTERS_MAPPERS_AUDIT.md)
- [`docs/rpd.refactoring.md`](../rpd.refactoring.md)
- [`docs/tasks/tasks.kubb.json`](../tasks/tasks.kubb.json)
- spot-checks in the current tree on 2026-03-25

## Guardrails

- Remove only files already classified by the audit as `Явно не оправдано` or `Нейтральный boundary shim`.
- Prefer direct imports in this order:
  1. existing feature public API
  2. real owner module
  3. narrow barrel tweak only when it is smaller and cleaner than a new shim
- Do not remove schema-gap shields, transport boundaries, websocket/query orchestration, or domain/UI mappers in this track.
- `feature-internals.ts` must be eliminated by moving consumers to real feature public APIs. Creating a replacement super-barrel is forbidden.

## Wave Matrix

### Wave 1 / `TASK-KUBB-016`

Low-risk unjustified feature adapters and ports.

| Group | Files | Current consumers | Planned replacement | Verdict |
| --- | --- | --- | --- | --- |
| Notifications access token | `src/features/notifications/model/ports/notifications-access-token.port.ts`<br>`src/features/notifications/model/adapters/notifications-access-token.auth-adapter.ts` | `src/features/notifications/model/auth-boundary.ts` | Read `useAuthStore((state) => state.access_token)` directly in `auth-boundary.ts` or inline a feature-local selector there | Remove |
| AI chat user context | `src/features/ai-chat/model/ports/ai-chat-user-context.port.ts`<br>`src/features/ai-chat/model/adapters/ai-chat-user-context.auth-adapter.ts` | `src/features/ai-chat/ui/AskAiWidget.tsx` | Import `useCurrentUser` from `@/features/auth` and derive `userId` / `tenantId` in the widget or one owner-local helper | Remove |
| Projects user context | `src/features/projects/model/ports/projects-user-context.port.ts`<br>`src/features/projects/model/adapters/projects-user-context.auth-adapter.ts` | `src/features/projects/modules/create-project/CreateProjectDialog.tsx`<br>`src/features/projects/modules/settings/ProjectAccessTab.tsx`<br>`src/features/projects/modules/settings/ProjectSettingsDialog.tsx` | Import `useCurrentUser` from `@/features/auth` in each owner module or collapse to a single feature-local selector inside `projects` owner code | Remove |
| Help center current user mini-layer | `src/features/help-center/model/ports/help-center-current-user.ts`<br>`src/features/help-center/model/adapters/help-center-current-user.mapper.ts`<br>`src/pages/dashboard/help-center/model/adapters/help-center-current-user.auth-adapter.ts` | `src/pages/dashboard/help-center/HelpCenterPage.tsx` uses the page adapter; the mapper currently has no live consumers; the `HelpCenterCurrentUser` type is still imported by feature hooks and module types | Delete mapper + page adapter; move or inline the `HelpCenterCurrentUser` type into a non-port owner file before deleting the port filename | Remove with type relocation |
| Integrations auth role/error context | `src/features/integrations/model/ports/integrations-current-user-role.port.ts`<br>`src/features/integrations/model/adapters/integrations-current-user-role.auth-adapter.ts`<br>`src/features/integrations/model/ports/integrations-auth-error.port.ts`<br>`src/features/integrations/model/adapters/integrations-auth-error.auth-adapter.ts` | `src/features/integrations/model/auth-boundary.ts` | Import `useCurrentUser` and `formatErrorMessage` directly from `@/features/auth` in `auth-boundary.ts` | Remove |
| Upload meeting current user | `src/features/upload-meeting/model/ports/upload-meeting-current-user.port.ts`<br>`src/features/upload-meeting/model/adapters/upload-meeting-current-user.auth-adapter.ts` | exported from `src/features/upload-meeting/index.ts`, then re-exported by `src/pages/dashboard/model/adapters/feature-internals.ts`, then used by `src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts` | Skip the feature adapter and import `useCurrentUser` from `@/features/auth` in the page hook when Wave 1 touches this flow; drop the public export from `upload-meeting/index.ts` in the same diff | Remove |
| Meetings token helpers | `src/features/meetings/model/adapters/meeting-chat-access-token.auth-adapter.ts`<br>`src/features/meetings/hooks/meeting-recorder-access-token.port.ts`<br>`src/features/meetings/hooks/meeting-recorder-access-token.auth-adapter.ts` | `src/features/meetings/model/hooks/useMeetingChat.ts`<br>`src/features/meetings/hooks/useWebSocketRecorder.ts` | Read `useAuthStore` directly in the owner hooks or keep one owner-local selector without port/adapter indirection | Remove |

Notes:

- `TASK-KUBB-016` must not touch `useMeetingChat`, websocket orchestration, or notifications parsing logic beyond import flattening.
- The `upload-meeting current user` cleanup is intentionally tied to its page consumer, not to a new feature shim.

### Wave 2 / `TASK-KUBB-017`

Remaining unjustified feature-level boilerplate and thin registries.

| Group | Files | Current consumers | Planned replacement | Verdict |
| --- | --- | --- | --- | --- |
| Auth page forms registry | `src/features/auth/model/ports/auth-page-forms.port.ts`<br>`src/features/auth/model/adapters/auth-page-forms.adapter.ts` | No live imports found for the adapter or the `authPageForms` registry; auth pages already go through `src/pages/utils/auth/model/adapters/feature-auth.ts` and `@/features/auth` | Delete both files; keep auth page imports on the existing feature public API until Wave 3 removes the pages shim | Remove as dead registry |
| Projects company users wrapper | `src/features/projects/model/ports/projects-company-users.port.ts`<br>`src/features/projects/model/adapters/projects-company-users.company-adapter.ts` | `src/features/projects/modules/create-project/CreateProjectDialog.tsx`<br>`src/features/projects/modules/settings/ProjectAccessTab.tsx` | Import `useListCompanyUsers` directly from `@/features/company` in the project modules | Remove |
| Trivial runtime guard over strong Kubb contract | `src/features/company/model/api/use-list-company-users.ts` (`isCompanyUsersResponse`) | Indirectly used by `projects-company-users.company-adapter.ts` and `meeting-form-dialog-dependencies.features-adapter.ts`; the generated response contract is already `CompanyUserDTO[]` | Remove `isCompanyUsersResponse` and trust the generated contract while preserving feature error mapping and query options | Collapse |

Notes:

- Wave 2 is the first place where `projects` and `company` direct generated contract trust is explicitly enforced.
- `use-list-company-users.ts` remains in place; only the no-op guard is a cleanup target.

### Wave 3 / `TASK-KUBB-018`

Neutral app, pages, router, provider shims.

| Group | Files | Current consumers | Planned replacement | Verdict |
| --- | --- | --- | --- | --- |
| App auth shims | `src/app/model/adapters/feature-auth.ts`<br>`src/app/model/adapters/feature-auth-refresh.ts`<br>`src/app/model/adapters/feature-auth-user-query.ts` | `src/app/session/app-session-manager.ts`<br>`src/app/providers/Router/AuthRoute.tsx`<br>`src/app/providers/Router/ProtectedRoute.tsx`<br>`src/app/providers/Router/AuthInitializer.tsx`<br>`src/app/providers/Router/auth-initializer-refresh.ts`<br>`src/app/providers/Router/loader/userLoader.tsx` | Import directly from `@/features/auth` | Remove |
| Router page/session/current-user shims | `src/app/providers/Router/model/adapters/router-current-user.feature-adapter.ts`<br>`src/app/providers/Router/model/adapters/router-dashboard-pages.pages-adapter.ts`<br>`src/app/providers/Router/model/adapters/router-pages-utils.pages-adapter.ts`<br>`src/app/providers/Router/model/adapters/router-session.app-adapter.ts` | `src/app/providers/Router/model/router-boundary.ts`<br>`src/app/providers/Router/auth-session-contract.ts`<br>`src/app/providers/Router/AuthInitializer.tsx`<br>`src/app/providers/Router/loader/userLoader.tsx` | Import directly from `@/features/auth`, `@/pages/dashboard`, `@/pages/utils`, and `@/app/session` | Remove |
| Theme provider shim | `src/app/providers/Theme/model/adapters/theme-provider-context.shared-adapter.ts` | `src/app/providers/Theme/model/theme-provider-boundary.ts` | Import directly from `@/shared/hooks/useTheme/theme-provider-context` | Remove |
| Layout shims | `src/app/providers/layout/model/adapters/layout-notifications.feature-adapter.ts`<br>`src/app/providers/layout/model/adapters/layout-session.app-adapter.ts` | `src/app/providers/layout/model/layout-navigation-boundary.ts` | Import directly from `@/features/notifications` and `@/app/session` | Remove |
| Auth pages shim | `src/pages/utils/auth/model/adapters/feature-auth.ts` | `src/pages/utils/auth/login/LoginPage.tsx`<br>`src/pages/utils/auth/register/RegisterPage.tsx`<br>`src/pages/utils/auth/forgot-password/ForgotPasswordPage.tsx`<br>`src/pages/utils/auth/reset-password/ResetPasswordPage.tsx`<br>`src/pages/utils/auth/verify-code/VerifyCodePage.tsx` | Import forms directly from `@/features/auth` | Remove |

### Wave 4 / `TASK-KUBB-019`

Neutral feature and shared-ui shims. Split into `definite remove` and `review-first neutral`.

#### Definite remove

| Group | Files | Current consumers | Planned replacement |
| --- | --- | --- | --- |
| Dashboard shell shim | `src/features/dashboard/modules/dashboard-shell-adapter.ts` | `src/features/dashboard/modules/index.ts` | Re-export directly from `@/shared/ui/DashboardShell` or import owner components there without the shim |
| Participants shared shims | `src/features/participants/model/ports/participants-i18n.port.ts`<br>`src/features/participants/model/adapters/participants-i18n.shared-adapter.ts`<br>`src/features/participants/model/ports/participants-role-labels.port.ts`<br>`src/features/participants/model/adapters/participants-role-labels.shared-adapter.ts` | `src/features/participants/model/shared-boundary.ts` | Import `i18n`, `getUserRoleLabel`, and `normalizeUserRoleKey` directly in `shared-boundary.ts` |
| Shared UI editable shim | `src/shared/ui/Editable/model/adapters/editable-shared.shared-adapter.ts` | `src/shared/ui/Editable/model/editable-shared-boundary.ts` | Import `cn`, `useComposedRefs`, and `VisuallyHiddenInput` directly in the boundary |
| Shared UI file upload shim | `src/shared/ui/FileUpload/model/adapters/file-upload-shared.shared-adapter.ts` | `src/shared/ui/FileUpload/model/file-upload-shared-boundary.ts` | Import `cn` directly in the boundary |
| Shared UI media player shim | `src/shared/ui/MediaPlayer/model/adapters/media-player-shared.shared-adapter.ts` | `src/shared/ui/MediaPlayer/model/media-player-shared-boundary.ts` | Import shared UI primitives and `cn`/`useComposedRefs` directly in the boundary |
| Counting number shim | `src/shared/ui/animate-ui/primitives/texts/counting-number-in-view-adapter.ts` | `src/shared/ui/animate-ui/primitives/texts/counting-number.tsx` | Import `useIsInView` directly from `@/shared/hooks/useIsInView/useIsInView` |

#### Review-first neutral

| Group | Files | Current consumers | Cleanup rule |
| --- | --- | --- | --- |
| Upload meeting shared shim | `src/features/upload-meeting/model/ports/upload-meeting-shared.port.ts`<br>`src/features/upload-meeting/model/adapters/upload-meeting-shared.shared-adapter.ts` | `src/features/upload-meeting/model/shared-boundary.ts` | Remove only if the replacement keeps request-client and i18n access localized in one owner boundary. Do not smear these imports across form/UI modules. |
| Integrations project header shim | `src/features/integrations/model/ports/integrations-project-info-header.port.ts`<br>`src/features/integrations/model/adapters/integrations-project-info-header.projects-adapter.ts` | `src/features/integrations/model/project-boundary.ts` | Remove only if `project-boundary.ts` can own the markup directly without reintroducing duplicate rendering code. This is the least trivial neutral candidate in the wave. |

### Wave 5 / `TASK-KUBB-020`

Eliminate `src/pages/dashboard/model/adapters/feature-internals.ts`.

`feature-internals.ts` is a pure page-level super-barrel over existing feature public APIs:

- `@/features/auth`
- `@/features/ai-chat`
- `@/features/meetings`
- `@/features/participants`
- `@/features/projects`
- `@/features/upload-meeting`

Main consumer groups:

| Consumer group | Files | Main imported symbols | Direct replacement target |
| --- | --- | --- | --- |
| Dashboard main and lists | `src/pages/dashboard/main/MainPage.tsx`<br>`src/pages/dashboard/main/model/hooks/useDashboardProjects.ts`<br>`src/pages/dashboard/meeting/list/MeetingsPage.tsx` | `getMeetingItems`, `Meeting`, `MeetingsSortBy`, `MeetingsSortDir`, `useDeleteProject`, `meetingQueryKeys`, `useListProjects` | `@/features/meetings` and `@/features/projects` |
| Project details pages | `src/pages/dashboard/project-details/ProjectDetailsPage.tsx`<br>`src/pages/dashboard/project-details/model/useProjectDetailsData.ts`<br>`src/pages/dashboard/projects/ProjectDetailsPage/hooks/useProjectMeetings.ts`<br>`src/pages/dashboard/projects/model/transformProject.ts` | `useListProjects`, `ProjectSettingsDialog`, `AskAiWidget`, `useProjectUsers`, `projectQueryKeys`, `ProjectMemberDTO`, meeting list helpers | `@/features/projects`, `@/features/meetings`, `@/features/ai-chat` |
| Meeting create flow | `src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts`<br>`src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.types.ts`<br>`src/pages/dashboard/meeting/create/model/hooks/use-meeting-mutations.ts`<br>`src/pages/dashboard/meeting/create/model/hooks/use-meeting-dialogs.ts`<br>`src/pages/dashboard/meeting/create/model/hooks/use-meeting-prefill.ts`<br>`src/pages/dashboard/meeting/create/model/hooks/use-draft-meeting-guard.ts` | meeting form types/hooks, create/update/delete mutations, dialogs | Mostly `@/features/meetings`, with `@/features/projects` for project UI where needed |
| Meeting upload flow | `src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts`<br>`src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.types.ts`<br>`src/pages/dashboard/meeting/upload/model/hooks/use-meeting-mutations.ts`<br>`src/pages/dashboard/meeting/upload/model/hooks/use-meeting-prefill.ts`<br>`src/pages/dashboard/meeting/upload/model/hooks/use-upload-meeting-submit.ts`<br>`src/pages/dashboard/meeting/upload/model/hooks/use-upload-prefill.ts`<br>`src/pages/dashboard/meeting/upload/model/modules/upload-meeting-form-payload.ts` | `CreateMeetingFormValues`, `MeetingFormController`, `UploadMediaFormat`, `useUploadMeetingFile`, `useUploadMeetingCurrentUser`, meeting form hooks | `@/features/meetings`, `@/features/upload-meeting`, and direct `@/features/auth` for current-user read |
| Meeting settings flow | `src/pages/dashboard/meeting/settings/model/hooks/use-meeting-settings-page-model.ts`<br>`src/pages/dashboard/meeting/settings/model/hooks/use-meeting-settings-page-model.types.ts` | meeting form hooks/types, `useProjectUsers` | `@/features/meetings` and `@/features/projects` |
| Meeting view flow | `src/pages/dashboard/meeting/view/MeetingPage.tsx`<br>`src/pages/dashboard/meeting/view/modules/MeetingMainContent.tsx`<br>`src/pages/dashboard/meeting/view/modules/MeetingCommentsArea.tsx`<br>`src/pages/dashboard/meeting/view/modules/MeetingInsightsTabs.tsx`<br>`src/pages/dashboard/meeting/view/modules/MeetingInsightsTabs.types.ts`<br>`src/pages/dashboard/meeting/view/modules/MeetingReviewSection.tsx`<br>`src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts`<br>`src/pages/dashboard/meeting/view/model/hooks/useShareMeetingExport.ts`<br>`src/pages/dashboard/meeting/view/model/meeting-insights-copy.ts`<br>`src/pages/dashboard/meeting/view/model/constants.ts`<br>`src/pages/dashboard/meeting/view/ui/ExportInsightsDialog.tsx` | `AskAiWidget`, edit-review types/hooks, chat hooks, `CommentsSidebar`, `normalizeMeetingAccess`, `formatErrorMessage`, `useMeetingSummary`, participant badge helper | `@/features/ai-chat`, `@/features/meetings`, `@/features/auth` |
| Shared dashboard orchestration | `src/pages/dashboard/model/hooks/useRecordingFlow.ts`<br>`src/pages/dashboard/meeting/model/modules/meeting-prefill.ts` | meeting create/update/delete mutations, meeting form types | `@/features/meetings` |

Additional cleanup coupled to Wave 5:

- remove stale comments in `src/features/projects/index.ts`, `src/features/upload-meeting/index.ts`, `src/features/company/index.ts`, `src/features/participants/index.ts`, and `src/features/ai-chat/index.ts` that still describe `feature-internals` as an active consumer;
- ensure no export is moved to a new page-level barrel.

### Wave 6 / `TASK-KUBB-021`

Closure and dead-code cleanup after the structural removals.

Targets:

- delete dead exports and port types left behind by Waves 1-5;
- remove stale comments and search-hit leftovers that mention deleted adapters or `feature-internals.ts`;
- update feature public barrel comments so they describe real consumers only.

## Keep Zones

These files stay out of the cleanup track unless a separate task explicitly changes the underlying weak contract or behavior.

| File(s) | Why it stays |
| --- | --- |
| `src/features/company/model/mappers/company-member.mappers.ts` | Schema-gap shield for weak `CompanyDTO.members`; performs real normalization, fallback ID creation, and domain mapping |
| `src/features/share/model/ports/share-api.port.ts`<br>`src/features/share/model/adapters/share-api.shared-adapter.ts` | Compensates for an awkward share endpoint contract; still a transport boundary |
| `src/features/notifications/model/notification-dialog-adapter.ts` | Heavy parser over weak notifications response contract; not import boilerplate |
| `src/features/meetings/comments/model/api/chat-query-adapter.ts` | Websocket to TanStack Query cache orchestration; explicit infrastructure boundary |
| `src/features/notifications/modules/settings-notifications/model/notification-settings-adapter.ts` | Real UI payload adaptation, not transport or import indirection |
| `src/pages/dashboard/settings/model/form/adapter.ts` | Legitimate entity-to-form mapper |
| `src/pages/dashboard/meeting/view/model/modules/meeting-details-mapper.ts` | Still compensates for weak `MeetingDTO.members` shape |

## Spot Checks Completed For `TASK-KUBB-015`

Representative files checked against the current code before classifying them:

| File | Observation | Verdict |
| --- | --- | --- |
| `src/features/notifications/model/adapters/notifications-access-token.auth-adapter.ts` | Only projects `access_token` from `useAuthStore` into `{ accessToken }` | Remove |
| `src/features/ai-chat/model/adapters/ai-chat-user-context.auth-adapter.ts` | Only projects `user.id` and `company_id` from `useCurrentUser` | Remove |
| `src/features/projects/model/adapters/projects-user-context.auth-adapter.ts` | Only returns `userId` / `companyId` from `useCurrentUser` | Remove |
| `src/pages/dashboard/help-center/model/adapters/help-center-current-user.auth-adapter.ts` | Page-only thin wrapper over `useCurrentUser` for `spec` | Remove |
| `src/features/integrations/model/adapters/integrations-auth-error.auth-adapter.ts` | Thin wrapper over `formatErrorMessage` with a cast | Remove |
| `src/features/upload-meeting/model/adapters/upload-meeting-current-user.auth-adapter.ts` | Returns `useCurrentUser()` unchanged | Remove |
| `src/features/meetings/model/adapters/meeting-chat-access-token.auth-adapter.ts` | Returns `useAuthStore((state) => state.access_token)` | Remove |
| `src/app/model/adapters/feature-auth.ts` | Pure re-export of `useAuthStore` | Remove |
| `src/features/company/model/mappers/company-member.mappers.ts` | Real schema-gap normalization and domain mapping | Keep |
| `src/features/meetings/form/model/adapters/meeting-form-dialog-dependencies.adapter.ts` | Parses weak project/member payloads before exposing meeting-form dependencies | Keep |
| `src/features/notifications/model/notification-dialog-adapter.ts` | Complex response parser for weak notifications payloads | Keep |

Conclusion:

- all audit groups required by `TASK-KUBB-015` are mapped to concrete waves and consumer sets;
- `feature-internals.ts` now has an explicit consumer map for later removal work;
- justified schema-gap shields, domain mappers, and infrastructure boundaries are listed separately and excluded from the cleanup waves.

## Post-Cleanup Contract For `TASK-KUBB-022`

Verification snapshot on `2026-03-25`:

- `find src -path '*/ports/*' -type f | sort` returns only `1` file.
- `find src -path '*/adapters/*' -type f | sort` returns only `1` file.
- `src/pages/dashboard/model/adapters/feature-internals.ts` is absent.
- All unjustified and neutral cleanup groups from Waves 1-5 are now removed from live source code; remaining search hits are limited to historical audit/test artifacts and this execution document.

### Remaining explicit `ports/**` and `adapters/**`

| Files | Why they remain |
| --- | --- |
| `src/features/share/model/ports/share-api.port.ts`<br>`src/features/share/model/adapters/share-api.shared-adapter.ts` | Legitimate share transport boundary around the awkward email-share endpoint plus access-token/base-url reads |

### Remaining transformation layers kept by design

| Files | Why they remain |
| --- | --- |
| `src/features/company/model/mappers/company-member.mappers.ts` | Schema-gap mapper for weak `CompanyDTO.members`; performs normalization, fallback ID generation, and domain mapping |
| `src/features/company/model/mappers/company-page.mappers.ts` | Pure domain-to-UI mapper for company presentation cards |
| `src/features/notifications/model/notification-dialog-adapter.ts` | Heavy parser for weak notifications response payloads |
| `src/features/notifications/modules/settings-notifications/model/notification-settings-adapter.ts` | UI-state and payload adaptation for notification settings, not import indirection |
| `src/features/meetings/form/model/adapters/meeting-form-dialog-dependencies.adapter.ts` | Schema-gap shield over weak meeting/project user payloads; keeps parsing and narrowing local to meeting-form dependencies instead of pushing permissive records into consumers |
| `src/features/meetings/todo/model/api/use-todo-project-assignees.ts` | Real `unknown -> ProjectAssignee` normalization for todo assignee flows; not a transport or auth shim |
| `src/features/meetings/comments/model/api/chat-query-adapter.ts` | Websocket to TanStack Query cache orchestration boundary |
| `src/pages/dashboard/settings/model/form/adapter.ts` | Legitimate entity-to-form mapper |
| `src/pages/dashboard/meeting/view/model/modules/meeting-details-mapper.ts` | Meeting-details normalization that still compensates for weak `MeetingDTO.members` payloads |

### Boilerplate layers now confirmed removed

- Wave 1 unjustified auth/current-user/token wrappers are gone:
  `notifications-access-token`, `ai-chat-user-context`, `projects-user-context`, `help-center-current-user`, `integrations-current-user-role`, `integrations-auth-error`, `upload-meeting-current-user`, `meeting-chat-access-token`, `meeting-recorder-access-token`.
- Wave 2 unjustified wrappers are gone:
  `auth-page-forms`, `projects-company-users`, and the extra `isCompanyUsersResponse` guard over strong generated company users DTOs.
- Wave 3 neutral app/pages/provider shims are gone:
  app auth shims, router feature/page/session shims, theme provider shim, layout shims, and the pages auth shim.
- Wave 4 neutral feature/shared-ui shims are gone:
  `dashboard-shell-adapter`, participants i18n/role-label shims, shared-ui editable/file-upload/media-player adapters, and `counting-number-in-view-adapter`.
- Wave 5 page-level super-barrel is gone:
  dashboard pages now import feature public APIs directly instead of routing through `feature-internals.ts`.

### Stable cleanup rules after closure

1. New `port` or `adapter` files are allowed only for schema-gap shields, transport/runtime boundaries, websocket/query orchestration, or real domain/UI mapping.
2. Thin wrappers around `useCurrentUser`, `useAuthStore`, `formatErrorMessage`, shared UI primitives, or page-to-feature re-exports must stay removed.
3. Consumers should import from an existing feature public API or the real owner module; do not recreate a replacement shim for a deleted cleanup target.
4. Generated Kubb contracts remain the transport source of truth; cleanup must not reintroduce local DTO clones or duplicate query/validation layers.
