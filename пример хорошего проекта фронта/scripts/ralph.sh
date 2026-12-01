#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

WORKFLOW_MODE="${RALPH_WORKFLOW_MODE:-default}"

is_wsl() {
  [[ -n "${WSL_DISTRO_NAME:-}" ]] || grep -qiE "(microsoft|wsl)" /proc/version 2>/dev/null
}

default_tasks_file() {
  case "$WORKFLOW_MODE" in
    company-refactor)
      echo "$ROOT_DIR/docs/tasks/tasks.company.json"
      ;;
    ai-chat-refactor)
      echo "$ROOT_DIR/docs/tasks/tasks.json"
      ;;
    meetings-refactor)
      echo "$ROOT_DIR/docs/tasks/tasks.meetings.json"
      ;;
    help-center-refactor)
      echo "$ROOT_DIR/docs/tasks/tasks.json"
      ;;
    vitepress-docs)
      echo "$ROOT_DIR/docs/tasks/tasks-vitepress-docs.json"
      ;;
    *)
      echo "$ROOT_DIR/docs/tasks/tasks.kubb.json"
      ;;
  esac
}

default_progress_file() {
  case "$WORKFLOW_MODE" in
    company-refactor)
      echo "$ROOT_DIR/docs/progress-company.md"
      ;;
    ai-chat-refactor)
      echo "$ROOT_DIR/docs/progress.md"
      ;;
    meetings-refactor)
      echo "$ROOT_DIR/docs/progress-meetings.md"
      ;;
    help-center-refactor)
      echo "$ROOT_DIR/docs/progress.md"
      ;;
    vitepress-docs)
      echo "$ROOT_DIR/docs/progress-vitepress-docs.md"
      ;;
    *)
      echo "$ROOT_DIR/docs/progress.md"
      ;;
  esac
}

default_run_forever() {
  if is_wsl; then
    echo "1"
  else
    echo "0"
  fi
}

default_agent_retries() {
  if [[ "$(default_run_forever)" == "1" ]]; then
    echo "0"
  else
    echo "4"
  fi
}

default_no_progress_limit() {
  if [[ "$(default_run_forever)" == "1" ]]; then
    echo "0"
  else
    echo "3"
  fi
}

TASKS_FILE="${TASKS_FILE:-$(default_tasks_file)}"
PROGRESS_FILE="${PROGRESS_FILE:-$(default_progress_file)}"
RUN_FOREVER="${RALPH_RUN_FOREVER:-$(default_run_forever)}"
AGENT_RETRIES="${RALPH_AGENT_RETRIES:-$(default_agent_retries)}"
RETRY_BACKOFF_SEC="${RALPH_RETRY_BACKOFF_SEC:-5}"
NO_PROGRESS_LIMIT="${RALPH_NO_PROGRESS_LIMIT:-$(default_no_progress_limit)}"
IDLE_BACKOFF_SEC="${RALPH_IDLE_BACKOFF_SEC:-30}"
AUTO_COMMIT_ENABLED="${RALPH_AUTO_COMMIT:-1}"
ENABLE_MCP="${RALPH_ENABLE_MCP:-1}"
ENABLE_CONTEXT7_MCP="${RALPH_ENABLE_CONTEXT7_MCP:-1}"
ENABLE_SEQUENTIAL_THINKING_MCP="${RALPH_ENABLE_SEQUENTIAL_THINKING_MCP:-1}"
ENABLE_MEMORY_MCP="${RALPH_ENABLE_MEMORY_MCP:-0}"
CODEX_CONFIG_FILE="${CODEX_CONFIG_FILE:-$HOME/.codex/config.toml}"
CODEX_MCP_ARGS=()

if [[ ! -f "$TASKS_FILE" ]]; then
  echo "Не найден файл задач: $TASKS_FILE" >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Требуется node для чтения файла задач" >&2
  exit 1
fi

touch "$PROGRESS_FILE"

if [[ "$RUN_FOREVER" == "1" ]]; then
  echo "RALPH_RUN_FOREVER=1: скрипт будет работать до закрытия всех pending задач." >&2
fi

init_codex_mcp_args() {
  CODEX_MCP_ARGS=()

  if [[ "$ENABLE_MCP" != "1" ]]; then
    return 0
  fi

  if ! command -v npx >/dev/null 2>&1; then
    echo "MCP отключены: не найден npx." >&2
    return 0
  fi

  if [[ "$ENABLE_CONTEXT7_MCP" == "1" ]] && ! codex_config_has_mcp_server "context7"; then
    CODEX_MCP_ARGS+=(-c 'mcp_servers.context7.command="npx"')
    CODEX_MCP_ARGS+=(-c 'mcp_servers.context7.args=["-y","@upstash/context7-mcp"]')
  fi

  if [[ "$ENABLE_SEQUENTIAL_THINKING_MCP" == "1" ]] && ! codex_config_has_mcp_server "sequential_thinking"; then
    CODEX_MCP_ARGS+=(-c 'mcp_servers.sequential_thinking.command="npx"')
    CODEX_MCP_ARGS+=(-c 'mcp_servers.sequential_thinking.args=["-y","@modelcontextprotocol/server-sequential-thinking"]')
  fi

  if [[ "$ENABLE_MEMORY_MCP" == "1" ]] && ! codex_config_has_mcp_server "memory"; then
    CODEX_MCP_ARGS+=(-c 'mcp_servers.memory.command="npx"')
    CODEX_MCP_ARGS+=(-c 'mcp_servers.memory.args=["-y","@modelcontextprotocol/server-memory"]')
  fi
}

