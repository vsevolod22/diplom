# AGENTS.md

## Commands
- `pnpm run check:prepush` — runs typecheck → test → build (order matters)
- `pnpm run api` — regenerates Kubb code from OpenAPI schema
- `pnpm run test:unit` — vitest node project (tests-vite/**)
- `pnpm run test:integration` — vitest ui project (tests-vite/ui/**, jsdom)
- `pnpm run test:e2e` — Playwright, requires built app (port 4173)
- `pnpm run test:e2e:visual` — requires `pnpm run build` first (port 4173)
- `pnpm run build` / `pnpm run build:admin` — build main / admin apps
- `pnpm run dev` (port 7001) / `pnpm run dev:admin` (port 7002, path `/admin`)

## Architecture
- **Two apps**: main app (`src/`) and admin app (`src/admin-app/`, served at `/admin`)
- **Feature-based layout**: `src/features/<feature>/{schema,api,queries,mutations,store,form}.ts*`
- **Kubb output**: `src/shared/api/kubb/{types,client,hooks,zod}/` — canonical for DTOs, query keys, hooks
- **Admin app** uses a history fallback plugin: `/admin/*` rewrites to `admin.html`
- **No monorepo**: single package, pnpm for dep management only

## State ownership
- RHF — form field values, dirty/touched state, field arrays
- Zustand — client flow state only (steps, modals, selected IDs)
- TanStack Query — server state, mutations, cache
- Never duplicate Kubb-generated contracts by hand

## Path aliases
`@/app`, `@/pages`, `@/features`, `@/shared`, `@/hooks`, `@/ui` — resolved in tsconfig + vite configs

## Toolchain quirks
- **Kubb** reads `VITE_OPEN_API_SCHEMA_PATH` from env (default: `http://localhost:8001/api/v1/openapi.json`)
- **zod** is deduped in both vite configs (`resolve.dedupe: ['zod']`)
- **Vitest** has two projects: `node` (tests-vite/**) and `ui` (tests-vite/ui/**, jsdom)
- **Playwright** uses preview server (port 4173), locale `ru-RU`, Chromium only
- **CI** (GitLab) runs typecheck → build only, no tests
- **lint-staged** runs prettier on all staged files
- **shadcn/ui** configured (new-york style), components go to `@/shared/ui`
- **reactuse** configured via `reactuse.json`, hooks go to `@/shared/hooks`
- **Tailwind v4** with `@tailwindcss/vite` plugin, not a config file
- **`skipLibCheck: true`**, `noUnusedLocals`/`noUnusedParameters` are `false` in tsconfig

## When regenerating Kubb
After changing the OpenAPI spec, run `pnpm run api`. Output is cleaned on each run (`clean: true` in kubb.config.ts).
Kubb config imports `loadEnv` from vite to read `VITE_OPEN_API_SCHEMA_PATH`.
