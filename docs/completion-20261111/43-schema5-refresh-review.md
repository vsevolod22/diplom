# 43 — Independent review: PREPARED schema5 CVE-refresh preservation

2026-11-11. Reviewed agent1's two new files, exact unapplied `after-release.patch`, report42 and raw evidence. **Only this report written.** No production/helper/test/patch edits, patch application, Git, Docker, live requests, environment-file/credential/private-state reads or migrations. Native SQLite tests used disposable synthetic files; additional checks used memory only.

## Verdict

- **GO — prepared preservation algorithm, bounded source/offline scope.** No confirmed production safety defect found; this is not merely adding5 to a whitelist.
- **HOLD — ready-to-apply after unlock:** resolve the reproducible post-apply test-harness regression below and qualify applied wiring. The patch bytes themselves are narrow and match the reviewed proposal; this is not a request to weaken the helper.
- **Current operation remains HOLD.** OLD compensation/failed-child custody and guard release belong to agents2/9/8 and parent. Their release has not been observed here. Unlock alone is not live authority. **No refresh/deploy/live GO.**

## Finding: P2 — PREPARED tests cannot run against applied source

`scripts/test_public_cve_schema5_preservation.mjs:231–239,258–305` always constructs a proposed bridge by replacing the three OLD `llm.*` calls with `replaceOne()`. Once `after-release.patch` is applied those calls no longer exist. Independent reproduction evaluated the exact existing `replaceOne/bridgeSource` functions with reads projected to the exact proposed bridge copy: **ERR_ASSERTION, actual1/expected2**, before workflow verification. Current-source builder separately produced the exact proposed copy successfully. No disk patch was applied.

This affects the production-bridge/closure test cases, so current46/46 is **PREPARED-mode proof, not a post-apply regression suite**. Also, the existing integration fixture selects the old current backup program (`public-cve-bridge-llm-fixtures.mjs:13–17`); its engine asserts exact program identity (`public-cve-bridge-fixtures.mjs:46–48`). Applied default wiring needs a current-only fixture update, not removal of that assertion or alteration of historical fixtures/readers.

Smallest first maintenance target: the new `test_public_cve_schema5_preservation.mjs`. Give it explicit fail-closed PREPARED/APPLIED modes and test the actual wired bridge in APPLIED mode. Preserve the OLD-program rejection test and separate negative old-allowlist proof. Any additional current-fixture edits need their own approved write scope. This lane made none.

## Preservation/security matrix

`H` = `scripts/public-cve-schema5-preservation.mjs`; `S` = `scripts/public-llm-stand.mjs`; `T` = new test file.

