# Tech Debt Baseline Report

- Measured at: **2026-03-02 11:13:46 UTC**
- Область: source/test/scripts code files (extensions: .ts/.tsx/.js/.cjs/.mjs)
- Exclusions: `node_modules/**`, `dist/**`, `src/shared/api/kubb/**` (generated artifacts)

## Metrics Snapshot

| Metric | Occurrences | Files |
|---|---:|---:|
| `@ts-nocheck` | 6 | 1 |
| `as any` | 9 | 4 |
| `any` (word-boundary) | 45 | 26 |
| hardcoded WS URL (`wss?://`) | 10 | 3 |
| files > 700 lines | 5 | 5 |

## Воспроизводимые команды

```bash
# @ts-nocheck
rg -n --no-heading -g '*.ts' -g '*.tsx' -g '*.js' -g '*.cjs' -g '*.mjs' -g '!node_modules/**' -g '!dist/**' -g '!src/shared/api/kubb/**' '@ts-nocheck' .

# as any
rg -n --no-heading -g '*.ts' -g '*.tsx' -g '*.js' -g '*.cjs' -g '*.mjs' -g '!node_modules/**' -g '!dist/**' -g '!src/shared/api/kubb/**' 'as any' .

# any (word-boundary)
rg -n --no-heading -w -g '*.ts' -g '*.tsx' -g '*.js' -g '*.cjs' -g '*.mjs' -g '!node_modules/**' -g '!dist/**' -g '!src/shared/api/kubb/**' 'any' .

# hardcoded WS URL
rg -n --no-heading -g '*.ts' -g '*.tsx' -g '*.js' -g '*.cjs' -g '*.mjs' -g '!node_modules/**' -g '!dist/**' -g '!src/shared/api/kubb/**' 'wss?://' .

# files > 700 lines
rg --files -g '*.ts' -g '*.tsx' -g '*.js' -g '*.cjs' -g '*.mjs' -g '!node_modules/**' -g '!dist/**' -g '!src/shared/api/kubb/**' |
  while IFS= read -r f; do
    l=$(wc -l < "$f" | tr -d ' ')
    if [ "$l" -gt 700 ]; then printf '%s\t%s\n' "$l" "$f"; fi
  done | sort -nr -k1,1
```

## Files: @ts-nocheck
- `tests/docs/tech-debt/task-001-baseline-report.test.ts`

## Files: as any
- `src/features/meetings/model/form/edit-review-form.control.ts`
- `src/features/meetings/model/hooks/useSummaryEditor.ts`
- `src/shared/utils/isTarget/isTarget.ts`
- `tests/docs/tech-debt/task-001-baseline-report.test.ts`

## Files: any (word-boundary)
- `src/features/ai-chat/model/ai-chat-websocket.service.ts`
- `src/features/ai-chat/model/types.ts`
- `src/features/meetings/hooks/useWebRTCRecorder.ts`
- `src/features/meetings/model/form/edit-review-form.control.ts`
- `src/features/meetings/model/hooks/useSummaryEditor.ts`
- `src/features/meetings/model/services/editReviewSnapshots.ts`
- `src/pages/dashboard/main/model/hooks/useDashboardProjects.ts`
- `src/pages/dashboard/meeting/settings/model/hooks/use-meeting-settings-page-model.ts`
- `src/pages/dashboard/settings/modules/FieldActionButtons.tsx`
- `src/pages/dashboard/settings/ui/EditableInputField.tsx`
- `src/shared/config/disableConsole.ts`
- `src/shared/hooks/useDebounceCallback/useDebounceCallback.ts`
- `src/shared/hooks/useDisplayMedia/useDisplayMedia.ts`
- `src/shared/hooks/useIntersectionObserver/useIntersectionObserver.tsx`
- `src/shared/hooks/useKeyPress/useKeyPress.ts`
- `src/shared/hooks/useOrientation/useOrientation.ts`
- `src/shared/utils/isTarget/isTarget.ts`
- `tests/docs/tech-debt/task-001-baseline-report.test.ts`
- `tests/features/auth/model/api/login/use-login.test.ts`
- `tests/features/auth/model/api/password-recovery/use-password-recovery.test.ts`
- `tests/features/company/model/api/use-list-company-users.test.ts`
- `tests/features/company/task-076-company-internal-decomposition.test.ts`
- `tests/features/meetings/model/api/use-meeting-summary.test.ts`
- `tests/features/projects/model/api/task-054-project-kubb-migration.test.ts`
- `tests/features/projects/modules/create-project/project-participants.test.ts`
- `tests/pages/dashboard/settings/model/hooks/useUploadAvatar.test.ts`

## Files: hardcoded WS URL
- `src/features/ai-chat/model/ai-chat-websocket.service.ts`
- `tests/features/ai-chat/model/ai-chat-connection-signature.test.ts`
- `tests/features/meetings/hooks/useWebSocketRecorder.test.ts`

## Files: >700 lines
- `src/shared/ui/FileUpload/FileUpload.tsx` - 1048 lines
- `src/features/meetings/hooks/useWebRTCRecorder.ts` - 860 lines
- `src/shared/ui/MediaPlayer/modules/seek.tsx` - 782 lines
- `src/shared/ui/MediaPlayer/modules/playback-controls.tsx` - 773 lines
- `src/shared/ui/Editable/Editable.tsx` - 729 lines
