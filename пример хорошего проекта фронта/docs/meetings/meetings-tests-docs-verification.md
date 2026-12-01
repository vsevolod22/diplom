# Meetings tests/docs graph verification

- Дата: 2026-03-30
- Волна: `TASK-MEETINGS-011`
- Цель: зафиксировать, какие tests/docs/checklists переведены на новый meetings graph, а какие legacy-path упоминания оставлены только как явные compatibility/internal точки.

## Базовый контракт

- Внешний consumer contract для meetings: `@/features/meetings`.
- Owner-подмодули: `core`, `list`, `form`, `media`, `review`, `comments`, `members`.
- Root legacy shims `src/features/meetings/index.ts` и `src/features/meetings/model/index.ts` удалены cleanup-wave; внешний contract замкнут на `src/features/meetings/index.ts`.
- Для `review` owner entrypoint уже зафиксирован в `src/features/meetings/review/index.ts`, даже если текущая runtime-реализация всё ещё живёт в `src/features/meetings/modules/edit-review/**` и `src/features/meetings/model/hooks/useEditReview*.ts`.

## Мигрированные artifacts

- `docs/meetings/meetings-integration-checklist.md`
- `docs/meetings/meetings-pages-integration-checklist.md`
- `docs/meetings/meetings-edit-review-integration-checklist.md`
- `docs/kubb/generated-query-usage-rules.md`
- `docs/kubb/post-migration-contract.md`
- `vitepress-docs/docs/architecture/data-flow-and-api.md`
- `vitepress-docs/docs/cookbook/integrate-api-query.md`
- `vitepress-docs/docs/features/meetings.md`
- `tests/docs/meetings/task-080-meetings-integration-checklist.test.ts`
- `tests/docs/meetings/task-128-meetings-edit-review-integration-checklist.test.ts`
- `tests/docs/meetings/task-137-meetings-pages-integration-checklist.test.ts`
- `tests/docs/kubb/task-061-generated-query-usage-rules.test.ts`
- `tests/docs/kubb/task-kubb-014-post-migration-contract.test.ts`
- `tests/features/meetings/task-128-meetings-edit-review-integration-contract.test.ts`
- `tests/shared/task-119-shared-ui-integration-contract.test.ts`
- `tests/shared/ui/task-170-file-upload-editable-stack-integration-contract.test.ts`

## Осознанно сохранённые compatibility/internal точки

- `tests/features/meetings/task-078-meetings-boundary.test.ts` после cleanup-wave проверяет отсутствие удалённых root/core shim-файлов и закрепляет `src/features/meetings/index.ts` как единственный внешний entrypoint.
- `tests/features/upload-meeting/task-078-upload-meeting-public-api.test.ts`, `tests/features/upload-meeting/task-098-upload-meeting-integration-contract.test.ts` и `tests/features/upload-meeting/task-164-upload-meeting-stack-integration-contract.test.ts` сохраняют `src/features/meetings/model/api/upload-meeting-file/use-upload-meeting-file.ts` как явный thin shim между `meetings` и `upload-meeting` до cleanup-wave.
- `tests/features/meetings/task-126-meetings-edit-review-boundary.test.ts`, `tests/features/meetings/task-127-meetings-edit-review-internal-decomposition.test.ts` и `tests/features/meetings/task-204-meetings-edit-review-internal-decomposition.test.ts` продолжают читать `src/features/meetings/modules/edit-review/**` и связанные hooks как intentional review keep-zone, а не как внешний public API.
- `tests/shared/task-119-shared-ui-integration-contract.test.ts` и `tests/shared/ui/task-170-file-upload-editable-stack-integration-contract.test.ts` смотрят на конкретные review/ui файлы как на implementation evidence использования shared primitives, а не как на внешний meetings public API.
- `tests/docs/kubb/task-kubb-022-cleanup-execution-matrix.test.ts` и `tests/docs/tech-debt/task-183-wave-d-layer-boundary-checklist.test.ts` валидируют historical inventory/negative-expectation артефакты, а не текущий внешний meetings public API.
- `docs/meetings/meetings-execution-matrix.md`, `docs/kubb/migration-register.md`, `docs/kubb/manual-api-audit.md`, `docs/kubb/cleanup-execution-matrix.md` и tech-debt реестры сохраняют legacy paths как исторические inventory-артефакты и не должны трактоваться как текущий внешний contract.

## Остаточный риск перед cleanup-wave

- В tests/docs всё ещё останутся осознанные упоминания legacy runtime paths для review/chat/media shim-слоя и исторических inventory-документов.
- Эти упоминания не дают права новым consumers возвращаться к `@/features/meetings` или `src/features/meetings/model|modules|hooks|ui` как к внешнему контракту.
- Физическое удаление shim-слоя и массовая зачистка исторических inventory/path references остаются scope `TASK-MEETINGS-012`.