| Requirement | Reviewed proof / limit |
|---|---|
| **Four mandatory stores, fresh equality** | **PASS.** H92–106,119–154 requires core auth+ledger and LLM history+quota, `llmPresent=true`, `empty=false`, ordered fresh `fenced→before-api→after-api` backups and exact whole-result equality including historyVersion. No historical audit baseline, bootstrap or migration option. T127–188 independently compares source typed dumps/raw bytes and exported LLM dumps; drift tests change real rows, not receipts. |
| **Schema5, without weak acceptance** | **PASS at preservation-classifier scope.** H28–37 delegates3 to unchanged legacy classifier,4/5 to unchanged reservation classifier. S1053–1088 retains application ID1145655602, exact STRICT summary DDL/index,64 entries/2MiB total/69632-byte entries, integrity/FK, pending-chat refusal, bounded full schema/rowid/typed-row fingerprints. Not a semantic-health certificate for arbitrary pre-existing corrupt business content. |
| **Padded summary holds** | **PASS source + fixture.** No decoding/reclaim/rewrite in backup. Full content/hash/scope bytes include allocation padding and embedded token/deadline/previous. T77–82,144–151 preserves two69632-byte holds, including expired; real HistoryStore reopen succeeds. `summary-reservation.ts:30–49` confirms reads do not reclaim expiry. Both fixture `previous` values are null; ordinary/retained-previous/trailing-padding combinations are not separately exercised here. |
| **Reserved/dispatched/fault UNKNOWN and liability** | **PASS preservation/source; paid-value matrix incomplete.** All quota columns, stored policy, receipt, window/expiry, reserves, conservative input/output/cost, clock and rowids are hashed/copied without reserve/release/settle calls. UNKNOWN is dispatched/no receipt or conservative fault, not a SQL state named UNKNOWN. T83–91,147–151 retains3 liabilities and300/90 held tokens. Their cost is0. Nonzero paid/old-policy lifetime amounts are not independently exercised by these46; `quota-ledger.ts:149–159` sums them without policy/window filtering. |
| **Auth schema/state** | **PASS non-mutation/full preservation source; A3 fixture gap.** Core validates user_version0 and required auth tables; complete sqlite_master/rows/types include any retained `user_auth_state/password_resets`. No AuthStore constructor/auth migration is invoked by helper. T75 uses simplified A2-style auth, not a populated A3/reset/session matrix. Do not call this auth-migration qualification. |
| **Native backup/DB readonly** | **PASS source/offline.** Inherited stable-copy/native SQLite backup verifies copies; only disposable copies may recover/acquire sidecars. Host uses sealedSnapshotDatabase and readonly/fileMustExist/query_only, never opens sealed originals directly. H60–86,115–150 fences directories/files, single links, owner/mode, O_NOFOLLOW, hashes and absent sidecars. Failures retain HOLD; no automatic recovery. Real container mounts/UID remain unobserved. |
| **Old schema3/4 compatibility** | **PASS.** Native three-phase cases1/2; unchanged current reader rejects5/OLD native program exits70 in case3. Schema4 fixture has empty summary table, not a completed ordinary-summary matrix. Frozen readers/programs are not broadened. |
| **Helper/bridge authority** | **PASS source + synthetic transport.** H39–58 accepts backup-only names/exact new program, then projects only proven command bytes into existing validator. RO/nocopy/network-none/env/image/epoch checks remain. Actual projected bridge rejects foreign volume Source before helper start; compares physical source against before.volumes. No census, admission, completion-order or no-LLM weakening in patch. |
| **Source closure** | **PASS proposed bytes.** Only current execution allowlist gains the helper literal; historical allowlist untouched. Independent AST discovery on exact proposed copies: OpenAIv6 **24 modules/74 edges**, ModuleAPIv7 **26/76**, helper edge present/test absent; existing parser/size/import/closure bounds retained. Not runtime topology proof. |

## Evidence independently checked

Evidence directory: `test-results/completion20261111-cve-refresh-schema5/`.

- All **29 checksum-manifest entries match**. Raw final TAP has46 exact case names/order matching `case-matrix.json`, no `not ok`; receipt exit0. Earlier37/1 setup/layer failures remain recorded, not erased.
- Author before/after562-file source maps agree. Independently checked current **551 source-text entries:0 drift**; deliberately skipped `.DS_Store` and10 `.gitkeep` entries. Before/after independent rerun, **583 bound source/helper/test/evidence files unchanged**.
- Patch parsed/applied **in memory only**: both current files match before hashes; reconstructed outputs equal proposed copies and after hashes. Exact patch SHA256 **`d5473d467d9dc1bfd4b4552c0852f42451e0f7367332a8d55fc63ca765b12970`**.
- Helper **`e57749ce9e0b3faa73cec918dd14866e3aa5f4753e8e0a9f66fbcb22c0810949`**; test **`46b4b8bf1a5bc05d44a2f4beca3cfc547dabb611fc8bcc0f2b1da8f4da5e1b66`**. Independently regenerated program SHA256 **`32b0bc2557076eac69c53d8be2518fe9fb3f3837ea8c07bc124058b83543a878`**, matching native identity.

One focused rerun, cwd `server/api`:

```sh
node --import tsx --test --test-concurrency=1 --test-reporter=tap ../../scripts/test_public_cve_schema5_preservation.mjs
```

Used installed Nodev23.11.0 by absolute path, existing network guard via NODE_OPTIONS, `FULL_UI_EVIDENCE_DIR=` and `TSX_DISABLE_CACHE=1`; stdout parsed in memory, no new logs. **46PASS/0FAIL/0cancelled/0skipped/0todo, exit0, stderr empty,20.766s wrapper.** Author network audit152 process receipts reports no denials/listens/connections; this is not a live/network qualification. Fixtures simulate engine/readiness and project host stamps to UID65532.

Two additional bounded memory-only commands: (1) exact post-apply harness failure/native-program identity; (2) **12 schema assertions +2 closure checks PASS**. Schema assertions cover3/4/5 acceptance;6/wrong-app/weakened-size-DDL/non-STRICT/extra-summary-index/schema3-with-summary/schema4-without-summary/65rows/>2MiB rejection. No full suite/build/typecheck or new project lint claim.

## Required regressions and release sequence

