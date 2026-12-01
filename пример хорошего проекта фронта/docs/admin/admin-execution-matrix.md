# Internal Admin Panel Execution Matrix

> Обновлено: 2026-04-04.
> Артефакт закрывает `TASK-ADMIN-001` и фиксирует reference zones, reuse-кандидатов, boundary verdicts, canonical OpenAPI/Kubb contracts и явные backend gaps для internal admin-panel.
> Flow-by-flow contract register с verdicts `reuse generated` / `extend OpenAPI` / `temporary boundary owner` вынесен в `docs/admin/admin-backend-contract-register.md`.

## 1. Scope и anti-goals

- Admin-panel остается отдельной feature-зоной: будущий runtime scope — `src/pages/admin/**` + `src/features/admin/**`.
- `src/app/**` и `src/shared/**` разрешены как shell/shared owners; `src/features/company/**`, `src/features/help-center/**`, `src/features/dashboard/**`, `src/pages/dashboard/settings/**` — только reference zones.
- Прямые runtime imports `admin -> company/help-center/dashboard/...` запрещены; если общий leaf-модуль реально нужен обеим сторонам, он сначала поднимается в `src/shared/**` или остается admin-local.
- Route/page layer должен оставаться thin; screen assembly принадлежит feature entry; TanStack Query/Kubb владеют server state; RHF + Zod владеют form state; Zustand допускается только для coarse-grained flow state.
- Generated Kubb/OpenAPI artifacts не редактируются вручную и остаются canonical transport/query/schema source.

## 2. Reference zones matrix

### 2.1 Layout + router shell

**Verified files**

- `src/app/providers/layout/Layout.tsx`
- `src/app/providers/layout/LayoutSidebar/LayoutSidebar.tsx`
- `src/app/providers/layout/LayoutSidebar/sidebarConfig.ts`
- `src/app/providers/layout/LayoutSidebar/model/modules/sidebar-link-sections.ts`
- `src/app/providers/router/RouterProvider.tsx`
- `src/app/providers/router/routes/routes.tsx`

**What is proven**

- `HomeLayout` уже держит общий project shell: `SidebarProvider`, `LayoutSidebar`, `LayoutHeader`, `Outlet`.
- `LayoutSidebar` хранит только sidebar rendering/orchestration и локальный nav config; это reference для menu-item shape, а не admin-ready navigation source.
- Router layer уже показывает правильную thin composition: guards/layout снаружи, route objects внутри, screen ownership ниже по дереву.

**Admin verdict**

- Admin route namespace должен жить рядом с текущими dashboard routes и reuse-ить текущий shell из `src/app/**`, а не строить отдельный layout fork.
- Для admin navigation нужен отдельный admin-local sidebar config или bounded extraction примитивов в `src/shared/**`; импорт пользовательского `sidebarConfig.ts` в admin запрещен.
- Page/router слой admin не должен владеть query orchestration, form lifecycle или screen-specific dialogs.

### 2.2 Dashboard shell primitives

**Verified files**

- `src/features/dashboard/modules/index.ts`
- `src/shared/ui/DashboardShell/DashboardPageLayout.tsx`
- `src/shared/ui/DashboardShell/DashboardPageHeader.tsx`

**What is proven**

- `src/features/dashboard/**` уже сведена к thin re-export над `src/shared/ui/DashboardShell/**`.
- Паттерн bounded extraction уже состоялся: общие page-shell leaves живут в shared, а не в feature runtime.

**Admin verdict**

- Admin screens могут опираться на `src/shared/ui/DashboardShell/**` напрямую или через новый admin-local composition layer.
- Импорт runtime-кода из `src/features/dashboard/**` в admin не нужен и запрещен как feature-to-feature связь без добавочной ценности.

### 2.3 Company ownership reference

**Verified files**

- `src/pages/dashboard/company/CompanyPage.tsx`
- `src/features/company/modules/CompanyPageFeature/CompanyPageFeature.tsx`
- `src/features/company/model/store/use-company-page-flow-store.ts`
- `src/features/company/model/form/company-member-form.ts`
- `src/features/company/model/api/use-company-details.ts`
- `src/features/company/model/mappers/company-member.mappers.ts`

**What is proven**

