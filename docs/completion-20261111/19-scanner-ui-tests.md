# 19 — Scanner/create UI test maintenance — 2026-11-11

## Scope and honest final disposition

Changed only:

- `tests-vite/ui/scans/liveScans.test.tsx`
- `tests-vite/ui/scans/configScans.test.tsx`
- `tests-vite/ui/scans/publicImageProfile.test.tsx`

Plus this report and ignored evidence. No production/shared API/config changes, Git, Flownix, Docker, live/API/provider requests or full-suite execution. Other authors' tests and `09-regression-tests.md` were not edited.

**Final explicitly authorized focused run4: PASS122/122 across3 files, process exit0, zero unhandled errors, zero failed/pending/todo cases and empty stderr. All42 original failures also map to passed cases in that same final run. The test-local DOM shim resolves the previously exposed jsdom/BlockNote exception without suppressing errors or weakening checks. Test bytes are frozen at the verified SHA-256 values below. This is targeted command-level green, not a claim that the full root suite or native/browser/product acceptance is green.**

## Baseline and accepted contracts

Before any test edit, copied exact current files into `test-results/completion20261111-scanner-ui-tests/baseline/`. All three fingerprints match the frozen files in the earlier timed-out root run, so its39+1+2 baseline failures are attributable to these exact bytes; no extra baseline test run was spent.

| File | Baseline bytes | Baseline SHA-256 |
|---|---:|---|
| `liveScans.test.tsx` | 117083 | `9d03a6202cc372878096c357e816c4ed0063648ed21c60b6f0592bfe9032b29c` |
| `configScans.test.tsx` | 10624 | `16222e05bc7c0df8440a2564ffc43eca70b01a0afefa00347a2c45de8698609c` |
| `publicImageProfile.test.tsx` | 16333 | `79dbd376c33abb9461bb5e9bb93f65f58f323c435dade0f5b4172334a95b059b` |

Read `docs/product-experience-v2.md`, current production view/reader/pager/card code, and the updated `ScanPages.test.tsx`38-case reference. Contracts used: sole reporth1 `Отчёт по образу`; no competing list progressbar; terminal progress is collapsed below the overview; metadata lives in the facts dialog; limits remain in the existing limits dialog; exact checkbox title/helper labels; current availability copy and retry label; fixed CVE7/numbered pages with query/snapshot-preserving cursor envelopes. No state machine, permission or scanner behavior was changed to satisfy old presentation expectations.

## Every original failure was mapped

`baseline-failure-matrix.json` retains each original title, file-local case ID and root-log line. `completion-matrix.json` contains42 individual records with diagnosis/resolution and matches every original title to a **passed assertion in both run3 and final run4**. The grouped explanation below covers those IDs, not a blanket assumption that every failure was stale.

`L` = `liveScans.test.tsx`, `C` = config, `P` = public profile. IDs follow the original failing instances, not all test declarations.

