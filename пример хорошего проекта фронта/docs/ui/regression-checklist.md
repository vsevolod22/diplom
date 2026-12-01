# Manual Regression Checklist (Frozen Layout)

- Дата: 2026-03-03
- Область: manual regression for frozen UI layout and key user scenarios.
- Ограничение: functional verification only; no DOM/layout updates are allowed.

## Critical Route Map

- auth: `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/reset-password`
- meetings: `/meetings`, `/meetings/create`, `/meetings/upload`, `/meetings/:id`
- projects: `/projects`, `/projects/:projectId`
- company: `/company`
- ai-chat: `AskAiWidget` on `/meetings/:id` and `/projects/:projectId`

## Scenario Checklist

### AUTH-01 — Login page render and submit validation
- Маршрут: `/auth/login`
- Шаги:
  1. Открыть login route.
  2. Отправить empty form.
  3. Fill credentials and submit.
- Ожидается: form validation and submit flow work without runtime errors.
- Visual: no DOM/layout changes (same blocks, spacing, typography, and controls position).

### AUTH-02 — Registration and password recovery entry points
- Маршруты: `/auth/register`, `/auth/forgot-password`, `/auth/reset-password`
- Шаги:
  1. Открыть each auth route directly by URL.
  2. Проверить page forms are interactive.
  3. Проверить back/forward navigation between auth routes.
- Ожидается: routes are reachable and forms are interactive, navigation stays consistent.
- Visual: no DOM/layout changes between baseline and current build.

### MEET-01 — Meetings list open and base interactions
- Маршрут: `/meetings`
- Шаги:
  1. Открыть meetings list.
  2. Использовать base list interactions (open item, filtering/search if available).
  3. Return to list from item screen.
- Ожидается: list renders, navigation to details works, returning to list keeps stable behavior.
- Visual: no DOM/layout changes in list/table/cards and controls.

### MEET-02 — Meeting creation and upload screens
- Маршруты: `/meetings/create`, `/meetings/upload`
- Шаги:
  1. Открыть create route, fill required fields, submit draft/create action.
  2. Открыть upload route, attach file/metadata (where available).
  3. Validate success and error states.
- Ожидается: creation/upload flows work and error states are displayed predictably.
- Visual: no DOM/layout changes for forms, dropzones, action buttons, and validation blocks.

### MEET-03 — Meeting details and comments/chat panel
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть existing meeting details.
  2. Проверить comments panel rendering and message interactions.
  3. Reload page and confirm data rehydration.
- Ожидается: details page remains functional, comments/chat interactions behave consistently.
- Visual: no DOM/layout changes in meeting header, timeline, sidebars, and comments area.

### PROJ-01 — Projects list and details transition
- Маршруты: `/projects`, `/projects/:projectId`
- Шаги:
  1. Открыть projects list.
  2. Navigate to project details.
  3. Navigate back to list.
- Ожидается: routing and data load are stable across list/details transitions.
- Visual: no DOM/layout changes for project cards/table and details sections.

### PROJ-02 — Project CRUD key actions
- Маршруты: `/projects`, `/projects/:projectId`
- Шаги:
  1. Create or edit a project (according to available permissions).
  2. Delete/archive project where allowed.
  3. Validate list refresh and details state.
- Ожидается: CRUD actions complete without navigation regressions.
- Visual: no DOM/layout changes in project forms, modals, and action areas.

### COMP-01 — Company page and member management entry points
- Маршрут: `/company`
- Шаги:
  1. Открыть company page.
  2. Инициировать add/edit/delete member flows to entry/confirm stage.
  3. Validate role/member controls visibility by permissions.
- Ожидается: company member workflows are reachable and interactive.
- Visual: no DOM/layout changes in member table/list, forms, and action controls.

### AI-01 — Ask AI in meeting details
- Маршрут: `/meetings/:id` (widget context)
- Шаги:
  1. Открыть meeting details and open `AskAiWidget`.
  2. Send a prompt and wait for assistant response.
  3. Close/reopen widget and verify current chat session state.
- Ожидается: AI widget opens, sends prompt, receives response, and preserves expected session behavior.
- Visual: no DOM/layout changes in widget container, message list, and composer area.

### AI-02 — Ask AI in project details
- Маршрут: `/projects/:projectId` (widget context)
- Шаги:
  1. Открыть project details and open `AskAiWidget`.
  2. Начать a new thread and switch between threads.
  3. Проверить recovery after reload.
- Ожидается: AI thread management works consistently in project context.
- Visual: no DOM/layout changes in widget tabs, thread list, and controls.

### DASH-01 — Dashboard shell and navigation entry points
- Маршрут: `/dashboard`
- Шаги:
  1. Открыть dashboard landing.
  2. Проверить core dashboard blocks/cards and quick navigation actions.
  3. Navigate to one linked feature route and return back.
- Ожидается: dashboard shell remains stable and navigation entry points work without runtime errors.
- Visual: no DOM/layout changes in dashboard header, card grid, and action areas.

### NOTIF-01 — Global notifications panel and settings toggles
- Маршрут: protected pages with top navigation (for example `/meetings` and `/projects`)
- Шаги:
  1. Открыть notifications panel from the header.
  2. Expand grouped notifications and validate read/unread interactions.
  3. Открыть notifications settings section and toggle one setting.
