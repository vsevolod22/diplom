# OpenAI v6 candidate — read-only preflight, 2026-11-01

**NOT deployed. No application lifecycle or secret-volume provisioning authorized/performed in this step.** Final infra review168c and packaged-initializer qualification by433 remain independent gates. The user explicitly approved uncapped monetary mode and supplied the hidden host credential through the separate provisioner; this is not a request for another numeric spending cap.

## Observed authority, not a live provider qualification

Only bounded nonsecret protected-state parsing and projected, label-scoped Docker metadata were read. No key/JWT content, complete process/container environment, healthcheck logs, private source ENV, live database or 8080 application was read. Host secret metadata approval is reported by the coordinator; this lane did not open the host secret file.

- Configured default context and explicit secret-helper context: `desktop-linux`.
- Context endpoint: `unix:///Users/vsevolod/.docker/run/docker.sock`.
- Queried daemon: `docker-desktop`, Linux, server `28.0.4`, ID `e885af45-d5ea-4456-ad7e-9d1dfa757bf2`.
- No ambient `DOCKER_HOST`, `DOCKER_CONTEXT`, `DOCKER_CONFIG`, `DOCKER_TLS_VERIFY` or `DOCKER_CERT_PATH` override was present during observation. Recheck daemon identity before later authorized provisioning/deployment.
- Public project `dip-public-images`: seven existing containers. `api`, `web`, `worker`, `egress`, `llm-egress` running; `auth-volume-init` and `scan-volume-init` exited. API state-only projection: `running`, `healthy`.
- Observed API ID: `0987491fac5f2982a6c4a573bd13c675b458d6c47c2f61394a7922d155368cd7`.
- Six existing public networks: `auth_internal`, `scan_internal`, `registry_uplink`, `web_edge`, `llm_internal`, `llm_uplink` (all under the `dip-public-images_` prefix). No network/container was created or changed.
- Existing Compose volumes: `dip-public-images_auth_accounts`, `dip-public-images_scan_ledger`. Their four logical stores were not opened or modified in this step.
- Completed preservation receipt observed: `deploy-136c0bba25e6f8c3f67d195115b669a9`. This receipt plus API health is not a new generation/provider qualification.
- Protected public state has no operation lock or pending LLM publication. No protected `openai-deployment.json` exists. The deployed v5 binding exactly matches the protected legacy settings/receipt. Public profile is version2 with an existing CVE binding; candidate topology was validated against that actual profile without changing or refreshing it.

## Candidate and exact preserved legacy identity

File: `docs/deployment/openai-v6-candidate-20261101.json`. It is a new public nonsecret review artifact, not a copied environment and not installed configuration.

The candidate embeds the exact existing v5 identity: `public-8081-remediation-4k-v1`, timing `public-8081-90s-v1`, existing OpenRouter volume `diplom-public-8081-llm-key-3215ef165d7e4b2bac657766fdd83796`. No OpenRouter credential was read. Its descriptor, legacy settings and retained worker/gateway/init resources are not replaced by preparation.

Intended future selection is `OpenAI`, exact model `gpt-5.4-mini-2026-03-17`, `credentialVolume=openai-secrets`, `OPENAI_ENABLED=true`. This expresses the requested future product connection after GO; source JSON does not activate a runtime. No disabled intermediate descriptor is installed because the guarded preparer is exclusive and intentionally cannot overwrite it later.

### Explicit safe differences

- `OPENAI_MONETARY_LIMIT=uncapped` and `LLM_QUOTA_MONETARY_LIMIT=uncapped`. All request/user/scan monetary budget fields and legacy user/scan dollar cap fields are absent. Runtime factories validate null request/user/scan monetary limits.
- Input rate `750000` and output rate `4500000` microUSD per million tokens ($0.75 / $4.50). These are explicit candidate values supplied by the coordinator after official-doc verification, not parser defaults. The contract has no cached-input price field: the reported $0.075 cached rate is not silently added or hardcoded; accounting uses the existing conservative configured-rate estimate, not an invoice.
- New explicit revisions: policy `public-openai-gpt54mini-20261101-v1`, accounting `public-openai-accounting-20261101-v1`, quota `public-openai-quota-20261101-v1`.
- `OPENAI_MAX_CONCURRENT=8`, matching the current source's legacy service admission ceiling and the new OpenAI process-wide upper bound. This is a technical concurrency limit, not a monetary cap.
- Legacy observation cost `1` USD is represented exactly as `1000000` microUSD in the new observation field; the old dollar observation field is absent. This remains a technical usage-validation bound, not a user/request spending limit. At the chosen full request envelope, configured token cost is 67584 microUSD, below that bound.
- Isolated additive gateway topology remains eight services/eight networks after future rollout, not the current observed seven/six. Only API joins the new internal network; gateway alone joins its uplink. No worker/web credential or new gateway port.

