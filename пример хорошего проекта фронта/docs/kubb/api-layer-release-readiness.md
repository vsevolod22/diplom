# API layer release-readiness (Kubb finalization)

## Decision
- `src/shared/api/kubb/**` is the single standard for API contracts, generated clients, schemas and typed helpers.
- `openapi-react-query` is removed from runtime dependencies.
- Generated transport uses the shared runtime from `src/shared/api/request-client.ts`.

## Canonical API layer structure
- `src/shared/api/kubb/client/**` — generated endpoint clients.
- `src/shared/api/kubb/types/**` — generated request/response/path/query types.
- `src/shared/api/kubb/hooks/**` — generated TanStack Query primitives.
- `src/shared/api/request-client.ts` — auth/public request clients for generated clients.
- `src/shared/api/schema/main.yaml` — local OpenAPI source-of-truth for generation by default.
- `src/shared/api/kubb/index.ts` — public exports.

## Generation and verification (clean environment flow)
1. Install dependencies:
```bash
pnpm install --frozen-lockfile
```
2. Regenerate Kubb artifacts:
```bash
pnpm run kubb:generate
```
3. Проверить canonical local flow `generate -> typecheck`:
```bash
pnpm run kubb:check
```
4. При необходимости выполнить расширенную verification:
```bash
pnpm run build
pnpm exec jest
```

`pnpm run kubb:generate` uses `kubb.config.ts` and reads `./src/shared/api/schema/main.yaml` by default. `KUBB_OPENAPI_URL` is only an optional override for cases where a remote schema must be checked explicitly.

## Usage rules
1. New API integration must use generated kubb clients from `@/shared/api/kubb` and request clients from `@/shared/api/request-client`.
2. New code must not reintroduce legacy pre-generate steps or extra wrapper scripts around `pnpm exec kubb generate --config kubb.config.ts`.
3. Query keys/invalidation should use domain key-factories (`meetingQueryKeys`, `projectQueryKeys`, `companyQueryKeys`).
4. Auth/session handling must stay centralized (`request-client`, auth middleware and session manager contracts in app layer).
5. Rules for direct generated hooks vs feature-level adapters are documented in `docs/kubb/generated-query-usage-rules.md`.
6. Final generated/manual boundary ownership is documented in `docs/kubb/post-migration-contract.md`.

## Release-readiness checklist
- [x] Kubb generation is reproducible by one command (`pnpm run kubb:generate`).
- [x] `package.json` scripts describe the real local pipeline (`pnpm run kubb:generate`, `pnpm run kubb:check`).
- [x] `openapi-react-query` removed from `package.json`.
- [x] Generation defaults to local OpenAPI schema source-of-truth (`src/shared/api/schema/main.yaml`).
- [x] Build passes (`pnpm run build`).
- [x] Typecheck passes (`pnpm exec tsc --noEmit`).
- [x] Jest passes (`pnpm exec jest`).

## Residual risks
- `pluginOas({ validate: true })` still reports the known schema defect for `/api/v1/utils/health/{name}/`; generation continues, but the OpenAPI source should be fixed separately.
- Some endpoints with non-standard OpenAPI contracts (e.g. multipart and legacy share routes) still require careful migration sequencing to avoid runtime regressions.
