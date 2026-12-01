# Wave F Documentation Coverage Registry

## Snapshot
- Дата обновления: `2026-03-28`.
- Итоговый scope Wave F: публичные hooks/components и manual boundary-файлы в `src/features/**`, `src/pages/dashboard/**`, `src/app/**`, `src/shared/{hooks,ui,api}/**`.
- Закрытые manual-изменения: `153` файла (`TASK-DOC-001` = `51`, `TASK-DOC-002` = `77`, `TASK-DOC-004` = `25`).
- Verified no-op зоны: `src/features/participants/**`, `src/shared/utils/**`.
- Registry sync для generated-зон завершён: `src/shared/api/kubb/**` разложен на `463` generated-файла и `4` manual boundary/helper-файла вокруг generated subtree.
- Residual exclusions: `src/shared/api/kubb/{client/**,hooks/index.ts,index.ts,schemas/**,types/**}` (`463`), `src/shared/api/schema/main.yaml` (`1`), `src/shared/ui/{Editable,FileUpload,MediaPlayer}/model/**` (`21` internal manual files вне public UI scope).
- Коммиты, закрывшие документирование Wave F: `38fa8a97`, `93d21088`, `76ec0596`.

## Registry Artifact
- `docs/tech-debt/wave-f-documentation-coverage-registry.tsv`
- `docs/tech-debt/wave-f-documentation-coverage-registry.md`

## Scope Status
| Scope | Kind | Status | Files | Source | Notes |
|---|---|---|---:|---|---|
| `src/features/{auth,projects,meetings,integrations}/**` | `manual` | `done` | `51` | `TASK-DOC-001` / `38fa8a97` | Добавлены русские JSDoc и inline-комментарии без изменения поведения. |
| `src/features/participants/**` | `manual` | `verified-no-op` | `21` | `TASK-DOC-001` / `38fa8a97` | Публичные entrypoints проверены; существующая документация сохранена, новых комментариев не потребовалось. |
| `src/pages/dashboard/{company,help-center,main,meeting,model,project-details,projects,settings}/**` | `manual` | `done` | `52` | `TASK-DOC-002` / `93d21088` | Задокументированы публичные hooks/components и ключевые состояния страниц dashboard. |
| `src/app/**` | `manual` | `done` | `10` | `TASK-DOC-002` / `93d21088` | Задокументированы router/theme/layout providers и их публичные entrypoints. |
| `src/shared/hooks/**` | `manual` | `done` | `3` | `TASK-DOC-002` / `93d21088` | Публичные shared-hooks покрыты JSDoc и краткими inline-комментариями. |
| `src/shared/ui/**` (public entrypoints) | `manual` | `done` | `12` | `TASK-DOC-002` / `93d21088` | Публичные UI-компоненты задокументированы без изменения логики. |
| `src/shared/utils/**` | `manual` | `verified-no-op` | `21` | `TASK-DOC-002` / `93d21088` | В этом scope не найдено публичных hooks/components для JSDoc, код не менялся. |
| `src/shared/ui/{Editable,FileUpload,MediaPlayer}/model/**` | `manual` | `excluded` | `21` | `TASK-DOC-002` / `93d21088` | Внутренние model/store boundary-файлы исключены из public UI сценария. |
| `src/shared/api/**` (excluding `kubb` and `schema`) | `manual` | `done` | `25` | `TASK-DOC-004` / `76ec0596` | Ручные API boundary-файлы задокументированы; детальный список сохранён в TSV. |
| `src/shared/api/kubb/client/**` | `generated` | `excluded` | `140` | `TASK-DOC-005` | Kubb client-операции и вспомогательные barrels пересобираются codegen-ом; ручное документирование ведётся только на linked manual boundaries. |
| `src/shared/api/kubb/hooks/index.ts` | `generated` | `excluded` | `1` | `TASK-DOC-005` | Generated hooks barrel пересоздаётся генератором; runtime-контракт удерживается в manual boundary `request-client.ts`. |
| `src/shared/api/kubb/index.ts` | `generated` | `excluded` | `1` | `TASK-DOC-005` | Корневой barrel пересобирается вместе с output Kubb и не документируется вручную. |
| `src/shared/api/kubb/schemas/**` | `generated` | `excluded` | `91` | `TASK-DOC-005` | OpenAPI schema-artifacts генерируются автоматически; совместимость для потребителей удерживается manual boundary `schema-compat.ts`. |
| `src/shared/api/kubb/types/**` | `generated` | `excluded` | `230` | `TASK-DOC-005` | DTO/type artifacts пересобираются из OpenAPI и исключены из ручного comment-pass. |
| `src/shared/api/kubb/.kubb/config.ts` | `manual` | `tracked-boundary` | `1` | `TASK-DOC-005` | Manual multipart helper остаётся рядом с generated client subtree и не входит в generated exclusions. |
| `src/shared/api/request-client.ts` | `manual` | `tracked-boundary` | `1` | `TASK-DOC-005` | Manual transport/auth boundary для generated client/hooks остаётся отдельным documented entrypoint. |
| `src/shared/api/query-key-utils.ts` | `manual` | `tracked-boundary` | `1` | `TASK-DOC-005` | Manual query-key adapter helper используется рядом с generated artifacts и не считается generated exclusion. |
| `src/shared/api/schema-compat.ts` | `manual` | `tracked-boundary` | `1` | `TASK-DOC-005` | Manual compatibility boundary для generated types/schemas остаётся documented entrypoint. |
| `src/shared/api/schema/main.yaml` | `generated` | `excluded` | `1` | `TASK-DOC-004` / `76ec0596` | OpenAPI schema-артефакт не документируется вручную. |

