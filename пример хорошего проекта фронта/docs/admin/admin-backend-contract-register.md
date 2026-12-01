# Admin Backend Contract Register

> Обновлено: 2026-04-04.
> Артефакт закрывает `TASK-ADMIN-003` и фиксирует flow-by-flow strategy для generated Kubb reuse, OpenAPI expansion и временных boundary owners в admin-panel.

## 1. Verdict taxonomy

- `reuse generated` — flow уже достаточно покрыт `src/shared/api/schema/main.yaml` и generated Kubb artifacts; admin runtime обязан reuse-ить generated hooks, query keys, DTO types и Zod schemas без локальных клонов.
- `extend OpenAPI` — текущий backend contract отсутствует или недостаточен для admin сценария; canonical решение — расширить OpenAPI/Kubb, а не плодить локальные DTO и shadow query keys.
- `temporary boundary owner` — до обновления OpenAPI допускается ровно один явный owner на API boundary, который нормализует weak contract или держит draft transport contract. Такой owner не должен размазываться по screen/store/form слоям.
- `MSW handler contract` — разрешен только для flows без готового backend. `MSW` повторяет согласованный draft transport shape и удаляется contract-by-contract после появления реального API.

## 2. Flow register

### 2.1 Overview metrics and period filter

- **Target verdict:** `extend OpenAPI`.
- **Current delivery mode:** `temporary boundary owner` + `MSW handler contract`.
- **What can be reused now:** `GET /api/v1/company/` и `GET /api/v1/meeting/` дают только ingredient-level reads для счетчиков и не являются canonical aggregate contract для overview cards.
- **Required upstream contract:** admin aggregate endpoint/DTO для периода, token usage (`yandex`, `sber`), companies count, meetings count и freshness semantics; если нужен Grafana bridge, он тоже должен быть server-provided или детерминированно описан в contract.
- **Explicit no-go:** нельзя вычислять token metrics из локальных констант, UI guards или самодельных query keys вокруг произвольного fetch.
- **Follow-up wave:** `TASK-ADMIN-004`.

### 2.2 Companies registry list/search/open

- **Target verdict:** `reuse generated`.
- **Current delivery mode:** thin admin-local wrappers над generated Kubb company reads, без `MSW` и без локальных DTO.
- **Canonical contracts today:** `GET /api/v1/company/` с query params `title` и `status`, `GET /api/v1/company/{company_id}/`, generated hooks `useGetApiV1Company`, `useGetApiV1CompanyCompanyId` и их query-key/options factories.
- **Boundary note:** registry search/filter state остается feature-local и не меняет cache identity, которая принадлежит Kubb/TanStack Query.
- **Explicit no-go:** нельзя тащить runtime-код из `src/features/company/**` и нельзя дублировать company query keys вручную.
- **Follow-up wave:** `TASK-ADMIN-005`.

### 2.3 Company create/edit/delete boundary

- **Core company fields verdict:** `reuse generated`.
- **Company logo subflow verdict:** `extend OpenAPI`.
- **Current delivery mode:** create/edit/delete опираются на `POST /api/v1/company/`, `PATCH /api/v1/company/{company_id}/`, `DELETE /api/v1/company/{company_id}/` и generated Kubb mutations; logo не должен появляться как ad-hoc UI field без canonical DTO/schema.
- **Required upstream contract:** `logo` field/upload semantics в `CompanyDTO` / create/update DTOs или отдельный canonical media endpoint с ясным mutation echo.
- **Explicit no-go:** нельзя закрывать logo gap permissive local types или form-only fields, которые не существуют в transport contract.
- **Follow-up wave:** `TASK-ADMIN-006`.

### 2.4 Company detail workspace

- **Company identity/status summary verdict:** `reuse generated`.
- **Participants read model verdict:** `temporary boundary owner`.
- **Analytics, tags/comments and Grafana bridge verdict:** `extend OpenAPI`.
- **Current delivery mode:**
  - базовый detail shell может стартовать от `GET /api/v1/company/{company_id}/`;
  - participants section пока требует один boundary owner, потому что `CompanyDTO.members` имеет weak shape `object[]`, а `CompanyUserDTO` не несет `email`, `full_name`, `spec` и другой read-friendly metadata для admin workspace;
  - analytics/tags/comments/Grafana идут через draft contract и, пока backend не готов, обслуживаются `MSW` handler-ами на одном boundary owner-е.
- **Weak-contract facts to keep explicit:**
  - `CompanyDTO` не содержит `logo` field;
  - `CompanyDTO.members` требует локальной нормализации уже в self-service flow;
  - `GET /api/v1/tag/` не является company tags/comments contract и не покрывает admin company detail write flows.
