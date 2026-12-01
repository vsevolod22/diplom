# Волна E UI Quality Audit Gate

## Команды воспроизведения
1. `pnpm exec jest tests/infrastructure/task-198-wave-e-ui-quality-audit.test.ts --runInBand`
2. `pnpm exec jest tests/docs/tech-debt/task-198-wave-e-ui-quality-audit.test.ts --runInBand`
3. `pnpm exec tsc --noEmit`
4. `pnpm exec jest`

## Audit Rules
- scan scope: `src/features/**/*.tsx`.
- quality rules: `loc > 200` and inline type signals.
- freeze-list is the only allowed-exception registry.

## Freeze-list Artifact (Allowed Exceptions)
- `docs/tech-debt/wave-e-ui-quality-freeze-list.tsv`
- schema fields: `path`, `feature_domain`, `loc`, `violation_codes`, `owner`, `eta`, `justification`.

## Current Audit Snapshot
- Total exceptions in freeze-list: `0`.
- Exceptions with `loc > 200`: `0`.
- Exceptions with inline type signals: `0`.
- После `TASK-233` freeze-list содержит только header: активных exception entries и per-domain строк больше нет.

## Project Checks Integration
- `tests/infrastructure/task-198-wave-e-ui-quality-audit.test.ts`
- `tests/docs/tech-debt/task-198-wave-e-ui-quality-audit.test.ts`
- included in `pnpm exec jest`, no runtime impact.

## Сводка верификации
- Freeze-list synchronized with current source scan and reproduces zero active exceptions.
