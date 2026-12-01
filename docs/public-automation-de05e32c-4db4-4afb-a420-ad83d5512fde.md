# Native public automation qualification — 2026-10-26

Attempt: de05e32c-4db4-4afb-a420-ad83d5512fde. Actually run: true. Origin: http://127.0.0.1:8081.
Maximum one disposable account, one native Node four-check scan, 1 generation POST(s). Mode: translation-only. No retries/fallback.
Translation-only: summary/chat POSTs forbidden; both auto-summary and chat are not prerequisites. One fresh report, at most one translation POST, no retry. Summary/chat/history/relogin are NOT_RUN.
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
| coverage_click | PASS | VERIFIED |
| report | PASS | VERIFIED |
| always_open_chat | NOT_RUN | NOT_RUN |
| summary_initial_missing | NOT_RUN | NOT_RUN |
| summary | NOT_RUN | NOT_RUN |
| chat_1 | NOT_RUN | NOT_RUN |
| chat_2 | NOT_RUN | NOT_RUN |
| history_reload | NOT_RUN | NOT_RUN |
| summary_reload_no_post | NOT_RUN | NOT_RUN |
| summary_reload_restore | NOT_RUN | NOT_RUN |
| preferences_ru | BLOCKED | UI_NOT_DEPLOYED |
| translation | BLOCKED | PROVIDER_STOP_NO_RETRY |
| translation_toggle | BLOCKED | PREREQUISITE_UNAVAILABLE |
| preferences_fresh_context | NOT_RUN | NOT_RUN |
| fresh_login | NOT_RUN | NOT_RUN |
| history_fresh_login | NOT_RUN | NOT_RUN |
| summary_fresh_login_restore | NOT_RUN | NOT_RUN |
| anonymous_denial | PASS | VERIFIED |
| settings_owner_isolation | BLOCKED | SECOND_OWNER_NOT_AUTHORIZED |
| preservation | PASS | VERIFIED |
| safety | PASS | VERIFIED |
