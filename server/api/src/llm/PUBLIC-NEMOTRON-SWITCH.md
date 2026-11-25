# Public Nemotron/NVIDIA source switch — 2026-10-29

## Erratum — NVIDIA rejected; explicit Dots3 replacement (2026-10-29)

The NVIDIA no-training characterization and proposed activation below are superseded, not privacy evidence: coordinator-supplied official-page policy is `training:true`, `trainingOpenRouter:true`, incompatible with mandatory `data_collection:deny`. Operator approval cannot cure that conflict. The API now rejects the NVIDIA pair, including its previously accepted no-training configuration.

The user explicitly selected **`dots-studio/dots-3-note-preview:free`**, singleton **`atlas-cloud/fp8`**, `LLM_RETENTION=no-training`. Supplied 2026-10-29 catalogue metadata lists structured output/reasoning support; official-page policy is `training:false`, `trainingOpenRouter:false`, `retainsPrompts:true` (**non-ZDR; not no-storage**). Keep deny data collection, all-zero prices/budget, no fallback/retry/repair, strict operation schemas/identity/publication checks, reasoning disabled/excluded and the explicit <=90000ms public deadline. Legacy Apodex/Novita/no-storage/ZDR/<=30000ms stays unchanged.

Readiness is `catalog-listed-unprobed`, `checkedOn:2026-10-29`, exact Dots3 model/Atlas endpoint, `retention:no-training`, `zdrListed:false`, `liveVerified:false`; `generationVerified:false` remains until product qualification. The coordinator reports **one** API-side synthetic actual HTTP200: exact model, finish stop, reasoning absent, reported cost0, input34/output10; required literal-text equality was **false**. This is transport/receipt evidence, **not a shape or quality PASS**, summary/chat/translation qualification, privacy audit or billing guarantee. This source continuation made no provider requests.

This erratum supersedes the NVIDIA config/client handoff below. Coordinate Dots3 model/provider/retention, a new policy revision (e.g. `public-8081-dots3-atlas-v1`), and the dated but unverified readiness object outside this server-only scope. Policy/translation hashes invalidate NVIDIA consent/cache bindings; do not rewrite durable history. No scripts, client/e2e/root docs, runtime state, credentials, deployments or Git commits/resets were changed by this continuation. Historical notes and results below are retained as history, not current acceptance.

Continuation verification: bounded `node --import tsx --test --test-concurrency=1` runs passed the eight unit files below (70 tests), `public-llm.http.test.ts` alone (5), and the other six HTTP/adapter files below (42): **117 scoped tests passed**, plus API `tsc --noEmit` and `git diff --check`. The initial seven-file HTTP run had 44 passes, no assertion failures and 2 cancellations at the public-chat parent's existing 30000ms limit; its isolated rerun passed without widening that limit. All generation responses were synthetic/injected; HTTP/SQLite fixtures were disposable/loopback only.

## Authorization and current contract

The user explicitly authorized the free-only public profile switch and its privacy difference: `nvidia/nemotron-3.5-super-vl:free`, singleton endpoint `nvidia`, `LLM_RETENTION=no-training`. **This is not no-storage or ZDR.** Operator authorization does not prove provider privacy compliance, availability, billing or generation compatibility. No external catalog or generation call was made by this source change.

- Exact model/provider/retention binding is enforced both by `policyFromEnvironment` and prepared request admission. Retired Xing/Phala, base/paid aliases, cross-pairs, extra endpoints, missing/mismatched retention, routers and malformed/nonzero price caps fail closed.
- `LLM_FREE_ONLY=true`, `LLM_ROUTING_APPROVED=true`, `LLM_REGION=global` and all four canonical `0` settings (request budget, input/output prices, request price) remain mandatory. No automatic paid or legacy fallback, retry, repair or parameter downgrade.
- Wire routing remains `only:['nvidia']`, `allow_fallbacks:false`, `require_parameters:true`, `data_collection:'deny'`, `max_price:{prompt:0,completion:0,request:0}`. **`zdr` is omitted**, not asserted true or silently interpreted as no-storage. Reasoning is disabled/excluded; stream is false. Summary/chat/translation retain strict operation schemas, exact response model, zero reported cost and unchanged publication/citation/ownership/quota guards. Missing/nonzero reported cost rejects after dispatch; it cannot retroactively prevent a charge.
- Public timeout remains explicitly configured up to `90000` ms; no default is introduced. Public transport retains CONNECT5s/TLS10s/absolute90s and response idle95s. Summary/chat/translation use the validated policy deadline; durable chat recovery grace and bounded completed-reply delivery are unchanged.
- Separate legacy `apodex/apodex-1.1-mini:free` + singleton `novita/bf16` still requires `no-storage`, wire `zdr:true`, all-zero caps and <=30000ms. Legacy JSON-object mode is unchanged. It is never a runtime fallback.
- Model/provider/retention participate in the policy hash. Existing summary/chat consent and cached result bindings become stale even without a policy-revision bump; translation policy hashes change too. Fetch current context and obtain applicable consent before generation; do not rewrite durable historical results.

