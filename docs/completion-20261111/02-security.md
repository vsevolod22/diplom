# Security audit — 2026-11-11

Initial read-only baseline: read `.flownix`, fresh policy, complete TASK-4/5/6/32 comments/dependencies/references, DOC-1v9/3v9/4v2/13v2 and code. Dependencies returned no edges. Statuses remain 4=in_progress/35, 5=blocked/75, 6=blocked/90, 32=blocked/85. **None is fully closable.** PASS denotes only its stated scope.

Path prefixes: **A**=`server/api/src`, **B**=`server/broker`, **R**=`server/runtime`, **D**=`server/deploy`.

## Initial read-only per-AC assessment

| Task / AC | Result / exact evidence |
|---|---|
| 4: audit subject/target/scope/decision/time | **PASS SOURCE:** A/ledger/ledger.ts:282–286,1352–1362; security/scan-auth.guard.ts:18–22 passes constants, not bearer. **UNVERIFIED:** complete denial-to-sinks acceptance. |
| 4: scanner token leaves safe type/location/reason | **PASS OFFLINE:** secret-findings/scanner-errors tests; A/worker/secret-findings.ts:58–76 emits only identifiers/numeric position. |
| 4: raw env/credentials absent from response/log/LLM | **UNVERIFIED whole boundary.** Source minimization: A/llm/report-context.ts:104–109. Existing scans/scans.config.http.test.ts:19–109 and worker/secrets-publication-boundary.test.ts:95–146 cover controlled slices; inspected, not rerun. |
| 4: SSRF/argument injection, limits/check versions | **PASS scoped:** resolver pre-CONNECT negatives; fake-worker cancel/overflow. Fixed argv/no shell/minimal env/caps/deadline: A/worker/archive-process.ts:10–49. **UNVERIFIED:** native egress/resource/all-check matrix. |
| 5: exec/create/export/wrong-ID/ro-only denied before Engine | **PASS SOURCE/policy subset:** B/src/broker.ts:138–169; engine.ts:24–69 only constructs API1.47 GET. **UNVERIFIED:** actual seven-case counters/ro-only topology. |
| 5: unsafe boundary rejects; socket stays private | **PASS SOURCE:** B/src/broker.ts:139–164; main.ts:1–3 opens nothing. **UNVERIFIED:** qualified deployment/no-bypass. |
| 6: consented allowlist, ID/context/time/hash/image binding | **PASS projection subset:** nine broker tests; A/runtime/runtime-evidence.ts:18–71. **UNVERIFIED LIVE:** runtime-api.module.ts:35–47 has no default live port. |
| 6: later changes cannot rewrite history | **PASS SOURCE:** A/runtime/runtime-store.ts:127–133 immutable terminal/link triggers. **UNVERIFIED:** qualified HTTP→IPC→journal→Engine→restart/history acceptance. |
| 6: time/coverage/exclusions explicit | **PASS SOURCE:** R/docs/operator-runbook.md:7–10,69–83; R/src/contract.ts:381–383 requires exact exclusions. Imported running=true is historical. |
| 6: env/secret values absent everywhere | **PASS OFFLINE** projection canaries; **UNVERIFIED** qualified application/ingress/log boundary. |
| 32: browser register→me→logout→login through proxy | **UNVERIFIED NOW:** historical task acceptance, no current/public-HTTPS execution. |
| 32: restart preserves users | **PASS SOURCE:** D/compose.stand.yaml:67–76,119–121 durable volume. **UNVERIFIED** current public restart/restore. |
| 32: direct /api/v1/scans closed | **PASS STATIC:** D/public-stand.nginx.conf:649–651; cookie BFF remains separate under DOC-3. |
| 32: guest demo without registration | **UNVERIFIED NOW:** historical evidence only. |
| 32: no secrets/DB in build/frontend/Git; public URL | **PASS STATIC exclusions:** .dockerignore:4–24, .gitignore:11–25. **UNVERIFIED:** complete artifact/Git census and public TLS/edge/DR. |

## Initial audit: two offline commands

From `server/api`, each timeout20s:

