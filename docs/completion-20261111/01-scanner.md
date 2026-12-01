# 01 — Scanner/admission audit — 2026-11-11

Baseline: HEAD `86117da80578fb96e086f88bcdfcfd5cbbde0510`, existing dirty source/tests preserved. Read `.flownix`, current policy, TASK2/TASK36 and comments/dependencies/references, DOC1v9/DOC6v4, predecessor TASK35/DOC7v4. TASK2 has no listed blocker; TASK36 depends on TASK35, already done. No tracker/spec/status mutations. PASS below is explicitly scoped, not whole-task acceptance.

## DIP-TASK-2 — original acceptance criteria

| AC | Disposition and exact evidence |
|---|---|
| Success/stale/unavailable DB/EOL/duplicates produce honest outcomes/reasons | **PASS, implementation/bounded evidence; UNVERIFIED, complete current native matrix.** `worker/cve-db-policy.mjs:33–51` distinguishes frozen legacy expiry from public age≤14days; overdue NextUpdate alone is not public rejection. `worker/archive-scan-worker.ts:140–225,249–254` preserves independent checks and distinguishes failed/unsupported. `worker/vuln-findings.ts:74–108,145–166` rejects absent coverage and deduplicates identity. Historical Node/Debian native positives exist; current zstd/raw/v2 large-transfer native qualification is not established by this audit. |
| Two sources of one CVE retain both provenance | **PASS, source mechanism; UNVERIFIED, full current sink/retention qualification.** `worker/vuln-findings.ts:145–166` merges assessments/source sets without increasing finding count; `vuln-findings.test.ts:162–175` preserves IDs, conflicts and distinct versions. Earlier “conflicts throw”/“npm parser absent” conclusions are obsolete. |
| Secret values absent from intended outputs | **PASS, narrow historical positive detection/redaction; UNVERIFIED, universal current sinks.** `docs/public-secrets-qualification-20261020.dedup.md:9–16,45–66`: four native invocations detected two never-issued canaries; duplicate derivative and JSDOM are explicitly controlled, not native duplicate-output/browser proof. Current `worker/secret-findings.ts` SHA256 `a70c6e07…083fe67` exactly matches the saved validation manifest. No inference that every caller, log, LLM/export or retention boundary is certified. |
| Checked does not mean safe | **PASS, current source semantics.** `src/pages/scans/ScanReportOverview.tsx:62–79,149–157` publishes counts only for checked evidence and explicitly distinguishes unknown from zero; `ScanDetailPage.tsx:772–775` rejects safety inference. Dirty UI not native-revalidated here. |

Cancellation is no longer atomic-only: current checkpoints and `secrets-publication-boundary.test.ts:215–243` preserve completed sanitized Secrets. The October16 audit’s cancellation roadmap is historical, not missing implementation. Remote npm-positive is likewise historical PASS for named targets, not a universal ecosystem certificate.

## DIP-TASK-36 — acceptance matrix

| Matrix area | Disposition |
|---|---|
| Long-open form, focus/auth refresh, two tabs | **UNVERIFIED** integrated regression. Existing single-client/session tests do not establish simultaneous browser-tab behavior. |
| Rate/concurrency/capacity/window rollover | **FAIL current regression harness**, not demonstrated limiter defect: both tests in `oci/nginx-local.http.test.ts` fail expected202/actual503 at create (`:79`, `:143`). |
| Stale session/consent | **PASS scoped service assertions** observed in corrected run; complete two-tab/browser matrix **UNVERIFIED**. |
| SSE reconnect/Last-Event-ID/disconnect/GET fallback | Source and focused service coverage exist (`scans.service.ts:490–575`); complete current ingress/browser matrix **UNVERIFIED**. |
| Cancel/retry/replay, real nginx standalone/combined, counts/IDs after recreation, resource/DB expiry | Historical partial proofs exist; whole TASK36 combination remains **UNVERIFIED**, not satisfied by TASK35’s deliberately cancelled Secrets smoke. |

## Executions — exactly two focused test commands

Both used `env -i`, `TSX_DISABLE_CACHE=1`, serial `node --import tsx --test --test-concurrency=1`; no install/native scanner.

1. Node22.15.0: four scanner files (`vuln-findings`, `secret-findings`, `secrets-publication-boundary`, `cve-db-policy`). **FAIL:** installed better-sqlite3 ABI131 versus required127; not scanner evidence.
2. Existing Node23.11.0: those four plus `scans.events`, `nginx-local.http`, `ledger.admission`, `scans-session-review`. **FAIL:** two HTTP202 assertions above. No all-green claim or additional rerun.

## Smallest next patch — test-only, concrete write ownership

**Write only `server/api/src/oci/nginx-local.http.test.ts`.** Its tests mutate enrollment after constructing Nest/AuthStore (`:41,92,121,154`). `auth/auth.store.ts:36,199–213` freezes that fingerprint; `browser-scan-session.ts:12–23` correctly refuses stale authority before enqueue. This explains the observed503; do not relax production guards.