## Generated Exception Mapping
| Generated scope | Files | Linked manual boundary | Reason |
|---|---:|---|---|
| `src/shared/api/kubb/client/**` | `140` | `src/shared/api/request-client.ts`, `src/shared/api/kubb/.kubb/config.ts` | HTTP transport/auth policy и multipart helper живут в ручных boundary/helper-файлах; сами client artifacts пересоздаются из OpenAPI. |
| `src/shared/api/kubb/hooks/index.ts` | `1` | `src/shared/api/request-client.ts` | Hooks barrel пересоздаётся кодогеном, поэтому исключён из comment-pass. |
| `src/shared/api/kubb/index.ts` | `1` | `src/shared/api/schema-compat.ts` | Корневой kubb barrel пересобирается автоматически; стабильная точка интеграции для legacy/ручных потребителей остаётся в `schema-compat.ts`. |
| `src/shared/api/kubb/schemas/**` | `91` | `src/shared/api/schema-compat.ts` | Generated schema exports не редактируются вручную; совместимость и aliases удерживаются в manual compatibility boundary. |
| `src/shared/api/kubb/types/**` | `230` | `src/shared/api/schema-compat.ts` | DTO/type artifacts приходят из codegen и исключены из ручного документирования. |
| `src/shared/api/schema/main.yaml` | `1` | `-` | OpenAPI source-of-truth является входом генерации и не требует JSDoc/inline-комментариев по правилам Wave F. |

## Manual Bridge Inventory Around `kubb`
- `src/shared/api/kubb/.kubb/config.ts` — ручной helper для multipart/form-data, который импортируют generated client-операции.
- `src/shared/api/request-client.ts` — ручной transport/auth boundary для generated client/hooks.
- `src/shared/api/query-key-utils.ts` — ручной helper для query-key adapters в feature-коде; не относится к generated exclusions, но остаётся рядом с generated API artifacts.
- `src/shared/api/schema-compat.ts` — ручной compatibility boundary для generated types/schemas.

## Verification
- Dependency-gate для `TASK-DOC-005` подтверждён: `TASK-DOC-002=done`, `TASK-DOC-004=done`.
- Fine-grained split `src/shared/api/kubb/**` сверен с `docs/tech-debt/wave-d-src-coverage-registry.tsv`: `463` generated + `4` manual boundary/helper-файла.
- Per-operation files в `src/shared/api/kubb/hooks/*.ts` остаются manual/documented scope; generated exclusion сохраняется только для `hooks/index.ts`.
- Diff-аудит по `src/**` показал, что `TASK-DOC-002` и `TASK-DOC-004` содержат только комментарии и пустые строки. Историческое behavior-neutral исключение из `TASK-DOC-001` (`src/features/integrations/model/adapters/integrations-project-info-header.projects-adapter.ts`) устранено в `TASK-231`, поэтому для закрытых Wave F comment-pass задач не осталось известных runtime-изменений, мотивированных только документацией.
- `pnpm exec tsc --noEmit` от `2026-03-14` — `PASS`.

## Residual Risks
- Generated outputs в `src/shared/api/kubb/**` и `src/shared/api/schema/main.yaml` намеренно остаются вне ручного comment-pass; это зафиксированное исключение, а не незакрытый backlog.
- `src/shared/ui/{Editable,FileUpload,MediaPlayer}/model/**` остаётся внутренним manual scope вне public UI сценария и вне текущей документационной волны.
- В локальных артефактах репозитория нет PR-ссылок для Wave F, поэтому в финальной сводке фиксируются commit-идентификаторы.
