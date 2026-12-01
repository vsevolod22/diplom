# 27 — TASK42: remaining evidence gate

2026-11-11. Production/tests read-only; sole write: this report. No Git/Docker/live/provider calls, scans, credentials, migrations, tracker/spec mutations or deployment. **No reproducible new production bug isolated; no source patch justified.** TASK49/51 GO is not requalified.

## Adopted authority

Read exact TASK42/full comment feed and reference specs, not merely RAG. Fresh parent-child listing confirms **blocked**, DIP-PLAN-4/COMP1+3; `get_dependencies(DIP-TASK-42)` returned `{}`.

- Oct29 no-summary record `ef39b44a-9dd3-4e5e-9213-8ad901e825f4` was explicitly superseded by Oct31 **`838d15ab-d8a4-4a32-afdd-077ff97eaee4`**: «нужен полноценный автоматически загружаемый ИИ-отчёт». Application/delivery: `305f711e-46b6-45f5-99ac-08188bd889dc`. Agent-authored records of owner decisions, not fresh owner messages. **Keep SummaryPanel**, `src/pages/scans/ScanDetailPage.tsx:889–904`.
- `d513a9f3-dff1-4d49-b385-8e7130379966`: directly Russian summary/chat, no second translation/repair; not their removal. DOC16v7 adopts saved-account `ru` permission for opened eligible assessments, narrowly superseding blanket no-translation-on-open.
- Original Xing/Phala literals were superseded by owner switches, eventually Dots/Atlas. DOC16v7's retained Nvidia wording is documentation debt against later decisions/DOC9v13, not permission to revert. DOC17v2 leaves translation OpenRouter-only. Current ModuleAPI alias ≠ direct OpenAI.

## All seven original AC

Paths repository-relative; abbreviated backend filenames below are under `server/api/src/llm/`. **PASS[source/run] means bounded contracts, not fresh deployed/provider acceptance.**

| AC | Result / exact witness |
|---|---|
| **1 — passive context/separate consent/public-only** | **PASS[source/run, adopted scope].** `translation.controller.ts:7–29`, `translation.service.ts:45–61,105–122`; public registration `server/api/src/oci/public-image.module.ts:23–42`, absent legacy registration. Panel tests: collapsed0 I/O, saved-ru/open1 POST, toggle/reopen no replay. |
| **2 — server selection/fresh bindings** | **PASS[source/run].** `report-context.ts:196–232`: owner lookup/read fence/saved assessment; `translation-contract.ts:20–42,64–76`: separate policy/source hashes, text-free DTO; service `:63–78,113–153`: session/report/source/policy fences. Controlled stale-binding cases suppress POST/output. |
| **3 — eligible sanitized original only** | **PASS[source/run].** Contract `:60–72`, `prepared-request.ts:32–37`: only title/description, no reconstruction/history/metadata egress. Tests preserve redacted/truncated states, unknown language, provenance/identity/original. |
| **4 — safe derivative/fidelity/preservation** | **PASS[source/run] guards; fidelity UNVERIFIED.** Contract `:78–101`, `src/features/scans/AdvisoryTranslationPanel.tsx:291–304,419–437`: shape/bytes/identifiers/Russian/plain text, machine label, abort/error preservation/no autoretry. Historical native **FAIL**: attempt `8d53d663-67d1-4e00-bfb7-137e58baa6b3`, one POST502 `translation_title/not_russian`; TASK42 `fa7c70cc-1238-4906-8782-52bd9735e931`, DOC16 `9efe95ff-f618-4b75-9565-5983aa1cd7d8`. Raw response absent; exact cause UNKNOWN. |
| **5 — approved profile/shared accounting/no fallback** | **PASS[source/run] retained contract; availability not established.** Original provider literals superseded. Service `:34–43,135–176`, `provider-runtime.ts:324–327` deliberately reject uncapped translation. Adopted uncapped profile cannot supply this operation by code. `translationReadiness.test.tsx:170–190` proves incompatible/0POST. No paid substitution, split/reset/refund authorized. |
| **6 — directly Russian summary/chat** | **PASS[source], reuse49/51 GO.** `openai-prompts.ts:2–8`, `moduleapi-prompts.ts:1–6`, `prepared-request.ts:8–30`; `report-context.ts:104–138` excludes advisory descriptions/titles from summary/chat projection. Prompt revisions policy-bound; account language advisory-only (`src/features/auth/ReportPreferencesPanel.tsx:58–73`). |
| **7 — persistence/preservation/independent qualification** | **PASS[source/controlled] subparts; overall UNVERIFIED.** Reader fileMustExist/query_only; no translation-output store/migration. Memory cache/attempt markers ≠ persistent output cache. Current independent owner/ingress/provider/Russian-quality/account/report/history/quota preservation evidence remains incomplete. Historical auto-summary11/11 (`b4f170b2-136e-4633-b3be-8e0124396656`) and separate direct-OpenAI summary/chat successes do not qualify translation. |

