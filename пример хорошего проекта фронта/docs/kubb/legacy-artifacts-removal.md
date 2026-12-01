# Legacy API Artifacts Final Removal

Date: 2026-03-01

## Scope
- Remove final legacy API compatibility artifacts after zero-legacy gate (`TASK-066`).
- Keep canonical API layer as `kubb + @tanstack/react-query`.

## Removed Artifacts
- `src/shared/api/legacy/rq-client.ts`
- `src/shared/api/schema/index.ts`
- `src/shared/api/schema/generated.ts`

## Notes
- OpenAPI source schema for generation remains in `src/shared/api/schema/main.yaml`; current `kubb:generate` runs directly via `pnpm exec kubb generate --config kubb.config.ts` and uses this local schema as the default source-of-truth.
- Legacy compatibility path `@/shared/api/legacy/rq-client` is now fully removed at file level (not only import-level).

## Validation Commands
```bash
rg -n "shared/api/legacy|@/shared/api/schema" src
pnpm run build
pnpm exec tsc --noEmit
pnpm exec jest
```

## Best-Practice Reference
- Context7 `/kubb-labs/kubb`: generated `pluginClient + pluginTs` artifacts are used as canonical API client/type source, with operations output enabled and without manual compatibility wrappers.
