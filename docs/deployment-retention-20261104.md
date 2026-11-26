# Deployment retention diagnosis — 2026-11-04

## Scope and outcome

H6v6 run `b86a62e8-8cd7-4e84-8b2d-c2efa8a23419`, exact work `20d68f15-377d-4ae0-b6cd-4f796a500d4a`, agent `sol30:retention`.

**Diagnosis complete; deployment remains blocked, not repaired.** Read-only source and bounded public8081 deployment metadata establish 119 distinct retained tag obligations. The adapter-history check is below capacity and has no duplicate tags. Given unchanged metadata and the coordinator-reported direct `prepare(app, web/api, history4→5)` diagnostic, the refusal is attributable to the later Docker census plus four proposed tags, not the completed-history count. This lane did NOT obtain a live Docker census, so its exact row count, dangling rows and unrelated aliases remain unverified.

A preservation-safe prospective improvement is available: both published API/web image pins already have an exact role-matching retained reference. A separately reviewed borrowed-reference contract can reuse those references instead of minting two additional `old-<nonce>` aliases. Only two new candidate tags would then need admission, with the existing 128-reference limit unchanged. This is a design recommendation, NOT implemented source or execution authority. It only unblocks capacity if a qualified fresh census proves at most 126 existing concrete tags and all other gates pass.

The user's order remains **finish current delivery first, then separately qualify Dokploy**. Neither Dokploy installation nor switching deployment operators is a solution to this retention boundary.

## Boundaries observed

- Only source code and exact public deployment metadata were read; only this document was authored.
- No Docker command, daemon/socket interaction, HTTP/network/provider/browser call, lifecycle operation, Git command, nested agent, cleanup, archive move, lock adoption or deployment retry.
- No key/JWT/env-file/credential read or output; no database/snapshot/CVE payload body read, hashing or copying.
- Existing receipt/checkpoint metadata may contain image Config. Trusted existing metadata validators processed it privately in memory; no bodies, Config/Env, raw errors, image IDs or secret hashes were printed or written here.
- Historical failures, unknown paid liabilities, original snapshots, CVE partials, staging and retained deployment evidence were not changed. No historical failure is reclassified as PASS.

## Metadata observations

Bounded observations completed around `2026-11-04T14:30:57Z` and `2026-11-04T14:32:19Z`.

| Quantity | Observed | Limit / meaning |
|---|---:|---|
| Legacy catalog active audits | 26 | 32 |
| Legacy catalog archived audits | 9 | 16 |
| Legacy catalog total audits | 35 | 48 combined admission also includes adapter attempts |
| Completed archive-operation receipts | 2 | Validated by catalog reader |
| Legacy retention receipts | 13 | All 13 in active catalog entries |
| Legacy retained tags | 59 | 59 distinct; archived entries currently contribute 0 |
| Adapter completed attempts | 9 | Below separate `<48` history check |
| Adapter retained references | 60 | 60 distinct tags; `<=128` passes |
| Legacy + adapter retained references | 119 | 119 distinct tags across both systems |
| Distinct image IDs behind those references | 79 | NOT the number of tag obligations |
| Catalog audits + adapter attempts | 44 | `<48` admission passes; a new attempt would make 45 |
| Existing retained obligations + four proposed references | 123 | Below 128; excludes other live census tags |

Image-ID multiplicity across the 119 references: 67 IDs occur once, 6 twice, 4 four times and 2 twelve times. Thus there are 40 additional tag obligations sharing an image ID. This is **alias redundancy, not duplicate tag records**. Different tag names remain separately required by the current validators; counting only 79 IDs would silently change the contract.

### Completed adapter metadata records

Only `complete.json` and the exact archived owner receipt were read for these attempts. No evidence payload was opened.

| Attempt nonce | Completion outcome | References |
|---|---|---:|
| `0f42562d399d1dd15da267279e30b786` | published | 6 |
| `122bf3d54d12e1df20025438f9eb4e45` | published | 2 |
| `4880ded897abbe518517867f5d6b73f6` | old-restored | 12 |
| `7a579242cbff0872a1a1a4275833f814` | old-restored | 12 |
| `c20a3916f0495d170d1ae23b0c8dcb2d` | pre-mutation-aborted | 0 |
| `e38a5793d7a1f43b1a1813411fdb5f06` | old-restored | 12 |
| `e412479434bb16f97b1d7e4043214eb2` | published | 2 |
| `e4249e690eed2255628f05a38a8026e9` | published | 2 |
| `e8746d1a298cd49ebe42f3d729c167c5` | published | 12 |

