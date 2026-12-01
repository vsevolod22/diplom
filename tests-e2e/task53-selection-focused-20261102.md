# TASK53 focused frontend verification — 2026-11-02

Scope: tests only; synthetic data, no native scan, deployment, Docker or provider traffic. Production owned/frozen by d6; no production edits from this lane.

## Executed

- `pnpm exec vitest run tests-vite/ui/scans/task53RepositoryTags.test.tsx --maxWorkers=1 --no-file-parallelism`: **18/18 PASS**, final duration 11.33s.
- `node tests-e2e/task53-selection.mock.mjs`: **375×900 PASS; 1280×900 PASS**.
- `pnpm exec eslint tests-vite/ui/scans/task53RepositoryTags.test.tsx`: PASS after final edits.
- No full suite or root typecheck run.

Initial one-test RED before d6 handoff: repository click did not request explicit repository tags. Same regression now GREEN. No historical native UNKNOWN changed to PASS.

## Assertions exercised

- Repository result opens actual returned tags with empty initial q, no initial cursor, and does not select synthetic latest; selected tag case preserved.
- Manual shorthand blur normalization preserves tag case; explicit foreign registry rejection; no invented tag.
- Explicit repository filter syntax/length boundaries tested as pure function.
- All six presets require server eligibility, do not auto-launch, and reset consent; check change resets consent.
- Superseded tag-filter success AND failure ignored even when mock ignores AbortSignal; clearing filter and back do not replay cursor; repository/tag input focus handoff verified.
- Owner session invalidation hides create authority and rejects late success AND failure.
- Paging only after explicit click; cursor and generation checked; failure retained until explicit restart; restart omits cursor; terminal removes more control.
- Other-repository tag response rejected.
- Eligible Node preset requires fresh preflight before first mocked scan POST; explicit retry after mocked503 retains identical payload/idempotency key.

## Browser (synthetic, not native)

Each viewport: repo→actual tag, unavailable eligibility displayed, manual mixed-case normalization, six presets, disabled launch, explicit back and focus, demo search disabled/no image discovery, no horizontal document overflow at checked steps, no page errors.

Per viewport: discovery GET **2**, eligibility POST **1**, scan POST **0**, provider POST **0**. All API requests intercepted; external requests blocked and none observed. No real account, cookies, backend or scanner used. No screenshots/private artifacts produced.

## Limits / defects

No production defect reproduced in this focused run. Coverage is NOT exhaustive: session replacement between two authenticated owners, focus non-theft during pending pagination, malformed/replayed cursor variants, quota-exhausted fifth page, and reload recovery of the new selection UI were not newly exercised here. Existing safeguards were not removed or rewritten, but their old PASS is not represented as new TASK53 verification. Backend and deployed/native behavior remain separate acceptance lanes.

## Source fingerprint at verification end (SHA-256)

- ScanCreatePage.tsx: `951a79b668f8f6d118b3a96ed23acdebd8c63089146bc74d071a10b56009f064`
- imageSelection.ts: `3f304cafe5736aa6408b89ace70eb1ec39fc9c5b9f94e0221093f37e2d198acf`
- scan-create-selection.css: `0ba58db55ef9c98d208eee7b1669d212def78b48d2a31bf46771300b2b610f5b`

Write files: new task53RepositoryTags.test.tsx, task53-selection.mock.mjs, this evidence file. No obsolete tests bulk-updated, no production changes or commits. Test lane frozen after this report.
