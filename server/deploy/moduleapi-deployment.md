# ModuleAPI v7 — preserving deployment

## Current state — 2026-12-10

Local `8081` is running v7 with `gpt-6-luna` through ModuleAPI. First publication preserved Auth A5 and ledger v15, initialized empty History v5 and Quota v1, and verified all four stores before opening web. The operation completed and released its lock; the separate `8080` stand remained healthy.

The signed Trivy CVE database is also active on `8081`. The first CVE activation preserved all four stores and resumed the original web container; the running Luna configuration and its gateways were retained.

The configured estimates match ModuleAPI's Mini catalog rates: $0.01 input and $0.044 output per million tokens, with a $5 lifetime estimate cap per account. The provider account's actual tariff remains unverified. Generation on an existing owner's report still requires that owner's fresh consent and acceptance check.

## Runtime identity and limits

- Explicit selector `LLM_PROVIDER=moduleapi`; `MODULEAPI_MODEL` accepts `gpt-5.4-mini` or `gpt-6-luna`, with the same fixed endpoint `https://moduleapi.pro/v1/chat/completions`. The active model is part of the policy and consent. The addition of Luna to the descriptor does not bootstrap a baseline stand or verify provider access.
- Separate branded policy, prepared request, provider, usage and accounting modules. No conversion into `OpenAiPolicy` and no automatic OpenAI/OpenRouter fallback.
- ModuleAPI is a third-party recipient. Retention/training and effective account/group tariff are unverified. Disclosure says `retention: unknown`, `tariffVerified: false`, `zeroDataRetentionVerified: false` and requires a fresh ModuleAPI-specific grant. Old OpenAI/free consent is not reused.
- Integer configured-rate estimates use `moduleapi-server-estimated-configured-rates-not-invoice`. Neither catalog prices nor `x-moduleapi-cost` are silently promoted into invoice authority. Explicit input/output rates and all finite technical bounds are required; there are no rate defaults.
- The same durable ledger and owner identity enforce the existing **5,000,000 microUSD account-lifetime estimate budget**, including all retained historical provider spend and UNKNOWN holds. No reset, migration or deletion is part of this transition. This local estimate cap is not a proven cap on the provider invoice.
- Each provider send is guarded and accounted before content validation. A summary POST may make one separately accounted correction request after observed usage and an `invalid_json` response. Chat has no such correction. Russian output must pass grounding before durable publication; GET/reload never generates.

## Runtime topology

V7 runs **eight services on eight networks**. The infrastructure role `openai-egress` runs the ModuleAPI gateway. First publication adds that role, `llm-egress`, and their four networks to B0. An upgrade from v6 preserves the existing gateway role names and network identities.

- Only the API-facing `openai_internal` endpoint receives the `moduleapi-egress` alias. The gateway has no host port, worker or web access.
- Fixed CONNECT `moduleapi.pro:443`, public DNS validation and numeric dial; verified TLS identity precedes Authorization. Only POST `/v1/chat/completions`; bounded bytes, deadlines and admission; no proxy/direct/redirect/retry fallback.
- API uses `moduleapi-api.Dockerfile` plus its own bootstrap and readonly/nocopy `moduleapi-secrets` mount.
- On a v6 upgrade, any old OpenAI secret volume stays externally declared and unmounted after replacement. OpenRouter resources are retained. The adapter checks credential-volume metadata and consumers throughout the switch.
- The adapter records immutable image custody, captures fresh readonly snapshots, checks store equality before and after API startup, and starts web last. First publication records candidate images only for the two added gateway roles.

`MODULEAPI_SLOT_DEPLOYMENT` and `validateModuleApiDeployment` in `scripts/public-llm-source-build.mjs` are the implemented authority. The older `MODULEAPI_DEPLOYMENT` / `moduleApiDeploymentSupport()` export remains explicitly historical and nonexecutable; it is not a v7 configuration or release-readiness API.

## Secure key input and transfer

Run in a trusted local terminal from `diplom`:

```sh
python3 -I -B scripts/provision-moduleapi-environment.py --create
```