| Original failing IDs | Actual cause and repair | Behavioral evidence preserved |
|---|---|---|
| **L1–12, L15–16** | Removed availability-ready sentence stopped these cases before later assertions. Use the exact current availability and manual-retry copy. Pending target cases now explicitly open the existing collapsed preset disclosure before inspecting disabled targets. New report destinations use the acceptedh1. | Slow overlap/TTL/coalescing, four exact local check sets, no Hub substitution, no automatic POST/polling, stale checks/consent/subject/unmount, disabled target immutability, exact accepted receipts and ambiguous replay/idempotency remain asserted. |
| **L13–14** | Auth denial is rendered in multiple places; scope it to launch availability rather than an ambiguous body query. Await the session/form before finding that region. The cooldown live region is now permanently mounted: require it to be empty and contain no retry authority rather than requiring its node to disappear. | Both401/403 cases remain; one eligibility read even after60s/focus, no scheduled retry or nonempty wait message. |
| **L17** | Omitted stage is in `Данные проверки`, not inline. Open/close that dialog, then explicitly open the default-collapsed terminal progress after completion before reading its realtime status. |20-event bursts around a slow GET, no status/coverage authority from SSE, exact3 status reads, one passive context read only after confirmed completion, no summary POST/eligibility storm and terminal stream closure. |
| **L18** | Accepted403 wording and account-link name changed. Assert the exact current logged-in-but-denied meaning and `/account` destination. | Permission denial remains distinct from invalid login; no access grant is inferred. |
| **L19–20** | Former report title no longer exists. Require the canonical sole pageh1. | Exact discovered tag, canonical scope/checks, receipt-only navigation, idempotency-key shape and selection survival after discovery pagination failure. |
| **L21–24, L29–30** | Old eligibility/checkbox presentation queries prevented later assertions. Match full current accessible checkbox labels, open test presets explicitly, keep canonical input values and current reporth1. | Pinned old digest is not replaced by a tag; consent/check reset, exact canonical POST sets, key rotation, confirmed rejection versus ambiguous outcome, no false0CVE, and no unrequested result fetches remain. |
| **L25** | The independent synthetic server rejected legal limit7; a six-row/size5 fixture could no longer exercise the accepted fixed7-page UI. Repair the server contract and use eight synthetic fixture rows so two pages still exist. | Exact8 total, first7 rows, no CVE page-size control, next-page row8, exact endpoint/limit/sort and cursor `{v,q,r,o:7}`; independent failed SBOM and checked-zero Secrets remain. |
| **L26–28, L36** | The same synthetic limit rejection masked the intended failed DB/identity/schema branches. Admit only7 for CVE, preserve checked/nonchecked metadata, and let the actual parser/pager exercise those original guards. | Both partial/failed DB_UNAVAILABLE remounts, unknown rather than0, foreign pinned-image rejection, no pager/confirmed count on mismatch, unknown advisory schema and no raw fallback. No error predicate was removed to force a pass. |
| **L31** | Login's accepted heading is nowh1, noth2. | Real mock logout POST, old private cache eviction, no stale subject data and subsequent subject-switch clearing are unchanged. |
| **L32–35, L37–39** | CVE ID moved into `.scan-vuln-row__identifier`; safe secret identity is visible in the location code. The synthetic server now produces canonical independent CVE cursor envelopes instead of incompatible `fixture:` tokens. CVE uses fixed7 numbered navigation; Secrets keeps its own50-row cursor. | Original51-CVE/52-Secret totals remain. Jump to page8 checks the last CVE dataset while secret pagination remains independent. Category switching sends no extra GET. Later-page failures retain confirmed totals. Subject/session/route changes clear filters and cursors and reject the actual late next-page row8, not the obsolete row26. Safe source text, vector copying, exact links/attributes and no external requests remain. |
| **C1** | Checkbox labels concatenate current title/helper text without the old separator; ready copy also changed. Assert canonical `config` value explicitly. | Default-off, confirmation reset on check change, exact four-check POST ordering and browser endpoint; all other config discriminator/version/rule/owner/no-other-result guards remain. |
| **P1** | Manual availability-retry button was renamed. | Old consent is reset; a new explicit confirmation plus a fresh preflight is still required; exact one POST and allowed body keys remain. |
| **P2** | Resource-limit facts moved into the accepted limits dialog, not removed. Open it, assert the unchanged facts visibly, close it and require no dialog left. | Candidate selection still does not grant launch authority; inspection happens only after selection, unavailable launch stays disabled and POST count stays zero. |

The earlier presentation-query failures were not treated as proof that the underlying business behavior was correct: runs after reaching the original assertions supplied that evidence. The separate jsdom runtime error below was newly exposed and is not disguised as another passing assertion.

## Exact focused executions — three initial runs plus one authorized final run

Each run targeted all three entire owned files, no name filter, one worker/no file parallelism, clean explicit environment and external/live network fence. Existing Node23.11.0/pnpm; no install. Raw private URLs/credentials were not read; evidence logs are sanitized.

| Execution | Live scans | Config | Public profile | Total passed/failed | Process exit | Wrapper elapsed |
|---|---:|---:|---:|---:|---:|---:|
| Original source-bound root receipt, these files only |67/39|8/1|5/2|80/42| Root timed out | Historical baseline |
| Focused1 |103/3|9/0|7/0|**119/3**|1|65.452s|
| Focused2 |106/0|9/0|7/0|**122/0**|**1**|66.324s|
| Focused3, default+JSON diagnostics |106/0|9/0|7/0|**122/0**|**1**, one unhandled error|67.562s|
| **Focused4, explicitly authorized final shim verification** |**106/0**|**9/0**|**7/0**|**122/0**|**0**, zero unhandled errors|**67.335s**|

