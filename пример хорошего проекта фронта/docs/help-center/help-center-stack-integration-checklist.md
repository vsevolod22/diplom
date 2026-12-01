# Help Center stack интеграционный чек-лист

- Дата: 2026-03-27
- Область: `src/features/help-center/**` + key integration entrypoints in `src/pages/dashboard/help-center/**` and dashboard sidebar help action (`src/app/providers/layout/**`).
- Ограничения: без изменений UX/DOM/layout; artifact синхронизирован после runtime-волн `TASK-241`…`TASK-248` и contract-sync `TASK-249`.

## Интеграционные сценарии (Help Center Stack)

### HELPSTACK-I1 — Dashboard route, page entrypoint and sidebar help action keep stable Help Center wiring
- Маршрут: `/help-center`
- Шаги:
  1. Открыть dashboard routes and pages registry.
  2. Проверить help-center route points to `HelpCenterPage`.
  3. Проверить sidebar footer help action still routes to `/help-center`.
- Ожидается:
  - `DASHBOARD_ROUTES.helpCenter` keeps `path: '/help-center'` and `element: <HelpCenterPage />`;
  - dashboard pages index lazily exports `HelpCenterPage`;
  - `LayoutSidebar` keeps stable help action routing (`navigate('/help-center')`).

### HELPSTACK-I2 — Help center page keeps explicit page-level current-user projection and feature public API contract
- Маршрут: `/help-center`
- Шаги:
  1. Открыть `HelpCenterPage`.
  2. Проверить page reads current user through `useCurrentUser` from `@/features/auth` and performs the tiny page-local projection inline.
  3. Проверить feature composition stays via public `@/features/help-center` entrypoint.
- Ожидается:
  - `HelpCenterPage` imports `HelpCenterView` from `@/features/help-center`;
  - `HelpCenterPage` resolves current user via `useCurrentUser` and builds `currentUser` as plain page data;
  - page contract stays `HelpCenterView currentUser={currentUser}` without direct auth coupling in feature runtime.

### HELPSTACK-I3 — HelpCenterView keeps FAQ/search/support orchestration stable on desktop and mobile
- Маршрут: `/help-center`
- Шаги:
  1. Открыть Help Center and enter FAQ search query.
  2. Инициировать support modal from header action.
  3. Проверить, что responsive shell decision остается внутри `SupportModal`, а не в page/view слое.
- Ожидается:
  - FAQ flow stays delegated to `localizeHelpCenterFaqTopics`, `filterHelpCenterFaqTopics`, `hasHelpCenterFaqResults`, while local FAQ data is read directly from `HELP_CENTER_FAQ_TOPICS` without faux API/query indirection;
  - `HelpCenterSearch` remains controlled by `searchValue`;
  - `SupportModal` receives `currentUser` from page-level contract;
  - `HelpCenterView` no longer owns mobile/dialog branching; responsive shell stays inside `SupportModal`.

### HELPSTACK-I4 — Support modal and hook keep S2/S7 decomposition contracts (`form-state` + `submit-boundary`)
- Маршрут: feature runtime (`SupportModal`, `use-support-request`)
- Шаги:
  1. Открыть support modal and verify form rendering path.
  2. Проверить hook composes bounded form and submit owners.
  3. Проверить submit success/error lifecycle remains centralized.
- Ожидается:
  - `SupportModal` delegates form rendering to `SupportModalForm` for both desktop/mobile shells and reads modal visibility only from the flow store;
  - `use-support-request` composes `use-support-request-form` и `use-support-request-submit`, не забирая transport mapping обратно в UI hook;
  - submit lifecycle remains `submit -> toast -> close/reset` with shared helper contracts.

### HELPSTACK-I5 — Support request transport and form invariants keep stable ticket submission contract
- Маршрут: feature runtime (`model/mutations.ts`, `model/submit.ts`, `SupportModalForm`)
- Шаги:
  1. Проверить payload normalization в submit boundary.
  2. Проверить endpoint and HTTP method.
  3. Проверить file upload constraints and submit button validity guard in form.
- Ожидается:
  - submit boundary keeps `tema`, `position`, `content`, optional `ticket_id`, normalized `files[]`, `work_email`, `company`;
  - network contract remains a thin wrapper around generated Kubb `usePostApiV1Ticket(kubbAuthHookClientOptions)` for `POST /api/v1/ticket/`, without extra local mutation-options surface;
  - form keeps single-file upload limit (`MAX_ATTACHMENT_SIZE_MB`) and submit disabled gate on invalid/submitting state.

