# Матрица выполнения meetings (`TASK-MEETINGS-001`)

- Дата: 2026-03-29
- Область: `src/features/meetings/**`, direct consumers в `src/pages/dashboard/**` и `src/features/projects/**`, path-based tests/docs/checklists и `vitepress-docs`, которые хардкодят текущий graph `meetings`
- Источники: `AGENTS.md`, `docs/architecture/forms-query-kubb-and-boundaries-ideas.md`, `docs/rpd.refactoring.md` Appendix A, `docs/tasks/tasks.meetings.json`, `docs/progress-meetings.md`
- Reference quality bar: `src/features/company/index.ts` уже держит узкий root API только с `useListCompanyUsers` и `CompanyPageFeature`; `meetings` должен прийти к такому же явному публичному контракту через `index.ts`, а не через широкий legacy barrel

## Текущее состояние

- Legacy runtime surface остается главным contract:
  `53` файлов в `src/features/meetings/model/**`,
  `85` файлов в `src/features/meetings/modules/**`,
  `6` файлов в `src/features/meetings/hooks/**`,
  `3` файла в `src/features/meetings/ui/**`.
- Целевые bounded-подмодули `core/list/form/media/review/comments/members` уже существуют как каталоги, но пока содержат `0` runtime-файлов. Split обозначен деревом, но не закреплен owner-файлами и `index.ts`.
- В runtime найдено `43` файла в `src/pages/**` и `src/features/**`, которые импортируют `@/features/meetings` как широкий root contract.
- Еще `19` runtime-файлов продолжают deep-import legacy internals `@/features/meetings/model|modules|hooks|ui`.
- В tests/docs/vitepress найдено `109` файлов, которые либо читают legacy paths `src/features/meetings/model|modules|hooks|ui`, либо фиксируют `@/features/meetings` как обязательный contract surface.

## Keep zones

- `src/features/meetings/core/**`, `src/features/meetings/list/**`, `src/features/meetings/form/**`, `src/features/meetings/media/**`, `src/features/meetings/review/**`, `src/features/meetings/comments/**`, `src/features/meetings/members/**`
  keep как целевые owner-каталоги. Сейчас они пустые, но именно в них должен фиксироваться новый graph, а не через очередной общий barrel.
- `src/features/meetings/model/adapters/meeting-form-dialog-dependencies.features-adapter.ts` +
  `src/features/meetings/model/ports/meeting-form-dialog-dependencies.port.ts`
  keep до `TASK-MEETINGS-005`: это не нейтральный shim, а локальный boundary для нормализации project/company/meeting users под form stack.
- `src/features/meetings/todo/model/api/use-todo-project-assignees.ts`
  keep до `TASK-MEETINGS-008`: это текущий owner для нормализации assignee-данных под review/todo flows.
- `src/pages/dashboard/meeting/model/modules/meeting-prefill.ts`
  keep как page-owned shared helper за пределами feature scope. Волну `meetings` не стоит использовать, чтобы затащить page-level orchestration обратно в feature.

## Temporary shims

- `src/features/meetings/index.ts`
  текущий широкий compatibility shim для `43` runtime consumers. Должен остаться только временной прослойкой до `TASK-MEETINGS-002`, `TASK-MEETINGS-010` и `TASK-MEETINGS-011`.
- `src/features/meetings/model/index.ts`
  legacy barrel, который смешивает review/comments/form exports в один неявный owner surface. Временный внутренний shim до появления owner-specific `index.ts`.
- `src/features/meetings/model/api/upload-meeting-file/use-upload-meeting-file.ts`
  тонкий re-export из `@/features/upload-meeting`; временный media-aligned shim до `TASK-MEETINGS-007`.
- `src/features/meetings/modules/MeetingDialogs/index.ts`,
  `src/features/meetings/modules/MeetingFormShell/index.ts`,
  `src/features/meetings/modules/edit-review/index.ts`,
  `src/features/meetings/ui/index.ts`
  owner-local legacy barrels. Их можно временно держать внутри compatibility graph, но нельзя превращать в новый внешний public contract.

## Risk zones

