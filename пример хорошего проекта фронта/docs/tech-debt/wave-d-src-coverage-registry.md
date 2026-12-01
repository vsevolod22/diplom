# Волна D `src/**` Coverage Registry (manual/generated)

## Команды воспроизведения
1. `pnpm exec jest tests/infrastructure/task-185-wave-d-src-coverage-registry.test.ts --runInBand`
2. `pnpm exec jest tests/docs/tech-debt/task-185-wave-d-src-coverage-registry.test.ts --runInBand`
3. `pnpm exec tsc --noEmit`
4. `pnpm exec jest`

## Registry Artifacts
- `docs/tech-debt/wave-d-src-coverage-registry.tsv`
- `docs/tech-debt/wave-d-src-coverage-registry.md`

## Coverage Snapshot
- Total files in `src/**`: `1660`.
- `manual`: `1197`.
- `generated`: `463`.

## Generated Exception Mapping (manual boundaries)
- `src/shared/api/kubb/client/**` -> `src/shared/api/request-client.ts`
- `src/shared/api/kubb/types/**` -> `src/shared/api/schema-compat.ts`
- `src/shared/api/kubb/schemas/**` -> `src/shared/api/schema-compat.ts`
- `src/shared/api/request-client.ts` is the manual transport/auth boundary for generated client/hooks entries.
- `src/shared/api/schema-compat.ts` is the manual compatibility boundary for generated schema/type entries.

## Audit/Release Usage
- Registry is validated by infrastructure and docs tests and used for Wave D release-readiness checks.

## Сводка верификации
- Registry remains deterministic and covers every file in `src/**` exactly once.
