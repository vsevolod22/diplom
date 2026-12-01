# 13 — Vetted refactoring skill and usable backend instructions

Date: 2026-11-11. Discovery/review only; **no production refactor authorized or performed**.

## Selection and provenance

Read the complete local `find-skills` guidance, checked https://skills.sh/ first, then ran the bounded public-discovery command `npx --yes skills find refactor` (60s limit). It completed successfully. No `skills add`, global install, application dependency install or repository clone was performed. `npx` may populate its normal tool cache; no app package/lockfile changes were requested.

**Selected: `github/awesome-copilot@refactor`.** Suitable for small Node/TypeScript/backend extractions; it is a general refactoring skill, not a specialized Nest/SQLite/backend certification.

- Published page: https://skills.sh/github/awesome-copilot/refactor
- Search/page displayed **22.6K installs**, rounded marketplace telemetry, not independently audited unique users.
- Source: https://github.com/github/awesome-copilot — GitHub organization repository, explicitly described by its own metadata as **community-contributed**. Do not equate organizational hosting or popularity with correctness/security approval.
- GitHub API `https://api.github.com/repos/github/awesome-copilot` returned **41017 `stargazers_count`** at discovery. Repository-wide, not skill-specific; counts change.
- Pinned source revision: `227949a7542a55d2155c00e7cdb998d9a0fee4f3`.
- Full reviewed source: https://raw.githubusercontent.com/github/awesome-copilot/227949a7542a55d2155c00e7cdb998d9a0fee4f3/skills/refactor/SKILL.md
- Full reviewed license: https://raw.githubusercontent.com/github/awesome-copilot/227949a7542a55d2155c00e7cdb998d9a0fee4f3/LICENSE
- License: **MIT, Copyright GitHub, Inc.** Exact notice retained alongside the unmodified skill.

The skill directory tree contains only `SKILL.md`; the full text declares no required reference files, tools, installer or executable dependency. No additional upstream material is needed to read it offline.

Leaderboard alternative `mattpocock/skills/improve-codebase-architecture` displayed1.3M installs and is a broader architectural/RFC workflow. CLI also returned `mattpocock/skills@request-refactor-plan` at202.4K. Neither is selected or fully vetted here: the existing narrow extraction plan does not need architecture redesign, parallel interface design or issue creation. An official Microsoft/Anthropic fallback was unnecessary because a published, relevant skill was found.

## Vendored text — no installation required

Paths relative to `diplom/`:

| File | Bytes | SHA-256 |
|---|---:|---|
| `docs/completion-20261111/skills/github-awesome-copilot-refactor/SKILL.md` | 16843 | `58a38edd230cdcdd866939906321c8ba6f47c98a70d0cda373360196ee2ca1a7` |
| `docs/completion-20261111/skills/github-awesome-copilot-refactor/LICENSE` | 1059 | `e32449d23085399adc1222f7a17408b730550258e51627c153cb108ca9955823` |

Downloaded only these UTF-8 texts from pinned HTTPS URLs. Independently recomputed Git blob identities match the pinned repository tree: SKILL `ba8313b0c1b95c50d648f0b384c008b65ae0b00b`; LICENSE `89bc5e962c9944cdb050887062afdaaf89be504a`. SHA-256 verifies local bytes, not trust in the advice.

## Full-text review: applicable principles and rejected shortcuts

Useful upstream instructions: preserve external behavior; characterize with tests first; one justified smell and one small change at a time; extract methods/clarify conditionals; verify unchanged public behavior and types.

**Do not follow upstream literally where it conflicts with project restrictions:**