- `src/features/meetings/index.ts` уже выступает как фактический super-barrel. Любая следующая волна без `index.ts` рискует просто переложить legacy surface в новый каталог без реального owner-boundary.
- `src/features/meetings/model/index.ts` и `src/features/meetings/modules/edit-review/index.ts` скрывают владельца экспортов; это риск для `TASK-MEETINGS-002`, `TASK-MEETINGS-008` и `TASK-MEETINGS-009`.
- `src/features/meetings/model/form/create-meeting-form.control.ts` содержит `createFormControl(...)` singleton и `mode: 'onChange'`; `src/features/meetings/model/hooks/useMeetingFormEntities.ts` держит root `watch('projectId')`. Это явная boundary-risk зона для `TASK-MEETINGS-005` по правилам RHF/Zod из `AGENTS.md`.
- `src/features/meetings/model/hooks/useMeetingUserRole.ts` и `src/features/meetings/modules/MeetingDialogs/**` после `TASK-MEETINGS-006` должны остаться только тонкими shim-ами на `src/features/meetings/members/**`, без зеркалирования server state в Zustand.
- `src/features/meetings/modules/MeetingsCard/MeetingActionDialogs.tsx` уже пересекает list с dialogs/members internals; без public API skeleton эта точка легко закрепит cross-submodule bypass.
- Tests/docs сейчас могут стать скрытым owner-ом legacy graph: даже если runtime останется зеленым, `TASK-MEETINGS-011` обязателен из-за количества path-based suites и checklist-артефактов.

## Runtime matrix

| Path scope | Current role | Verdict | Target owner / next wave |
| --- | --- | --- | --- |
| `src/features/meetings/index.ts` | Широкий root barrel для list/form/media/review/comments/members/core exports | shim | Root `index.ts` в `TASK-MEETINGS-002`, затем consumer migration в `TASK-MEETINGS-010` и tests/docs sync в `TASK-MEETINGS-011` |
| `src/features/meetings/core/**`, `src/features/meetings/list/**`, `src/features/meetings/form/**`, `src/features/meetings/media/**`, `src/features/meetings/review/**`, `src/features/meetings/comments/**`, `src/features/meetings/members/**` | Пустой skeleton целевых owner-каталогов | keep | `TASK-MEETINGS-002` должен закрепить публичные API, а волны `003-009` наполняют эти каталоги реальными owner-файлами |
| `src/features/meetings/model/api/meeting-query-keys.ts` | Canonical query-key/predicate слой для meeting list/detail/summary/project meetings | move | `core` / `TASK-MEETINGS-003` |
| `src/features/meetings/model/api/use-create-meeting.ts`, `use-delete-meeting.ts`, `use-update-meeting.ts`, `use-meeting-summary.ts`, `use-update-meeting-summary.ts`, `src/features/meetings/model/utils/meetingList.ts`, `src/features/meetings/model/utils/normalize-meeting-access.ts` | Query/mutation/list/detail helpers для server state и cache orchestration | move | `core` / `TASK-MEETINGS-003` |
| `src/features/meetings/model/utils/mapMeetings.ts`, `src/features/meetings/model/hooks/useMeetingCardActions.ts`, `src/features/meetings/modules/MeetingsCard/**` | Card/read-model/list action stack | move | `list` / `TASK-MEETINGS-004` |
| `src/features/meetings/model/adapters/meeting-form-dialog-dependencies.features-adapter.ts`, `src/features/meetings/model/ports/meeting-form-dialog-dependencies.port.ts` | Schema-gap normalization вокруг project/company/meeting users для формы | keep | Остается локальным boundary до `form`-волны; ревизия/перенос в `TASK-MEETINGS-005` |
| `src/features/meetings/model/form/create-meeting-form.control.ts`, `src/features/meetings/model/hooks/useMeetingFormEntities.ts`, `useMeetingPrefill.ts`, `useMeetingSettingsDialogModel.ts`, `src/features/meetings/modules/MeetingForm/**`, `src/features/meetings/modules/MeetingFormShell/**`, `src/features/meetings/modules/MeetingDialogs/SettingsDialog.tsx`, `SettingsDialog.types.ts` | Create/upload/settings dialog form stack | move | `form` / `TASK-MEETINGS-005` |
| `src/features/meetings/members/**`, legacy shim-ы `src/features/meetings/model/hooks/useMeetingUserRole.ts`, `src/features/meetings/model/constants/participants-badge.ts`, `src/features/meetings/modules/MeetingDialogs/**`, `src/features/meetings/model/store/meeting-user-role.store.ts` | Participants/access/user-role flow; owner должен жить в `members`, а legacy paths остаться только совместимыми shim-ами | split | `members` / `TASK-MEETINGS-006` |
| `src/features/meetings/hooks/**`, `src/features/meetings/modules/MeetingRecorder/**`, `src/features/meetings/modules/RecordMeetingVideo/**`, `src/features/meetings/model/api/upload-meeting-file/use-upload-meeting-file.ts` | Recorder/upload/video/media stack; upload hook пока thin shim на отдельную feature | split | `media` / `TASK-MEETINGS-007` |
| `src/features/meetings/todo/model/api/use-todo-project-assignees.ts` | Нормализация project users для todo assignee flows | keep | Owner перенесен в `meetings/todo`, review читает готовый слой без deep import в `features/projects` |
| `src/features/meetings/review/model/form/edit-review-form.control.ts`, `src/features/meetings/review/model/hooks/use-edit-review-data.ts`, `use-edit-review-form.ts`, `use-edit-review-controller.ts`, `use-review-editing.ts`, `use-summary-editor.ts`, `use-transcript-rows.ts`, `use-blocknote-theme.ts`, `src/features/meetings/review/model/mappers/meeting-summary.ts`, `transcript.ts`, `src/features/meetings/review/model/constants/blocknote-theme.ts`, `src/features/meetings/review/model/services/edit-review-snapshots.ts`, `src/features/meetings/review/model/store/edit-review.store.ts`, `src/features/meetings/review/modules/EditReviewDialog/**`, `src/features/meetings/review/modules/EditReviewTabs/**`, `src/features/meetings/todo/**` | Edit-review dialog/tabs/schema/store/ui stack с вынесенным todo owner-слоем | move | `review` / `TASK-MEETINGS-008`, `todo` как отдельный owner-каталог |
| `src/features/meetings/model/api/chat/**`, `src/features/meetings/model/hooks/useMeetingChat.ts`, `useCommentItem.ts`, `src/features/meetings/model/hooks/model/modules/meeting-chat-state.ts`, `src/features/meetings/model/mappers/chat-tree.ts`, `src/features/meetings/model/services/commentItemInteractions.ts`, `commentThread.ts`, `meetingChatCommands.ts`, `meetingChatFormatting.ts`, `src/features/meetings/model/types/chat.ts`, `src/features/meetings/modules/comments-sidebar/**` | Realtime comments/chat/sidebar boundary | move | `comments` / `TASK-MEETINGS-009` |
| `src/features/meetings/model/index.ts` | Смешанный legacy barrel для review/comments/form helpers/types | remove | Сначала сузить через `index.ts` в `TASK-MEETINGS-002`, затем удалить остаточный legacy surface в `TASK-MEETINGS-012` |

