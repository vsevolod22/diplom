# Legacy API compatibility layer

## Goal
- Keep `kubb` (`src/shared/api/kubb/**`) as the default API integration path.
- Move `openapi-react-query` legacy wrapper out of `shared/api/instance.ts`.
- Keep compatibility shim temporary and removable.

## Implemented compatibility layer
- Legacy wrapper entrypoint: `src/shared/api/legacy/rq-client.ts`.
- This module exports:
  - `rqClient`
  - `publicRqClient`
- Both exports are marked `@deprecated` and must not be used for new feature development.

## Guard rails
- Command: `pnpm run check:legacy-api-usage`.
- Script: `scripts/check-legacy-api-usage.cjs`.
- Rules:
  1. Importing `rqClient/publicRqClient` from `@/shared/api/instance` is forbidden.
  2. Importing from `@/shared/api/legacy/rq-client` is forbidden (zero-legacy gate).
  3. All modules must use `@/shared/api/kubb` (or `kubbAuthRequestClient`) instead of legacy wrappers.

## How to shrink the compatibility layer
1. Migrate remaining module(s) to kubb client/hooks.
2. Remove all `legacy/rq-client` imports from `src/**`.
3. Run `pnpm run check:legacy-api-usage`, `pnpm exec tsc --noEmit`, and `pnpm exec jest`.

## Current policy (after TASK-066)
- `allowlist = 0` is mandatory.
- CI validate stage runs `pnpm run check:legacy-api-usage` as a required gate.
