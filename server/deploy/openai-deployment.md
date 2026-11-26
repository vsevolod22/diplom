# Public OpenAI deployment v6 — offline implementation, not rollout approval

Do not provision, deploy, activate or send provider requests until independent qualification and explicit operator GO. The implementation never installs credentials as part of deployment. No direct Compose shortcut, guard override, automatic retry, rollback, migration or store reset is supported.

## Operator / secret-author seam

1. Separate authorization: `python3 -I -B scripts/provision-openai-environment.py --create` takes hidden TTY input and exclusively writes `~/.diplom-openai/server.env` (directory 0700, file 0600, outside Git). Never pass a key on argv, through a shell assignment, in a descriptor or to a build. This command has **not** been run by this implementation.
2. Separate authorization: `python3 -I -B scripts/openai-secret-provision.py --provision --image <approved-packaged-initializer-sha256-ID>` requires the **reviewed final initializer image's local immutable content ID**, not a tag, generic Python image or Python base image ID. The separate image owner builds/qualifies `server/deploy/openai-secret-init.Dockerfile` with an approved digest-pinned `PYTHON_BASE` and a minimal context containing only that Dockerfile and public `openai-secret-init.py`. No secret, source ENV directory, checkout-source bind or application source belongs in that context. The packaged entrypoint is `/usr/local/bin/python3 -I -S -B /opt/openai-secret-init.py`, command `--initialize`, user `0:0`, working directory `/`. Shape/label validation is not provenance: the final ID must still be approved independently. The host helper does not auto-build/pull or fall back to a generic interpreter; it never reads the key payload and passes the protected host file descriptor directly to the network-none initializer's stdin. It creates external volume `openai-secrets`, with `org.diplom.openai-secret=v1` and a unique `org.diplom.openai-secret.claim`. Its fixed `desktop-linux` context must refer to the same daemon selected by the public deployment. Use only projected public metadata, never full inspect/Config.Env output or a container ENV secret. `--plan --image <same-approved-ID>` is inert; neither command should be run with an invented/unapproved ID.
3. The volume contains `/run/openai-secrets/server.env`, owned by 65532:65532, file 0400 and directory 0700. The v6 API mounts it **read-only, nocopy**; nobody else mounts it. Deployment verifies volume metadata, identity and exclusive API consumers without opening the file. A selected volume is not a claim that a credential has been verified.
4. `server/deploy/openai-api.Dockerfile` is the legacy API Dockerfile plus one COPY of the **public bootstrap source**, never the secret. Its image defaults remain unchanged for existing image/helper validation. v6 overrides the API entrypoint only when a credential volume is selected:
   - entrypoint: `/usr/local/bin/node --disable-warning=ExperimentalWarning /app/server/deploy/openai-secret-bootstrap.mjs`
   - command: `node --import tsx src/oci/public-image.main.ts`
   - working directory: `/app/server/api`
5. Bootstrap validates the strict payload, accepts the `OPENAI_ENABLED=false` provisioner marker but injects **only the key** into the API process environment. Runtime consumes only `OPENAI_API_KEY`; no provider file fallback. The reviewed nonsecret descriptor controls activation. No key is in Docker `Config.Env`, Compose environment, worker/gateway/web, image layers or control hashes. API core dumps are explicitly disabled.

When `credentialVolume` is null, `OPENAI_ENABLED` must be `false`. The API keeps its ordinary entrypoint and does not try to read the volume. This is a disabled deployment, not automatic fallback to OpenRouter.

## Exact nonsecret descriptor

`~/.local/state/diplom-public-images/llm/openai-deployment.json` is owner-only (0600), alongside the **unchanged** legacy `llm.env` and OpenRouter provisioning receipt. Prepare it by feeding the approved **nonsecret JSON descriptor only** to:

```sh
python3 -I -B scripts/public-llm-config.py --prepare-openai
```

