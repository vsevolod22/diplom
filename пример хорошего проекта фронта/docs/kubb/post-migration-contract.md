# Kubb Post-Migration Contract

Updated: 2026-03-24
Task: `TASK-KUBB-014`
Source plan: `docs/rpd.refactoring.md`

## Verification Baseline

Final verification for the Kubb migration track was executed in the required order:

1. `pnpm exec kubb generate --config kubb.config.ts`
2. `pnpm run typecheck`
3. `pnpm run build`

Result: all three commands pass in the current repository state.

Known non-blocking output during verification:

- `pluginOas({ validate: true })` still reports the existing schema defect for `/api/v1/utils/health/{name}/`.
- `pnpm run build` still emits existing Rollup warnings about circular re-exports and large chunks; the build completes successfully.

## Final State By Boundary Type

### Direct codegen or near-direct generated usage

These zones now rely on generated Kubb transport/query primitives as the default implementation path, with only domain naming kept where useful:

- auth reads and simple auth writes
- notifications reads and simple notifications writes
- company and projects simple reads
- integrations and ai-chat low-risk reads
- meeting and participants transport primitives

Representative examples:

- `src/features/auth/model/api/users/current-user-query-options.ts`
- `src/features/notifications/model/api/use-notification-counters-query.ts`
- `src/features/projects/model/api/use-get-project.ts`
- `src/features/meetings/members/use-meeting-participants-adapter.ts`

### Thin wrappers that intentionally remain

These modules now build on generated Kubb primitives, but still keep feature-local or page-local adapters because they own domain semantics:

- domain names that should stay stable for UI consumers
- `enabled`, `select`, `staleTime`, retry or parsing behavior
- feature-level error mapping and normalization
- query-key compatibility and targeted invalidation
- page-level aggregation or prefill orchestration

Representative wrappers:

- `src/features/auth/model/api/users/use-current-user.ts`
- `src/features/notifications/model/api/use-notifications-query.ts`
- `src/features/company/model/api/use-company-details.ts`
- `src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts`
- `src/pages/dashboard/project-details/model/useProjectDetailsData.ts`

### Manual boundaries that remain by design

The following areas intentionally remain manual because replacing them with raw generated hooks would lose behavior:

- `src/features/meetings/core/model/api/use-delete-meeting.ts`
  - optimistic removal, rollback snapshots, detail eviction, predicate-based invalidation
- `src/features/meetings/core/model/api/use-update-meeting.ts`
  - multi-query invalidation and project-context-aware cache coordination
- `src/features/meetings/core/model/api/use-meeting-summary.ts`
  - polling, custom 425 handling, retry semantics, summary normalization
- `src/features/projects/model/api/use-delete-project.ts`
  - cross-domain invalidation for projects and meeting caches
- `src/pages/dashboard/meeting/create/model/hooks/use-meeting-mutations.ts`
  - create/update orchestration and payload assembly
- `src/pages/dashboard/meeting/upload/model/hooks/use-meeting-mutations.ts`
  - multi-step upload transaction with compensating delete
- `src/features/upload-meeting/model/api/use-upload-meeting-file.ts`
  - multipart/upload workflow spans more than one transport call
- `src/features/share/model/api/use-send-meeting-share-email.ts`
  - share-specific payload assembly
- `src/features/share/model/api/use-download-meeting-share.ts`
  - browser download flow is not a TanStack Query migration target
- `src/pages/dashboard/meeting/view/model/hooks/useShareMeetingExport.ts`
  - manual export state machine outside the query/codegen scope

## Contract For Future Changes

1. `kubb.config.ts` and `src/shared/api/schema/main.yaml` remain the source of truth for generated artifacts.
2. `src/shared/api/request-client.ts` remains the single transport boundary for auth/public behavior.
3. `src/shared/api/kubb/**` is the infrastructure layer; UI code should not depend on generated operation names directly when a domain wrapper already exists.
4. Domain query-key factories and predicates remain the cache contract:
   - `meetingQueryKeys`
   - `projectQueryKeys`
   - `companyQueryKeys`
   - `src/shared/api/query-key-utils.ts`
5. New low-risk reads/writes should default to generated primitives first, then add a thin wrapper only if domain semantics require it.
6. New complex mutations must preserve rollback, optimistic updates, predicate invalidation and multi-query coordination even if their transport moves to generated clients.

## Summary

The migration track is closed with a stable split:

- generated Kubb primitives are now the default transport/query foundation;
- thin feature adapters remain where they protect domain semantics and cache contracts;
- a small set of manual orchestration modules remains intentionally, with explicit reasons and no hidden legacy transport fallback.