References by role: API 14, web 12, worker 10, egress 8, llm-egress 8, openai-egress 8. Five attempts are published, three old-restored, one pre-mutation-aborted. Restored and aborted records were retained, not filtered out as disposable history.

Receipt-set fingerprint `5238d2453daef32638145a992a1c560d242657f74e8a9f29d2f0d356d9db89f4` is SHA-256 of sorted adapter `complete.json` relative-path/content-SHA pairs. It binds this metadata count only, NOT snapshot bytes, engine tags, runtime identity or a complete deployment source closure.

### Validation level

`captureDeploymentCatalog()` and `capturePublicLlmRetentions()` were invoked as read-only production metadata parsers. Catalog operation membership, active/archive exclusivity, receipt/intent equality, retained receipt-to-checkpoint/image/pin binding, completion markers and parser verification passed. No archive planner/executor was called.

Adapter receipt reads were bounded to 262144 bytes each, owner reads to 16384, with exact known paths, nonce/role/tag/image-ID shape validation, owner/mode/regular-file/single-link checks, no-follow file opens and stable metadata checks. Completion and owner record directory membership was checked. These are **metadata-count validations only**: the full `captureBuildHistory()` routine calls `evidenceIndex()`, which hashes snapshots and other evidence payloads. That routine was intentionally NOT run because database/payload reads are forbidden. No new whole-history integrity or deployment-eligibility claim follows from this audit.

## Which guard fails?

Source: `scripts/deploy-adapter.mjs`.

1. `captureBuildHistory():105–126`, especially line 124:
   - Collects completed adapter references.
   - Requires `references.length <= 128` AND unique tag count equal to reference count.
   - Both are true for the observed metadata: 60 references / 60 distinct tags.
   - This shared diagnostic could otherwise mean overflow OR duplicate tags, but neither is present in the observed completed receipts.
2. `prepare():379–396`:
   - Captures catalog, legacy retentions and adapter history.
   - Checks combined audit count and disk headroom.
   - Connects to Docker, validates current namespace, verifies every retained tag/image and checks old-site health.
   - Reads project-label image rows, then requires `tags.length + targets.length * 2 <= 128`.
   - For API + web this is `existingRows + 4 <= 128`: 124 passes, 125 fails.
3. `retained():513–524` is later revalidation:
   - Combines legacy, history and new-candidate reference obligations.
   - Enforces unique tags and `<=128`, exact image/tag presence and inventory capacity.
   - It has distinct diagnostics `RETAINED_REFERENCE_SCOPE` / `IMAGE_REFERENCE_CAPACITY_OR_LOSS`; it is not the reported late `prepare` diagnostic.

With stable observations, the coordinator's reported `IMAGE_REFERENCE_CAPACITY` and the passing history predicates identify step 2. This attribution relies on the coordinator's reported actual diagnostic, not a new adapter invocation by this lane. `prepare` also loads private runtime settings, and its full history verifier hashes payloads, so rerunning it here would violate scope even if no lock were taken.

### Real pressure versus double counting

- **Verified:** 119 distinct required retained tag names, not a double traversal of active/archive history. Catalog membership is exclusive; old/new adapter aliases have distinct nonce-scoped names.
- **Verified:** existing retained obligations alone plus four new names total 123. The global census is a broader set, so this does NOT prove admission must pass.
- **Source-derived illustration, not a live census:** six canonical public `:local` tags (API, worker, web and three gateways), if still present and project-labelled, bring 119 to 125; the current four-tag reservation would make 129 and legitimately refuse under the all-tag budget. Historical adapter documentation explicitly preserves canonical tags. The actual adapter namespace path does not itself prove those six aliases exist, so 125/129 is conditional arithmetic, not an observed Docker count.
- **Not verified:** exact current Docker rows, unique concrete tags, dangling `<none>:<none>` rows and any extra aliases. The late guard counts raw nonempty lines and does not classify/deduplicate them. Repeated dangling rows could affect this metric; metadata alone cannot establish their presence or prove a census-accounting defect.
- An authorized coordinator can distinguish these using only bounded aggregate results from the exact same project-label census: raw row count, distinct concrete tag count, dangling/invalid row count, and membership of all 119 required names. Do not print full inspect/Config/Env or inspect protected8080. Unexpected/dangling rows should remain a separate bounded liability, not be silently erased from accounting.