The preparer reads bounded stdin, validates through the shared JS contract, creates exclusively, and never rewrites existing settings. It selects no prices or spend budgets. Existing-file refusal is intentional; do not delete configuration to bypass it. Subsequent activation/config replacement needs separately reviewed operator change control, not an implicit overwrite helper.

Top-level fields, no others:

| Field | Contract |
| --- | --- |
| `version` | `6` |
| `provider` | `OpenAI` |
| `openrouter` | Exact preserved v1–v5 descriptor; must match legacy settings and prior deployed selection |
| `keyVolume` | Exactly `openrouter.keyVolume`; existing OpenRouter volume cannot be replaced or removed |
| `monetaryLimit` | Explicit `capped` or `uncapped` |
| `credentialVolume` | `null` or exactly `openai-secrets`; once selected it cannot be silently removed |
| `environment` | Exact allowlist below; string values only, no unknown fields/getters |

Required environment fields:

- Selection/policy: `LLM_PROVIDER=openai`, explicit `OPENAI_ENABLED=true|false`, `OPENAI_MODEL=gpt-5.4-mini-2026-03-17`, `OPENAI_ROUTING_APPROVED=true`, `OPENAI_RETENTION=no-training`, `OPENAI_POLICY_REVISION`, **`OPENAI_ACCOUNTING_REVISION`**, `OPENAI_MONETARY_LIMIT`.
- Explicit rates, no defaults: `OPENAI_INPUT_PRICE_MICROS_PER_MILLION`, `OPENAI_OUTPUT_PRICE_MICROS_PER_MILLION`. Cached-input discounts are not configured by this deployment contract; runtime's conservative configured-rate estimate is not an invoice.
- Explicit technical bounds: `OPENAI_TIMEOUT_MS`, `OPENAI_REQUEST_BYTES`, `OPENAI_RESPONSE_BYTES`, `OPENAI_INPUT_TOKENS`, `OPENAI_OUTPUT_TOKENS`, `OPENAI_FINDINGS`, `OPENAI_MAX_CONCURRENT`.
- Quota/accounting: `LLM_QUOTA_ENABLED=true`, `LLM_QUOTA_REVISION`, `LLM_QUOTA_WINDOW=utc-day`, `LLM_QUOTA_MONETARY_LIMIT`, `LLM_QUOTA_USER_INPUT`, `LLM_QUOTA_USER_OUTPUT`, `LLM_QUOTA_SCAN_INPUT`, `LLM_QUOTA_SCAN_OUTPUT`, `LLM_QUOTA_WARNING_PERCENT`, `LLM_QUOTA_REQUEST_INPUT`, `LLM_QUOTA_OBSERVATION_TOKENS`, `LLM_QUOTA_OBSERVATION_COST_MICROS`, `LLM_QUOTA_RECEIPT_MS`, `LLM_QUOTA_REPLAY_DAYS`, `LLM_QUOTA_MAX_ROWS`, `LLM_QUOTA_DB_BYTES`, `LLM_QUOTA_DISK_HEADROOM_BYTES`, `LLM_QUOTA_BUSY_MS`, `LLM_QUOTA_CLEANUP_BATCH`.
- **Capped only:** positive `OPENAI_REQUEST_BUDGET_MICROS`, `OPENAI_USER_BUDGET_MICROS`, `OPENAI_SCAN_BUDGET_MICROS`, matching `LLM_QUOTA_USER_COST_USD` and `LLM_QUOTA_SCAN_COST_USD`.
- **Uncapped:** all five capped-only fields must be absent. Both mode fields must be `uncapped`. The observation-cost bound remains a finite technical arithmetic bound, **not a spend budget**. Missing mode never selects uncapped. Legacy `LLM_QUOTA_OBSERVATION_COST_USD` is absent in either v6 mode.

The entire legacy quota family is replaced, not merged into the new mode. History and OpenRouter selection fields remain unchanged. Uncapped runtime currently does not support the separate legacy translation path. Neither runtime policy parsing nor deployment implies user consent to send a report.

## Topology and protected path

