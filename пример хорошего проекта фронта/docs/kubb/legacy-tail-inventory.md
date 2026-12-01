# Legacy API hardening: inventory and migration map to zero legacy

Дата замера: 2026-03-28

## Scope
- Зафиксировать фактический residual-tail compatibility API после auth/company cleanup.
- Считать только следы в `src/**`:
  - импорты `@/shared/api/legacy/rq-client`,
  - импорты `@/shared/api/schema`,
  - прямые вызовы `fetchClient/publicFetchClient` вне инфраструктурного слоя,
  - прямые импорты `@/shared/api/instance` вне инфраструктурного слоя.

## Repro commands
```bash
pnpm run check:legacy-api-usage
rg -n "@/shared/api/legacy/rq-client|@/shared/api/schema|fetchClient|publicFetchClient" src

# детализированные срезы:
rg -n "import\s+.*@/shared/api/legacy/rq-client" src
rg -n "import\s+.*@/shared/api/schema" src
rg -n "\b(fetchClient|publicFetchClient)\.(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\(" src --glob '!src/shared/api/**'
rg -n "import\s+.*from '@/shared/api/instance'" src --glob '!src/shared/api/**'
```

## Snapshot
- `check:legacy-api-usage`: `[legacy-api] OK: checked 1508 files in src; compatibility imports count=0`.
- Импорты `@/shared/api/legacy/rq-client`: `0`.
- Импорты `@/shared/api/schema`: `26`.
- Прямые вызовы `fetchClient/publicFetchClient` вне `src/shared/api/**`: `0`.
- Прямые импорты `@/shared/api/instance` вне `src/shared/api/**`: `0`.

## Inventory

### 1) Imports `@/shared/api/legacy/rq-client` (0 files)
- `none`

### 2) Imports `@/shared/api/schema` (26 files)
- `src/features/meetings/model/hooks/useMeetingMutations.ts`
- `src/features/meetings/model/hooks/useMeetingPrefill.ts`
- `src/features/meetings/model/utils/mapMeetings.ts`
- `src/features/meetings/model/utils/meetingList.ts`
- `src/features/projects/model/api/use-create-project.ts`
- `src/features/projects/model/api/use-delete-project.ts`
- `src/features/projects/model/api/use-get-project.ts`
- `src/features/projects/model/api/use-list-projects.ts`
- `src/features/projects/model/api/use-update-project.ts`
- `src/features/projects/model/hooks/use-project-about-tab.ts`
- `src/features/projects/modules/create-project/model/types/create-project-dialog.types.ts`
- `src/features/projects/modules/create-project/project-participants.ts`
- `src/features/projects/modules/settings/model/types/project-about-tab.types.ts`
- `src/features/projects/modules/settings/model/types/project-settings-dialog.types.ts`
- `src/pages/dashboard/meeting/create/model/hooks/use-meeting-mutations.ts`
- `src/pages/dashboard/meeting/create/model/hooks/use-meeting-prefill.ts`
- `src/pages/dashboard/meeting/model/modules/meeting-prefill.ts`
- `src/pages/dashboard/meeting/upload/model/hooks/use-meeting-mutations.ts`
- `src/pages/dashboard/meeting/upload/model/hooks/use-meeting-prefill.ts`
- `src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts`
- `src/pages/dashboard/meeting/view/model/modules/meeting-details-mapper.ts`
- `src/pages/dashboard/model/hooks/use-recording-flow-start-handler.ts`
- `src/pages/dashboard/projects/ProjectDetailsPage/lib/mapMeetingToCard.ts`
- `src/pages/dashboard/projects/model/transformProject.ts`
- `src/pages/dashboard/projects/model/useProjectsPageModel.ts`
- `src/pages/dashboard/settings/model/hooks/useUpdateUser.tsx`

### 3) Direct `fetchClient/publicFetchClient` method calls outside API infrastructure (0 call sites)
- `none`

### 4) Direct imports from `@/shared/api/instance` outside API infrastructure (0 imports)
- `none`

## Post-baseline closures
- `src/shared/hooks/useProfileUser/useProfileUser.ts` больше не тянет compatibility-layer и читает current user через generated `getApiV1AuthUsersMeQueryOptions`.
- `src/features/company/model/api/company-member.service.ts` больше не входит в legacy tail: add/edit/delete company member сценарии идут через generated hooks/service wrappers и transport-aligned form contract.
- `src/features/auth/model/api/users/auth-user-response.ts` держит единый parser boundary для auth-user payload.

## Migration order by domains

1. `meetings`
- Files:
  - `src/features/meetings/model/hooks/useMeetingMutations.ts`
  - `src/features/meetings/model/hooks/useMeetingPrefill.ts`
  - `src/features/meetings/model/utils/mapMeetings.ts`
  - `src/features/meetings/model/utils/meetingList.ts`
  - `src/pages/dashboard/meeting/create/model/hooks/use-meeting-mutations.ts`
  - `src/pages/dashboard/meeting/create/model/hooks/use-meeting-prefill.ts`
  - `src/pages/dashboard/meeting/model/modules/meeting-prefill.ts`
  - `src/pages/dashboard/meeting/upload/model/hooks/use-meeting-mutations.ts`
  - `src/pages/dashboard/meeting/upload/model/hooks/use-meeting-prefill.ts`
  - `src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts`
  - `src/pages/dashboard/meeting/view/model/modules/meeting-details-mapper.ts`
  - `src/pages/dashboard/model/hooks/use-recording-flow-start-handler.ts`
- Цель: убрать основной объем `ApiSchemas`-зависимости из meeting create/upload/view pipelines и схлопнуть read/write boundary к generated DTO/query layers.

2. `projects`
- Files:
  - `src/features/projects/model/api/use-create-project.ts`
  - `src/features/projects/model/api/use-delete-project.ts`
  - `src/features/projects/model/api/use-get-project.ts`
  - `src/features/projects/model/api/use-list-projects.ts`
  - `src/features/projects/model/api/use-update-project.ts`
  - `src/features/projects/model/hooks/use-project-about-tab.ts`
  - `src/features/projects/modules/create-project/model/types/create-project-dialog.types.ts`
  - `src/features/projects/modules/create-project/project-participants.ts`
  - `src/features/projects/modules/settings/model/types/project-about-tab.types.ts`
  - `src/features/projects/modules/settings/model/types/project-settings-dialog.types.ts`
  - `src/pages/dashboard/projects/ProjectDetailsPage/lib/mapMeetingToCard.ts`
  - `src/pages/dashboard/projects/model/transformProject.ts`
  - `src/pages/dashboard/projects/model/useProjectsPageModel.ts`
- Цель: вырезать остатки compat schema usage из project details/settings flows и перевести transport typing на canonical kubb artifacts.

3. `settings`
- Files:
  - `src/pages/dashboard/settings/model/hooks/useUpdateUser.tsx`
- Цель: убрать последний settings-level compat import после auth/profile cleanup и держать user update boundary на generated DTO/schema layer.

## Zero-legacy completion criteria for this wave
- `compatibility importer count = 0`
- `schema import count = 0`
- `direct fetch/publicFetch usage outside infra = 0`
- `direct @/shared/api/instance import count outside infra = 0`

## Context7 best-practice notes
- Источник: `/tanstack/query/v5.71.10`.
- Для миграции residual manual clients в query/mutation wrappers использовать `onSuccess` + `queryClient.invalidateQueries({ queryKey: ... })` (object-signature v5).
- Императивные вызовы (`fetchQuery/prefetchQuery`) оставлять только для bootstrap/router сценариев; UI data-flow держать в `useQuery/useMutation` с canonical query key factories.