```sh
node --import tsx --test src/worker/secret-findings.test.ts src/worker/scanner-errors.test.ts src/worker/scan-worker.cancel.test.ts src/oci/registry-resolver.test.ts
node --import tsx --test ../broker/tests/json.test.ts ../broker/tests/policy.test.ts
```

**16/16 PASS,3447ms; 9/9 PASS,156ms**; failed/skipped/cancelled0. No listeners/DB/deletions/Engine/provider calls; no fullsuite.

## Baseline proposal / exact human gates

- **4:** one synthetic denial+scanner-canary matrix across audit/SQLite/API/SSE/log/prepared-LLM context, provider calls0. No demonstrated production defect warrants source changes yet.
- **5/6:** operator separately authorizes/provides owned isolated Linux Engine1.47, reviewed controller/observer and exact enrollment per B/proof/EXTERNAL_FIXTURE.md:25–65,144–175; prove positive1/each-negative0/no-bypass. Then independently qualify application permit/IPC/journal/restart before bootstrap. Desktop socket/import/signature/mock is not qualification.
- **32:** owner supplies host/domain, trusted TLS/firewall, qualified per-client edge contract and off-host WAL-consistent backup/restore/RPO/RTO acceptance; authorize public auth/demo/restart smoke. A/auth/auth.controller.ts:197–199 intentionally distrusts forwarded IP. Parent alone deploys. Latest comment `21fc2d83…` records09-Nov successful rollout; historical HOLDs are not asserted current.

At the baseline, proposed writes were a synthetic test plus the stale broker README statement; actual writes were this report only. The subsequent explicit GO below supersedes that proposed test location. Production/security-policy writes remain forbidden.

Spec correction: server reports DOC-4 delta `37ad928f-7309-4429-9e8e-b763c66659bb` applied15-Oct despite stale prose. TASK-4/5/6 own delta lists empty; TASK-32 has applied deltas. Neither spec persistence nor strict-close paperwork supplies missing functional acceptance.

## GO increment — synthetic cross-sink regression

The existing report was read before edits. Exact authorized writes:

1. NEW `server/api/src/oci/audit-minimization-regression.test.ts`.
2. This report.
3. `server/broker/README.md`: only replace the stale proposed/unapplied claim with the actual15-Oct DOC-4v2 application and an explicit non-acceptance caveat. Historical review prose is otherwise preserved.

No production/security-policy, tracker/spec, Git, Docker/deploy or existing dirty-source changes. No production store constructor/migration/CLI, listener, permitted socket, real scanner, credentials, native runtime or provider activation. A read-only TASK23 criteria lookup was made; all tracker mutation/acceptance belongs to the parent.

The new fixture manually initializes only a **literal `:memory:` SQLite subset** and attaches real ledger/service prototypes without executing their constructors. It runs actual `scanPinned` with an injected EventEmitter/PassThrough child, actual ledger `audit`/`finishWithResult`/`finish`/owner queries, `ScansService` create/results/status/SSE, local `ReportReader.collect`, and actual legacy + ModuleAPI summary preparation. The file-opening `ReportReader.read` path is deliberately not called. Its synthetic ModuleAPI policy exists only in memory and is never installed in a runtime/provider composition.

Five cases cover: successful canary minimization/dedup; truncated output; nonzero scanner exit; hostile URL/argument create rejection; scanner argument rejection before spawn. Positive assertions establish two safe findings, exact safe audit/denial fields/time, failed-vs-checked/null-count semantics, original coordinates, terminal fencing, foreign-owner404, fixed argv/minimal environment, finite terminal SSE fields/no-store, real prepared user-message equality/hash and rejection of injected raw `Match` by ModuleAPI preparation. Negative assertions inspect every fixture SQL table, serialized SQLite bytes, API/SSE/prepared bodies and captured log methods. Resolver/fetch calls remain0; invalid scanner arguments launch0. This tests actual chain functions, not source-text matching.

### New validation (exactly two focused commands)

From `server/api`, command1 (20s outer bound):

```sh
node --import tsx --test src/oci/audit-minimization-regression.test.ts
```

Result **5/5 PASS**,898.6ms; this was before adding the ModuleAPI preparation assertion.