### Technical values preserved from protected legacy policy

| Bound | Candidate value |
| --- | ---: |
| Request deadline | 90000 ms |
| Request / response bytes | 262144 / 65536 |
| Request input / output tokens | 65536 / 4096 |
| Findings | 1000 |
| User input / output tokens per UTC day | 1048576 / 32768 |
| Scan input / output tokens per UTC day | 262144 / 16384 |
| Warning threshold | 80% |
| Observation tokens | 1048576 |
| Receipt lifetime / replay retention | 300000 ms / 7 days |
| Store maximum rows | 100000 |
| Store maximum bytes | 67108864 |
| Disk headroom bytes | 134217728 |
| SQLite busy timeout / cleanup batch | 1000 ms / 256 |

Reusing store capacity does not waive preservation guards. During the later authorized lifecycle, actual `QuotaLedger` compatibility is checked on a private disposable clone of the immutable fenced quota snapshot; live/captured originals are never opened writable by this check. Four-store before/after equality remains required before web admission. No live store inspection was performed now.

## Validation performed on this exact candidate

- Strict v6 descriptor schema, exact legacy binding/settings equality and topology validation against the actual v2/CVE public profile: PASS.
- Preserved technical quota comparison and absence of all monetary cap/secret fields: PASS.
- `plan-openai`: inert eight-service/eight-network plan; engine callback forbidden.
- v6 source closure: 23 modules / 69 transitive edges; source verification before/after qualification: PASS.
- Real public API TypeScript, frontend bundle with dotenv disabled, bootstrap export contract and real config/quota/runtime factories: PASS. Throwing provider factory; no credential/bootstrap/provider invocation.
- Protected descriptor remains absent after validation; legacy binding/settings unchanged.

This is source/config qualification, not image, live secret, runtime or end-to-end acceptance. No Docker build/create/start/stop/exec, bind of private files, provider call, CVE refresh, scheduler action, cleanup or commit was performed.

## Next gates and commands — NOT run here

1. Review168c supplies source/config GO; author433 supplies the independently qualified **final packaged initializer sha256 ID**. That ID is currently pending; no tag/base ID is substituted.
2. After source/config GO, install this exact nonsecret candidate through the guarded exclusive preparer, from the repository root:

   ```sh
   python3 -I -B scripts/public-llm-config.py --prepare-openai < docs/deployment/openai-v6-candidate-20261101.json
   ```

   Output location: `~/.local/state/diplom-public-images/llm/openai-deployment.json`, mode0600. Existing-file refusal is intentional; do not delete/overwrite protected state to bypass it.
3. Separately approved secret setup uses `python3 -I -B scripts/openai-secret-provision.py --provision --image <approved-final-packaged-initializer-ID>`. The metavariable is deliberately not filled until433 supplies approval. This is **not authorized to run yet**. It transfers the host FD to the packaged network-none initializer, never to Docker Config.Env. It must address the same verified daemon.
4. Only after a separate application-lifecycle GO and independent qualification, the preserving deployment command is:

   ```sh
   node scripts/public-llm-stand.mjs up-openai --ack-public-maintenance --build --ack-openai-extension --ack-openai-activation
   ```

   Do not run now. Keep public lock, original stores/JWT/resources, no migration/reset, and web-last admission. The explicit activation flag is required for this enabled candidate, but is not itself authorization to execute lifecycle. No direct Compose shortcut or frozen-recovery bypass.
