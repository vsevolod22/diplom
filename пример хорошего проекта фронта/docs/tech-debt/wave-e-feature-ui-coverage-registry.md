# Волна E Feature UI Coverage Registry

## Команды воспроизведения
1. `pnpm exec jest tests/infrastructure/task-187-wave-e-feature-ui-coverage-registry.test.ts --runInBand`
2. `pnpm exec jest tests/docs/tech-debt/task-187-wave-e-feature-ui-coverage-registry.test.ts --runInBand`
3. `pnpm exec tsc --noEmit`
4. `pnpm exec jest`

## Волна E Rules
- frozen layout: `без визуальных изменений`.
- quality gate: `soft-limit 200 LOC`.
- type extraction target: `model/types` or `ui/types`.

## Registry Artifact
- `docs/tech-debt/wave-e-feature-ui-coverage-registry.tsv`
- `docs/tech-debt/wave-e-feature-ui-coverage-registry.md`

## Coverage Snapshot
- Total UI components in `src/features/**/*.tsx`: `145`.
- Components with decomposition candidate flag: `8`.
- Components above soft-limit (`loc > 200`): `0`.
- Components with inline types/props signal: `8`.

## Feature Scope Matrix (minimum one scope + split plan)
| Domain | Scope |
|---|---|
| `ai-chat` | `src/features/ai-chat/**` |
| `auth` | `src/features/auth/**` |
| `company` | `src/features/company/**` |
| `dashboard` | `src/features/dashboard/**` |
| `help-center` | `src/features/help-center/**` |
| `integrations` | `src/features/integrations/**` |
| `meetings` | `src/features/meetings/**` |
| `notifications` | `src/features/notifications/**` |
| `participants` | `src/features/participants/**` |
| `projects` | `src/features/projects/**` |
| `share` | `src/features/share/**` |
| `upload-meeting` | `src/features/upload-meeting/**` |

## Сводка верификации
- Registry is deterministic and aligned with the current Wave E source snapshot.