## Матрица прямых потребителей

| Consumer scope | Current dependency on meetings | Migration target / next wave |
| --- | --- | --- |
| `src/pages/dashboard/main/**` | Root imports `Meeting`, `MeetingsCard`, `mapMeeting`, `getMeetingItems`, `SaveRecordingModal`, `ScreenRecorder`, `StartRecordingModal` | После `TASK-MEETINGS-002`, `004`, `007` и `010` перевести на `@/features/meetings` и owner exports `list/core/media` |
| `src/pages/dashboard/meeting/list/MeetingsPage.tsx` | Root imports list + core + media surface (`MeetingsCard`, `meetingQueryKeys`, `getMeetingItems`, `getMeetingsNextCursor`, recording modals) | `TASK-MEETINGS-010` после готовности `core/list/media` |
| `src/pages/dashboard/meeting/create/**`, `src/pages/dashboard/meeting/upload/**`, `src/pages/dashboard/meeting/settings/**` | Root imports `useMeetingForm`, `CreateMeetingFormValues`, `MeetingFormController`, `useMeetingFormEntities`, `useCreateMeeting`, `useDeleteMeeting`, `useUpdateMeeting`, `EditReviewDialog`, `MeetingFormShell` | `TASK-MEETINGS-010` после `TASK-MEETINGS-005` и минимально необходимого `TASK-MEETINGS-008` |
| `src/pages/dashboard/meeting/view/**` | Root imports `MeetingSettingsDialog`, `MeetingParticipantsDialog`, `CommentsSidebar`, `useMeetingChat`, `useEditReviewController`, `EditReviewTabs`, `useEditReviewStore`, `useMeetingUserRole`, `useMeetingSummary`, `normalizeMeetingAccess`, `MeetingCommentQuote`, `SelectionQuotePayload`, `MeetingSummaryResponse`, `MeetingTranscriptRow` | `TASK-MEETINGS-010` после `TASK-MEETINGS-003`, `006`, `008`, `009` |
| `src/pages/dashboard/project-details/**` и `src/pages/dashboard/projects/ProjectDetailsPage/**` | Root imports `MeetingsCard`, `mapMeeting`, `getMeetingItems`, `getMeetingsNextCursor`, media modals | `TASK-MEETINGS-010` после `TASK-MEETINGS-003`, `004`, `007` |
| `src/pages/dashboard/model/hooks/useRecordingFlow.ts` | Root imports create/update/delete meeting mutations | `TASK-MEETINGS-010` после `TASK-MEETINGS-003` |
| `src/features/projects/model/api/use-delete-project.ts` | Root imports `isMeetingDetailQueryKey`, `isMeetingListQueryKey` для invalidation predicate | `TASK-MEETINGS-010` после `TASK-MEETINGS-003`; обязательная consumer-точка в `src/features/projects/**` |

