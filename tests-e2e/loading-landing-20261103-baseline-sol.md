# Landing/loading — actual deployed baseline, 2026-11-03

Phase: baseline only. Candidate/frozen-author/deployed-redesign verification has NOT been performed.

## Execution

`node tests-e2e/loading-landing-20261103-baseline-sol.mjs` — completed successfully, bounded by 90-second terminal timeout; browser and contexts closed.

Only anonymous http://127.0.0.1:8081/ visited. Fresh browser context per width; service workers blocked; all non-GET, external-origin and API requests except GET /api/v1/auth/me denied. No intercepted response fulfillment, fake authentication, credentials, scans, AI, stand lifecycle or git operations. Actual lazy request /assets/HomePage-Vn3pyuRf.js held until loader screenshot, then continued unchanged. No API delay was needed. Blocked requests: none.

## Results

| Width × viewport height | Reduced motion | Loader/landing document overflow | Pageerrors | Active animations at capture |
| --- | --- | --- | --- | --- |
| 375 × 900 | reduce | 0 / 0 px | 0 / 0 | 0 / 0 |
| 1280 × 900 | reduce | 0 / 0 px | 0 / 0 | 0 / 0 |
| 320 × 900 | reduce | 0 / 0 px | 0 / 0 | 0 / 0 |

Both states have exactly one main. Loader exposes role=status with “Загружаем страницу…”. Baseline loader has one skeleton container (two placeholder cards), confirmed visually in 375px screenshot: this is the old deployed behavior and does NOT meet the requested no-skeleton redesign. Landing has no skeleton containers. Loader and landing share dark/lime/purple colors, but loader currently uses a plain brand/title and placeholder cards rather than landing's editorial typography and illustration treatment.

## Artifacts (project-relative)

Root: `test-results/loading-landing-20261103/baseline-sol/` (ignored by existing test-results/ rule).

- `loader-375-reduce.png`
- `landing-375-reduce.png`
- `loader-1280-reduce.png`
- `landing-1280-reduce.png`
- `loader-320-reduce.png`
- `landing-320-reduce.png`
- `evidence.json` — per-state DOM text, status, animation, overflow, pageerror evidence and held chunk path.

Screenshots are full-page at the stated viewport widths; reduced motion only (normal-motion behavior is not qualified). This establishes route/Suspense loading, not auth-pending loading. No production files or existing tests modified. Ready for follow-up after author freeze; candidate evidence must use a separate directory/runner and must not overwrite this baseline.
