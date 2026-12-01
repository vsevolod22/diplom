# Волна B/Shared Hooks+Utils интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/shared/hooks/** + src/shared/utils/**` + key integration points on `/settings`, `/meetings`, `/projects/:id`, `/help-center`.
- Ограничения: без изменений UX/DOM/layout; только стабилизация интеграции и документация контрактов после `TASK-114` + `TASK-115`.

## Интеграционные сценарии (Ключевые Shared Hooks+Utils Flows)

### SHU-I1 - Settings route keeps shared theme/language hooks wiring stable
- Маршрут: `/settings`
- Шаги:
  1. Открыть `src/pages/dashboard/settings/SettingsPage.tsx`.
  2. Проверить theme and language state still come from `useTheme` and `useLanguage`.
  3. Проверить app provider contract still uses shared `ThemeProviderContext`.
- Ожидается:
  - settings page consumes `useLanguage` and `useTheme` from `@/shared/hooks`;
  - `ThemeProvider` provides `ThemeProviderContext` from shared hook contract;
  - `useTheme` guard still throws when hook is used outside provider.

### SHU-I2 - Meetings/projects/help-center pages keep responsive and in-view hook contracts
- Маршруты: `/meetings`, `/projects/:id`, `/help-center`
- Шаги:
  1. Открыть `MeetingsPage` and verify `useDebounceValue`, `useIntersectionObserver`, `useIsMobile` wiring.
  2. Открыть `ProjectDetailsPage` and verify infinite-scroll observer path with `isTarget.wrap(...)`.
  3. Открыть `HelpCenterView` and `DashboardPageHeader` and verify mobile behavior still resolves through shared `useIsMobile`.
- Ожидается:
  - meeting list keeps debounced search and intersection-based pagination through shared hooks;
  - project details keeps shared observer + wrapped scroll root contract;
  - mobile-only branches in help-center/dashboard header still depend on shared hooks.

### SHU-I3 - Meeting create/upload/settings flows keep deferred reset contract
- Маршруты: `/meetings/create`, `/meetings/upload`, `/meetings/:id` (settings dialog)
- Шаги:
  1. Открыть meeting create/upload/settings page models.
  2. Проверить each flow imports `useDeferredReset` from `@/shared/hooks`.
  3. Проверить `scheduleReset` remains the shared trigger before close/back navigation.
- Ожидается:
  - create/upload/settings models compose deferred cleanup via one shared hook contract;
  - reset scheduling remains explicit and centralized (`scheduleReset`, `performImmediateReset`, optional `cancelScheduledReset`);
  - no duplicated ad-hoc reset-on-unmount logic appears in page flows.

### SHU-I4 - Profile avatar loading keeps shared hook-to-hook composition stable
- Маршруты: `/settings` and protected dashboard shell avatar
- Шаги:
  1. Открыть `useProfileUser` and verify avatar path uses generated current-user query options plus shared `useImage` + avatar cache utils.
  2. Открыть `useImage` and verify it delegates request lifecycle to shared `useQuery`.
  3. Открыть `useQuery` and verify S2 decomposition modules remain in use.
- Ожидается:
  - `useProfileUser` composes `getApiV1AuthUsersMeQueryOptions(kubbAuthClientConfig)` with `useQuery`, then overlays `useImage` and `avatarCache` helpers without route-level branching;
  - `useImage` keeps `keys`/`enabled` contracts and delegates async state to custom `useQuery`;
  - `useQuery` keeps module boundaries (`query-data`, `query-retry`, `query-request-action`, `query-refetch-interval`).

### SHU-I5 - Shared utils remain stable in company/project/meeting view models
- Маршруты: `/company`, `/projects/:id`, `/meetings/:id`
- Шаги:
  1. Проверить `formatParticipantsText` usage in company and meeting pages.
  2. Проверить `sanitizeAvatar` usage in company/project/meeting mappings.
  3. Проверить `isTarget.wrap` and style helper `cn` usage remain centralized.
- Ожидается:
  - participant text formatting remains centralized in `src/shared/utils/participants.ts`;
  - avatar normalization remains centralized in `src/shared/utils/sanitizeAvatar/sanitizeAvatar.ts` and reused across company/projects/meetings/participants paths;
  - project scroll observer root adapter remains centralized in `isTarget`;
  - common UI helpers continue to be consumed from `@/shared/utils` without feature-local duplicates.

### SHU-I6 - Public barrels and S3 artifact keep contracts explicit after S1+S2
- Маршруты: module-wide
- Шаги:
  1. Проверить stable exports in `src/shared/hooks/index.ts` and `src/shared/utils/index.ts`.
  2. Record before/after integration delta for `TASK-114/115 -> TASK-116`.
  3. Привязать automated evidence and residual risks in one S3 checklist artifact.
- Ожидается:
  - shared barrels keep explicit public API for key consumers across app/pages/features;
  - integration checklist consolidates S1 boundary + S2 decomposition outcomes;
  - residual risks and verification artifacts are visible in one place.

## Локальные контракты и инварианты (`src/shared/hooks/** + src/shared/utils/**`)

- `SHU-C1`: settings and theme infrastructure use the shared theme context contract (`ThemeProviderContext`, `useTheme`) without app-internal context duplication.
- `SHU-C2`: responsive and intersection behaviors on key pages rely on shared hooks (`useIsMobile`, `useIntersectionObserver`, `useDebounceValue`).
- `SHU-C3`: meeting create/upload/settings flows delegate delayed cleanup to shared `useDeferredReset` contract.
- `SHU-C4`: avatar loading chain remains `useProfileUser -> generated current-user query options -> useImage -> useQuery` with shared `avatarCache` helpers.
- `SHU-C5`: key formatting/utility behaviors stay centralized in shared utils (`formatParticipantsText`, `sanitizeAvatar`, `isTarget`, `cn`) and consumed through shared entrypoints.
- `SHU-C6`: public barrels `src/shared/hooks/index.ts` and `src/shared/utils/index.ts` remain stable integration boundaries for upper layers.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-114/115` baseline) | После (`TASK-116`) |
|---|---|---|
| Integration visibility | Boundary and decomposition checks were split between S1/S2 artifacts | Unified S3 checklist captures cross-page integration for shared hooks+utils |
| Theme/profile/query chain confidence | `useTheme` and `useQuery` internals were stabilized but integration narrative was implicit | Explicit scenario coverage links settings theme, generated current-user query options, profile avatar chain, and query submodules |
| Meeting flow cleanup contract | `useDeferredReset` usage existed in multiple meeting flows without one S3 registry | Deferred-reset integration points are documented and regression-covered together |
| Shared utils consumption | Utility usage across company/projects/meetings was distributed and not summarized | S3 artifact centralizes utility invariants and key route-level usage contracts, including shared `sanitizeAvatar` |

## Доказательная база (автотесты)

- `tests/shared/task-114-shared-hooks-utils-boundary.test.ts`
- `tests/shared/task-115-shared-hooks-utils-internal-decomposition.test.ts`
- `tests/shared/task-116-shared-hooks-utils-integration-contract.test.ts`
- `tests/docs/shared/task-116-shared-hooks-utils-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for viewport transitions (`useIsMobile`) and observer timing (`useIntersectionObserver`) on real devices.
- `matchMedia` and scroll observer behavior can differ across browsers and may require periodic smoke checks after dependency upgrades.
- i18n/localStorage side effects (`useLanguage`, theme/language persistence) depend on client environment policies and should be validated in staging.