1. **Before treating this as apply-ready:** fix the P2 test lifecycle; preserve exact old/new identity discrimination. Demonstrate APPLIED mode on the exact two-file proposal without touching held entrypoints, or after separately approved release in a controlled source copy.
2. Re-run new46-case matrix against actual wired source, including native backup, negative guards, sealed exports and fresh three-phase equality. Port the12 independent strict-schema checks into maintained coverage; no simple schema5-version allowance.
3. Add targeted synthetic preservation witnesses for populated **A3 auth state/reset/session rows**, **nonzero paid/UNKNOWN/lifetime carried liabilities**, and ordinary summaries/holds with **retained previous content and padding**. Include nonempty ordinary schema4 summary; no active-chat admission relaxation.
4. Run focused existing bridge/no-LLM/HOLD/integration and transfer regressions: `test_public_cve_bridge.mjs`, `test_public_cve_bridge_review.mjs`, `test_public_cve_llm_integration.mjs`, `test_public_current_backup_transfer.mjs`, plus relevant `test_refresh_public_cve.mjs` preservation cases. Current-only fixtures must match the new exact helper; frozen history assertions remain unchanged. Recheck both actual current source closures after wiring. No full-suite requirement invented.
5. **Parent/2/9/8 release first.** Reconfirm exact before hashes (`2abc9fa4…` bridge; `e0d887e3…` source-build); if changed, rebase/review, not blind patch. Authorized production patch remains import+3 bridge call replacements and1 current allowlist literal, nothing else.

Only after those source/regression gates can parent consider separately authorized regular refresh with fresh admission/capacity/runtime/store/source/JWT/provider fences and an authenticated currently usable CVE candidate. No TTL/signature bypass, migration, quota reset, key rotation, deletion or historical-token reuse follows from this review.

---

## Fresh follow-up — P2 CLOSED; conditional source-apply GO

2026-11-11. Read the complete updated NEW test, report42 follow-up, raw77-case evidence/receipts and relevant shared current-fixture callers. **This appendix supersedes the initial P2/apply-readiness HOLD and the three fixture-coverage gaps above; original review remains historical.** Only report43 appended by this lane. No source/helper/test/patch edits, Git, Docker, live/private-state reads, patch application or guard release.

### Rechecked correction and coverage

| Item | Fresh disposition |
|---|---|
| **P2 harness lifecycle** | **CLOSED.** Test `:472–560` admits exact reviewed PREPARED/APPLIED hashes only. APPLIED is an identity path, not replacement of missing OLD calls; bidirectional variants are hash-checked. Partial/import-only/duplicate/foreign bytes refuse. APPLIED imports the exact proposed bridge by ordinary file URL from a real disposable execution-closure tree; only the two reviewed wiring files differ. No APPLIED bridge predicate/import rewriting. Cases60–66 and72–77 pass. |
| **Actual backup/workflow** | **PASS bounded offline.** PREPARED and APPLIED-copy workflow runs use actual native backup/export/transfer and whole-store comparison. Instance-local fixture selection supplies the new exact program; the existing engine identity assertion remains. Foreign physical volume Source refuses before helper start in both modes. Engine/topology/readiness observations remain synthetic, not a real current-v7 stand qualification. |
| **A3 auth / four exports** | **Prior gap closed.** Test `:71–92,165–183,324–342`: populated users/password-hash BLOBs, live/revoked sessions, trusted generations, auth state/reset rows, browser identity and attempt rows; actual publicAuthSchema3/FK checks. All four exported DB typed dumps equal the independent baseline at every fence. Preservation only, not auth HTTP/migration qualification. |
| **Paid UNKNOWN / lifetime** | **Prior gap closed.** `:94–133,201–224`: actual accounting/preparation/reserve/dispatch/UNKNOWN observation, no send. Dispatched/null-receipt1000000micros preserved with exact policy/bindings/reserve vectors. Lifetime used1500000/held2100000/remaining1400000 against5000000; old-window/policy carry1100000, after40days2100000; another owner's5000000 excluded. Historical rows are explicitly synthetic, not fabricated billing receipts. |
| **Ordinary/held previous/padding** | **Prior gap closed.** `:134–164,184–199,324–365`: ordinary, padded ordinary, live/expired holds with retained previous; exact69632-byte contents/hashes and reopen health. Populated schema4 retains two ordinary rows. Recomputed valid-envelope previous/padding drift still refuses, proving more than checksum validation. |
| **Strict schema and old contracts** | **PASS.** All12 strict checks are maintained at`:444–470`; old-native rejection/schema3/4/5 coverage remains. Proposed v6/v7 closures pass with24/74 and26/76 modules/edges; separate OLD allowlist still rejects the new import. No classifier/helper/patch change. |