All122 cases remain; no tests were deleted, skipped, markedtodo/only or replaced with snapshots. No case count was inflated by combining runs. Zero pending/todo assertions in the final executed receipt. JSON `numTotalTestSuites=10` counts nested suites; the actual file count is3.

Focused1 additionally exposed three maintenance mistakes: a synchronous query before session readiness (two instances) and expecting the cleared cooldown announcer to be absent rather than empty (one instance). These were corrected without changing the assertions about requests, consent, cooldown authority or enqueueing.

### Historical unhandled exception and verified test-local patch

JSON-only runs hid the reason for exit1 despite `success:true`. The third run's human-readable reporter exposed exactly one error:

```text
TypeError: n.root.elementsFromPoint is not a function
BlockNote SideMenuPlugin → document pointer observer
```

It occurred while the safe-source/CVSS-copy case used real user-event pointer movement on a report button. This is jsdom's absent layout hit-testing API, not a failed CVE/provenance assertion or a native-browser qualification result.

Final patch, **only inside that test**: when `document.elementsFromPoint` is absent, install an empty hit set for this interaction outside the editor; restore the previous descriptor/delete the local property with `onTestFinished`. It does not mock the editor, suppress uncaught errors, remove hover/click/clipboard assertions, or change production. It passed scoped lint. The initial three-run cap was honored until the user explicitly authorized exactly one concluding run; that run4 verified the shim with122/122, exit0 and no unhandled errors. No additional test run was used.

### Exact final command and runtime receipt

Working directory: `/Users/vsevolod/Documents/oldstartup/diplom`.

```sh
python3 test-results/completion20261111-scanner-ui-tests/run-focused.py 4
```

The wrapper executed the existing Node23.11.0/pnpm runtime, a clean explicit environment and the unchanged network-denial preload with this exact test invocation:

```sh
pnpm exec vitest run --maxWorkers=1 --no-file-parallelism --reporter=default --reporter=json tests-vite/ui/scans/liveScans.test.tsx tests-vite/ui/scans/configScans.test.tsx tests-vite/ui/scans/publicImageProfile.test.tsx
```

Started **2026-11-11T01:23:20.307204+00:00**; Vitest3.2.4 reported **66.74s**, wrapper elapsed **67.335s**. Default reporter: `Test Files 3 passed (3)` and `Tests 122 passed (122)`; JSON: failed0/pending0/todo0. The process exit is **0**, `run-4.stderr.log` is **0 bytes**, receipt `unhandledErrors=0` and `unhandledDiagnosticMarkers=false`; both saved output streams were additionally checked for uncaught/unhandled diagnostics. This explicitly verifies more than JSON `success:true`.

## Preservation, lint and evidence

- All four execution receipts show **zero production changes during each run**; final run's production before/after hashes are identical. All three owned test hashes match before/after run4 and at freeze. Other test authors may work in their own scopes; this lane touched none of their files.
- The cumulative12 Node process network-audit receipts show Nodev23.11.0, no denied network operations, no permitted fixture listens and no permitted fixture connections; the external/live fence was not relaxed.
- Scoped ESLint on the three owned files passed both before and after the final DOM shim. Final log is empty, exit0.
- Final static inventory: live55 test declarations/106 expanded cases, config5 declarations/9 cases, public7/7 — declarations unchanged. Expect-call counts348→367,30→31,42→43; counts alone are not semantic proof, but the baseline diff and runtime case mapping are retained. No added broad truthy assertions; existing unrelated truthy assertions were not mass-refactored.
- Full owned-file whitespace check passed. No Git command was used; `owned-tests.diff` was generated against exact copied baseline bytes with `difflib`.
- Did not rerun the root suite; parent waits until all six test authors finish.

Evidence directory: `test-results/completion20261111-scanner-ui-tests/`.