Hidden TTY input creates only passwd-home `~/.diplom-moduleapi/server.env`, directory0700/file0600, exact disabled payload. It refuses overwrite. Do not put a key in argv, shell exports/history, source, chat, Docker Config.Env, Compose env_file, build/frontend/worker data or artifacts. A key already posted in chat should be revoked/replaced.

Optional bounded metadata-only preflight, after secure input:

```sh
node scripts/moduleapi-preflight.mjs --check-model-access
```

For Luna, run the same check with `--model=gpt-6-luna`. Without that option the check still targets `gpt-5.4-mini`. This makes one verified-TLS GET `/v1/models`; catalog visibility is **not generation, billing, privacy or schema compatibility verification**. No report data is sent.

For a fresh credential volume, `moduleapi-secret-provision.py` requires an independently reviewed immutable local initializer image ID. Build its minimal public-only context from `moduleapi-secret-init.Dockerfile` and `moduleapi-secret-init.py`, qualify Linux ownership/modes/execve and approve the final ID before provisioning.

The provisioner passes protected FD→initializer stdin without reading/printing/hash-recording the key. A fresh external volume is exclusive/no-overwrite; collisions/failures retain evidence and lock. Initializer: no network/logs/core, bounded resources/deadline, file0400/dir0700 uid/gid65532. API bootstrap validates metadata/payload and injects only `MODULE_API_KEY` into the replacement process. Missing/bad secret refuses; ambient key is not fallback. Disabled payload marker does not activate the runtime. Debug/coverage/TLS-key-log overrides refuse before credential read. Mutable buffers are cleared best-effort; immutable runtime strings cannot be guaranteed erased.

## Nonsecret descriptor and rollout

### First publication from stopped B0

`node scripts/deploy.mjs moduleapi-bootstrap` is the metadata and store preflight for a **running** B0. For a **cleanly stopped** B0 with `cve:null`, use:

```sh
node scripts/deploy.mjs app --bootstrap-moduleapi
```

This plan checks the pinned origin, six-service target, and protected nonsecret configuration. Create the fixed settings directory and `llm.env` with `public-llm-config.py --prepare`; install matching descriptors through `--prepare-openai` and `--prepare-moduleapi`. Both descriptors must match the OpenRouter identity in `llm.env` (version 5 for a fresh `--prepare`). OpenAI must be disabled and both legacy credential volumes must be null. The v7 descriptor selects enabled `gpt-6-luna`, the prepared `moduleapi-secrets` volume, `public-images-v2`, and a 5,000,000 microUSD lifetime cap. Set `MODULEAPI_INPUT_PRICE_MICROS_PER_MILLION` and `MODULEAPI_OUTPUT_PRICE_MICROS_PER_MILLION` to the approved estimates, in microUSD per million tokens.

With the reviewed configuration and provisioned key, `node scripts/deploy.mjs app --bootstrap-moduleapi --apply` builds the candidates before switching. It proves exact Auth A5, an idle preserved scan ledger, and absence of LLM files and sidecars from readonly snapshots. It initializes empty History v5 and Quota v1, adds the two gateway roles and four networks, and verifies all four stores across candidate API startup before opening web. B0 `profile.json`, JWT, existing networks and data volumes are retained. The CVE configuration on the separate `8080` stand is independent. A failed initialization, switch, or publication retains the owned lock and evidence. The History-v4-to-v5 recovery command does not apply to a B0 first-publication HOLD.

### Upgrade from published v6 or v7

The normal app upgrade path expects a running published stand. Prepare a reviewed nonsecret v7 JSON descriptor outside source control, based on its exact embedded v6 descriptor. It preserves the OpenAI/OpenRouter identities, `public-images-v2` operations and all `LLM_QUOTA_*` settings, including the lifetime cap. ModuleAPI rates, revisions and technical settings are explicit. Do not use synthetic fixture values as production settings.

The protected installer accepts that full JSON through stdin:

```text
python3 -I -B scripts/public-llm-config.py --prepare-moduleapi < reviewed nonsecret JSON file
```