### Independently bound evidence and repeat

`test-results/completion20261111-cve-refresh-schema5/review43-followup/`:

- All **23 follow-up checksum entries match**; original29 still match. Raw TAP names/order equal the77-row matrix; all46 prior cases map to passing coverage. Earlier68PASS/9FAIL setup run is retained.
- Test SHA256 **`a6da2401789e7cda8096dffe7d684fe00029ef596fc2ca480f7360be6243b3e3`**; author receipt **`ecf39839fd40d26a78f30af70ae6ab6a1f843fcbf44b11521a3f326c10e4b191`**; raw TAP **`9b00bf1de7e88433672c4bb07a65939118bcd375fac7e5f1b73bbf0adab243ca`**.
- Helper remains `e57749ce…c0810949`; patch remains `d5473d46…65b12970`. Both actual targets still match reviewed BEFORE hashes: bridge `2abc9fa4…d3b8690d`, source-build `e0d887e3…81654db`; patch is **unapplied**.
- Author protected567-entry before/after maps agree. Independently checked556 text entries with0 drift; skipped11 metadata/.gitkeep entries. **605 bound files unchanged across this rerun.**

Repeated exactly the single-file command above, installed Nodev23.11.0, cwd `server/api`, network guard/read-only evidence import, `FULL_UI_EVIDENCE_DIR=`, `TSX_DISABLE_CACHE=1`; stdout held in memory. **77PASS/0FAIL/0cancelled/0skipped/0todo, exit0, stderr empty, wrapper29.146s.** Exact same77 case names/order. No new logs/evidence files, full suite, live checks or fresh lint claim.

### GO/HOLD boundary and selected remaining regressions

**GO for parent to apply the exact reviewed two-file source patch AFTER independently accepted OLD compensation/custody/guard unlock and explicit edit authorization.** No new defect in helper/patch requires a production change. P2 and requested rich-witness gaps are no longer blockers to that source-only step. If either before hash changes, STOP/rebase/review; no blind patch or historical-token reuse.

**HOLD on treating actual shared wiring as qualified, and on any live refresh.** Current shared fixtures were intentionally not changed: `currentLlmBridgeFixture` still selects OLD backup identity; existing tests cannot simply be called green after wiring. Parent must authorize current-only fixture/test maintenance while retaining exact helper identity checks and frozen historical exports. No global weakening or production workaround.

Selected bounded post-wiring regression pack, cwd `server/api`, same no-network/no-audit-write guard, sequential test concurrency1:

1. **New77-case file**, against actual APPLIED repository bytes: source mode, native schema3/4/5, rich four-store equality, source closure and failure guards. Not merely another projected PREPARED run.
2. **`test_public_cve_bridge.mjs`, `test_public_cve_bridge_review.mjs`, `test_public_cve_llm_integration.mjs`, `test_public_current_backup_transfer.mjs`** under `../../scripts/`: actual default bridge selection; no-LLM unchanged; source/capacity/epoch/health/RO-mount guards; web-last; four-store drift/HOLD; bounded transfer, fsync/publication flags, sanitized OUTPUT_LIMIT/TIMEOUT propagation and frozen exporter identities. Current-only fixture adjustment must keep old historical `llmBridgeFixture` untouched. This pack is selected, **not run here**.
3. **`test_public_llm_summary_migration.mjs`**, only `^SUMMARY current CVE preserves schema v[34] without migration authority$` and `^SUMMARY history header reads only temporary mapped files and accepts v3/v4$`. Its current-CVE cases`:186–198` still assert OLD helper identity; update only normal-refresh expectations and explicitly construct synthetic v4 rather than accidentally testing freshly initialized v5. Retain readonly mounts/no-migration and old-reader/header proofs. Do not run migrations or reinterpret this as downgrade authority.
4. **`test_refresh_public_cve.mjs`**, pattern `^(full public workflow |busy drain |malformed drain receipt |ambiguous (capture|preservation|web) )`: unchanged pins/JWT, both comparison fences, deferred-busy safety, sticky HOLD/no retry and web-last. These are disposable offline fixtures, not commands to the real launcher.

For those invocations use `node --import tsx --test --test-concurrency=1` with the exact file names; use `--test-name-pattern` only for3/4. Preserve failures and review fixture-versus-product causes; no full-root rerun required by this review. Successful shared-source regressions are a separate gate before any proposed operational run. Parent compensation token remains under reviewer8; its acceptance/unlock has not been observed or granted here.
