# Backend refactor candidate — 2026-11-11

## Scope and stop condition

Read-only discovery-boundary assessment; **proposal only, not implementation approval**.
Wait until the parent confirms the current deployment is complete and authorizes this exact write set.
This pass writes only this document; no code/tests, commands, Git, Docker, live/network/private-state or tracker operations.
No claim that remaining tasks or deployment are finished.

## Local guidance

Inspected the local `~/.agents/skills` inventory and `oldstartup/skills/system`; no backend-refactoring-specific skill found.
Read local `juniors-best-practice/AGENTS.md`: early returns, positive naming, preserve meaningful falsy values with `??`.
No skill installed/downloaded; parent owns selection of any additional vetted backend skill.

## One selected candidate: extract discovery page/continuation validation

**Observed complexity, not invented duplication:** `server/api/src/scans/image-search.ts:62–121` combines request parsing, rate/session admission, cursor replay, concurrency, upstream I/O, hostile-page validation, projection and state publication.
Its `:101–106` block mixes page metadata checks with a dense authority/path/credentials/fragment/query predicate inside that state machine.
Extract this block into one private synchronous function in the **same file**, provisionally `assertSearchPageMetadata(response, kind, term, nextPage, repository)`.
Use explicit guard clauses; retain the current URL/URLSearchParams semantics and exact error strings.
Call it at the original position, **after byte/time charging and before normalization/mapping/publication**.
Construct the expected URL only for non-null continuation, as today; return no URL for fetching.
No exported abstraction, generic HTTP helper, new module/dependency, cache, index or state-machine rewrite.

**Value:** make the untrusted upstream-response contract independently readable while leaving mutation/accounting sequencing visible in `search`.
This is a bounded security-reviewability improvement, not a claimed performance fix or vulnerability repair.
The repository-length duplication was already removed in the preceding discovery increment; do not redo that work.

## Exact proposed future write set

1. `server/api/src/scans/image-search.ts`: only the private extraction and its call; public signatures/constants unchanged.
2. `server/api/src/scans/image-search-generic.test.ts`: add characterization/regression cases through real `ImageSearchSessions.search` with injected in-memory upstream responses.
3. This plan: append actual validation/result after a separately authorized implementation.

Read-only guard references: `server/api/src/scans/image-search.test.ts`, `server/api/src/oci/gateway-transport.ts:9–37`, `server/api/src/scans/browser-scans.controller.ts:25–30`.
Explicit exclusions: LLM/provider/native HTTP metadata (AI-agent lane), auth, ledger audit formats, history stores/capacity557056, admission policies, UI label386, deployment/runtime and signed manifests.

## Characterize first, then extract

Existing coverage inspected, **not executed during this assessment**:
- `image-search.test.ts:45–59,89–125`: failed continuation retirement, malformed pages, hostile authority/path/query and no arbitrary-URL following.
- `image-search.test.ts:6–43,127–157`: owner/query/generation binding, cached replay, five-page cap, request/concurrency accounting.
- `image-search-generic.test.ts:20–118,121–220`: explicit repository/tag parsing, canonical bounds, case, scope, paging, continuation and fixed-Hub transport.

Before moving the block, extend the generic test file with a table covering:
- Both repository-search and explicit-repository tag-search paths; exact expected next URL accepted.
- Semantically equivalent URL query reordering/default HTTPS port accepted, not newly rejected by raw-string comparison.
- Missing/noninteger/negative count; missing/non-string next; malformed/relative next rejected with503 and only `IMAGE_SEARCH_UNAVAILABLE`.
- Changed origin/path/repository/tag case/page/page_size, credentials, fragment, extra or duplicated query keys rejected without follow-up egress.
- A valid first page followed by a hostile second page: exactly two injected fetch calls; replay of that cursor returns410 with no third call.
- Invalid page never reaches `mapSuggestion` or publishes candidates; subsequent fresh search confirms admission slots are released.
- `next:null` remains terminal; empty/duplicate pages with valid next remain incomplete, not falsely terminal.

Exercise production chain functions and assert DTOs/error codes/counters; no source-text assertions or production constructors/listeners.
Add passing characterization tests on the unchanged implementation, then perform the extraction and rerun the same checks.

## Failure hazards / invariants

- Keep byte debit and deadline checks before metadata validation; failed unknown-cost pages retire the session; `finally` still releases concurrency.
- Preserve invalid input400, expired/binding mismatch410, capacity/rate429, upstream-shape503 and safe non-echoed bodies.
- Retain exact origin/path, no credentials/fragment, query-pair count AND per-key single-value equality; `Object.fromEntries` alone loses duplicate detection.
- Never fetch upstream `next`; requests still use server-built `hubSearchUrl` and the fixed gateway.
- Preserve `tag !== null` / `tag ?? query`: explicit empty tag filter is meaningful; lowercasing it or using truthiness changes routing.
- Do not unify legacy `searchImages` with the stricter session validator: the former currently accepts result-only responses without count/next.
- Do not unify discovery parsing with `image-reference.ts`/`scan-request.ts`: their registry/selector/admission contracts intentionally differ.
- Keep canonical repository255/segment128/tag128, normalization/dedup order, `mapSuggestion` order and discovery≠permission distinction unchanged.
- Retain12/page,5pages/60candidates,128000/page/640000total,5s/25s,8global/2subject,30rpm,1024 session/rate bounds and all cursor/owner/generation guards.

## Bounded future validation and acceptance

After explicit GO, from `server/api`, run only the focused offline tests (outer timeout30s):
```sh
node --import tsx --test src/scans/image-search.test.ts src/scans/image-search-generic.test.ts
```
Use one additional bounded compiler-API command: read existing `tsconfig.json`, root the program at those two test files with their imports, `noEmit:true,incremental:false`, print all diagnostics (outer timeout30s).
No full suite/build, native engine/provider or deployed browser acceptance is needed to prove this pure extraction.
Accept only if characterization passes before/after, scoped types are clean, public observations/fetch counters match, and review finds no changed policy/state mutation order.
If the extraction needs changes outside the two source/test paths or reveals a real behavioral defect, stop and return that separately to the parent; do not hide a fix inside refactoring.

**Current disposition: PLAN ONLY. No tests/typecheck run and no behavior-preservation PASS claimed for an unimplemented change.**

## Authorized execution — DIP-TASK-58, 2026-11-11

Explicit parent GO after deployment supersedes the plan-only disposition above; no broader refactor authorized.
Read exact TASK58, full vendored skill and report13; no upstream Git/branch/commit actions followed.
Preserved pre-edit current repository bytes under ignored `test-results/refactor58/`; existing dirty work retained.
Added78 characterization subtests first: **103/103 PASS before extraction**, scoped TS0 diagnostics and lint PASS while production still baseline.
Extracted only private synchronous `assertSearchPageMetadata` in the same file at the exact original byte/time-check→validation→mapping boundary.
After extraction: **103/103 PASS**, scoped TS0 diagnostics, lint PASS; same test bytes and78 fully identical observations.
Observational SHA256: `49eee31ce75ea57cd9a8a23bed5a1449bd307efb1436b846ed90ff13a3165777`.
Exact reconstruction proves every production byte outside helper/call unchanged; companion test and prior test bodies preserved.
Full result, hashes, commands, limits and per-AC handoff: [16-discovery-refactor.md](16-discovery-refactor.md).
**Implementation ready for independent review; that review remains pending.** Parent alone owns tracker/spec/closure/deployment; no such action or out-of-scope source change made.