### HELPSTACK-I6 — S1 boundary isolation and S2 decomposition guarantees remain integration-safe after refactor
- Маршрут: `src/features/help-center/**` + page adapter runtime
- Шаги:
  1. Проверить direct auth import remains isolated to page-level adapter.
  2. Проверить feature public API exports for page/runtime consumers remain explicit.
  3. Проверить no rollback of `TASK-165/166` contracts in help-center stack.
- Ожидается:
  - `src/features/help-center/**` has no direct `@/features/auth` imports;
  - `HelpCenterPage` remains the single auth bridge in page layer through the auth public API;
  - `src/features/help-center/index.ts` stays intentionally narrow and exposes only `HelpCenterView`, while `SupportModal`, FAQ constants and form modules remain feature-internal.

## Post-refactor contract layer (`TASK-249`)

- `Zustand flow ownership`: `model/store.ts` and `model/selectors.ts` own only `isSupportOpen`, `supportEntryPoint`, `openSupport`, `closeSupport`.
- `FAQ/view ownership`: `HelpCenterView` reads `HELP_CENTER_FAQ_TOPICS` directly, keeps `searchValue` local and does not recreate a faux query layer.
- `RHF + Zod boundary`: `model/schema.ts`, `model/form/support-form.control.ts`, `use-support-request-form.ts` and `SupportModalForm.tsx` own form values, validation, file field and submit readiness.
- `Kubb submit boundary`: `model/submit.ts` and `model/mutations.ts` stay the only place where the generated `/api/v1/ticket/` contract is normalized and submitted.
- `Public API`: `src/features/help-center/index.ts` exports only `HelpCenterView`; cleanup from `TASK-248` stays part of the contract.

## Локальные контракты и инварианты (`src/features/help-center/**` + `src/pages/dashboard/help-center/**`)

- `HELPSTACK-C1`: `/help-center` routing remains stable across dashboard routes, lazy page registry and sidebar help action.
- `HELPSTACK-C2`: page-level `currentUser` contract is resolved in `HelpCenterPage` via `useCurrentUser` and passed to feature as plain data.
- `HELPSTACK-C3`: `HelpCenterView` keeps FAQ localization/search + support modal orchestration without route-specific side effects and without owning responsive modal branching.
- `HELPSTACK-C4`: `SupportModal` + flow store keep one source of truth for support surface visibility; RHF field state does not leak into Zustand.
- `HELPSTACK-C5`: support submit/file workflow remains delegated to feature-local boundaries (`support-request-file-state`, `model/schema.ts`, `model/submit.ts`, `model/mutations.ts`).
- `HELPSTACK-C6`: feature boundary remains explicit: no direct auth coupling inside `src/features/help-center/**`; public API stays stable and intentionally narrow for integration consumers.

## Дельта контрактов (до/после refactor-track)

| Сценарий | До (`pre TASK-241…248`) | После (`TASK-249`) |
|---|---|---|
| Flow/store ownership | Store refactor landed in code, but stack checklist did not declare the post-refactor owner boundary explicitly | Stack checklist now fixes Zustand as coarse-grained modal flow only and prevents shadow form/server state |
| Form/runtime ownership | RHF decomposition existed across hooks/components, but artifact still described stack mostly through older wave framing | Stack checklist now ties `SupportModal`, `use-support-request-*` and `SupportModalForm` to one RHF + Zod boundary |
| Submit contract | Generated ticket hook and submit normalization were already live, but checklist did not point to the new thin wrapper | Stack checklist now documents the generated-hook wrapper and one-time transport normalization as canonical boundary |
| Regression evidence | Earlier artifacts were enough for the original wave, but not for the new ownership map | Evidence list now includes post-refactor matrix/store/form/type-extraction guards alongside stack integration tests |

## Доказательная база (автотесты)

- `tests/features/help-center/task-165-help-center-stack-boundary.test.ts`
- `tests/features/help-center/task-166-help-center-stack-internal-decomposition.test.ts`
- `tests/features/help-center/task-167-help-center-stack-integration-contract.test.ts`
- `tests/features/help-center/task-196-help-center-ui-types-extraction.test.ts`
- `tests/features/help-center/task-241-help-center-execution-matrix.test.ts`
- `tests/features/help-center/task-242-help-center-flow-store.test.ts`
- `tests/features/help-center/task-246-help-center-form-boundary.test.ts`
- `tests/features/help-center/model/api/use-submit-support-request.test.ts`
- `tests/docs/help-center/task-167-help-center-stack-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for mobile vs desktop modal behavior (focus management, keyboard navigation, back button handling).
- Backend validation/error payload variants for `/api/v1/ticket/` still require staging verification beyond source-level contract checks.
- Translation/content consistency for support labels, FAQ text and validation messages remains a localization QA risk.