Pre-register disposable Alice/Bob/unlisted Eve using `AuthStore.register`, close the seed store, fix Alice/Bob enrollment **before** Nest construction, then obtain cookies via actual ephemeral HTTP login. Replace late enrollment mutations with these fixed identities. Preserve unlisted403 and enrolled-foreign404 assertions; add a separate deliberate enrollment-drift503/no-enqueue case. Rerun this file on Node23 first. No production changes justified yet.

Remaining native/browser acceptance requires coordinator-authorized isolated resources; this phase forbids Docker/live8080/8081/native scans, private inputs, egress/provider calls and data deletion. Neither task is honestly closable from this audit.

## Authorized fixture repair — actual outcome, 2026-11-11

Implemented only `server/api/src/oci/nginx-local.http.test.ts`; no production guard changes. Before editing, preserved exact test and audit baselines in ignored `test-results/completion20261111-scanner/baseline/`. Test baseline SHA256: `7489a4595e109a4bfa33962100b7202b9e2bc1fe9c0255d616ae9922dad4ea47`.

Accounts are pre-registered without sessions in the disposable auth DB; the seed store is closed, enrollment fixed, then Nest/AuthStore constructed. Cookies come from actual ephemeral HTTP login. The original rate/concurrency/capacity/rollover/admission/replay checks now finish. Unlisted Eve retains403; enrolled Bob retains foreign-owner404. Dedicated additive enrollment-drift regression retains Alice's membership but requires exact503 `AUTH_UNAVAILABLE`, no extra readiness/resolution, no idempotency row and empty pending queue.

Exactly one focused command from `server/api`:

```sh
env -i PATH=/Users/vsevolod/.nvm/versions/node/v23.11.0/bin:/usr/local/bin:/usr/bin:/bin TSX_DISABLE_CACHE=1 node --import tsx --test --test-concurrency=1 --test-reporter=tap src/oci/nginx-local.http.test.ts
```

**PASS: 3/3 tests, 0 failures/skips/cancellations/todo; 1135.438583 ms, exit0.** Complete proof: `test-results/completion20261111-scanner/focused-node23.tap`, SHA256 `a44d230d95414cf26b6086a3bea69cd1aa89ec7962e8bc1618a4490ea50e38f4`. Tested file SHA256: `1aaa07eea07be1171170735bc00ba9e536dc393e78302af3a9e3c3ea1a916ea3`. Scoped diff whitespace check PASS.

This supersedes only the earlier failing HTTP-fixture subset, not the full TASK36 matrix. Nest/cookies/temporary SQLite are real; readiness/resolution are controlled seams. Only random loopback ports were bound, with no live8080/8081 requests or external network. No broad suite/typecheck, native scanner, Docker, credentials/private state, Git mutation, tracker/spec/status/deployment operations. Full native/browser acceptance remains unverified and coordinator-owned.

## TASK2 — original-AC scope correction and minimum completion checklist

Read-only continuation, 2026-11-11. Task criteria/comments through November2, DOC1v9/DOC6v4 references and retained public evidence were examined. **The original four AC explicitly permit fixtures; none expressly requires a fresh Linux/native scan or registry egress.** Earlier references above to a “complete native matrix”, universal sink/retention certification or new browser qualification are broader evidence limits, not additional original TASK2 AC. They must not automatically block its acceptance. Current-source verification remains necessary; no closure is claimed.

### What retained proof already establishes

- **Historical OS/npm/SBOM positive: PASS for the named targets.** `docs/public-image-node-native-20261018.json` (SHA256 `0c6faba134ef6b0622e78b9fe8f6017d7b7f210c8d90528d91cb7b8a2aab2cc2`), companion `public-image-native-ledger-20261018.json`, and DIP-ARTF-548 establish real pinned acquisition/Trivy0.69.3: Node scan `4dfdcc89-c78f-415f-b73b-74cde4798a4d`, child `01393fe5…e36c0e48`, SBOM217=17apk+200npm, CVE158=97apk+61npm. Debian independently has 88deb and241 identifiers=236CVE+5TEMP; its Node inventory is honestly unknown. The Node receipt has no source map: historical native compatibility, not a certificate of today's entire tree or DB freshness.
- **Historical two-source normalized provenance: PASS.** `server/deploy/proof/cve-advisory-evidence.json` (SHA256 `60cabda3a67bcaf706b49b9cff786649ae8b338f1267b7762b41bca84f034567`) contains CVE-2023-42366 with distinct NVD5.5/RedHat7.1 vectors and preserved provenance. Four reports have4/4/210/210 findings, SQL/API/browser equality and same-ID recreation. Independent companion output is explicitly not job stdout. Source-bound to `a8c8e1b96ffeea4aeb6f57efd8fdb5d373760ec9`, not today's whole tree.
- **Historical positive Secrets redaction: PASS within recorded boundaries.** `docs/public-secrets-qualification-20261020.dedup.json` SHA256 remains `82517fd0f215802a4201e98c5bb83277c0909b7f21eeb3f02e78a83e7a9390a9`: four native invocations, two never-issued canaries each, network-none; real consumer/SQLite/owner HTTP/SSE and JSDOM replay. Transport/readiness and duplicate derivative are synthetic; provider/browser-native coverage is not implied.
- **Current applicability: partial, not blanket invalidation.** Comparing that packet's301 eligible public `server/api/src`/`src` source files gives220 identical/81 changed/0 missing. `secret-findings.ts` remains exactly `a70c6e07e661cce190d1f7d161802a6de5416f9d912c819a951bc9abb083fe67`; its tests, publication-boundary tests, `scan-worker`, `sbom-worker`, `vuln-worker`, `vuln-advisory`, CycloneDX parser, consumer, runtime and DB policy also match that snapshot. Archive runner/contract, vulnerability parser, ledger, API transport and LLM boundaries have drifted. Read-only comparison with the source-bound native commit confirms **archive-process binary/argv/no-shell/minimal-env/caps/kill mechanism unchanged**; its changes add typed failure detail. This warrants offline regression, not automatic native repetition.

