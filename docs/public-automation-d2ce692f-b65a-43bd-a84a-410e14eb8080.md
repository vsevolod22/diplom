# Native public automation qualification — 2026-10-26

Attempt: d2ce692f-b65a-43bd-a84a-410e14eb8080. Actually run: true. Origin: http://127.0.0.1:8081.
Maximum one disposable account, one native Node four-check scan, 3 generation POST(s). Mode: chat-translation-only. No retries/fallback.
Isolated chat/translation scope: summary POSTs are forbidden, auto-summary stays off; summary generation/restore cases are NOT_RUN, not accepted or diagnosed. Fresh account and native completed report are required; this is not resume of any previous attempt.
Metadata only: no answers, selected source text, conversations, credentials, screenshots, HAR or storage state.
Already-admitted summary transport may be observed during bounded cleanup; consumption remains UNKNOWN and this cannot qualify a failed/skipped case.
Already-admitted summary capture: NOT_ADMITTED; consumption: UNKNOWN.
Russian/schema/citation checks do not establish semantic accuracy or translation fidelity. Review only in memory.
No foreign-owner isolation claim: only one account is authorized. Summary reload/fresh-login restoration requires passive GET, never another POST.
Require the durable-owner-scan retention header. API restart/backup/restore durability is not exercised by this browser run.
Source changes and offline tests are not deployment or live acceptance. Only the coordinator may execute after confirming the actual source rollout.

| Case | Result | Code |
| --- | --- | --- |
| tooling | PASS | VERIFIED |
| owner_registration | PASS | VERIFIED |
| preferences_original | PASS | VERIFIED |
| native_scan | PASS | VERIFIED |
| estimate | PASS | VERIFIED |
| coverage_click | FAIL | ASSERTION_FAILED |
| report | PASS | VERIFIED |
| always_open_chat | PASS | VERIFIED |
| summary_initial_missing | NOT_RUN | NOT_RUN |
| summary | NOT_RUN | NOT_RUN |
| chat_1 | BLOCKED | LLM_HTTP_ERROR |
| chat_2 | BLOCKED | PROVIDER_STOP_NO_RETRY |
| history_reload | BLOCKED | PREREQUISITE_UNAVAILABLE |
| summary_reload_no_post | NOT_RUN | NOT_RUN |
| summary_reload_restore | NOT_RUN | NOT_RUN |
| preferences_ru | BLOCKED | PROVIDER_STOP_NO_RETRY |
| translation | BLOCKED | PROVIDER_STOP_NO_RETRY |
| translation_toggle | BLOCKED | PREREQUISITE_UNAVAILABLE |
| preferences_fresh_context | BLOCKED | PREREQUISITE_UNAVAILABLE |
| fresh_login | BLOCKED | PREREQUISITE_UNAVAILABLE |
| history_fresh_login | BLOCKED | PREREQUISITE_UNAVAILABLE |
| summary_fresh_login_restore | NOT_RUN | NOT_RUN |
| anonymous_denial | PASS | VERIFIED |
| settings_owner_isolation | BLOCKED | SECOND_OWNER_NOT_AUTHORIZED |
| preservation | PASS | VERIFIED |
| safety | PASS | VERIFIED |