Key files: `baseline-manifest.json`, exact `baseline/` copies, `baseline-failure-matrix.json`,42-row `completion-matrix.json`, `run-{1,2,3,4}.{json,receipt.json,stdout.log,stderr.log}`, `final-scoped-eslint.receipt.json`, `owned-tests.diff`, `network-audit.jsonl`, `summary.json`, `final-freeze.json`, `evidence-sha256.json`. Earlier failing attempts were preserved; the checksum manifest was refreshed after final evidence updates.

## Frozen test bytes

Freeze recorded **2026-11-11T01:25:18.736769+00:00**. No test edits after the final run; these hashes equal the pre-run, post-run and freeze fingerprints.

| File under `tests-vite/ui/scans/` | Verified/frozen SHA-256 |
|---|---|
| `liveScans.test.tsx` | `dd8f7f2982e46b1ddf896242867b134c1b27d38b4885e7dd2743756202f3eccc` |
| `configScans.test.tsx` | `1616dcfb899ff1a4edc68d8017e2e8bbdd38a7d934d9d6fcf138775840d8bb66` |
| `publicImageProfile.test.tsx` | `9da397c23c01a2d850fbda56164428745aa719a30296f3b828822ecc39fe488a` |

Summary SHA-256: `ee1c92946ecb455b2942707aa5856fe86119fde12a38c06450758e2d74c8f074`.

Freeze receipt SHA-256: `6025b1cc7dd1d63916437f872eda0b2e38e829c6bdc73101246657447bbcd863`.

**Handoff:** this lane is ready for parent integration: all42 original failures repaired,122 cases preserved and passed in one final exit0/no-unhandled run. Test bytes are frozen; no further edits or test executions in this lane. Parent retains ownership of the full-root rerun, status/spec and deployment. No full-suite/native/browser/product qualification is inferred from these isolated UI tests.

## Addendum — newly authorized disjoint shell-navigation scope

### Scope, baseline and accepted UX

Changed only `tests-vite/ui/scans/scanShellNavigation.test.tsx`, this appended report and ignored evidence under `test-results/completion20261111-shell-navigation/`. The three scanner tests frozen above remain byte-identical; their old evidence was not rewritten. No production/shared API/router/CSS/config edits, Git, Flownix, root-suite run, Docker, live or provider requests.

Before editing, copied the exact4347-byte test into `baseline/scanShellNavigation.test.tsx`; SHA-256 `c1f99b684d6289deee2d6576a5ec3b70934b0f2a6326548eb917b60c0cdd3f74`. First focused execution reproduced **10 cases:3PASS/7FAIL**, exit1, no unhandled errors. Failures match the reported3 obsolete live-nav expectations plus4 obsolete compact-class expectations.

Read accepted `docs/product-experience-v2.md` §4, `ScanShell.tsx:38–75`, `scan-a1.css:14–20,28–90,117–126` and actual routes in `ScanRoutes.tsx:53–63`. Current contract: two scan-section links; live Demo/account/logout in the separate account block; one shared header for compact/normal; compact marker belongs on main; brand is the only home link; report retains My scans context via `aria-current="location"`. Demo has a visible truthful note and no live logout. The responsive CSS wraps the header/nav instead of hiding account/logout controls.

### All seven original failures: specific resolution

| Baseline failing instance | Actual cause / exact retained or improved check |
|---|---|
| Live entries at `/scans` | Require exactly `/scans`, `/scans/new` in scan-nav, plus visible `/demo/scans` in the separate account block; My scans is the sole current page. |
| Live entries at `/demo/scans` | The old fixture mounted `demo=false` on an actual demo route and expected Demo to be the current scan-section entry. Replace that impossible live-route fixture with `/scans/scan-existing`: My scans remains the sole current context, specifically `location`, and no scan-nav link falsely claims `page`. Actual demo list/new cases remain separately covered. |
| Live entries at `/scans/new` | Same exact two scan destinations and separate accessible Demo link; New scan is the sole current page. |
| Compact demo `/demo/scans` | Check `scan-shell--compact` on main, shared `scan-shell__navigation`, exactly one shared header and original exact demo destinations/current link. |
| Compact demo `/demo/scans/new` | Same shared structure; New scan remains the sole current page. |
| Compact live `/scans` | Same shared structure and exact live destinations; My scans remains current. |
| Compact live `/scans/new` | Same shared structure and exact live destinations; New scan remains current. |