- Route page уже остается thin wrapper над `CompanyPageFeature`.
- Feature entry держит screen assembly, query branching, dialog mounting и cleanup flow.
- Zustand store хранит только tab/dialog/delete-confirm flow state.
- RHF + Zod boundary живет локально в feature form schema.
- Query layer уже стартует от generated Kubb hooks, но дополнительно компенсирует слабый `CompanyDTO.members` runtime normalizer-ом.

**Admin verdict**

- Admin companies/company-detail flow должен повторять ownership pattern `thin page -> feature entry -> local form/query/store`, но быть реализован внутри `src/features/admin/companies/**`.
- Текущий `/company` остается self-service screen пользователя своей компании; превращать `features/company` в admin shared runtime module нельзя.
- Если admin и self-service реально захотят разделить leaf primitive, extraction сначала делается в `src/shared/**`; прямой import `features/admin -> features/company` запрещен.

### 2.4 Help-center support reference

**Verified files**

- `src/pages/dashboard/help-center/HelpCenterPage.tsx`
- `src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx`
- `src/features/help-center/modules/SupportModal/SupportModalForm.tsx`
- `src/features/help-center/model/form/support-request-form.ts`
- `src/features/help-center/model/api/mutations.ts`
- `src/features/help-center/model/store/store.ts`

**What is proven**

- Page-level wrapper только адаптирует current-user snapshot и передает его в feature.
- RHF boundary опирается на generated `bodyTicketRoutingRouterTicketSchema` и держит editable form values локально.
- Support mutation уже использует generated Kubb contract для `POST /api/v1/ticket/`.
- Zustand store ограничен coarse modal open/close flow и не зеркалит server/form state.

**Admin verdict**

- Admin support inbox/detail/status должен быть отдельным contract owner-ом внутри `src/features/admin/support/**`.
- Разрешен только reference reuse proven patterns: form boundary, attachment UX, modal shell split, error mapping.
- Прямой runtime import `features/help-center` в admin support запрещен; условные ветки `if (isAdmin)` внутри help-center тоже запрещены.

### 2.5 Settings section-composition reference

**Verified files**

- `src/pages/dashboard/settings/SettingsPage.tsx`
- `src/pages/dashboard/settings/modules/UpdateUserSection.tsx`
- `src/pages/dashboard/settings/model/form/settings-form.ts`

**What is proven**

- Settings page показывает section-by-section assembly с sidebar/anchor navigation и локальными UI blocks.
- `UpdateUserSection` умеет маппить server validation обратно в RHF через `setError(...)`.
- Settings form уже использует externally-driven `values` + `keepDirtyValues`, но сама страница остается page-owned и не является admin runtime source.

**Admin verdict**

- Links registry и часть admin detail screens могут повторить section/sidenav composition как bounded extraction или admin-local shell.
- Нельзя импортировать `SettingsPage`, его sections или hooks напрямую в admin runtime.
- Если section-shell понадобится двум workspace, поднимать нужно только neutral shared primitive, а не page-level orchestration.

### 2.6 OpenAPI/Kubb contract owner

**Verified files**

- `src/shared/api/schema/main.yaml`
- `src/shared/api/kubb/index.ts`

**What is proven**

- Companies CRUD, company users, ticket create и meetings list уже описаны в OpenAPI и сгенерированы в Kubb.
- Generated hooks/query keys уже доступны для canonical cache identity и transport typing.
- Для части admin needs contract отсутствует или остается weak/incomplete, поэтому gap должен закрываться в OpenAPI/Kubb или в одном явном API boundary owner-е.

**Admin verdict**

- Любой новый admin server-state flow должен стартовать от OpenAPI/Kubb.
- Если backend еще не готов, временный `MSW` допустим только поверх заранее согласованного draft contract и не должен становиться параллельным источником истины.

## 3. Admin workspace matrix

### 3.1 Overview workspace

- **Reference owners:** `src/app/providers/layout/**`, `src/app/providers/router/**`, `src/shared/ui/DashboardShell/**`.
- **Reuse candidates:** `HomeLayout`, `LayoutHeader`, shared dashboard shell primitives, menu-item shape как inspiration only.
- **Boundary verdict:** `src/pages/admin/overview` должен быть thin wrapper над `src/features/admin/overview`; feature entry владеет assembly, а query layer строится на generated Kubb artifacts или agreed mock contract.
- **Direct boundary bans:** нельзя импортировать `src/features/dashboard/**`, нельзя переиспользовать пользовательский `sidebarConfig.ts` как runtime source, нельзя собирать giant `useAdminDashboard` с layout/query/filter/dialog обязанностями.
- **Canonical contracts already available:** только частичные ingredient-contracts — `GET /api/v1/company/` и `GET /api/v1/meeting/` для списков/счетчиков после явной projection.
- **Explicit gaps:** aggregated overview endpoint для companies/meetings/token status; deterministic Grafana link или server-provided builder; admin-only aggregate freshness rules/query keys.