## Readiness is local configuration, not provider proof

Only the exact new public policy can become locally ready with metadata-valid public credential and available quota/history stores. The provider object is:

```json
{
  "checkedOn": null,
  "liveVerified": false,
  "status": "operator-approved-unprobed",
  "model": "nvidia/nemotron-3.5-super-vl:free",
  "endpoint": "nvidia",
  "zdrListed": false,
  "retention": "no-training"
}
```

`generationVerified:false`, `requiresConsent:true`, `acceptsCredentials:false` remain. Readiness does not open/validate the key, construct a provider or generate anything. Do not reuse Xing's 2026-10-21 ZDR catalog check as evidence for NVIDIA. Historical qualification/timeout notes retain their original observations.

## Coordinator handoff — NOT performed here

All writes by this task are within `server/api/src/llm/**`. No scripts, root src/docs, Compose files, live Docker, real credentials, network provisioning, running services, Git commits/resets or unrelated existing work were modified.

1. `scripts/public-llm-config.py` still emits Xing/Phala/no-storage. Its existing exact-file timeout-only migration cannot authorize this different model/privacy switch. Add an explicitly authorized exact-profile migration/current config with the model/provider/retention above, `LLM_TIMEOUT_MS=90000`, a new policy revision (suggested `public-8081-nemotron-nvidia-v1`) and all unchanged zero caps. Preserve private-file, key, locking and drift guards; do not run an old helper over the new config.
2. `scripts/public-llm-stand.mjs` pins historical `PUBLIC_LLM_ENV` and `PUBLIC_LLM_CURRENT_ENV`; the latter is only the Xing90s variant. Parser, selected environment, binding/transition validation and generated Compose overlays must recognize a separately versioned current NVIDIA profile. Preserve historical v1/v2 snapshots and maintenance/recovery protocol validation rather than relabeling their evidence. Update associated `test_public_llm_config.py`, `test_public_llm_stand.mjs`, boundary/timing and any imported recovery/fixture expectations together. The API boundary test explicitly verifies stale helper policy rejection and the projected new profile; it does not claim the unchanged script already produces it.
3. Keep the API-only key mount/credential source, zero budgets and no fallback. The dedicated `server/deploy/gateway/openrouter.py` tunnels only `openrouter.ai:443`; it has no model, retention or JSON inspection and needs no new hostname or relaxation. Preserve the trusted `--public-90s` command on the current public gateway, its95s idle/socket allowance, nginx100s/client105s/panel120s ordering and API90s absolute deadline. No Compose file was edited. The separate `compose.stand.openrouter.free.yaml` and legacy trust/key helpers still pin Apodex/Novita and should remain legacy.
4. `src/shared/api/scans/llmPublicContract.ts` was observed already naming Nemotron/NVIDIA but still requiring `catalog-listed-unprobed` and dated `checkedOn`. Its strict readiness union/validator and corresponding frontend/e2e fixtures need the accurate operator-approved provider object above (including nullable checkedOn and retention), without treating it as verified generation or ZDR. This API task did not edit src/tests-e2e/tests-vite.
5. Perform the authorized free-only switch/restart only through the coordinated operator procedure, after source/config/client alignment and preservation checks. This task did not restart anything or use the restart authorization to call a provider. Any live qualification remains a separate bounded operator action, never an automatic fallback.

## Scoped verification

From `server/api`:

```sh
node --import tsx --test src/llm/tests/public-free-profile.test.ts src/llm/tests/free-policy.test.ts src/llm/tests/request-timeouts.test.ts src/llm/tests/public-llm-boundaries.test.ts src/llm/tests/response-format.test.ts src/llm/tests/provider-diagnostic.test.ts src/llm/tests/translation-contract.test.ts src/llm/tests/russian-text.test.ts
node --import tsx --test src/llm/tests/public-llm.http.test.ts src/llm/tests/translation.http.test.ts src/llm/tests/summary-result.http.test.ts src/llm/tests/public-readiness-errors.http.test.ts src/llm/tests/openrouter-provider.test.ts src/llm/tests/history.http.test.ts src/llm/tests/nginx-local-llm.http.test.ts
./node_modules/.bin/tsc --noEmit
```

From repository root:

```sh
python3 -B -m unittest server.deploy.gateway.test_openrouter
git --no-pager diff --check -- server/api/src/llm
```

Results: the two Node scopes above passed 70 and 47 tests respectively; final API typecheck and diff whitespace check passed. A final combined run of the same 15 files with `--test-concurrency=1` passed **117 tests, zero failures/cancellations/skips**. The first combined default-parallel run passed114 with no assertions failing but cancelled2 when the existing public HTTP parent hit its30000ms limit; no test deadline was widened. Gateway unittest passed **7 tests**.

Synthetic provider/fake-clock and disposable loopback HTTP/SQLite tests only; no live provider or production Docker/key/network operation. The separate real-TLS transport test that creates a disposable certificate was not run in this task; the fake-network transport deadline tests and existing gateway tests were run.