codex_config_has_mcp_server() {
  local server_name="$1"

  if [[ ! -f "$CODEX_CONFIG_FILE" ]]; then
    return 1
  fi

  grep -Eq "^\[mcp_servers\.${server_name}\]$" "$CODEX_CONFIG_FILE"
}

is_mcp_startup_error() {
  local output="$1"
  [[ "$output" == *"mcp startup: failed"* ]] || \
    [[ "$output" == *"MCP client for"*failed\ to\ start* ]] || \
    [[ "$output" == *"Error loading config.toml:"* ]] || \
    [[ "$output" == *"url is not supported for stdio"* ]] || \
    [[ "$output" == *"http_headers is not supported for stdio"* ]]
}

init_codex_mcp_args

resolve_agent() {
  if [[ -n "${RALPH_AGENT:-}" ]]; then
    if command -v "$RALPH_AGENT" >/dev/null 2>&1; then
      echo "$RALPH_AGENT"
      return 0
    fi
    echo "Агент из RALPH_AGENT не найден: $RALPH_AGENT" >&2
    return 1
  fi

  # В этом проекте по умолчанию используем codex.
  if command -v codex >/dev/null 2>&1; then
    echo "codex"
    return 0
  fi

  if command -v claude >/dev/null 2>&1; then
    echo "claude"
    return 0
  fi

  return 1
}

run_agent() {
  local agent="$1"
  local prompt="$2"

  case "$agent" in
    claude)
      claude --permission-mode acceptEdits -p "$prompt"
      ;;
    codex)
      local output_file
      output_file="$(mktemp -t ralph_codex.XXXXXX)"
      codex exec --full-auto --color never -C "$ROOT_DIR" "${CODEX_MCP_ARGS[@]}" --output-last-message "$output_file" "$prompt" >/dev/null
      cat "$output_file"
      rm -f "$output_file"
      ;;
    *)
      echo "Unsupported agent: $agent" >&2
      return 1
      ;;
  esac
}

run_agent_once() {
  local agent="$1"
  local prompt="$2"

  case "$agent" in
    codex)
      local output_file
      local log_file
      local exit_code

      output_file="$(mktemp -t ralph_codex_msg.XXXXXX)"
      log_file="$(mktemp -t ralph_codex_log.XXXXXX)"
      exit_code=0

      echo "Запуск codex exec..." >&2
      set +e
      codex exec --full-auto --color never -C "$ROOT_DIR" "${CODEX_MCP_ARGS[@]}" --output-last-message "$output_file" "$prompt" 2>&1 | tee "$log_file" >&2
      exit_code=${PIPESTATUS[0]}
      set -e

      local msg
      local logs
      msg="$(cat "$output_file" 2>/dev/null || true)"
      logs="$(cat "$log_file" 2>/dev/null || true)"

      if [[ "$exit_code" -ne 0 ]] && [[ "${#CODEX_MCP_ARGS[@]}" -gt 0 ]] && is_mcp_startup_error "$logs"; then
        echo "MCP не стартовали. Повторяю codex exec без MCP..." >&2
        : > "$output_file"
        : > "$log_file"
        set +e
        codex exec --full-auto --color never -C "$ROOT_DIR" --output-last-message "$output_file" "$prompt" 2>&1 | tee "$log_file" >&2
        exit_code=${PIPESTATUS[0]}
        set -e
        msg="$(cat "$output_file" 2>/dev/null || true)"
        logs="$(cat "$log_file" 2>/dev/null || true)"
      fi

      rm -f "$output_file" "$log_file"

      if [[ "$exit_code" -eq 0 ]]; then
        printf '%s\n' "$msg"
        return 0
      fi

      # Возвращаем диагностический лог и не дублируем финальное сообщение,
      # если оно уже попало в stdout/stderr раннера.
      printf '%s\n' "$logs"
      if [[ -n "$msg" && "$logs" != *"$msg"* ]]; then
        printf '%s\n' "$msg"
      fi
      return "$exit_code"
      ;;
    *)
      # Для других агентов оставляем старый путь.
      run_agent "$agent" "$prompt"
      ;;
  esac
}

is_transient_agent_error() {
  local output="$1"
  [[ "$output" == *"Reconnecting..."* ]] || \
    [[ "$output" == *"stream disconnected before completion"* ]] || \
    [[ "$output" == *"error sending request for url"* ]] || \
    [[ "$output" == *"failed to record rollout items"* ]] || \
    [[ "$output" == *"channel closed"* ]] || \
    [[ "$output" == *"Failed to create session"* ]] || \
    [[ "$output" == *"internal error; agent loop died unexpectedly"* ]]
}