### 3.2 Companies registry + company detail workspace

- **Reference owners:** `src/features/company/**` для ownership model, `src/pages/dashboard/settings/**` как reference для section composition.
- **Reuse candidates:** thin route wrapper pattern, feature entry assembly, flow-only Zustand store, RHF + Zod form boundary, server-error-to-RHF mapping.
- **Boundary verdict:** registry/detail/edit flows должны жить в `src/features/admin/companies/**`; generated Kubb contracts остаются canonical для companies CRUD и company-user operations.
- **Direct boundary bans:** нельзя импортировать `CompanyPageFeature`, `CompanyOverviewSection`, company dialogs, company store или company mappers в admin runtime.
- **Canonical contracts already available:**
  - companies CRUD — `GET /api/v1/company/`, `POST /api/v1/company/`, `GET/PATCH/DELETE /api/v1/company/{company_id}/`;
  - company users — `GET /api/v1/company-user/{company_id}/`, `POST /api/v1/company-user/{company_id}/add-users/`, `PATCH/DELETE /api/v1/company-user/{company_id}/{user_id}/`;
  - adjacent integration reads — `GET /api/v1/company/{company_id}/provider/`, `GET /api/v1/cred/{provider}/exists/`.
- **Explicit gaps:** company tags/comments contract; company logo field/upload contract in canonical DTOs; normalized participant import validation result with row-level statuses/conflicts; stronger `CompanyUserDTO`/`CompanyDTO.members` shape for admin detail editing; Grafana link contract for company analytics context.

### 3.3 Support inbox workspace

- **Reference owners:** `src/features/help-center/**`.
- **Reuse candidates:** attachment UX, modal/form split, generated ticket mutation usage, RHF error mapping, flow-only Zustand modal state.
- **Boundary verdict:** `src/features/admin/support/**` должен стать отдельным owner-ом inbox/list/detail/status/filter scenarios.
- **Direct boundary bans:** нельзя расширять `features/help-center` условными ветками под admin inbox; нельзя импортировать `HelpCenterView` или `SupportModal` в admin runtime.
- **Canonical contracts already available:** только `POST /api/v1/ticket/` для create-ticket flow.
- **Explicit gaps:** support inbox list endpoint; support detail endpoint; ticket status transition/update endpoint; server-side filters by company/date/status/owner; queryable unread or SLA aggregates, если они нужны overview/support workspace.

### 3.4 Links registry workspace

- **Reference owners:** `src/pages/dashboard/settings/**` для section-driven layout и `src/app/providers/layout/**` для placement inside shared shell.
- **Reuse candidates:** settings-like sections, anchor/sidebar composition, shared dashboard shell.
- **Boundary verdict:** links registry должен быть реализован как отдельный admin-local feature; если section shell понадобится повторно, extraction идет в `src/shared/**`, а не в `pages/dashboard/settings/**`.
- **Direct boundary bans:** нельзя импортировать `SettingsPage`/`SettingsSidebar`/`UpdateUserSection` в admin runtime; нельзя хранить links registry как hardcoded local array в page component после фиксации draft contract.
- **Canonical contracts already available:** отсутствуют.
- **Explicit gaps:** links registry CRUD; canonical DTO/schema для link item, category, ordering, visibility, audit metadata; admin mutation/update/delete semantics.

## 4. Canonical contract inventory available today

### 4.1 Companies CRUD

- OpenAPI paths in `src/shared/api/schema/main.yaml`: `GET /api/v1/company/`, `POST /api/v1/company/`, `GET/PATCH/DELETE /api/v1/company/{company_id}/`.
- Generated Kubb hooks in `src/shared/api/kubb/index.ts`: `useGetApiV1Company`, `usePostApiV1Company`, `useGetApiV1CompanyCompanyId`, `usePatchApiV1CompanyCompanyId`, `useDeleteApiV1CompanyCompanyId`.

### 4.2 Company users