**Conclusion:** real retained-alias pressure is established; duplicate completed tag accounting is not. Full live-census exhaustion versus additional census-row artifacts is not independently settled in this no-Docker lane. The guard must remain fail-closed until that distinction is verified.

## Preservation-safe prospective unblock

### Reuse existing old-image custody, not a higher limit

Metadata-only matching against protected `compose.images.json` found:

| Target | Exact published image pin already has same-role retained tag | Matching retained tags |
|---|---|---:|
| API | yes | 1 |
| web | yes | 1 |

This proves a metadata reuse opportunity, NOT that the images/tags are live or that the currently running containers still match those pins. Those facts require the existing qualified engine checks and exclusion of target replacement.

Current `buildCandidate():443–456` always creates two names per target: a fresh `old-<newNonce>` alias and a fresh `candidate-<newNonce>`. It does so even when the exact old image is already protected by an immutable retained tag.

Recommended narrow next source work, requiring explicit assignment and independent review:

1. Select an existing same-role retained reference whose exact immutable image ID equals the published pin AND the freshly validated old runtime image. Bind the borrowing to its original immutable receipt/provenance and tag. If there is no verified reference, preserve today's fallback requirement for a new old-image tag.
2. Introduce an explicit versioned distinction between **newly owned references** and **borrowed existing obligations**. Do not edit old version-2 receipts: their current `old/candidate-<ownNonce>` grammar and all 60 old history obligations stay intact. A borrowed old reference cannot simply be placed in today's version-2 `references` array; line 118 would reject its foreign nonce, and line 124 would reject repeated tags across completions.
3. Build and retain the two genuinely new candidate tags. The new completion owns those two tags and records borrowed-reference provenance separately. Validate the global union by exact tag + consistent role/image binding, rejecting conflicting mappings, missing origin receipts, lost tags or changed images. Deduplicating equal *uses* of an already required tag is not permission to drop any distinct tag obligation or count only image IDs.
4. Use an unchanged 128 budget with the actual number of newly minted names, not unconditional `targets*2`. Recheck before lock/build and through build/apply/recovery/publication. Preserve all source, deadline, supervisor, ownership, evidence and uncertain-submission/HOLD fences. The caller cannot supply an unverified borrowing assertion.
5. Synchronize versioned receipt readers, recovery checkpoint/revalidation and candidate/old-image contracts, not just the preflight expression. Existing release currently writes old references from `candidates` at lines 905–906; this also needs the explicit ownership/borrowing representation. Recovery currently expects own-nonce old tags at line 991. Old historical readers retain their original interpretation.

Capacity arithmetic if both borrowed references are actually verified:

| Existing concrete tags | New candidate tags | Result |
|---:|---:|---|
| 125 | 2 | 127 — within unchanged 128 |
| 126 | 2 | 128 — within unchanged 128 |
| 127 | 2 | 129 — REFUSE |

Retained-record obligations would grow 119→121, not 119→123, because the two old-image tags already belong to the retained set. This avoids creating more redundant aliases without deleting or renaming a single historical reference. It is finite headroom, not a perpetual retention solution; audit-count admission and all other bounds remain independent.

If the actual census exceeds 126 concrete tags, this improvement alone cannot unblock API+web. Preserve the refusal. A future explicitly authorized image-custody/retirement design would need independently qualified byte-preserving storage and restore/provenance guarantees plus changes to exact-tag obligations before any old alias could be retired. A directory move or a saved Docker-inspect record is not such custody, and none is authorized or implemented here.

### Required future qualification, NOT RUN here