run_agent_with_retry() {
  local agent="$1"
  local prompt="$2"
  local attempt=1
  local retry_mode="finite"

  if [[ "$RUN_FOREVER" == "1" || "$AGENT_RETRIES" -le 0 ]]; then
    retry_mode="infinite"
  fi

  while true; do
    local output
    if output="$(run_agent_once "$agent" "$prompt")"; then
      printf '%s\n' "$output"
      return 0
    fi

    if ! is_transient_agent_error "$output"; then
      if [[ "$retry_mode" != "infinite" ]]; then
        echo "Нетранзиентная ошибка агента. Останавливаю скрипт." >&2
        return 1
      fi

      local non_transient_sleep=$((RETRY_BACKOFF_SEC * attempt))
      echo "Нетранзиентная ошибка агента, но включен бесконечный режим. Повтор через ${non_transient_sleep}с..." >&2
      sleep "$non_transient_sleep"
      ((attempt++))
      continue
    fi

    if [[ "$retry_mode" != "infinite" && "$attempt" -eq "$AGENT_RETRIES" ]]; then
      echo "Ошибка агента после $AGENT_RETRIES попыток. Останавливаю скрипт." >&2
      return 1
    fi

    local sleep_sec=$((RETRY_BACKOFF_SEC * attempt))
    if [[ "$retry_mode" == "infinite" ]]; then
      echo "Транзиентная ошибка агента (попытка $attempt, бесконечный режим). Повтор через ${sleep_sec}с..." >&2
    else
      echo "Транзиентная ошибка агента (попытка $attempt/$AGENT_RETRIES). Повтор через ${sleep_sec}с..." >&2
    fi
    sleep "$sleep_sec"
    ((attempt++))
  done

  return 1
}

speak() {
  local text="$1"
  if command -v say >/dev/null 2>&1; then
    say -v Milena "$text"
  fi
}

pending_count() {
  node - "$TASKS_FILE" <<'NODE'
const fs = require('fs');
const file = process.argv[process.argv.length - 1];
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
console.log(data.tasks.filter((t) => t.status === 'pending').length);
NODE
}

done_count() {
  node - "$TASKS_FILE" <<'NODE'
const fs = require('fs');
const file = process.argv[process.argv.length - 1];
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
console.log(data.tasks.filter((t) => t.status === 'done').length);
NODE
}

has_pending_tasks() {
  [[ "$(pending_count)" -gt 0 ]]
}

pending_ids() {
  node - "$TASKS_FILE" <<'NODE'
const fs = require('fs');
const file = process.argv[process.argv.length - 1];
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const task of data.tasks) {
  if (task.status === 'pending') {
    console.log(task.id);
  }
}
NODE
}

find_completed_task_ids() {
  local before_ids="$1"
  local after_ids="$2"

  comm -23 \
    <(printf '%s\n' "$before_ids" | sed '/^$/d' | sort -u) \
    <(printf '%s\n' "$after_ids" | sed '/^$/d' | sort -u)
}

build_prompt() {
  case "$WORKFLOW_MODE" in
    company-refactor)
      cat <<'EOF'
@AGENTS.md @docs/architecture/forms-query-kubb-and-boundaries-ideas.md @docs/rpd.refactoring.md @docs/tasks/tasks.company.json @docs/progress-company.md @package.json @src/features/company @src/pages/dashboard/company
Проект: React + TypeScript + Vite. Активный backlog в `docs/tasks/tasks.company.json` — refactor и cleanup модуля `company` как пилотной зоны для новой схемы ownership (`TanStack Query + RHF/Zod + Zustand + Kubb-first`).

1. Прочитай `AGENTS.md`, `docs/architecture/forms-query-kubb-and-boundaries-ideas.md`, `docs/rpd.refactoring.md`, `docs/tasks/tasks.company.json` и `docs/progress-company.md`.
2. Примени правила из `$juniors-best-practice`, `$tanstack-query`, `$react-hook-form` и `$zod` как рабочие guardrails для решения.
3. Выбери ОДНУ pending‑задачу с максимальным приоритетом и проверь, что её dependencies имеют статус `done`.
4. Работай только над выбранной задачей; не смешивай несколько wave company-refactor в одном проходе.
5. Scope этого трека:
   - `src/features/company/**`
   - `src/pages/dashboard/company/**`
   - `src/features/company/index.ts`
   - `docs/progress-company.md`, `docs/tasks/tasks.company.json`, при необходимости `docs/rpd.refactoring.md`
6. Source-of-truth правила:
   - TanStack Query владеет server state и cache orchestration.
   - RHF + Zod владеют form state, submit lifecycle и validation boundaries.
   - Zustand допустим только для coarse-grained client flow state; не дублируй туда server state и RHF state.
   - Generated Kubb файлы не редактируй вручную.
   - Сохраняй `kubb-first` transport baseline и не создавай локальные DTO/query-key дубликаты без причины.
   - Не удаляй оправданные schema-gap mappers и domain/UI mappers (`company-member.mappers.ts`, `company-page.mappers.ts`), если задача явно этого не требует.
   - Не создавай новые god-hooks, god-stores, neutral shims или разросшиеся public barrels.
7. Для query/mutation facade cleanup предпочитай generated Kubb hooks/options, bounded `enabled/select/error mapping` и локальный `useQueryClient()` вместо скрытых singleton infrastructure зависимостей.
8. Для form/dialog задач следуй RHF/Zod правилам:
   - полные `defaultValues`
   - узкие subscriptions (`useWatch`, `useFormState`)
   - форма не должна смешиваться с page flow state
   - lookup/query logic и surface-model по возможности отделяй от RHF boundary
9. Для page-level задач уменьшай orchestration concentration и giant prop shaping; страница должна двигаться к thin composition layer.
10. Если сужаешь `features/company` public API, в том же diff переводи consumers на корректные import paths.
11. Выполни все `test_steps` выбранной задачи. Если нужен build/typecheck — реально запусти его.
12. Переведи задачу в `done` только после проверки; добавь summary в `docs/progress-company.md`.
13. Сделай git commit только по этой задаче (или оставь изменения, `scripts/ralph.sh` попробует автокоммит).
Если задача полностью завершена, выведи <promise>COMPLETE</promise>.
EOF
      ;;
    meetings-refactor)
      cat <<'EOF'