- Eight services / eight networks. Existing seven service roles and six network identities are retained; API/web are recreated as reviewed candidates. Worker and both existing initialization containers, registry gateway and OpenRouter gateway retain their IDs and images.
- API alone joins `openai_internal` alongside `openai-egress`; only that gateway joins `openai_uplink`. No published gateway port, worker/web attachment or secret mount.
- New gateway image: `server/deploy/gateway/openai.Dockerfile`. Exact CONNECT host is `api.openai.com:443`; the TLS client enforces `/v1/chat/completions`. No broadened OpenRouter proxy mode.
- The exact topology is generated into the existing private `compose.llm-env.json` staging/publish path. There is no arbitrary extra overlay argument or secret `env_file`.
- `plan-openai` is inert. The separate future mutation route is `up-openai --ack-public-maintenance --build --ack-openai-extension`; an enabled descriptor additionally requires `--ack-openai-activation` as the final flag. **Do not run it before qualification/GO.** Ordinary `up` does not auto-select an OpenAI descriptor or downgrade v6.
- Preflight requires valid prior deployment, history schema v4, source closure and real server policy/accounting compatibility. Missing bootstrap/helper/gateway source or invalid config refuses before Docker.
- Same exclusive public operation lock; fence web → stop API → drain worker → stop worker → four-store readonly fenced snapshot → retain prior images → build API/web/new gateway only → verify existing stores without writable initializer → start retained peers by ID → before-API snapshot → API readiness → after-API snapshot → publish → **web last**.
- Four-store comparisons, JWT/state/source/volume/network identity checks remain mandatory. No schema migration or quota reset. Uncertain outcomes retain HOLD evidence; historical continuation commands do not authorize v6 recovery.
- v6 uses build-checkpoint/retention receipt version 2, bound to exact prior/next descriptors. Versions 1–5 and receipt v1 retain their original contracts.

## Qualification boundary

The new descriptor/deployment modules are import-safe facades. Implementations live in the already-audited stand/source-build modules so frozen recovery import allowlists need no widening or hidden loader. v6 additionally fences the gateway, dedicated API Dockerfile, bootstrap, initializer and provisioning helper sources. The API Dockerfile must equal the legacy one plus exactly the bootstrap COPY.

Offline source qualification type-checks the shipped public API closure, builds the frontend with dotenv disabled, checks bootstrap syntax/exported seam, and invokes the real config/quota/runtime factories with nonsecret configuration and a throwing provider factory. It never invokes bootstrap, reads a credential, creates a provider transport or contacts OpenAI.

Still required before rollout: independent final v6 qualification, the approved final packaged initializer image ID and secret-author bootstrap/provisioning qualification on the intended Node/Linux runtime, reviewed explicit config/rates/technical limits, same-daemon verification, separately authorized volume provisioning and separately authorized preserving rollout. Host hidden provisioning alone does not install the API volume or authorize lifecycle. No paid-provider verification has been performed.

## Prepared candidate — 2026-11-01 (not installed)

The nonsecret review candidate is `docs/deployment/openai-v6-candidate-20261101.json`; the bounded read-only observations, preserved limits and remaining gates are recorded in `docs/deployment/openai-v6-preflight-20261101.md`. The user explicitly selected uncapped spending; a new monetary-budget approval is not required. Deployment/source review and lifecycle GO remain separate gates.

Only **after source/config GO**, from the repository root, install the reviewed nonsecret descriptor through the exclusive guarded preparer (not a raw copy into protected state):

```sh
python3 -I -B scripts/public-llm-config.py --prepare-openai < docs/deployment/openai-v6-candidate-20261101.json
```

This command has not been run in the candidate-preparation step. The candidate requests `OPENAI_ENABLED=true` and `credentialVolume=openai-secrets` for the future approved deployment; a JSON file under docs does not activate anything. Do not substitute a disabled installed descriptor as a temporary step: the exclusive preparer deliberately has no implicit overwrite/activation mode. If protected configuration already exists or the preserved OpenRouter binding changes, stop for review rather than deleting or overwriting it.