- Existing v2 history and all legacy tags unchanged; valid v3 borrowed provenance accepted, forged/missing/conflicting provenance rejected.
- Pin/runtime/image/tag mismatch, source/receipt drift and borrowed-tag disappearance before or during build fail closed.
- Exact 124/125/126/127/128 boundary cases, full union accounting, canonical aliases and dangling-row handling; no image-ID-only counting.
- Newly owned and borrowed same-tag uses counted once only when role and immutable ID agree; different names for one ID still counted separately.
- Failure after first candidate build retains evidence/HOLD and preserves borrowed old images; no cleanup or implicit release.
- App history4→5 and prestart recovery use the same new representation; four-store preservation and target-exclusion qualification remain separate.
- Read-only preflight refuses before lock on capacity failure. No intermediate web-only rollout is substituted for the requested API/history migration.

## Why archive/prune/other shortcuts do not solve this

- `public-llm-deployment-catalog.mjs:217–218` combines active and archived entries. `public-llm-stand.mjs:475–482` explicitly shares retained-tag budget across both locations.
- `public-llm-deployment-archive.mjs:174–178,206–218` moves evidence directories and records a completion; its summary says `diskReclaimed:false` and retained refs are preserved. It issues no image-tag retirement. Moving an audit cannot free this tag budget. The current archive admission also rejects retained `.cve-refresh-work`; do not remove staging to force it through.
- Raising 128, ignoring archived references, deleting/restoring completion records, filtering restored failures, pruning images, removing tags required by receipts or counting only 79 IDs would bypass preservation, not implement this diagnosis.
- Disk/cache reclamation does not change reference cardinality. No Docker cleanup is recommended as the current fix.
- Do not use the older normal-up/deploy operator to evade the adapter's global budget or its history4→5/supervisor/preservation requirements.

## Source snapshot and validation results

Sampled source hashes (not a complete transitive closure or deployed identity):

| File | SHA-256 |
|---|---|
| `scripts/deploy-adapter.mjs` | `85f8b665f621db7beb2314a300c38c8c7bce617e19075111b7aa24d8a975e293` |
| `scripts/public-llm-deployment-catalog.mjs` | `37231daa6169c85f9efc7ce127c9adc461f12d01c891d7a446eaf215521509d1` |
| `scripts/public-llm-stand.mjs` | `99958c17adba455000e4aa4ad015dd4442e5ad8146a743dbe92282a9353e0cf5` |
| `scripts/public-llm-deployment-archive.mjs` | `877ff1a617528123c45846acf2ea7d83bed2e79fc2192fe78a28c408a9f6e48e` |

Actually performed:

- Bounded read-only production catalog/retention metadata validation and stable metadata counts: PASS at the stated scope.
- Exact published API/web pin-to-existing-retained-reference metadata matching: one match each; PASS at metadata scope only.
- Nine tiny in-memory assertions: current 124/125 census boundary; history60 validity; 119+4 record-only validity; distinct tags sharing one ID; prospective two-tag admission at 125/126 and refusal at 127. PASS. These are arithmetic/representation checks, not adapter integration tests.
- Source inspection and sampled source hashes. No application tests/builds or whole test suites run.

Not performed: Docker census, full adapter evidence validation, engine/runtime authority, borrowed-reference implementation/tests, actual preflight, lock acquisition, build, deployment, history migration, four-store live preservation, browser/native/provider acceptance or Dokploy work.

## Coordinator handoff

1. Keep current runtime and all retained state unchanged; do not retry mutation or clean up to make the guard pass.
2. Obtain a bounded, same-daemon census classification if authorized; current raw count is the missing factual input. Metadata already excludes duplicate history tags as the observed cause.
3. If the census supports two-tag headroom, assign and independently qualify the versioned borrowed-old-reference implementation above, then requalify the complete delivery path. Otherwise keep capacity blocked and seek a genuinely preservation-safe custody design.
4. Current runner deployment-authority prerequisite and complete native acceptance remain separate blockers; this retention report does not clear them.
5. Only after current delivery is actually finished, return to the separately scoped Dokploy plan. No installation, provisioning, alternate deployment, provider call or lifecycle action is authorized by this document.