@AGENTS.md @docs/architecture/forms-query-kubb-and-boundaries-ideas.md @docs/rpd.refactoring.md @docs/tasks/tasks.meetings.json @docs/progress-meetings.md @package.json @src/features/meetings @src/features/company @src/pages/dashboard/meeting @src/pages/dashboard/main @src/pages/dashboard/project-details @src/pages/dashboard/projects @src/features/projects
Проект: React + TypeScript + Vite. Активный backlog в `docs/tasks/tasks.meetings.json` — завершение split и cleanup модуля `meetings`: `core`, `list`, `form`, `media`, `review`, `comments`, `members`, фиксация public API через `index.ts`, перевод consumers/tests/docs на новый graph без деградации UX.

1. Прочитай `AGENTS.md`, `docs/architecture/forms-query-kubb-and-boundaries-ideas.md`, meetings appendix в `docs/rpd.refactoring.md`, `docs/tasks/tasks.meetings.json` и `docs/progress-meetings.md`.
2. Посмотри `src/features/company/**` как reference bounded feature ownership и узкого public API.
3. Выбери ОДНУ pending-задачу с максимальным приоритетом и проверь, что её dependencies имеют статус `done`.
4. Работай только над выбранной задачей; не смешивай несколько wave meetings-refactor в одном проходе.
5. Примени правила из `$juniors-best-practice`, `$tanstack-query`, `$react-hook-form` и `$zod` как рабочие guardrails. Если semantics RHF/Zod/TanStack Query неочевидны из кода и `AGENTS.md`, сверяйся с Context7 до изменения boundary.
6. Обязательно следуй role-loop `implementer -> validator -> tester -> regression-guard -> debugger`.
7. Если toolchain поддерживает subagents, реально разложи работу по ролям:
   - `implementer`: делает bounded change в рамках выбранной meetings wave;
   - `validator`: независимо проверяет соответствие diff `AGENTS.md`, `docs/rpd.refactoring.md`, acceptance criteria и owner-boundaries;
   - `tester`: выполняет все `test_steps`, typecheck/build/targeted suites и не скрывает падения;
   - `regression-guard`: отдельно подтверждает behavioral parity и отсутствие функционального drift под видом split/cleanup;
   - `debugger`: подключается только если validator/tester/regression-guard нашли конкретную проблему, и чинит минимальную первопричину.
8. Если subagent tooling недоступен, выполни тот же role-loop последовательно сам и явно зафиксируй fallback в summary, не имитируя разделение ролей.
9. Scope этого трека:
   - `src/features/meetings/**`
   - direct consumers `meetings` в `src/pages/dashboard/**`, `src/features/projects/**` и других связанных зонах, только если меняется public contract или import graph
   - связанные `tests/features/meetings/**`, `tests/pages/**`, `tests/shared/**`, `tests/docs/**`, если это входит в выбранную задачу
   - `docs/tasks/tasks.meetings.json`, `docs/progress-meetings.md`, при необходимости `docs/rpd.refactoring.md` и `scripts/ralph.sh`
10. Source-of-truth правила:
   - внешний мир импортирует только из `@/features/meetings`;
   - sibling submodules импортируют только через `<submodule>/index.ts`;
   - текущий `src/features/meetings/index.ts` допускается только как временный compatibility shim;
   - TanStack Query владеет server state и cache orchestration;
   - RHF + Zod владеют form state, submit lifecycle и validation boundaries;
   - Zustand допустим только для coarse-grained client flow state;
   - generated Kubb файлы не редактируй вручную;
   - не создавай новые neutral adapters, ports, shims, god-hooks, god-stores и broad barrels без реальной причины.
11. Для `core`-задач сосредотачивай query keys/options, mutation/query wrappers, access normalization и canonical helpers в `core`, без UI и near-identity wrappers вокруг Kubb.
12. Для `form` и `review` задач следуй RHF/Zod правилам:
   - полные `defaultValues`
   - `zodResolver(...)`
   - узкие subscriptions (`useWatch`, `useFormState`)
   - `Controller` только для реально controlled widgets
   - canonical cache update через `setQueryData`, если mutation возвращает актуальный entity echo
13. Для `members`, `media`, `comments` и consumer migration задач не допускай drift обратно в legacy `model/modules/hooks/ui`; owner-подмодуль должен быть очевиден по import path и file responsibility.
14. Помни про отдельный риск трека: часть tests/docs читает legacy paths напрямую. Для waves по graph migration не ограничивайся runtime/build, а проверяй contract-based suites и documentation sync.
15. Выполни все `test_steps` выбранной задачи. Если в задаче есть build/typecheck/Jest/rg-проверки, реально запусти их.
16. Переведи задачу в `done` только после sign-off от validator, tester и regression-guard. В `docs/progress-meetings.md` кратко отметь вклад `implementer`, `validator`, `tester`, `regression-guard` и `debugger`, если он участвовал.
17. Сделай git commit только по этой задаче (или оставь изменения, `scripts/ralph.sh` попробует автокоммит).
Если задача полностью завершена, выведи <promise>COMPLETE</promise>.
EOF
      ;;
    help-center-refactor)
      cat <<'EOF'