- OpenAPI paths in `src/shared/api/schema/main.yaml`: `GET /api/v1/company-user/{company_id}/`, `POST /api/v1/company-user/{company_id}/add-users/`, `PATCH/DELETE /api/v1/company-user/{company_id}/{user_id}/`.
- Generated Kubb hooks in `src/shared/api/kubb/index.ts`: `useGetApiV1CompanyUserCompanyId`, `usePostApiV1CompanyUserCompanyIdAddUsers`, `usePatchApiV1CompanyUserCompanyIdUserId`, `useDeleteApiV1CompanyUserCompanyIdUserId`.

### 4.3 Ticket create

- OpenAPI path in `src/shared/api/schema/main.yaml`: `POST /api/v1/ticket/`.
- Generated Kubb hooks in `src/shared/api/kubb/index.ts`: `usePostApiV1Ticket`.

### 4.4 Meetings list

- OpenAPI path in `src/shared/api/schema/main.yaml`: `GET /api/v1/meeting/`.
- Generated Kubb hooks in `src/shared/api/kubb/index.ts`: `useGetApiV1Meeting`.

## 5. Explicit backend gap register

- Overview aggregates.
- Support inbox/detail/status/filter contract.
- Links registry CRUD.
- Company tags/comments.
- Grafana link or deterministic server-side builder.
- Company logo field/upload in canonical company DTO/schema.
- Participant import validation result with row-level statuses/conflicts.
- Stronger member transport shape for company detail (`CompanyUserDTO` / `CompanyDTO.members`).

## 6. Verification appendix

Матрица выборочно сверена с реальным кодом и контрактами минимум по следующим файлам:

- `src/app/providers/layout/Layout.tsx`
- `src/app/providers/layout/LayoutSidebar/LayoutSidebar.tsx`
- `src/app/providers/layout/LayoutSidebar/sidebarConfig.ts`
- `src/app/providers/router/RouterProvider.tsx`
- `src/app/providers/router/routes/routes.tsx`
- `src/shared/ui/DashboardShell/DashboardPageLayout.tsx`
- `src/shared/ui/DashboardShell/DashboardPageHeader.tsx`
- `src/features/company/modules/CompanyPageFeature/CompanyPageFeature.tsx`
- `src/features/company/model/store/use-company-page-flow-store.ts`
- `src/features/company/model/form/company-member-form.ts`
- `src/features/company/model/api/use-company-details.ts`
- `src/features/company/model/mappers/company-member.mappers.ts`
- `src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx`
- `src/features/help-center/modules/SupportModal/SupportModalForm.tsx`
- `src/features/help-center/model/form/support-request-form.ts`
- `src/features/help-center/model/api/mutations.ts`
- `src/pages/dashboard/settings/SettingsPage.tsx`
- `src/pages/dashboard/settings/modules/UpdateUserSection.tsx`
- `src/pages/dashboard/settings/model/form/settings-form.ts`
- `src/shared/api/schema/main.yaml`

## 7. Final runtime/public API boundaries

- **Stable admin feature surface:** внешние runtime consumers используют только `@/features/admin`, который остается узким root public API для `AdminOverviewScreen`, `AdminCompaniesScreen`, `AdminCompanyDetailsScreen`, `AdminSupportScreen` и `AdminLinksScreen`.
- **Stable admin pages surface:** router/layout слой подключает admin namespace только через `@/pages/admin`, а не через deep imports в `src/pages/admin/**`.
- **Bounded reuse owners:** admin runtime reuse-ит только `src/app/**` shell contracts, `src/shared/ui/DashboardShell/**`, `src/shared/ui/**`, `src/shared/utils/**` и `src/shared/api/**`; `company/help-center/dashboard/settings` остаются reference-only zones.
- **Closed temporary shims:** placeholder `AdminCompanyWorkspaceScreen` больше не торчит в `src/features/admin/shell/index.ts`; detail workspace собирается только через `src/features/admin/companies/**`.
- **Compatibility status:** No admin-specific compatibility shims remain; sanctioned external entrypoints ограничены `@/features/admin` и `@/pages/admin`.
- **Automated guardrail:** `scripts/check-admin-boundaries.cjs` фиксирует отсутствие deep-import drift и запрещает runtime imports из `src/features/company/**`, `src/features/help-center/**`, `src/features/dashboard/**` и `src/pages/dashboard/settings/**` внутри admin scope.
