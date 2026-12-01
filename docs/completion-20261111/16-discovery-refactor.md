# 16 — Discovery metadata extraction / DIP-TASK-58

Date: 2026-11-11. **Implementation complete; focused validation PASS; independent review pending.** No deployment or tracker completion claimed.

## Authority and exact write set

Read exact DIP-TASK-58 version1 and its AC; status already `in_progress`, bound to `DIP-COMP-3`, dependency query empty. Read plan12, report13 and the complete646-line vendored refactor skill. Skill SHA256 matches `58a38edd230cdcdd866939906321c8ba6f47c98a70d0cda373360196ee2ca1a7`, pinned revision `227949a7542a55d2155c00e7cdb998d9a0fee4f3` recorded in13.

Applied only Extract Function, explicit guard clauses and characterize-before-change. Upstream branch/commit suggestions were **not authorized or followed**; no generic framework, builder, strategy or new dependency introduced.

Written files:
1. `server/api/src/scans/image-search.ts` — one private synchronous `assertSearchPageMetadata` and one call replacing the original inline block.
2. `server/api/src/scans/image-search-generic.test.ts` — two type imports plus appended characterization; all existing test bodies preserved.
3. Append-only execution update in `12-backend-refactor-plan.md` and this new report.
4. Ignored baseline/log/receipt/observation/patch evidence under `test-results/refactor58/`.

No moduleapi/auth/history/limit/feature-API/README, migration, runtime, signed-manifest or deployment changes. No Git calls or MCP writes; parent alone owns review routing, spec/status and deployment.

## Why this is clearer, without changing behavior

`ImageSearchSessions.search` retains admission, upstream I/O, byte/time charging, mapping and publication; the named helper isolates the upstream page/continuation trust boundary. Separate guards distinguish malformed page metadata, wrong authority/path/credentials/fragment, and mismatched query pairs.

The helper remains in the same module, is not exported/async, returns void and performs no transport/state mutation. Its invocation is at the **exact old position**, after byte/time debit/deadline checks and before normalization/mapping/publication. Expected URL construction remains lazy for non-null continuation.

Preserved: `Number.isInteger` semantics (including existing acceptance above MAX_SAFE_INTEGER for count metadata), null/empty tag distinction, tag case, URL normalization/default HTTPS port/query ordering and decoded keys, pair-count plus per-key duplicate/value predicate, exact internal errors and safe external400/410/429/503 responses. Upstream next URLs are still never fetched.

All cursor/cache/retirement/rate/admission/finally logic remains untouched. No change to repository255/segment128/tag128,12/page,5pages/60candidates,128000/page/640000total,5s/25s,8global/2subject,30rpm,1024 session/rate bounds. Legacy `searchImages` deliberately keeps its different result-only contract.

## Characterization established BEFORE extraction

Baseline copies of both owned files and the untouched companion `image-search.test.ts` were saved **before any edit**, from current repository bytes after the parent-reported deployment/repository fix. This does not claim HEAD equals working bytes or independently attest the deployed artifact.

Appended78 behavioral subtests through actual `ImageSearchSessions.search` with injected in-memory upstream responses:
- Four modes: normalized repository query, case-sensitive generic tags, explicit empty tag filter and legacy Alpine tag case.
- Valid exact/reordered/default443/percent-encoded-equivalent continuation URLs.
- Malformed count/next and hostile authority/path/credentials/fragment/query/extra/duplicate/encoded-duplicate/same-length-key-substitution cases; exact errors, one fetch, no mapper call.
- Hostile second page →503, replay →410/no third fetch; all eight admission slots subsequently available, ninth request429/no fetch; cleanup and restart.
- Null/empty/duplicate pages, map-before-dedup order, cached terminal replay/no egress.
- Actual getter-read traces prove byte rejection precedes metadata reads, malformed count precedes next/results, and successful projection ordering stays intact; failed metadata consumes the30-request allowance.

Each case asserts real DTOs/counters/order. Diagnostics additionally record the full observations; only validated random cursor values are normalized to `<opaque>` for before/after comparison. Actual cached replay equality and cursor grammar are asserted separately.

## Executed validation

Both phases ran exactly these two test files, serially, with a20s child bound/45s enclosing command bound:

```sh
node --import tsx --test --test-concurrency=1 --test-reporter=tap src/scans/image-search.test.ts src/scans/image-search-generic.test.ts
```

| Phase | Targeted tests | Scoped TypeScript | Scoped ESLint |
|---|---|---|---|
| Before extraction, production still baseline | **103/103 PASS**,721.229ms | **PASS**,0 diagnostics | **PASS**,exit0 |
| After extraction, same test bytes | **103/103 PASS**,694.828ms | **PASS**,0 diagnostics | **PASS**,exit0 |

103 TAP tests =24 existing +78 characterization subtests +1 enclosing characterization test. Failed/skipped/cancelled0 in both runs. Timings are not a performance-improvement claim.

TypeScript compiler API used existing `server/api/tsconfig.json`, program roots limited to those two tests plus imports, `noEmit:true,incremental:false`; not a full API typecheck. ESLint ran only the two edited source/test files, without fix/cache, with a15s child bound. No full suite/build/native/listener/network/provider execution.

**Exact observational proof:** before/after arrays of78 complete observations pass `assert.deepEqual`; identical JSON SHA256:
`49eee31ce75ea57cd9a8a23bed5a1449bd307efb1436b846ed90ff13a3165777`.

Additional automated boundary checks: removing the private helper and restoring the saved inline block reconstructs the entire original production file **byte-for-byte**; existing generic test bodies remain a prefix after stripping the two new type imports; the test file hash is identical between the passing before/after runs; companion test unchanged; no sampled file changed during final validation. Self-review of the saved production patch confirms the original short-circuit predicate order was retained, merely split into guards.

## Source-bound evidence

| File | Before SHA256 | After SHA256 |
|---|---|---|
| `image-search.ts` | `3c744a50b80cc2dffe5749b8e2c259d1445054685c6044c67532f1ad9fab31cc` | `6b7bd6780b514e0bb4bdda2e6c8ad1494e1ac1b4f70421a268394f9c4c3c224d` |
| `image-search-generic.test.ts` | `6cc0581710d687a3aba831332eabb63a70304e51b04eb2a066d4c5415ed2cc74` | `cf3c9983c89c0a7ca889aca470a6efc275d5302832a63ef8e3557e3a132b1d27` |
| `image-search.test.ts` (untouched) | `5b023c0d71014ced78181594c3b023405b9c96a3341a43934fd7d0d5f2b1d449` | same |

Evidence: `test-results/refactor58/{baseline.json,*.before,before.receipt.json,after.receipt.json,before.tests.tap,after.tests.tap,before.observations.json,after.observations.json,before.types.log,after.types.log,before.lint.log,after.lint.log,image-search.ts.patch,image-search-generic.test.ts.patch}`. Baselines and logs were not replaced; new artifacts use exclusive creation.

## TASK58 AC handoff

- Characterization before/after and observational equivalence: **PASS** for the concrete matrix above.
- Debit/deadline/mapping/cleanup/cache/cursor sequencing: **PASS** read traces/public-state tests plus exact production reconstruction outside the extraction.
- Existing grammar/numerical/owner/concurrency bounds: **PASS** preserved source and focused regressions; no policy decision made.
- Scoped TS/lint/tests and baseline preservation: **PASS**. **Independent review remains pending** with the parent-designated reviewer; author self-review is not independent approval.

Ready for independent review, not self-closure/deployment. If a reviewer finds an actual behavior change, return it as a concrete finding rather than broadening this extraction into a fix or transport/state-machine rewrite.