@AGENTS.md @docs/architecture/forms-query-kubb-and-boundaries-ideas.md @docs/rpd.refactoring.md @docs/tasks/tasks.json @docs/progress.md @package.json @src/features/help-center @src/pages/dashboard/help-center @docs/help-center @tests/features/help-center
Проект: React + TypeScript + Vite. Активный трек — help-center refactor в общем `docs/tasks/tasks.json` (`TASK-241`…`TASK-250`): вынести coarse-grained flow state в Zustand, разрезать RHF + Zod + Kubb boundary и довести `help-center` до новой ownership-схемы без деградации UX.

1. Прочитай `AGENTS.md`, `docs/architecture/forms-query-kubb-and-boundaries-ideas.md`, `docs/rpd.refactoring.md`, `docs/tasks/tasks.json` и `docs/progress.md`.
2. Работай только по help-center backlog: выбирай ОДНУ pending-задачу из цепочки `TASK-241`…`TASK-250` с максимальным приоритетом и проверяй, что её dependencies имеют статус `done`.
3. Примени правила из `$juniors-best-practice`, `$react`, `$react-hook-form`, `$zod`, `$vercel-react-best-practices` и `$zustand-state-management` как рабочие guardrails.
4. Обязательно прочитай `execution` выбранной задачи и следуй role-loop `implementer -> validator -> tester -> debugger`.
5. Если toolchain поддерживает subagents, реально разложи работу по ролям:
   - `implementer`: делает bounded change в рамках выбранной help-center wave;
   - `validator`: независимо проверяет соответствие diff `AGENTS.md`, `docs/rpd.refactoring.md`, acceptance criteria и ownership boundaries;
   - `tester`: выполняет все `test_steps`, typecheck/build/targeted suites и не скрывает падения;
   - `debugger`: подключается только если validator/tester нашли конкретную проблему, и чинит минимальную первопричину.
6. Если subagent tooling недоступен, выполни тот же role-loop последовательно сам и явно зафиксируй fallback в summary, не имитируя разделение ролей.
7. Scope этого трека:
   - `src/pages/dashboard/help-center/**`
   - `src/features/help-center/**`
   - связанные `docs/help-center/**` и `tests/features/help-center/**` / `tests/docs/help-center/**`, только если это входит в выбранную задачу
   - `docs/tasks/tasks.json`, `docs/progress.md`, при необходимости `docs/rpd.refactoring.md`
8. Source-of-truth правила:
   - Zustand хранит только coarse-grained client flow state (`isSupportOpen`, `supportEntryPoint`, другое реально нужное orchestration state).
   - RHF + Zod владеют form values, validation, attachment field и submit lifecycle.
   - TanStack Query / generated Kubb остаются transport/server boundary; не делай faux query layer вокруг локального FAQ.
   - Generated Kubb файлы не редактируй вручную.
   - Не тащи RHF fields/errors, uploaded file, FAQ data, mutation echoes и server state в store.
   - Не создавай новые god-hooks, god-stores, neutral shims или faux API wrappers.
9. Для store-задач:
   - вводи только маленький feature-local store;
   - используй узкие selectors;
   - блокируй shadow-cache и дублирование form/server state.
10. Для form-задач:
   - полные `defaultValues`;
   - `register` для нативных полей там, где это позволяет shared UI;
   - `Controller` только для реально controlled widgets;
   - узкие subscriptions (`useWatch`, `useFormState`);
   - не используй effect-based sync там, где правильнее `defaultValues` / `reset(...)`.
11. Для mutation/schema-задач:
   - строй feature schema вокруг generated Kubb ticket contract;
   - закрывай `work_email` / `company` / `files[]` gap один раз на boundary;
   - не оставляй inline `FormData` drift и небезопасные transport casts в UI.
12. Выполни все `test_steps` выбранной задачи. Если в задаче есть build/typecheck/Jest, реально запусти их.
13. Переведи задачу в `done` только после sign-off от validator и tester. В `docs/progress.md` кратко отметь вклад `implementer`, `validator`, `tester` и `debugger`, если он участвовал.
14. Сделай git commit только по этой задаче (или оставь изменения, `scripts/ralph.sh` попробует автокоммит).
Если задача полностью завершена, выведи <promise>COMPLETE</promise>.
EOF
      ;;
    ai-chat-refactor)
      cat <<'EOF'
@AGENTS.md @docs/architecture/forms-query-kubb-and-boundaries-ideas.md @docs/rpd.refactoring.md @docs/tasks/tasks.json @docs/progress.md @package.json @src/features/ai-chat @src/pages/dashboard/meeting/view @src/pages/dashboard/project-details @docs/ai-chat @tests/features/ai-chat
Проект: React + TypeScript + Vite. Активный трек — ai-chat refactor в общем `docs/tasks/tasks.json` (`TASK-251`…`TASK-265`): базовый refactor уже доведен до `done`, текущий follow-up слой добавляет Zustand migration для shared client flow state, удаление `useAiChat.ts` как giant hook, owner-placement cleanup и live API/OpenAPI/Kubb contract alignment без деградации UX.