Command2 (30s outer bound) used inline TypeScript compiler API: read `tsconfig.json`, `createProgram(["src/oci/audit-minimization-regression.test.ts"], {...options,noEmit:true,incremental:false})`, print `getPreEmitDiagnostics`, then `spawnSync` the same focused test command with15s child bound. Final behavioral result **5/5 PASS**,908.0ms, failed/skipped/cancelled0, including ModuleAPI. Overall command exited1 because the initial fake-spawn overload cast produced **one TS2352**. Corrected only that test double to explicitly typed `string`/`readonly string[]|undefined`/`SpawnOptions|undefined` arguments and an intentional `unknown` bridge. Fresh editor diagnostics then reported **no errors/warnings**. No shell compiler/test rerun after this type-only correction: the two-command cap was honored. Do not label the initial compiler command PASS or editor diagnostics a fresh compiler run.

### TASK4 updated per-AC verdict

| AC | Verdict after increment |
|---|---|
| Audit allowlist/subject/target/scope/decision/time | **PASS SYNTHETIC** actual safe audit writes and real create-denial path; whole deployed audit/retention matrix **UNVERIFIED**. |
| Scanner token leaves safe type/location/reason | **PASS SYNTHETIC** actual adapter→SQL publication→API/SSE; duplicate coordinates and malformed/nonzero failures preserved. |
| Raw env/credentials excluded from logs/responses/LLM | **PASS tested Secrets chain**, including current ModuleAPI serializer and log/SQL-byte observations. CVE/SBOM/all providers/ingresses remain **UNVERIFIED**. |
| SSRF/argument injection not executed | **PASS hostile syntax before resolver and argument before fake spawn**; native DNS/redirect/network confinement remains **UNVERIFIED**. |
| Process timeouts/resources/check versions | Fixed argv/env/version and terminal behavior covered; prior fake timeout/overflow evidence retained. Native process/cgroup/all-check acceptance **UNVERIFIED**. |

**TASK4 remains not fully closable.** No production defect was established that authorizes a production repair.

## TASK23 — independent security review note (one lens only)

**Scoped SOURCE-ONLY SECURITY GO; full task acceptance UNVERIFIED.** Production review is independent of production authoring; this agent authored the regression, so it is not an independent approval of its own tests and not three separately completed reviews.

- **Untrusted content:** `src/features/scans/safeMarkdown.tsx:71–95` puts HTML-like/unfinished text into escaped React `<pre>` and has an inert error/loading fallback. `SafeMarkdownRenderer.tsx:6–23,58–66` disables raw HTML, maps images to text, validates HTTPS links and uses noopener/noreferrer/nofollow. `safeMarkdownPolicy.ts:58–65` rejects credentials, whitespace/control/backslash and non-HTTPS schemes. `ScanChatPanel.tsx:727,732` uses this renderer for questions/replies. No new concrete HTML/script-execution blocker established by source review. Existing `tests-vite/ui/scans/safeMarkdown.test.tsx` was inspected, **not run**.
- **Evidence/privacy/session:** regression supports only the minimized Secrets chain above. `LiveScanSession.tsx:19–46,55–70` closes private UI on failed verification and fences transport by generation/subject; `httpScanTransport.ts:44–70,140–177` rechecks identity, uses same-origin cookies/no-store/redirect:error and treats SSE as hints. This is not authenticated production E2E or blanket absence-of-secrets proof.
- **Accessible ordinary content:** `ScanScene.tsx:38–42` explicitly separates aria-hidden artwork from real content; `ScanShell.tsx:51–75` exposes navigation/demo labels; `ScanStatusAnnouncement.tsx:11–24` only announces stage/terminal transitions. Keyboard/focus, manual macOS SR/Windows NVDA, contrast/zoom,320/375px, reduced motion and performance/bundle comparisons were **NOT_RUN** here. Source checks do not replace them.
- **Provenance:** source notices for MagicCard/Motion Primitives/shadcn/Spectrum were read; `public/notices` contains shadcn/Spectrum notices/licenses. Built-distribution coverage for every shipped adaptation is **UNVERIFIED**, not an aesthetic/license gate or a fabricated publication approval.
- **Task boundary:** TASK23 requires separately evidenced security, correctness/a11y and OpenSpec reviews plus fixture/native separation. This is only the bounded security note, not those other reviews, live/browser/native acceptance or automatic TASK9/10 closure. Parent owns tracker disposition and any further acceptance run.

