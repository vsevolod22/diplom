# Deactivate legacy schema layer

## Scope

- Replaced `@/shared/api/schema` imports in `src/**` with kubb-based type source.
- Added `src/shared/api/schema-compat.ts` as transitional type bridge based on kubb generated contracts.
- Kept runtime behavior unchanged; migration is type-layer only.

## Canonical API typing

- Canonical source: `src/shared/api/kubb/types/*`.
- Transitional aliases (`ApiSchemas`, `ApiPaths`) now resolve to kubb-generated operation and DTO types.
- Legacy `openapi-typescript` artifacts are no longer referenced from application source code.

## Verification commands

```bash
rg -n "@/shared/api/schema" src
pnpm exec tsc --noEmit
pnpm exec jest
```