### Five exact remaining checks — all offline, after freeze

1. [ ] **Invocation contract: UNVERIFIED current execution.** Focused `archive-process.test.ts` plus applicable worker tests: exact pinned argv/environment, output caps, timeout/kill, sanitized failure and separate scanner/DB/check versions. Real Node subprocesses at the launch seam can verify process control without pretending to be native Trivy. Existing native evidence supports the unchanged invocation shape; no production patch is justified by this audit.
2. [ ] **AC1 current fixture matrix: UNVERIFIED as a complete recorded matrix.** Use `cve-db-policy.test.ts`, `vuln-worker.test.ts`, `archive-scan-worker.test.ts` and applicable `public-image-worker.test.ts` cases: success; legacy stale/actually unusable DB→failed or combined partial with `DB_UNAVAILABLE`; v2 overdue-but-usable→checked with explicit warnings; EOL→unsupported/`OS_EOL`; duplicates→one identity without dropped evidence. Existing archive tests155–184/210–265 already implement key policy, durable-partial and EOL assertions. Do not require native negative images.
3. [ ] **AC2 current normalized round-trip: UNVERIFIED end-to-end applicability.** Verify two rows for the same CVE/package/version/location merge once and retain both source assessments/provenance; distinct location/version remains distinct. `vuln-findings.test.ts:43–52,162–175` and `ledger.vuln.test.ts:222–240` cover important pieces. If their composition lacks an explicit witness, the smallest next patch is one **test-only** parse→temporary ledger→reopen assertion in `ledger.vuln.test.ts`, using NVD/RedHat fixtures. No new native two-vendor emission or universal retention matrix is required.
4. [ ] **AC3 current output boundaries: UNVERIFIED across changed paths.** Reuse positive native canary evidence and unchanged normalizer/publication tests; verify canary absence in exercised error/log, UI and **fully assembled outbound LLM payload before dispatch**, with intercepted offline transport. `llm/report-context.ts:104–139,339–347` allowlists safe facts and excludes raw/free text. This needs current boundary assertions, not a provider key, paid request or new scanner-positive run. Do not call JSDOM a real browser.
5. [ ] **AC4: PASS source semantics; UNVERIFIED current assertion receipt.** Assert checked-positive, genuinely checked-zero, unknown/failed/unsupported and filter-empty are distinct in current report transport/UI; retain “checked is not safe” and independent version/coverage metadata. Existing `ScanReportOverview.tsx`/`ScanDetailPage.tsx` and `ReportReader` implement the distinction. A focused offline component/reader check suffices; TASK36's whole browser/realtime matrix is separate.

### Exact external authorization boundary

**Mandatory new native/Linux/egress step for these four original AC: none identified.** Missing evidence above is current offline applicability, not proof that behavior is absent. A new native run would instead certify an additional *current Linux release/runtime* claim: bounded current worker with hashed source/binary, preloaded pinned archive and usable verified DB, actual OS/npm/SBOM outputs and resource observation. It can be network-none; registry egress is only needed if inputs must be acquired or remote acquisition itself is explicitly under acceptance. Availability of reusable archive/binary/DB assets was not verified; old DB receipts are not today's usable DB. Node24/Linux, v2 zstd/raw/large-image qualification, DB scheduler/rotation, paid LLM generation and full TASK36 are not silently added to TASK2's original AC.

This continuation executed only public reads, hashing and a read-only source diff, then appended this document. **No new tests, code changes, native/live/Docker/network/provider calls, private-state reads, Git mutations or Flownix mutations.** Coordinator owns acceptance, specification and deployment.