## Final read-only integration security review — 2026-11-11

**Scoped SOURCE SECURITY GO: no new leak/SSRF/guard-bypass blocker established in the named changes.** Baseline report read first; earlier failures/limits above remain historical evidence. This pass writes only this report: no source/test/README edits, Git/Flownix calls, Docker/live traffic, credentials/provider activation or policy mutation.

| Reviewed increment | Verdict / evidence |
|---|---|
| AI status: `A/llm/moduleapi-transport.ts` + `tests/moduleapi-infra.test.ts` | **PASS SOURCE.** Transport:59–63,129–131 supplies only status, no body, to the finite diagnostic; `openai-http-diagnostic.ts:16–30` rejects coercion/noninteger/out-of-range values. Non200 fails before reading headers/body. Existing fixed endpoint/gateway, verified TLS, one-shot synchronous dispatch, concurrency8, deadlines and byte caps remain. No retry/fallback, charge observation or liability release added. Tests:177–265 exercise actual transport→provider→exception-filter wrapping with canaries/getter traps and dispatch/accounting counters; inspected, **not rerun here**. Numeric429 is not recovery or billing evidence. |
| Discovery: `A/scans/image-search.ts` + `image-search-generic.test.ts` | **PASS SOURCE.** Exact baseline replacements independently confirmed: remove duplicate regex/120-result cutoff, canonicalize official names, validate through existing `isHubSearchRepository`. Discovery now retains valid longer names, still lowercase two-part/max255 total/max128 per segment; tags remain case-sensitive/max128. `gateway-transport.ts:9–37` fixes HTTPS Hub destination/path; controller:25–30 authenticates before search. Session:62–121 keeps subject/query/repository/generation cursor binding, checked continuation,12/page,5pages/60candidates,128000/page/640000total,5s/25s,8global/2subject/30rpm and1024 bounds. Discovery does not grant scan admission. Tests:68–118 cover boundaries and fixed-host threading; inspected, **not rerun**. |
| `src/pages/scans/ScanCreatePage.tsx:42` label | **PASS SOURCE, explicit bound change256→386**, not “all caps unchanged.” Byte comparison proves exactly one replacement:255-repository +3-separator +128-tag. Reason256, page/candidate caps, reference/coherence validation and owner/generation/consent/fresh-eligibility/recovery fences remain (:41–46,240–340,441–490). Rendered repository/tag content is JSX text (:535–577), not HTML or an outbound destination. |
| `src/widgets/layout/SiteLayout.tsx:41–60` skip-link | **PASS SOURCE SECURITY.** User-activated handler searches only the content subtree using fixed selectors, rejects hidden/inert/aria-hidden or CSS-hidden ancestors, then focuses target/root. No user-controlled selector/URL, transport, admission or cap path; route-only effect remains. Browser/VoiceOver/NVDA acceptance **UNVERIFIED by this lane**, not inferred from source. |

### Fresh corrected validation — exactly one bounded command

From `server/api`: inline Node compiler API reads `tsconfig.json`, creates a program rooted only at `src/oci/audit-minimization-regression.test.ts` (with its imports), `noEmit:true,incremental:false`, then `spawnSync(node,["--import","tsx","--test",file])`. Outer bound45s; test-child bound15s. **Scoped typecheck PASS,0 diagnostics,3088.5ms; same five tests PASS,577.047ms, failures/skips/cancellations0; combined exit0.** This is the first shell compiler/test rerun after the corrected spawn cast; it supersedes the outstanding compiler uncertainty, not the recorded initial TS2352. No other suite/build/native/browser test ran.

Nine sampled file hashes were identical before/after this command; author receipts matched for AI/discovery/label/history/summary-record. This is not an atomic whole-tree freeze.

