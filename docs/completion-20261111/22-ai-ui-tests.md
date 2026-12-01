# 22 — AI UI test maintenance: three-file green handoff

2026-11-11. Authorized writes only: `tests-vite/ui/scans/{llmSummaryPage.test.tsx,llmParagraphSources.test.tsx,productUsabilityDialogs.test.tsx}` and this new report. No production/config/shared-fixture changes, other test edits, Git/Flownix/Docker, deployment, migrations, private credentials or live/provider/network calls. Other lanes own the remaining root failures.

## Diagnosis before adaptation — all19 reproduced

Read all three complete test files, current Detail/Summary/ChatView/widget/Create/List/dialog/source renderers and report18. First focused run reproduced the original distribution exactly: **19PASS/19FAIL/38**, no pending cases.

| File | Initial failures | Diagnosis and retained meaning |
|---|---:|---|
| `llmSummaryPage.test.tsx` | **16** | Eight stop at the removed chat-help sentence; one expects the old report heading; seven use former direct-child CVE markup (two summary/chat failure cases plus five invalid-response cases). Follow-on obsolete expectations included old coverage/identity-details copy and inline-chat access. Current UI has `h1` “Отчёт по образу”, `.scan-vuln-row__identifier`, coverage “Исходы и ограничения проверок”, a closed chat widget and identity/data dialogs. Assertions were redirected to those real controls, not removed. |
| `llmParagraphSources.test.tsx` | **1** | Former current-report attribution was replaced by the more explicit “Подтверждено текущим отчётом, не текстом ИИ.” The test now opens the real collapsed answer/source disclosures and checks `.scan-chat-source__provenance`; exact source IDs, facts, per-answer versus per-paragraph attribution and navigation remain asserted. |
| `productUsabilityDialogs.test.tsx` | **2** | List/Create now have `h1`, not `h2`; Create steps are accessible heading/group structures rather than old dotted text. Demo blockers, collapsed presets, zero-fetch dialog behavior and focus assertions remain. |

Second run: **36PASS/2FAIL**. Both were test-interaction issues exposed after the initial blockers: coverage starts open, so the old click closed it; the new Radix close-focus check ran before asynchronous cleanup. The final adaptation explicitly asserts open/visible coverage and uses awaited user interactions plus `waitFor` for focus return. Neither was repaired by changing production or dropping the focus/visibility expectation.

## Preserved contract and scope

- **SummaryPanel remains mounted** under the restored owner decision. No summary or consent/recovery control was removed. Existing old-grant/no-migration, explicit enable, saved-result check and manual retry assertions remain.
- Actual auth/session/report/source/policy fixtures and backend-shaped JSON/NDJSON envelopes are unchanged. Summary/chat independence, exact consent body, per-report POST counts, same-owner-session GET recovery, zero auto-chat POST and no translation requests remain asserted.
- Mock durable chat head assignment still precedes returned completed frames; no fixture ordering was reversed or used to claim backend commit proof. This is UI contract maintenance, not a fresh independent backend commit-before-publication qualification.
- Invalid package/version/citation/report/credential cases still suppress model output while preserving scanner findings; raw canaries remain absent. Exact source facts, IDs, count4, paragraph membership, source callbacks and report-heading focus remain checked.
- Added checks cover visible transmission/safety disclosure, actual provider/model/report binding inside the data modal, modal-close focus and zero chat POST from opening information. The existing shared `mockChatEditor` is imported only by the page integration test to control string input; no claim of real BlockNote/browser-editor qualification.
- All38 existing cases still run: no skips, broad exception catch, weakened DTO/schema, changed provider/model/consent or production workaround.

## Exactly three focused runs + scoped lint

From repository root, all three runs used the same complete group and actual root aliases:

```sh
pnpm exec vitest run --config vitest.config.ts --no-cache --maxWorkers=1 --no-file-parallelism --reporter=json tests-vite/ui/scans/llmSummaryPage.test.tsx tests-vite/ui/scans/llmParagraphSources.test.tsx tests-vite/ui/scans/productUsabilityDialogs.test.tsx
```

A Python wrapper parsed JSON stdout in memory; no result/log files were created. Process-local `NODE_OPTIONS=--import=/Users/vsevolod/Documents/oldstartup/diplom/test-results/completion20261111-full-ui/network-guard.mjs`, `FULL_UI_EVIDENCE_DIR=` and `DEBUG_PRINT_LIMIT=180` loaded the existing guard read-only, disabled its audit writes and blocked actual sockets/HTTP/provider traffic. Mocked fetches stayed synthetic. Stderr was empty.

| Run | Page | Sources | Dialogs | Total / exit |
|---|---:|---:|---:|---|
| 1, before edits | 3PASS/16FAIL | 14PASS/1FAIL | 2PASS/2FAIL | **19PASS/19FAIL**, exit1 |
| 2, initial adaptation | 17PASS/2FAIL | 15PASS | 4PASS | **36PASS/2FAIL**, exit1; wrapper7.083s |
| 3, final | **19PASS** | **15PASS** | **4PASS** | **38PASS/0FAIL/0pending**, exit0; wrapper6.018s |

```sh
pnpm exec eslint tests-vite/ui/scans/llmSummaryPage.test.tsx tests-vite/ui/scans/llmParagraphSources.test.tsx tests-vite/ui/scans/productUsabilityDialogs.test.tsx
```

Scoped lint: **exit0, no diagnostics**. No fourth run, full suite, build or typecheck.

## Byte binding / baseline preservation

Every run compared before/after maps of112 production `src/**/*.{ts,tsx,css}` files excluding `.test.`: unchanged aggregate **`3437654bfd113109a082cfabed65ed3950253788ca7e9b0813dea7b86276a42b`**. All11 original files under `test-results/completion20261111-full-ui/` remain unchanged: aggregate **`854514c42b40993ea5e358234c57fc676b3bccb0073ef707e5ede4c0b6644586`**. Recipe: SHA256 of compact sorted-key JSON mapping sorted relative paths to file SHA256. This is the specified source/evidence set, not a whole-repository/deployment hash.

| Owned test | Before SHA256 | Final SHA256 |
|---|---|---|
| `llmSummaryPage.test.tsx` | `93d2e5014d6a0ab1ef2173e41dfe98425b7c6d1bfa2ef7496df09228dcb2cc68` | `48306b5f8c2aaa87ba39c5fbf20d38e360e1c01c3e265edc153b719afa43d1de` |
| `llmParagraphSources.test.tsx` | `18f01063a172fb916693dc1e48619d9e85ca8588b7de7fc3746d818956a9c130` | `952f7eacd8a41d992458e6c040b27bd3cf187b7f1b0c115944f19d02c4e62e7c` |
| `productUsabilityDialogs.test.tsx` | `9d4c7e0877d9664a02bed2d366fd7c4838b56941db151e4ebece34786d4800f8` | `11865347bcade0186dd0ef1ee63501642bb229a1e406a39a8feadbfd1cdc56ab` |

**GO for this complete three-file maintenance group on the bound current source.** No genuine production defect isolated. Report18's historical timeout/root failures remain unchanged; this38/38 is not a green full-root suite, native/provider acceptance, tracker closure or deployment authorization.