## Exactly two focused checks

Existing network guard loaded read-only: `NODE_OPTIONS=--import=/Users/vsevolod/Documents/oldstartup/diplom/test-results/completion20261111-full-ui/network-guard.mjs`; `FULL_UI_EVIDENCE_DIR=`, `TSX_DISABLE_CACHE=1`, `DEBUG_PRINT_LIMIT=180`. Real TCP listeners/connections/HTTP/TLS/fetch blocked; test fetches injected. Python captured stdout in memory; no evidence/log files written.

```sh
# cwd server/api — 8/8 PASS, exit0, wrapper0.533s
pnpm exec tsx --test --test-concurrency=1 src/llm/tests/translation-contract.test.ts
# cwd repository — 104/104 PASS, exit0, wrapper4.178s
pnpm exec vitest run --config vitest.config.ts --no-cache --maxWorkers=1 --no-file-parallelism --reporter=json tests-vite/ui/scans/AdvisoryTranslationPanel.test.tsx tests-vite/ui/scans/advisoryTranslationClient.test.ts tests-vite/ui/scans/translationReadiness.test.tsx
```

UI **52+36+16**, no failures/pending; stderr empty. No HTTP-listener suite/full suite/build/lint/typecheck. Before/after both runs unchanged:

| Manifest | Files | SHA256 |
|---|---:|---|
| Production: `src`+API source, excluding tests/specs |295|`6a6c811decdc4d845d49a91e54e10ef39ab60af5a9a23a56e58c9eaddedd03ca`|
| `tests-vite`+API tests/fixtures |319|`ed4e483844e8666ff6bc62923ce48677a9100420718cbbd9c2ee0d25b0af019b`|
| Original ignored evidence |11|`854514c42b40993ea5e358234c57fc676b3bccb0073ef707e5ede4c0b6644586`|

Recipe: SHA256(compact sorted-key JSON(relative path→file SHA256)); production TS/TSX/MTS/CSS, tests TS/TSX/MTS. Protected dirty client/history-capacity and Detail/Summary match report22's checkpoint. Repository binding, not deployment hash.

## Disposition

**Retain blocked; done NO-GO.** No demonstrated code-fixable remainder inside this freeze. Invalid Russian title lacks diagnostic reproduction; weakening validation or adding repair/retry is unjustified. Numeric-status fix is not provider429 recovery; latest TASK42 `90851884-16ed-42c9-858b-63ee67ed4baf` retains UNKNOWN429 cause/liability.

Coordinator needs independently applicable successful advisory-translation/fidelity/preservation evidence, reusing existing sanitized receipts where sufficient. Otherwise explicitly decide translation/provider/shared-accounting scope before implementation/qualification; do not silently enable it or call unavailable functionality complete. No obligatory new combined scan, invoice or rotation invented. Verification-only no-impact cannot replace AC7. This report authorizes no calls, policy changes or transitions.