| Path | SHA256 |
|---|---|
| A/llm/moduleapi-transport.ts | `18c6834e9b8099585b558550a58b8f8a8bbfd30a370fba8f2ce16c79b6cdcb85` |
| A/llm/tests/moduleapi-infra.test.ts | `d0ada4d84fb5a9f5440418debf2c525dd77ce1e102c57c16625e68bdb49c6c23` |
| A/scans/image-search.ts | `3c744a50b80cc2dffe5749b8e2c259d1445054685c6044c67532f1ad9fab31cc` |
| A/scans/image-search-generic.test.ts | `6cc0581710d687a3aba831332eabb63a70304e51b04eb2a066d4c5415ed2cc74` |
| src/pages/scans/ScanCreatePage.tsx | `c757b582b1bb110d3477cc58215cc0903c76d08bb903ee9204256a98eeb32a53` |
| src/widgets/layout/SiteLayout.tsx | `fae4746c99c4529050dab95f6c83cb7c6c2152b6a4e2fd6a82a44cc9bb13dc75` |
| A/llm/history-capacity.ts | `34d4077fd36681cce9412aa7ad59a44d3adc6ba8edf195aab0fb47771a36be4f` |
| A/llm/summary-record.ts | `22efae0fccb65217bc2cacf9532f908cea8e833ab17e125b018e93c04dfa98ff` |
| A/oci/audit-minimization-regression.test.ts | `92cbc026380e30fd35b1fec94144a5e2ec98a3310d5c0919fdb80435ce8c476b` |

**History preservation, not policy approval:** `history-capacity.ts` byte-equals `test-results/completion-20261111-ai-diagnostic/server__api__src__llm__history-capacity.ts.before`. Current owner-summary charge remains `(64/8)*69632 = 557056`; version unchanged. Its pre-existing dirty provenance is supplied by the handoff, not independently checked through Git. No262144 revert,557056 ratification, eviction, liability forgiveness or pending-delta application occurred; owner reconciliation remains explicit.

**Disposition:** existing TASK4 per-AC limits and TASK23 security-only note stand; no whole-product/deploy completion. Per supplied applied-delta coverage and `08-independent-review.md:118`, TASK43 already has sufficient original-contract formal coverage (DOC8v10/v11/v12). Reviewer8 handles final closure; this lane adds no native requirement or new spec gate. Parent alone owns deployment/tracker/spec decisions.

## TASK4 — exact-original-contract final review, 2026-11-11

**GO for functional acceptance of the original TASK4 security contract, on source + offline API/worker integration evidence. No remaining original-AC functional blocker established.** This supersedes the earlier broad TASK4 HOLD insofar as it required fresh whole-product/native/all-provider qualification. Historical failures and bounded evidence remain visible; this is not production-topology certification or automatic tracker closure.

### Authority: original task, not a reconstructed checklist

Read-only MCP reread: `DIP-TASK-4`, node `8bcd39bb-032c-4177-81a4-aba2c1b674b3`, version1, complete comment feed, binding `DIP-COMP-3`; dependency/reference reads returned empty. Exact body:

> Зафиксировать разрешённые поля аудита субъект/цель/scope/решение/время, allowlist ответа и логов, процессные timeouts/resource limits, версии checks и причины отказов; покрыть интеграционными тестами API/worker. Приёмка: отказанный запрос и scanner output с токеном оставляют лишь безопасные тип/место/причину; raw env/credentials не попадают в лог, ответ и LLM; SSRF и аргументная инъекция не исполняются.

The rows below group that unnumbered text; they do not invent additional numbered AC. Historical comments report earlier incomplete audit slices and later session/create-permit increments, not a new requirement to requalify every native/public release boundary for this task.

### Criterion-level review

