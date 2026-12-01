# Help Center интеграционный чек-лист

- Дата: 2026-03-27
- Область: `src/features/help-center/**` + key integration points on `/help-center` and dashboard sidebar help-entry action.
- Ограничения: без изменений UX/DOM/layout; artifact синхронизирован после runtime-волн `TASK-241`…`TASK-248` и contract-sync `TASK-249`.

## Интеграционные сценарии (Ключевые Help Center Flows)

### HELP-I1 - Dashboard route and page entrypoint keep Help Center wiring stable
- Маршрут: `/help-center`
- Шаги:
  1. Открыть dashboard router config and page registry.
  2. Проверить route->page binding for Help Center.
  3. Проверить sidebar "help" action navigation target.
- Ожидается:
  - `DASHBOARD_ROUTES.helpCenter` points to `path: '/help-center'` and `element: <HelpCenterPage />`;
  - dashboard pages index lazily exports `HelpCenterPage`;
  - `HelpCenterPage` composes `HelpCenterView` from `@/features/help-center` public API;
  - sidebar footer action `help` navigates to `/help-center`.

### HELP-I2 - Help Center view keeps FAQ localization/search contracts and support entrypoint
- Маршрут: `/help-center`
- Шаги:
  1. Открыть Help Center screen.
  2. Enter FAQ search query and check filtered list.
  3. Инициировать support button from page header.
- Ожидается:
  - `HelpCenterView` reads FAQ directly from `HELP_CENTER_FAQ_TOPICS` and localizes/filter topics via `localizeHelpCenterFaqTopics`, `filterHelpCenterFaqTopics`, `hasHelpCenterFaqResults`;
  - search input is wired through `HelpCenterSearch` with controlled `searchValue`;
  - FAQ list renders topic sections + `FAQAccordion`, with explicit empty fallback state;
  - header contact action opens `SupportModal`.

### HELP-I3 - Support modal keeps desktop/mobile shell behavior and single source of form rendering
- Маршруты: `/help-center` (desktop + mobile runtime variants)
- Шаги:
  1. Открыть support modal from Help Center.
  2. Проверить desktop dialog shell.
  3. Проверить mobile fullscreen-like branch and close behavior.
- Ожидается:
  - `SupportModal` consumes `useSupportRequest`, `selectHelpCenterIsSupportOpen`, `selectHelpCenterSupportEntryPoint`, `selectHelpCenterCloseSupport` и delegates UI to `SupportModalForm`;
  - mobile path returns `DashboardPageLayout` + `DashboardPageHeader` only when `open === true`;
  - desktop path renders `Dialog` + `DialogContent`;
  - close contract is centralized via `onOpenChange(false)` callback and `closeSupport()` action from feature-local Zustand store.

### HELP-I4 - Support request hook keeps submit lifecycle and file guard orchestration stable
- Маршрут: feature runtime (`use-support-request`)
- Шаги:
  1. Initialize support request state with current user data.
  2. Attach/reject file and observe guard handling.
  3. Отправить form and observe success/failure branch.
- Ожидается:
  - `use-support-request` only composes bounded `use-support-request-form` and `use-support-request-submit` owners;
  - position prefill is derived through schema/default-values boundary instead of ad-hoc runtime sync;
  - file selection/reject handling goes through `pickSupportRequestFile`, `isSupportRequestFileTooLarge`, `normalizeSupportRequestFileRejectMessage`;
  - success path: submit -> success toast -> close modal -> clear draft;
  - failure path: error toast with fallback message.

### HELP-I5 - Support ticket transport contract keeps generated mutation boundary and endpoint invariants
- Маршрут: feature runtime (`model/mutations.ts`, `model/submit.ts`)
- Шаги:
  1. Build payload from form state.
  2. Call submit mutation.
  3. Проверить endpoint/method and optional file behavior.
- Ожидается:
  - submit boundary maps `tema`, `position`, `content`, optional `ticket_id`, single-file UI и current-user snapshot в transport request с `files[]`, `work_email`, `company`;
  - submit mutation delegates to generated Kubb hook `usePostApiV1Ticket(kubbAuthHookClientOptions)` for `POST /api/v1/ticket/` through thin `useSupportRequestMutation` wrapper;
  - mutation result flows back through thin `submitSupportRequest` wrapper without inline `FormData` drift.