This is a command template, not an executed operation or a literal path. The installer creates the fixed outside-repository `moduleapi-deployment.json` with0600, no overwrite; it does not read a key, provision a volume, activate services or mutate a database. The loader reconciles only the approved optional operations field if the protected v6 descriptor predates its published operations-only upgrade, then compares all other fields exactly.

After all preceding prerequisites are met, use the existing interface:

```sh
node scripts/deploy.mjs app --services web,api,openai-egress
```

That is read-only planning. Only after a successful exact plan and image/secret qualification:

```sh
node scripts/deploy.mjs app --services web,api,openai-egress --apply
```

These v7 commands have **not** been run on the live site. Do not add `--migrate` or `--upgrade-operations`. Keep a sufficiently bounded outer timeout (prior app operations used2400000ms). On HOLD preserve evidence/locks; no blind retry, old launcher or automatic DB rollback.

After publication, current gateway images are validated strictly as v7. Optional old `:local` tags are admitted only through original sealed owner/custody/intent evidence and fresh immutable ID/OS/Config/retained-tag equality, with across-await fences. This permits CVE/status/stop readers to inspect the unchanged retained image without treating it as the current provider.

### Enable CVE on a running 8081

For an existing `8081` with `version:1, cve:null`, first stage a signed Trivy database, then activate it:

```sh
node scripts/refresh-public-cve.mjs --bootstrap --stage-only
node scripts/refresh-public-cve.mjs --bootstrap
```

Staging downloads and verifies the upstream release with a dedicated `8081` signing key and does not restart services. Activation replaces only the API and worker containers on their existing image pins. It compares all four stores before resuming the original web container. After the first activation, use `node scripts/refresh-public-cve.mjs` for subsequent refreshes.

## Qualification evidence and remaining real acceptance

- Core/backend/UI: separate provider brands, strict actual backend→browser wire, fresh consent, shared lifetime/UNKNOWN accounting and durable summary/chat paths qualified synthetically. Independent source review: DIP-ARTF-647.
- V7 descriptor/config/source:95 Node cases,9 Python preparer cases,24 legacy Python cases; real offline source qualifier returned `{typescript:true,bundle:true,docker:false,moduleapi:true}` (DIP-ARTF-649).
- Topology:47 cases plus selected v6 regressions (DIP-ARTF-648). Adapter boundary11 cases and legacy v6 apply/CVE status-stop selections (DIP-ARTF-650).
- Final actual-adapter fake-engine tests29/29: first/repeat v7, unchanged v6, four stores/JWT/history liabilities, custody, alias/secret isolation, failures/HOLD, deterministic nonce and post-publication CVE/status/stop. DIP-ARTF-654 supersedes initial fixture/build failures.
- Independent review DIP-ARTF-652 found two P2s; both fixed and independently closed by DIP-ARTF-655 (22 selected rereview checks). No blanket retained-provider allowance or weakened published transition.
- Parent fixed stale positive OpenAI browser fixtures to use explicit fitting admission, retaining negative unknown-admission cases. Selected OpenAI/ModuleAPI browser+contract116/116, root/API typechecks and frontend build passed before final deploy-only fixes; build warns about existing >500kB chunks.

These historical counts overlap. First-publication qualification built the six candidate images and validated the pinned and external-resource Compose renders. An isolated Docker 29 run used disposable populated stores, verified all four stores before and after API startup, and opened web last. The adapter regressions also verified that a restarted origin writer, a replaced snapshot, and a substituted image pin prevent publication or unlock. The live first-publication audit confirms preservation and health on `8081`. One synthetic summary through the deployed gateway passed exact Luna model, response schema, grounding, and usage validation.

After live rollout, on an authorized owned report: verify ModuleAPI readiness/disclosure/remaining lifetime; obtain fresh exact consent; perform **one** summary POST; verify grounded Russian output and durable GET/reload with no extra POST. Only after success, one explicit chat POST may verify completed response/history reload. Unexpected schema/model/usage/provider failure stops the check and retains liabilities. Metadata200 or infrastructure READY is not report acceptance.

Saved summary results are policy-bound. A summary generated under a different model is not returned for the newly selected policy. Saving a new summary replaces the previous summary for that owner and scan; chat history and quota receipts remain.
