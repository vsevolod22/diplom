# Волна D Cross-Layer Boundary Checklist

- Дата: 2026-03-15
- Область: `src/app/**`, `src/pages/**`, `src/features/**`, `src/shared/**`.
- Ограничения: no UI/DOM/layout changes; only Волна D boundary verification and technical-debt фиксация.

## Команды воспроизведения

1. `pnpm run check:layer-boundaries`
2. `pnpm exec jest tests/infrastructure/task-183-wave-d-boundary-audit.test.ts --runInBand`
3. `pnpm exec tsc --noEmit`
4. `pnpm exec jest`

## Layer Boundary Checklist

### WAVED-L1 - `shared` keeps strict lower-layer isolation
- Rule: `src/shared/**` must not import from `@/app/*`, `@/pages/*`, `@/features/*`.
- Result: `PASS` (`0` violations, `538` files scanned).
- Evidence: `pnpm run check:layer-boundaries` + `tests/infrastructure/task-183-wave-d-boundary-audit.test.ts`.

### WAVED-L2 - `features` keeps app/pages independence
- Rule: `src/features/**` must not import from `@/app/*` and `@/pages/*`.
- Result: `PASS` (`0` violations, `433` files scanned).
- Evidence: `tests/infrastructure/task-183-wave-d-boundary-audit.test.ts`.

### WAVED-L3 - `app` accesses feature internals only through explicit adapters
- Rule: deep imports `@/features/<feature>/<internal>` are fully removed from `app`; root public APIs are the only allowed feature entrypoints.
- Result: `PASS` (`0` deep imports).
- Evidence:
  - `src/app/**` now uses root public contracts such as `@/features/auth` without any surviving app-level adapter shims.

### WAVED-L4 - `pages` keeps explicit feature/application bridges
- Rule A: deep feature imports in pages are fully removed; page code consumes root feature public APIs directly.
- Rule B: direct imports `@/app/*` in pages are prohibited.
- Result: `PASS`:
  - page-level super-barrel `src/pages/dashboard/model/adapters/feature-internals.ts` is removed;
  - auth utility pages import forms directly from `@/features/auth`;
  - `settings` stack переведен на shared theme contract;
  - `company` page model использует только root public contract `@/features/company`.

### WAVED-L5 - `features` cross-feature deep imports are tracked and frozen
- Rule: deep imports `@/features/<other-feature>/<internal>` are violations unless explicitly accepted as technical debt.
- Result: `PASS` (`0` open deep-import exceptions after `TASK-232`; zero residual boundary backlog confirmed by `TASK-233`).

## Technical Debt Exceptions (Owner/ETA)

- На `2026-03-15` открытых cross-feature deep-import exceptions нет: `TASK-232` снял `TD-183-1` в `features/meetings`, а `TASK-233` зафиксировал нулевой residual boundary backlog в `docs/tech-debt`.

## Audit Summary (Волна D Entry)

- Cross-layer hard constraints (`shared -> upper layers`, `features -> app/pages`) are green.
- Cross-feature deep imports больше не остаются ни в одном feature stack; meetings closure зафиксирован в `TASK-232`.
- Checklist is now centralized for layers `app/pages/features/shared`, and final Wave H audit keeps this zero-exception state frozen by automated Jest checks.
