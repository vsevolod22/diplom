# Generated Query Usage Rules

Updated: 2026-03-24
Task: `TASK-KUBB-005`
Source plan: `docs/rpd.refactoring.md`
Related register: `docs/kubb/migration-register.md`

## Purpose

This document defines when product code may use Kubb-generated TanStack Query primitives directly and when a feature-level adapter must stay in place.

The goal is to reduce manual transport/query boilerplate without breaking domain naming, query-key compatibility, cache orchestration, or UI-facing contracts.

## Core Boundary

- `src/shared/api/kubb/**` is the infrastructure layer generated from `kubb.config.ts` and `src/shared/api/schema/main.yaml`.
- `src/shared/api/request-client.ts` remains the single transport boundary for auth/public behavior.
- `src/shared/api/query-key-utils.ts` and feature key factories remain the source of truth for cache compatibility.
- Product code must not bypass feature wrappers when those wrappers own business semantics.

## Decision Matrix

### Class A: direct generated primitive or domain-named re-export

Use direct generated `queryOptions`, generated hook, or a tiny domain-named re-export only when all conditions are true:

- no custom `enabled`, `select`, `staleTime`, or retry contract is needed;
- no domain parsing or UI-friendly response shaping is needed;
- no localized/server error mapping is needed;
- no custom invalidation, predicate matching, rollback, or optimistic update is needed;
- generated query key already matches the canonical project strategy.

Expected result:

- feature code may call the generated primitive directly; or
- feature code may keep a one-line wrapper only to preserve a domain name.

Example from current code:

- [`src/features/notifications/model/api/use-archive-notification.ts`](/home/schub/projects/autobrief/src/features/notifications/model/api/use-archive-notification.ts) is a class `A` mutation candidate. It already calls generated transport directly and only exposes a domain-friendly function name plus mutation state.

### Class B: thin feature wrapper on top of generated primitives

Keep a feature-level adapter when generated primitives cover transport/query mechanics, but the feature still owns domain semantics such as:

- domain names that should stay stable for UI consumers;
- `enabled`, `staleTime`, retry, or `select` behavior;
- parsing raw DTOs into domain values;
- localized or feature-specific error mapping;
- response normalization or a UI-friendly return shape;
- composition of multiple generated primitives into one feature-facing API.

Expected result:

- wrapper stays in `src/features/**/model/api/**` or relevant page-level hook;
- manual `queryFn` / mutation transport should be replaced by generated client/query primitives where safe;
- UI continues to import the domain adapter, not infrastructure names.

Examples from current code:

- [`src/features/auth/model/api/users/use-current-user.ts`](/home/schub/projects/autobrief/src/features/auth/model/api/users/use-current-user.ts) keeps localized error text and parses the current-user payload into the domain user shape.
- [`src/features/notifications/model/api/use-notifications-query.ts`](/home/schub/projects/autobrief/src/features/notifications/model/api/use-notifications-query.ts) keeps `enabled`, retry, and `select`-based normalization for notification list data.

### Class C: manual orchestration must stay

Do not replace the feature/page adapter with a raw generated hook when the current behavior depends on orchestration such as:

- optimistic updates and rollback snapshots;
- `queryClient.setQueryData` or `invalidateQueries` with predicates;
- multi-query invalidation across detail/list/infinite caches;
- multi-step mutations or compensating transactions;
- polling, custom retry semantics, or non-standard backend statuses;
- websocket/event-driven cache updates;
- page-level coordination of several queries/mutations.

Expected result:

- generated transport functions may replace raw HTTP calls;
- orchestration logic stays manual and remains the source of behavior.

Examples from current code:

- [`src/features/meetings/core/model/api/use-delete-meeting.ts`](/home/schub/projects/autobrief/src/features/meetings/core/model/api/use-delete-meeting.ts) must stay manual because it performs optimistic removal, rollback snapshots, detail cache eviction, and project-aware invalidation.
- [`src/features/meetings/core/model/api/use-meeting-summary.ts`](/home/schub/projects/autobrief/src/features/meetings/core/model/api/use-meeting-summary.ts) must stay manual because it owns polling, custom retry behavior, and summary-state normalization.

## Wave Mapping

This guide follows the migration waves from `docs/rpd.refactoring.md`:

- Wave 2: low-risk reads should mostly be class `A` or class `B`.
- Wave 3: medium-risk read adapters stay class `B`, with selected class `C` transport migration only.
- Wave 4: simple writes should mostly be class `A` or class `B`.
- Wave 5: complex writes remain class `C`; only transport primitives should migrate.

If a candidate does not fit these wave expectations, re-check its classification in `docs/kubb/migration-register.md` before changing code.

## Practical Rules

1. Prefer generated `queryOptions` over hand-written `queryFn` when the wrapper only adds TanStack Query configuration.
2. Prefer generated client functions inside mutations when the wrapper still owns invalidation, error mapping, or domain naming.
3. Keep domain query key factories and predicate helpers as the cache contract even when generated hooks are used underneath.
4. Do not spread generated operation names through UI code if the feature already has a stable domain API.
5. Do not swap a class `C` mutation to a generated hook unless optimistic update, rollback, and predicate invalidation parity is proven.
6. When unsure between `A` and `B`, keep the thin wrapper. Removing a useful adapter too early is riskier than keeping a small domain boundary.

## Representative Usage Pattern

Use direct generated primitives only for infrastructure-level simplicity:

```ts
useGetApiV1AuthUsersMe({
  client: { client: kubbAuthRequestClient },
});
```

Use a thin wrapper when product code needs domain semantics:

```ts
const query = useQuery(currentUserQueryOptions());
const user = parseCurrentUserResponse(query.data);
```

Use manual orchestration when cache behavior is the feature:

```ts
const snapshots = optimisticallyRemoveMeeting(meetingId);
queryClient.setQueryData(queryKey, nextValue);
```

## Review Checklist

- Does the module still own domain semantics beyond transport?
- Does the module participate in query-key predicates or custom invalidation?
- Does the module shape raw responses into a different UI/domain contract?
- Does the module coordinate more than one query or mutation?
- Would a direct generated hook expose infrastructure naming into UI code?

If any answer is yes, keep or introduce a feature-level adapter.