1. Прочитай `AGENTS.md`, `docs/architecture/forms-query-kubb-and-boundaries-ideas.md`, `docs/rpd.refactoring.md`, `docs/tasks/tasks.json` и `docs/progress.md`.
2. Работай только по ai-chat backlog: выбирай ОДНУ pending-задачу из цепочки `TASK-251`…`TASK-265` с максимальным приоритетом и проверяй, что её dependencies имеют статус `done`.
3. Примени правила из `$juniors-best-practice`, `$react`, `$tanstack-query`, `$vercel-react-best-practices` и `$zustand-state-management` как рабочие guardrails. Используй `$react-hook-form` и `$zod` только если выбранная задача прямо требует анализа boundary decision; не вводи RHF/Zod по инерции.
4. Обязательно прочитай `execution` выбранной задачи и следуй role-loop `implementer -> validator -> tester -> debugger`.
5. Если toolchain поддерживает subagents, реально разложи работу по ролям:
   - `implementer`: делает bounded change в рамках выбранной ai-chat wave;
   - `validator`: независимо проверяет соответствие diff `AGENTS.md`, `docs/rpd.refactoring.md`, acceptance criteria и ownership boundaries;
   - `tester`: выполняет все `test_steps`, typecheck/build/targeted suites и не скрывает падения;
   - `debugger`: подключается только если validator/tester нашли конкретную проблему, и чинит минимальную первопричину.
6. Если subagent tooling недоступен, выполни тот же role-loop последовательно сам и явно зафиксируй fallback в summary, не имитируя разделение ролей.
7. Scope этого трека:
   - `src/features/ai-chat/**`
   - route consumers `src/pages/dashboard/meeting/view/**` и `src/pages/dashboard/project-details/**`, только если это входит в выбранную задачу
   - связанные `docs/ai-chat/**` и `tests/features/ai-chat/**` / `tests/docs/ai-chat/**` / `tests/pages/dashboard/**`, только если это входит в выбранную задачу
   - `docs/tasks/tasks.json`, `docs/progress.md`, при необходимости `docs/rpd.refactoring.md`
8. Source-of-truth правила:
   - ai-chat должен следовать company-aligned ownership, но не копировать его механически: в текущей волне Zustand допустим только как feature-local store для shared client flow/session state и не должен превращаться в shadow-cache.
   - TanStack Query + generated Kubb владеют server state, query identity и transport pipeline; не пересобирай generated `queryKey/queryFn` вручную без реальной feature value.
   - local widget state (`activeTab`, copy success, input value, popovers) остается локальным, пока нет явной cross-tree orchestration причины.
   - Не делай shadow store для `thread_ids`, latest-thread response, fetched thread history, mutation echoes и других canonical server snapshots.
   - RHF/Zod не вводятся без отдельной продуктовой необходимости; ai-chat refactor не должен выдумывать form stack ради симметрии.
   - Generated Kubb файлы не редактируй вручную.
   - Не создавай новые god-hooks, god-stores, neutral shims, faux API wrappers или page-level glue фасады.
   - Company-style split означает: `modules/**` для feature compositions/sections/dialogs, `ui/**` только для leaf/presentational pieces; не держи feature subtrees в `ui/components/**`.
   - Длинный `useAiChat.ts` считается hotspot-ом и должен двигаться к bounded composition, а не оставаться mega-hook с transport/session/UI обязанностями сразу.
   - Смешанные слои `ui/model/**` и catch-all `ui/utils/**` для ai-chat считаются smell: UI-only helpers и типы должны жить рядом с реальным owner-модулем, а feature assemblies должны жить в `modules/**`.
   - Live API поведение важнее текущего локального snapshot-а OpenAPI/Kubb, если обнаружен drift; фиксируй расхождение либо upstream в spec/generation, либо в одном явном API-boundary owner-е, а не ad-hoc guards по всему feature.
9. Для query-задач:
   - предпочитай generated Kubb hooks и `query.select` вместо ручной реконструкции `QueryFunctionContext`, `generatedQueryFn` и локального `useQuery(...)`;
   - локализуй thread/message normalization в одном явном boundary owner-е;
   - сохраняй consumer contract (`enabled`, `staleTime`, `refetchOnWindowFocus`, return shape) без query-key drift.
10. Для model/lifecycle задач:
   - `useAiChat` не должен оставаться mega-owner сразу для latest-thread sync, ws coordination, persistence, send transport и UI derivation;
   - transport/session plumbing выноси в bounded modules там, где это упрощает owner boundaries;
   - page consumers должны оставаться thin integration points.
11. Для cleanup-задач:
   - пересматривай `auth-boundary.ts` и similar layers как кандидаты на near-identity cleanup;
   - удаляй только реально stale surface, false public promises и лишнюю indirection;
   - root public API `src/features/ai-chat/index.ts` должен оставаться узким.
12. Выполни все `test_steps` выбранной задачи. Если в задаче есть build/typecheck/Jest, реально запусти их.
13. Переведи задачу в `done` только после sign-off от validator и tester. В `docs/progress.md` кратко отметь вклад `implementer`, `validator`, `tester` и `debugger`, если он участвовал.
14. Сделай git commit только по этой задаче (или оставь изменения, `scripts/ralph.sh` попробует автокоммит).
Если задача полностью завершена, выведи <promise>COMPLETE</promise>.
EOF
      ;;
    vitepress-docs)
      cat <<'EOF'
@docs/tasks/tasks-vitepress-docs.json @docs/progress-vitepress-docs.md @vitepress-docs/package.json @vitepress-docs/docs/.vitepress/config.mts @vitepress-docs/docs
Проект: VitePress-документация для React + TypeScript + Vite приложения. Цель: собрать docs уровня framework/product handbook для нового разработчика.