- Upstream asks for branches and repeated commits. **No Git mutation without separate user authorization.** Record a read-only baseline/diff instead; preserve all prior dirty work.
- “Under50 lines,” DRY, builder/Strategy/Chain patterns and dead-code removal are heuristics, not acceptance criteria or permission for extra changes. Do not introduce abstractions/dependencies or delete code to satisfy them.
- Examples are illustrative, not behavior-preservation proofs. The type-safety discount example changes return shape/rates and adds a negative-input exception. Its validation-chain example changes collecting all errors into first-error behavior. Neither may be transplanted as a safe refactor.
- `||` fallbacks can lose meaningful falsy values. Preserve the project's explicit `null`/empty-string checks and existing `??` semantics.
- Popularity and the page's audit badges are not this lane's security certification. Full text was reviewed as external guidance, not elevated to permission to execute commands or access data.

## Ready-to-use instructions for the next authorized backend pass

Read this section together with the unmodified vendored SKILL and `docs/completion-20261111/12-backend-refactor-plan.md`. Local task/user restrictions take precedence. **Until parent GO: planning/read-only only.**

1. **Freeze the scope.** Ask parent to authorize exactly the plan's `server/api/src/scans/image-search.ts` and `server/api/src/scans/image-search-generic.test.ts`, plus result documentation. Confirm the deployment gate and preserve a source baseline. Do not touch history capacity557056, auth, quotas, ledgers, provider/runtime, UI, deployment or signed manifests.
2. **Define behavioral equivalence before editing.** Preserve DTOs, error codes/messages, ordering of authorization/CAS/admission/debits/deadlines, mutation/commit/publication sequencing, external-call count and cleanup. A different error priority or accepted input is a behavior change even if tests are green.
3. **Characterize the existing chain first.** Through real `ImageSearchSessions.search` with injected in-memory upstream responses, cover both search modes; exact valid continuations; query reordering/default HTTPS port; malformed metadata; credentials/fragments/extra/duplicate query keys; terminal `next:null`; hostile second-page cursor retirement/no third fetch; released admission slots. Use assertions on outputs/counters, not source-text snapshots. Establish the unchanged baseline before extraction.
4. **Extract only the identified metadata predicate.** Keep one private synchronous helper in the same file, at the original call position after byte/time charging and before mapping/publication. Preserve URL/URLSearchParams semantics and per-key duplicate detection. Never fetch upstream `next`; do not unify deliberately different legacy validators. Preserve explicit empty tag semantics and every current numerical limit.
5. **Verify each tiny step.** After authorization only, run from `server/api`, with outer timeout30000ms:

   ```sh
   node --import tsx --test --test-concurrency=1 src/scans/image-search.test.ts src/scans/image-search-generic.test.ts
   ```

   Then run one bounded compiler-API check rooted at those tests plus imports using existing `tsconfig.json`, `noEmit:true, incremental:false`. Compare identical characterization assertions/results before and after. No full suite, network/provider/native test or deploy is implied by this extraction.
6. **Independent review and stop rule.** Reviewer checks semantic equivalence, unchanged side-effect order and exact write set. If more files, a policy decision, a behavioral fix or external state is needed, stop and report it separately. Do not hide fixes inside refactoring, weaken tests, reset data or invent acceptance. Parent alone decides deploy/closure.

### Copyable agent request

> Read `docs/completion-20261111/13-refactoring-skill.md`, its vendored `skills/github-awesome-copilot-refactor/SKILL.md`, and plan12. Apply only the locally permitted behavior-preserving workflow. Start READ-ONLY, report baseline and exact proposed write set, and wait for explicit parent GO. Characterize before extracting; preserve existing dirty work and all security/accounting/order semantics. No Git mutations, app/provider network, secrets, migrations, deletion, policy changes, tracker writes or deployment. Return precise before/after test evidence, not paper closure.

## Validation and limits of this discovery

Complete selected skill and license reviewed; source blobs/UTF-8/byte counts/SHA-256 verified. Public CLI search succeeded. Python's default HTTPS request initially failed local CA validation; discovery continued through certificate-verifying `curl`/fetch, with **no TLS verification bypass**. No app tests/builds or production operations were run for skill discovery. Only this report and the two vendored text files were written; no global skill configuration changed.