## Матрица hardcoded tests/docs

| Scope | Current role | Verdict | Next wave |
| --- | --- | --- | --- |
| `tests/features/meetings/model/**`, `tests/features/meetings/modules/**`, `tests/features/meetings/hooks/**` | Path-based feature suites читают legacy `model/modules/hooks` напрямую | keep for now | Миграция или сознательный пересмотр contract surface в `TASK-MEETINGS-011` |
| `tests/pages/dashboard/task-105-dashboard-boundary.test.ts`, `tests/pages/dashboard/task-107-pages-dashboard-integration-contract.test.ts`, `tests/pages/dashboard/meeting/task-080-meetings-integration-contract.test.ts`, `tests/pages/dashboard/meeting/task-135-meetings-pages-boundary.test.ts`, `tests/pages/dashboard/meeting/task-137-meetings-pages-integration-contract.test.ts` | Хардкодят root import `@/features/meetings` и ожидают текущий barrel surface | keep for now | `TASK-MEETINGS-010` + `TASK-MEETINGS-011` |
| `tests/shared/task-116-shared-hooks-utils-integration-contract.test.ts`, `task-119-shared-ui-integration-contract.test.ts`, `task-122-shared-api-integration-contract.test.ts`, `task-177-shared-api-ws-config-stack-boundary.test.ts`, `task-179-shared-api-ws-config-stack-integration-contract.test.ts` | Shared contract suites читают `model/api`, `hooks`, `modules/edit-review`, `ui/TodoDueDatePicker` | keep for now | `TASK-MEETINGS-011` |
| `tests/features/projects/task-072-projects-boundary.test.ts`, `tests/features/projects/model/api/task-022-project-api-error-handling.test.ts`, `task-054-project-kubb-migration.test.ts`, `tests/features/upload-meeting/task-078-upload-meeting-public-api.test.ts`, `task-098-upload-meeting-integration-contract.test.ts`, `task-164-upload-meeting-stack-integration-contract.test.ts`, `tests/features/share/task-095-share-integration-contract.test.ts`, `task-161-share-stack-integration-contract.test.ts`, `tests/features/participants/task-158-participants-stack-integration-contract.test.ts` | Соседние features зафиксировали текущие `meetings` imports и path contracts | keep for now | `TASK-MEETINGS-010` + `TASK-MEETINGS-011` |
| `docs/meetings/meetings-forms-dialogs-integration-checklist.md`, `meetings-pages-integration-checklist.md`, `meetings-recording-integration-checklist.md`, `meetings-chat-integration-checklist.md`, `meetings-edit-review-integration-checklist.md` | Documentation artifacts описывают legacy `modules/**`, `model/**`, `hooks/**` как актуальный graph | keep for now | `TASK-MEETINGS-011` |
| `docs/upload-meeting/*.md`, `docs/ws/websocket-contract.md`, `docs/performance/hot-path-baseline.md`, `docs/share/share-stack-integration-checklist.md`, `docs/kubb/*.md`, `docs/tech-debt/*.tsv` | Ссылаются на legacy `meetings` paths как на проверяемые контракты | keep for now | `TASK-MEETINGS-011` |
| `tests/docs/meetings/*.test.ts`, `tests/docs/kubb/*.test.ts`, `tests/docs/performance/task-048-hot-path-baseline.test.ts`, `tests/docs/tech-debt/task-183-wave-d-layer-boundary-checklist.test.ts`, `vitepress-docs/docs/features/meetings.md`, `vitepress-docs/docs/features/secondary-domains.md`, `vitepress-docs/docs/cookbook/integrate-api-query.md`, `vitepress-docs/docs/cookbook/add-new-feature.md`, `vitepress-docs/docs/reference/folder-map.md` | Contract-based doc guards и reference pages ожидают текущие legacy пути | keep for now | `TASK-MEETINGS-011` |