| Original obligation | Verdict / concrete evidence |
|---|---|
| Audit fields and refusal reasons | **PASS SOURCE + INTEGRATION.** A/ledger/ledger.ts:1352–1362 writes fixed fields with a timestamp; guard:18–22 forwards constants, not bearer. Corrected inline observes5 exact rows:1 explicit accepted audit-writer invocation,3 real service denials (host scope, hostile URL, argv syntax),1 real auth-guard catch denial. Accepted enqueue itself is not claimed exercised by that explicit writer invocation. |
| Process timeouts/resource limits/check versions | **PASS SOURCE + OFFLINE.** A/worker/scan-worker.ts:17–43,69–83 fixes argv/no-shell/minimal environment, validates timeout bounds, caps stdout and emits pinned0.69.3. Existing cancellation/timeout/overflow tests pass; public-image-policy tests reject N+1/request/deadline and forged resource profiles. Config results carry fixed checks/resource versions. These are implementation/controlled-process bounds, not measured kernel/cgroup guarantees. |
| Denied request and scanner token leave safe type/location/reason | **PASS INTEGRATION.** Real Secrets adapter retains hashed rule ID, line12/evidence reference, not match/path/source text; actual config analyzer preserves root classification and `/config/User`. Real `finishCombined`→SQL readback→service API/SSE→local `ReportReader.collect` preserves these facts; terminal rewrite is refused. Existing truncated/nonzero scanner regressions remain PASS. |
| Raw env/credentials absent from logs/responses/LLM | **PASS TESTED CROSS-SINK CONTRACT.** Injected scanner/config env/credentials/labels/history/command canaries disappear from all16 observed sinks and serialized in-memory SQLite bytes. Browser DTO parsers, strict finding schema and actual finding-details rendering execute. Legacy and current ModuleAPI preparation contain exactly the safe report with verified hashes; raw-field reinjection is rejected. Existing broker all-field inspect projection test passes. Captured console records0;4 foreign-owner API/SSE/report operations return404. |
| SSRF and argument injection not executed | **PASS SOURCE + NEGATIVE INTEGRATION.** Host/URL/argument create requests reject before resolver/readiness; hostile scanner arguments launch0. Resolver tests reject metadata/private/unapproved hosts and traversal before CONNECT; selected injected gateway tests reject hostile realms/scopes/redirects and strip credentials on token/CDN transitions. Corrected inline fetch/resolver/readiness counters all0; no real destination or scanner is opened. |

### Completed validation and preserved failure history

Earlier freeze checks: **22/22 +27/27 +4/4 PASS**, failed/skipped/cancelled0. Exact commands/bounds are retained in `test-results/completion20261111-task4-freeze/security-revisit.json`; listener/TLS cases were excluded by the transport name filter. They were not rerun in this increment.

That receipt also retains the genuine inline **FAIL: `React is not defined`**. One newly authorized corrected inline command (20s outer bound) now completes **all five assertion groups, exit0**,51.749ms measured assertions/setup excluding static-import startup. Correction only transpiles the frozen frontend component in memory with the frontend's configured `react-jsx` and locally resolves its JSX runtime; no source/test edit or global React shim. Actual result:2 safe report findings,5 audit rows/4 denials,3 SSE frames,0 raw canary/rule occurrences,0 external-I/O counters and0 retained stream slots.

New complete receipt: `test-results/completion20261111-task4-freeze/security-revisit-jsx-corrected.json` records the exact task body, per-sink census and25 sampled before/after hashes; every sampled file also matched the previous failed-run checkpoint. This is an actual chain-function test, not source-string assertions, HTTP-listener E2E or provider activation. SQLite is literal `:memory:`; no production store constructor/migration/file-opening reader runs.

### Parent disposition / boundaries

**Functional GO, not an artificial native gate:** no extra paid-provider, live Engine/broker, public-edge, full-suite or whole-product run is required by the quoted original acceptance. Their separate release/TASK5/6/32 obligations are neither waived nor closed. Production review is independent of production authoring; this agent authored the added regression/inline harness, so this is not an independent approval of its own test implementation.

Fresh policy remains strict/full/direct; task-sourced delta lookup returned empty. Parent retains the truthful task-specific strict-close disposition and tracker action; no delta/declaration/status/comment was written here. Parent reports app/web/API deployment healthy at23:33:45, lock released, no migrations; this was not independently probed and is not substituted for security evidence.

Only this report plus ignored evidence were written in this increment. Source/tests/auth/migration/provider policies and history capacity557056 remain unchanged. **Refactor plan12 remains research only; no extraction starts without a separate parent refactor GO and its skill handoff.**