All10 original expanded cases map to final passed cases; the7-row `failure-matrix.json` explicitly records the route-fixture correction rather than pretending the old impossible route was tested unchanged. No cases deleted/skipped/todo/only; no snapshots or broad truthy replacements. Console-error/duplicate-key assertions retained.

Added8 distinct cases: desktop1280/mobile375 × live/demo × compact/normal. They use real `userEvent` Tab/Shift+Tab/Enter and MemoryRouter location observations to prove new/list navigation, exact hrefs, exclusive current states, brand/account access, live Demo/logout keyboard reachability, truthful demo note and absence of duplicate home link/shell h1. Logout is not invoked. Widths are test-local and restored. **These are semantic/focus checks in jsdom, not browser pixel geometry, touch-target measurement or real mobile keyboard qualification.**

### Exact bounded checks and final outcome

Existing Node **v23.11.0**, Vitest **3.2.4**, clean explicit environment and unchanged external/live network-denial preload. Exactly **2 focused executions**, not a root run:

```sh
python3 test-results/completion20261111-shell-navigation/run-focused.py 1
python3 test-results/completion20261111-shell-navigation/run-focused.py 2
```

Underlying test command for each execution:

```sh
pnpm exec vitest run --maxWorkers=1 --no-file-parallelism --reporter=default --reporter=json tests-vite/ui/scans/scanShellNavigation.test.tsx
```

| Check | Result | Exit | Elapsed |
|---|---|---:|---:|
| Focused1, exact baseline |3/10PASS,7FAIL|1|1.065s wrapper|
| **Focused2, final bytes** |**18/18PASS,1 file, failed/pending/todo0; unhandled0; stderr0 bytes**|**0**|**2.094s wrapper /1.49s Vitest**|
| Final scoped TypeScript |PASS, empty log|0|1.086s|
| Final scoped ESLint |PASS, empty log, max-warnings0|0|0.768s|

```sh
pnpm exec tsc --project test-results/completion20261111-shell-navigation/tsconfig.json --noEmit --incremental false
pnpm exec eslint tests-vite/ui/scans/scanShellNavigation.test.tsx --max-warnings 0
```

The ignored TypeScript config extends the unchanged project settings and selects only this test as its root plus its actual imported dependency graph; no full-project build or emitted files. Initial scoped TypeScript caught3 unsupported `exact` options added to role queries; removed those options because string accessible names already match exactly. Initial exit2/log and initial lint exit0 are retained separately; final typecheck/lint/test all bind to the same final hash.

Both focused receipts show no protected production/config drift. Frozen scanner-three fingerprints match before/after and at final evidence freeze. All12 cumulative Node process audit receipts show zero network-denial events and zero permitted fixture connections/listens; the fence was not relaxed.

### Evidence and new test freeze

Final run started **2026-11-11T02:05:15.509571+00:00**; freeze recorded **2026-11-11T02:06:02.312181+00:00**. Final shell-navigation test SHA-256, unchanged before/after run and scoped checks:

`88d453aed68a24c2a97cc18ef6eeee858e0a8b7061b4ae0df0ed5ddad1e23073`.

Proof directory: `test-results/completion20261111-shell-navigation/`. Key files: exact `baseline/`, `baseline-manifest.json`, `run-{1,2}.{json,receipt.json,stdout.log,stderr.log}`,7-row `failure-matrix.json`, `added-coverage.json`, `owned-test.diff` generated with difflib (not Git), `final-scoped-{typescript,eslint}.{receipt.json,log}`, `summary.json`, `network-audit.jsonl`, `evidence-sha256.json`. Summary SHA-256: `944d53e3304c6ea21a4dc4be5c17ad769a2311be0a0fe97a69322b1b65d203ad`.

**Disjoint handoff: PASS18/18 + scoped TypeScript/lint, all exit0, unhandled0; shell-navigation test bytes now frozen too. Original scanner-three freeze is intact. Parent owns any full-root integration verification and deployment.**