- **Explicit no-go:** downstream components не должны повторно валидировать members shape после одного boundary normalization pass.
- **Follow-up wave:** `TASK-ADMIN-007`.

### 2.5 Member onboarding, import validation and member lifecycle

- **Member edit/delete verdict:** `reuse generated` для `PATCH/DELETE /api/v1/company-user/{company_id}/{user_id}/`.
- **Member onboarding/import verdict:** `extend OpenAPI`.
- **Current delivery mode:** `temporary boundary owner`; для import preview/conflicts/invitation statuses допустим `MSW handler contract` до backend rollout.
- **Canonical contracts today:**
  - `GET /api/v1/company-user/{company_id}/` существует, но требует `status` query param и возвращает `CompanyUserDTO` без полей, нужных для admin onboarding/detail UX;
  - `POST /api/v1/company-user/{company_id}/add-users/` существует, но generated request DTO описывает только `user_ids: uuid[]` и `role`, а response остается `object` с `additionalProperties: true`.
- **Required upstream contract:** явный onboarding/import request для `email + role + optional spec`, dry-run/validation result с row-level conflicts/errors, invitation statuses и canonical mutation echo.
- **Explicit no-go:** нельзя размазывать email/spec casts и response guards по form submit handlers, store selectors и table rows.
- **Follow-up wave:** `TASK-ADMIN-008`.

### 2.6 Support inbox, detail and status transitions

- **Create-ticket reference verdict:** `reuse generated` только для существующего user-facing `POST /api/v1/ticket/` flow.
- **Admin inbox/detail/status verdict:** `extend OpenAPI`.
- **Current delivery mode:** `temporary boundary owner` + `MSW handler contract`.
- **Weak-contract facts to keep explicit:** `TicketDTO` — это request echo без inbox list/detail/status/assignee/SLA semantics; текущий help-center contract не покрывает admin support workflows.
- **Required upstream contract:** ticket list/detail endpoints, status transition/update mutation, filters by company/date/status/owner, attachment actions и при необходимости aggregate counters для overview/support workspace.
- **Explicit no-go:** нельзя встраивать admin inbox ветками в `src/features/help-center/**` и нельзя строить runtime вокруг самодельного local ticket DTO.
- **Follow-up wave:** `TASK-ADMIN-009`.

### 2.7 Links registry CRUD

- **Target verdict:** `extend OpenAPI`.
- **Current delivery mode:** `temporary boundary owner` + `MSW handler contract`.
- **Required upstream contract:** list/create/edit/archive endpoints, canonical DTO/schema для link item, category/section, ordering, visibility, audit metadata и mutation echoes.
- **Current runtime owner:** `src/features/admin/links/**` держит draft contract и один boundary owner для list/create/edit/archive до поднятия canonical OpenAPI/Kubb artifacts.
- **Explicit no-go:** нельзя держать links registry как hardcoded local array внутри page/store после фиксации draft contract.
- **Follow-up wave:** `TASK-ADMIN-010`.

## 3. Cross-wave alignment

- `TASK-ADMIN-004` должен строить overview поверх `extend OpenAPI` strategy и одного temporary boundary owner до появления aggregate backend.
- `TASK-ADMIN-005` должен reuse-ить generated company read contracts без inventing parallel query keys.
- `TASK-ADMIN-006` должен reuse-ить generated company mutations для core fields и отдельно закрыть logo gap upstream.
- `TASK-ADMIN-007` должен разделить company detail на `reuse generated` для base snapshot, `temporary boundary owner` для weak members read model и `extend OpenAPI` для analytics/tags/comments/Grafana.
- `TASK-ADMIN-008` должен трактовать onboarding/import как contract-expansion wave, а не как UI-only parsing exercise вокруг текущего weak `add-users` response.
- `TASK-ADMIN-009` должен использовать отдельный admin support owner и draft/MSW contract, пока OpenAPI не получит inbox/detail/status endpoints.
- `TASK-ADMIN-010` должен вести links registry через explicit draft transport contract и затем поднять его в OpenAPI/Kubb.
- `TASK-ADMIN-011` должен убрать temporary boundary owners и `MSW` зоны только после того, как соответствующие flows перейдут на canonical generated contracts.

## 4. Verification anchors

Register сверялся минимум по следующим исходникам:

- `src/shared/api/schema/main.yaml`
- `src/shared/api/kubb/index.ts`
- `src/features/company/model/api/company-member.service.ts`
- `src/features/company/model/api/use-company-details.ts`
- `src/features/company/model/mappers/company-member.mappers.ts`
- `src/features/help-center/model/api/mutations.ts`
- `docs/rpd.admin.md`
- `docs/admin/admin-execution-matrix.md`
- `docs/tasks.admin.json`