### HELP-I6 - Feature boundaries remain explicit after S1+S2 and are safe for integration consumers
- Маршруты: feature integration entrypoints
- Шаги:
  1. Проверить public exports in `src/features/help-center/index.ts`.
  2. Проверить form/upload modules keep local adapters/contracts.
  3. Проверить no deep-import leakage to foreign feature internals.
- Ожидается:
  - `index.ts` keeps a narrow public contract and exports only `HelpCenterView` for the page entrypoint;
  - support upload UI uses local formatter adapter (`format-file-size-label`);
  - `src/features/help-center/**` keeps boundary invariant from `TASK-099`: no deep imports from internal modules of other features.

## Post-refactor contract layer (`TASK-249`)

- `Zustand`: `useHelpCenterFlowStore` owns only coarse-grained support flow state (`isSupportOpen`, `supportEntryPoint`, `openSupport`, `closeSupport`).
- `RHF + Zod`: `SupportFormSchema` + `useSupportForm` own `ticket_id`, `tema`, `position`, `content`, `file`, full `defaultValues`, prefill, validation and submit lifecycle.
- `Kubb submit boundary`: `prepareSupportRequestMutationRequest` + `useSupportRequestMutation` bridge single-file UI to generated ticket transport contract once, including `work_email`, `company` and `files[]`.
- `Public API`: `src/features/help-center/index.ts` stays intentionally narrow and exports only `HelpCenterView`; FAQ constants, store, form and mutation modules remain feature-internal.

## Локальные контракты и инварианты (`src/features/help-center/**`)

- `HELP-C1`: `src/features/help-center/index.ts` remains the single public boundary for page-level Help Center composition.
- `HELP-C2`: `HelpCenterView` keeps FAQ localization/search orchestration through `model/modules/help-center-faq-topics`.
- `HELP-C3`: `useHelpCenterFlowStore` keeps only modal/open entrypoint orchestration and does not mirror RHF fields, uploaded file, `isSubmitting` or server payloads.
- `HELP-C4`: `SupportModal` keeps one form renderer (`SupportModalForm`) shared between desktop/mobile shells, while `useSupportRequest` stays a thin composition hook over bounded form/submit owners.
- `HELP-C5`: `model/schema.ts`, `model/submit.ts` and `model/mutations.ts` keep transport contract `POST /api/v1/ticket/` and deterministic payload normalization without faux API wrappers.
- `HELP-C6`: boundary invariant from `TASK-099` stays active: no deep imports from foreign feature internals inside `src/features/help-center/**`, and no extra root exports beyond `HelpCenterView`.

## Дельта контрактов (до/после refactor-track)

| Сценарий | До (`pre TASK-241…248`) | После (`TASK-249`) |
|---|---|---|
| Flow ownership | Support open/close behavior was already refactored, but docs still described it mostly as shell behavior | Checklist explicitly fixes Zustand ownership for `isSupportOpen` / `supportEntryPoint` and keeps FAQ/search/file state out of the store |
| Form boundary | RHF + Zod split existed in code, but checklist did not call out full `defaultValues`/prefill/schema ownership | Checklist now treats `SupportFormSchema` + `useSupportForm` as the single form boundary |
| Submit transport | Generated Kubb bridge already lived in `model/submit.ts` / `model/mutations.ts`, but docs still referenced older transport wording | Checklist now points to the thin generated-hook wrapper and one-time `files[]` / `work_email` / `company` normalization |
| Public surface | Cleanup narrowed the public API, but the artifact did not state that explicitly as a contract | Checklist now fixes `HelpCenterView` as the only root export and keeps store/form/mutation modules internal |

## Доказательная база (автотесты)

- `tests/features/help-center/task-099-help-center-boundary.test.ts`
- `tests/features/help-center/task-100-help-center-internal-decomposition.test.ts`
- `tests/features/help-center/task-101-help-center-integration-contract.test.ts`
- `tests/features/help-center/task-241-help-center-execution-matrix.test.ts`
- `tests/features/help-center/task-242-help-center-flow-store.test.ts`
- `tests/features/help-center/task-246-help-center-form-boundary.test.ts`
- `tests/features/help-center/model/api/use-submit-support-request.test.ts`
- `tests/docs/help-center/task-101-help-center-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for mobile vs desktop modal UX nuances (focus management, back navigation, keyboard interactions).
- Backend validation/error payload variants for `/api/v1/ticket/` require staging-level verification beyond source-level contracts.
- Translation completeness/content quality across all FAQ/support keys remains a data/content risk and needs periodic localization QA.