## Hardcoded legacy path families called out explicitly

- `model/**`: `docs/performance/hot-path-baseline.md`, `docs/ws/websocket-contract.md`, `docs/meetings/meetings-chat-integration-checklist.md`, `tests/docs/kubb/task-061-generated-query-usage-rules.test.ts`, `tests/docs/kubb/task-kubb-014-post-migration-contract.test.ts`, `tests/shared/task-116-shared-hooks-utils-integration-contract.test.ts`, `tests/shared/task-122-shared-api-integration-contract.test.ts`, `tests/features/meetings/model/**`.
- `modules/**`: `docs/meetings/meetings-forms-dialogs-integration-checklist.md`, `docs/meetings/meetings-recording-integration-checklist.md`, `docs/meetings/meetings-edit-review-integration-checklist.md`, `tests/features/dashboard/task-102-dashboard-boundary.test.ts`, `tests/features/dashboard/task-104-dashboard-integration-contract.test.ts`, `tests/features/meetings/task-123-meetings-recording-boundary.test.ts`, `task-126-meetings-edit-review-boundary.test.ts`, `task-132-meetings-forms-dialogs-boundary.test.ts`, `task-191-task-205` family.
- `hooks/**`: `docs/ws/websocket-contract.md`, `tests/features/meetings/hooks/meeting-recorder-ws-url.test.ts`, `tests/features/meetings/hooks/useWebSocketRecorder.test.ts`, `tests/features/meetings/task-124-meetings-recording-internal-decomposition.test.ts`, `tests/shared/task-177-shared-api-ws-config-stack-boundary.test.ts`, `task-179-shared-api-ws-config-stack-integration-contract.test.ts`.
- `ui/**`: `tests/shared/ui/task-170-file-upload-editable-stack-integration-contract.test.ts`, `tests/features/meetings/task-205-meetings-forms-dialogs-internal-decomposition.test.ts`, `docs/tech-debt/wave-e-feature-ui-coverage-matrix.tsv`, `docs/tech-debt/wave-e-feature-ui-coverage-registry.tsv`.

## Spot checks completed

Матрица опирается не только на имена директорий. При подготовке были вручную сверены с текущим деревом и кодом как минимум следующие файлы:

1. `src/features/company/index.ts`
2. `src/features/meetings/index.ts`
3. `src/features/meetings/model/index.ts`
4. `src/features/meetings/model/api/meeting-query-keys.ts`
5. `src/features/meetings/model/api/use-create-meeting.ts`
6. `src/features/meetings/model/api/use-meeting-summary.ts`
7. `src/features/meetings/model/api/chat/chat-query-adapter.ts`
8. `src/features/meetings/model/api/upload-meeting-file/use-upload-meeting-file.ts`
9. `src/features/meetings/model/utils/meetingList.ts`
10. `src/features/meetings/model/form/create-meeting-form.control.ts`
11. `src/features/meetings/model/hooks/useMeetingFormEntities.ts`
12. `src/features/meetings/model/hooks/useMeetingUserRole.ts`
13. `src/features/meetings/modules/MeetingsCard/MeetingsCard.tsx`
14. `src/features/meetings/modules/MeetingDialogs/SettingsDialog.tsx`
15. `src/features/meetings/modules/MeetingDialogs/ParticipantsDialog.tsx`
16. `src/features/meetings/modules/comments-sidebar/CommentsSidebar.tsx`
17. `src/features/meetings/modules/edit-review/EditReviewTabs.tsx`
18. `src/features/meetings/hooks/useWebSocketRecorder.ts`
19. `src/pages/dashboard/main/MainPage.tsx`
20. `src/pages/dashboard/meeting/list/MeetingsPage.tsx`
21. `src/features/projects/model/api/use-delete-project.ts`
22. `docs/meetings/meetings-forms-dialogs-integration-checklist.md`
23. `tests/features/meetings/task-132-meetings-forms-dialogs-boundary.test.ts`
24. `docs/meetings/meetings-pages-integration-checklist.md`
25. `tests/pages/dashboard/meeting/task-137-meetings-pages-integration-contract.test.ts`

Именно эти spot checks использовались, чтобы матрица отражала текущий runtime/tests/docs contract, а не гипотетическую будущую архитектуру.