1. Прочитай docs/tasks/tasks-vitepress-docs.json, включая top-level `agent_instructions` и `workflow_defaults`, docs/progress-vitepress-docs.md и текущие страницы в vitepress-docs/docs.
2. Выбери ОДНУ pending-задачу с максимальным приоритетом, проверь её dependencies и прочитай её блок `execution`, если он есть.
3. Для docs-задач ты выступаешь как orchestrator, а не как одиночный автор. Если toolchain поддерживает subagents, реально разложи работу на отдельных subagents по ролям. Обязательный контур:
   - `writer`: пишет или обновляет документацию и связанные nav/sidebar изменения;
   - `validator`: сверяет каждый тезис с реальным кодом/текущими docs, acceptance criteria и запрещает неподтверждённые утверждения;
   - `tester`: выполняет test_steps и обязательные build/check команды, не скрывая ошибки;
   - `debugger`: подключается только если validator/tester нашли проблему, и чинит минимальную корневую причину в docs/theme/config.
4. Если в выбранной задаче есть `execution.agents`, следуй этим ролям и deliverables буквально. Если блока нет, используй стандартный цикл `writer -> validator -> tester`, а `debugger` подключай по необходимости.
5. Не переводи задачу в `done`, пока validator не подтвердил контент, а tester не подтвердил проверки. Если subagent tooling недоступен, выполни тот же role-loop последовательно и явно зафиксируй fallback в summary вместо имитации субагентов.
6. Работай только над выбранной задачей; несвязанные изменения в дереве не трогай и не откатывай.
7. Редактируй в первую очередь vitepress-docs/docs/** и vitepress-docs/docs/.vitepress/config.mts. Код в src/** можно читать как источник истины, но не менять без прямой необходимости задачи.
8. Пиши документацию в стиле зрелых продуктовых docs:
   - объясняй систему сверху вниз: что это, зачем, где лежит в коде, как расширять;
   - не делай line-by-line пересказ файлов и не выписывай каждую функцию;
   - одна страница = одна тема;
   - язык простой, технический и без воды;
   - приоритет: onboarding, архитектура, data flow, folder map, feature boundaries, recipes;
   - примеры и утверждения должны опираться на реальный код проекта.
9. Если факт нельзя подтвердить по репозиторию, не добавляй его в docs.
10. Не добавляй новые зависимости без отдельной необходимости. Можно обновлять tasks/progress этого docs-трека.
11. Выполни все test_steps задачи. Обязательная проверка: `cd vitepress-docs && pnpm docs:build`.
12. Переведи задачу в done только после проверки; добавь summary в docs/progress-vitepress-docs.md. В summary кратко отметь, что сделали writer, validator, tester и, если был нужен, debugger.
13. Сделай git commit только по этой задаче (или оставь изменения, scripts/ralph.sh попробует автокоммит).
Если задача полностью завершена, выведи <promise>COMPLETE</promise>.
EOF
      ;;
    *)
      cat <<'EOF'
@AGENTS.md @docs/reports/KUBB_FIRST_PORTS_ADAPTERS_MAPPERS_AUDIT.md @docs/rpd.refactoring.md @docs/tasks/tasks.kubb.json @docs/progress.md @package.json @src/app @src/features @src/pages @src/shared/ui
Проект: React + TypeScript + Vite. Активный backlog в `docs/tasks/tasks.kubb.json` — безопасный cleanup лишних adapters/ports/shims и устранение `feature-internals.ts` по `docs/rpd.refactoring.md` и `docs/reports/KUBB_FIRST_PORTS_ADAPTERS_MAPPERS_AUDIT.md`.

1. Прочитай `AGENTS.md`, `docs/reports/KUBB_FIRST_PORTS_ADAPTERS_MAPPERS_AUDIT.md`, `docs/rpd.refactoring.md` и `docs/tasks/tasks.kubb.json`.
2. Выбери ОДНУ pending‑задачу с максимальным приоритетом и проверь, что её dependencies в статусе done.
3. Работай только над выбранной задачей; несвязанные изменения в дереве не трогай и не откатывай.
4. Scope для этого трека: `src/**/ports/**`, `src/**/adapters/**`, neutral boundary shims в `src/app/**`, `src/pages/**`, `src/features/**`, `src/shared/ui/**`, а также `src/pages/dashboard/model/adapters/feature-internals.ts`, связанные consumers, public barrels, docs и progress. Не трогай несвязанный product/UI код без прямой необходимости задачи.
5. Source-of-truth правила:
   - Удаляй только слои, которые в аудите отмечены как `явно не оправдано` или `нейтральные boundary shims`, либо явно перечислены в задаче.
   - Не трогай justified mappers, schema-gap shields, transport boundaries и websocket/query orchestration без отдельного указания задачи.
   - Если adapter/port/shim удаляется, в том же diff переводи всех его consumers на прямые imports из feature public API или реального owner-модуля.
   - `feature-internals.ts` должен быть устранен через прямые feature public imports; не создавай новый super-barrel ему на замену.
   - Не создавай новые adapters/ports/shims как замену удаляемому boilerplate.
   - Generated Kubb contracts и текущий transport-layer остаются source-of-truth и не редактируются вручную.
6. Если есть сомнение, оправдан ли слой, сверься с audit/RPD и выбирай консервативный вариант: лучше временно сохранить boundary, чем удалить schema-gap shield или semantically valuable mapper.
7. После cleanup удаляй мертвые exports, stale comments и search-hit остатки в той же задаче, если это входит в ее scope.
8. Выполни все test_steps выбранной задачи. Если для build/check нужен approval или сеть, запроси его, а не пропускай шаг.
9. Переведи задачу в done только после проверки; добавь summary в docs/progress.md.
10. Сделай git commit только по этой задаче (или оставь изменения, scripts/ralph.sh попробует автокоммит).
Если задача полностью завершена, выведи <promise>COMPLETE</promise>.
EOF
      ;;
  esac
}

build_task_commit_subject() {
  local task_id="$1"
  if [[ -z "$task_id" ]]; then
    echo "chore(tasks): complete task"
    return 0
  fi

  local task_slug
  task_slug="$(printf '%s' "$task_id" | tr '[:upper:]' '[:lower:]')"
  echo "chore(${task_slug}): complete task"
}

auto_commit_task() {
  local task_id="$1"

  if [[ "$AUTO_COMMIT_ENABLED" != "1" ]]; then
    return 0
  fi

  if ! command -v git >/dev/null 2>&1; then
    echo "Автокоммит пропущен: git не найден." >&2
    return 0
  fi

  if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "Автокоммит пропущен: текущая директория не git-репозиторий." >&2
    return 0
  fi

  if [[ -z "$(git status --porcelain)" ]]; then
    echo "Автокоммит пропущен: нет незакоммиченных изменений (вероятно, агент уже сделал commit)." >&2
    return 0
  fi

  local subject
  subject="$(build_task_commit_subject "$task_id")"

  echo "Пробую fallback-автокоммит: $subject"

  set +e
  git add -A
  local add_exit=$?
  local commit_exit=0
  if [[ "$add_exit" -eq 0 ]]; then
    git commit -m "$subject"
    commit_exit=$?
  fi
  set -e

  if [[ "$add_exit" -ne 0 || "$commit_exit" -ne 0 ]]; then
    echo "Автокоммит не удался (git add=$add_exit, git commit=$commit_exit). Продолжаю без остановки." >&2
    return 0
  fi

  echo "Автокоммит выполнен."
}

iteration=1
no_progress_streak=0

while has_pending_tasks; do
  echo "Итерация $iteration"
  echo "-----------------------------------"
  echo "Задач pending: $(pending_count), done: $(done_count)"
  echo "-----------------------------------"

  agent="$(resolve_agent)" || {
    echo "Не найден поддерживаемый агент. Установите 'codex' или 'claude', либо задайте RALPH_AGENT." >&2
    exit 1
  }

  prompt="$(build_prompt)"

  pending_before="$(pending_count)"
  done_before="$(done_count)"
  pending_ids_before="$(pending_ids)"

  if ! result="$(run_agent_with_retry "$agent" "$prompt")"; then
    if [[ "$RUN_FOREVER" == "1" ]]; then
      echo "Агент завершился с ошибкой, но включен бесконечный режим. Повтор через ${IDLE_BACKOFF_SEC}с..." >&2
      sleep "$IDLE_BACKOFF_SEC"
      ((iteration++))
      continue
    fi

    echo "Агент завершился с ошибкой. Прерываю выполнение scripts/ralph.sh." >&2
    exit 1
  fi

  echo "$result"

  pending_after="$(pending_count)"
  done_after="$(done_count)"
  pending_ids_after="$(pending_ids)"

  completed_task_ids="$(find_completed_task_ids "$pending_ids_before" "$pending_ids_after")"
  completed_task_count="$(printf '%s\n' "$completed_task_ids" | sed '/^$/d' | wc -l | tr -d ' ')"
  completed_task_id=""

  if [[ "$completed_task_count" -eq 1 ]]; then
    completed_task_id="$(printf '%s\n' "$completed_task_ids" | sed -n '1p')"
    echo "Зафиксирован переход в done: $completed_task_id"
  elif [[ "$completed_task_count" -gt 1 ]]; then
    echo "Зафиксировано несколько задач в done за итерацию:" >&2
    printf '%s\n' "$completed_task_ids" >&2
  fi

  if [[ -n "$completed_task_id" ]]; then
    auto_commit_task "$completed_task_id"
  fi

  if [[ "$result" == *"<promise>COMPLETE</promise>"* ]]; then
    echo "✓ TASK выполнен!"
    remaining="$pending_after"
    if [[ "$remaining" -eq 0 ]]; then
      echo "Все задачи выполнены!"
      speak "Хозяин, я всё сделалъ!"
      exit 0
    fi
    echo "Осталось задач: $remaining. Продолжаю..."
    speak "Задача готова. Продолжаю работу."
    no_progress_streak=0
  else
    if [[ "$pending_after" -eq "$pending_before" && "$done_after" -eq "$done_before" ]]; then
      ((no_progress_streak++))
      if [[ "$NO_PROGRESS_LIMIT" -gt 0 ]]; then
        echo "Прогресс не зафиксирован (серия: $no_progress_streak/$NO_PROGRESS_LIMIT)." >&2
      else
        echo "Прогресс не зафиксирован (серия: $no_progress_streak, лимит отключен). Повтор через ${IDLE_BACKOFF_SEC}с..." >&2
        sleep "$IDLE_BACKOFF_SEC"
      fi
    else
      no_progress_streak=0
    fi

    if [[ "$NO_PROGRESS_LIMIT" -gt 0 && "$no_progress_streak" -ge "$NO_PROGRESS_LIMIT" ]]; then
      echo "Достигнут лимит итераций без прогресса. Останавливаю скрипт, чтобы избежать бесконечного цикла." >&2
      exit 1
    fi
  fi

  ((iteration++))
done

echo "Завершено. Итераций: $((iteration - 1)). Pending: $(pending_count), done: $(done_count)"
speak "Хозяин, я сделалъ!"