- Ожидается: notifications panel/settings flows are interactive and state updates are applied predictably.
- Visual: no DOM/layout changes in notifications list rows, groups, toggles, and badges.

### HELP-01 — Help center page and support modal flow
- Маршрут: `/dashboard/help-center`
- Шаги:
  1. Открыть help center page and verify FAQ/search blocks.
  2. Открыть support modal and fill required fields.
  3. Attach a small file and submit/cancel according to environment permissions.
- Ожидается: help-center flows stay functional and support modal flow remains stable.
- Visual: no DOM/layout changes in help-center sections, modal layout, and file upload area.

## Волна E Feature Stack Coverage (TASK-199)

| Feature stack | Волна E task(s) | Manual scenario IDs in this checklist | Feature checklist artifact | Contract test artifact |
|---|---|---|---|---|
| `auth` | `TASK-188` | `AUTH-01`, `AUTH-02` | `docs/auth/auth-component-integration-checklist.md` | `tests/features/auth/task-152-auth-component-integration-contract.test.ts` |
| `dashboard` | `TASK-188` | `DASH-01` | `docs/dashboard/dashboard-integration-checklist.md` | `tests/features/dashboard/task-104-dashboard-integration-contract.test.ts` |
| `projects` | `TASK-189` | `PROJ-01`, `PROJ-02` | `docs/projects/projects-component-integration-checklist.md` | `tests/features/projects/task-146-projects-component-integration-contract.test.ts` |
| `company` | `TASK-190` | `COMP-01` | `docs/company/company-component-integration-checklist.md` | `tests/features/company/task-149-company-component-integration-contract.test.ts` |
| `participants` | `TASK-190` | `COMP-01` | `docs/participants/participants-stack-integration-checklist.md` | `tests/features/participants/task-158-participants-stack-integration-contract.test.ts` |
| `meetings/forms-dialogs` | `TASK-191` | `MEET-01`, `MEET-02` | `docs/meetings/meetings-forms-dialogs-integration-checklist.md` | `tests/features/meetings/task-134-meetings-forms-dialogs-integration-contract.test.ts` |
| `meetings/realtime (chat+recording+comments)` | `TASK-192` | `MEET-03` | `docs/meetings/meetings-chat-integration-checklist.md` + `docs/meetings/meetings-recording-integration-checklist.md` | `tests/features/meetings/task-131-meetings-chat-integration-contract.test.ts` + `tests/features/meetings/task-125-meetings-recording-integration-contract.test.ts` |
| `ai-chat` | `TASK-193` | `AI-01`, `AI-02` | `docs/ai-chat/ai-chat-component-integration-checklist.md` | `tests/features/ai-chat/task-140-ai-chat-component-integration-contract.test.ts` |
| `notifications` | `TASK-193` | `NOTIF-01` | `docs/notifications/notifications-component-integration-checklist.md` | `tests/features/notifications/task-143-notifications-component-integration-contract.test.ts` |
| `integrations` | `TASK-194` | `PROJ-02` | `docs/integrations/integrations-component-integration-checklist.md` | `tests/features/integrations/task-155-integrations-component-integration-contract.test.ts` |
| `share` | `TASK-195` | `MEET-03`, `PROJ-02` | `docs/share/share-stack-integration-checklist.md` | `tests/features/share/task-161-share-stack-integration-contract.test.ts` |
| `upload-meeting` | `TASK-195` | `MEET-02` | `docs/upload-meeting/upload-meeting-stack-integration-checklist.md` | `tests/features/upload-meeting/task-164-upload-meeting-stack-integration-contract.test.ts` |
| `help-center` | `TASK-196` | `HELP-01` | `docs/help-center/help-center-stack-integration-checklist.md` | `tests/features/help-center/task-167-help-center-stack-integration-contract.test.ts` |

## Primary Run Template

Use this table for manual primary run reporting in `docs/progress.md`:

| Сценарий | Status (`PASS`/`FAIL`) | Notes |
|---|---|---|
| AUTH-01 |  |  |
| AUTH-02 |  |  |
| MEET-01 |  |  |
| MEET-02 |  |  |
| MEET-03 |  |  |
| PROJ-01 |  |  |
| PROJ-02 |  |  |
| COMP-01 |  |  |
| AI-01 |  |  |
| AI-02 |  |  |
| DASH-01 |  |  |
| NOTIF-01 |  |  |
| HELP-01 |  |  |

## Волна E Feature Stack Run Template (TASK-199)

Use this table to lock full feature-stack verification coverage for Волна E in `docs/progress.md`:

| Feature stack | Manual scenarios | Status (`PASS`/`FAIL`) | Notes |
|---|---|---|---|
| auth | AUTH-01, AUTH-02 |  |  |
| dashboard | DASH-01 |  |  |
| projects | PROJ-01, PROJ-02 |  |  |
| company | COMP-01 |  |  |
| participants | COMP-01 |  |  |
| meetings/forms-dialogs | MEET-01, MEET-02 |  |  |
| meetings/realtime | MEET-03 |  |  |
| ai-chat | AI-01, AI-02 |  |  |
| notifications | NOTIF-01 |  |  |
| integrations | PROJ-02 |  |  |
| share | MEET-03, PROJ-02 |  |  |
| upload-meeting | MEET-02 |  |  |
| help-center | HELP-01 |  |  |
