# Frozen source candidate browser evidence — 2026-11-03

Candidate only, NOT deployed8081 redesign verification. Baseline remains separate.

## Run

`node tests-e2e/loading-landing-20261103-candidate-sol.mjs --source-ready`

Completed successfully: 32 state observations, 64 PNGs (full-page plus viewport), errors=[], blocked=[], viteStopped=true. The runner's actual fs read passed both source preflights: no корimport token in ScanRoutes and no account pending placeholder markup. No source changes made. Apparent earlier read_file syntax blocker did not reproduce from actual disk or browser compilation.

Owned finite Vite process on an automatically selected unused loopback port (not8080/not8081); auth-only proxy to http://127.0.0.1:8081. Browser restricted to candidate origin GET requests; only permitted API path GET /api/v1/auth/me. Fresh anonymous contexts, blocked service workers, no credentials, fake response fulfillment, mutations, scans, AI, Docker, stand lifecycle or git operations. Owned Vite/browser closed.

## Matrix and results

Viewports: 320x900, 375x900, 1280x900, 375x1200. Each tested with reducedMotion=reduce and no-preference. At each combination captured loader with actual HomePage.tsx module request held, landing after releasing that request unchanged, account pending with actual /api/v1/auth/me GET held, and account anonymous after releasing it unchanged.

- All 32 observations: document overflow 0px; pageerrors []; skeleton/old-account-placeholder elements 0.
- All 16 reduced-motion observations: document.getAnimations() empty at capture.
- Normal-motion loader: three activity-dot animations. Normal-motion landing animations are present; not treated as a failure.
- All eight route loaders: height equals viewport height (900px or 1200px); background at viewport bottom rgb(11,12,17).
- All eight account releases: actual backend 401; no authenticated success.
- Browser root/compilation errors: none reproduced; errors=[] and pageerrors=[] throughout.
- Visually inspected tall loader viewport and 320px account pending viewport: dark background extends to bottom; account placeholder cards absent.

## Artifact paths

Project-relative root: `test-results/loading-landing-20261103/candidate-sol-1793689086546/`

Files use `<state>-<width>x<height>-<motion>.png` for full-page and `<state>-<width>x<height>-<motion>-viewport.png` for viewport screenshots.

States: loader, landing, account-me-held, account-anonymous.
Sizes: 320x900, 375x900, 1280x900, 375x1200.
Motion: reduce, no-preference.

Representative screenshots:
- `loader-375x1200-reduce-viewport.png`
- `loader-320x900-reduce.png`
- `loader-375x900-no-preference.png`
- `loader-1280x900-reduce.png`
- `landing-1280x900-reduce.png`
- `account-me-held-320x900-reduce-viewport.png`
- `account-me-held-1280x900-no-preference.png`
- `account-anonymous-375x1200-reduce.png`

`evidence.json` contains all per-state measurements and screenshot paths. `vite.log` records owned candidate server output. Existing ignored test-results/ rule covers all artifacts. Deployed follow-up on8081 remains pending coordinator instruction.
