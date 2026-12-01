# Actual deployed acceptance — 2026-11-03

PASS. Target exclusively http://127.0.0.1:8081, anonymous. Coordinator reports web deployment at 2026-11-03T07:03:07.808Z, commit a939157; this report verifies observed browser behavior, not git/deployment metadata independently.

Command: `node tests-e2e/loading-landing-20261103-deployed-sol.mjs`, bounded by 115-second terminal timeout and internal 100-second browser deadline. Browser closed successfully.

## Actual deployed results

- Viewports 375x900, 1280x900, 320x900; each reduce and no-preference.
- 24 captured states, 48 screenshots: route loader with real hashed lazy chunk held, landing after unchanged release, account with GET /api/v1/auth/me held, anonymous account after unchanged release.
- Actual current chunk: /assets/HomePage-X-2y0HsD.js (baseline was /assets/HomePage-Vn3pyuRf.js).
- All six loader captures: new SVG scanmark present; role=status includes loading title and description; height 900px.
- All six account pending captures expose session-check status, no account placeholders.
- All 24 observations: overflow 0px, skeleton/old-placeholder count 0, pageerrors []. Browser root errors: none reproduced; runner errors [].
- All 12 reduced-motion observations: zero animations at capture. All six route captures: reduce has 0 / no-preference has 3 activity-dot animations, as intended.
- All six account releases received actual HTTP401; no fake authenticated success.
- No blocked requests observed. Network policy permits only same-origin GET and API GET /api/v1/auth/me; fresh contexts and blocked service workers. No API mutations, credentials, accounts, scans, AI, Docker, stand lifecycle or git operations.

## Artifacts

Project-relative root: `test-results/loading-landing-20261103/deployed-sol-1793689476890/` (existing ignored test-results/ rule).

`evidence.json` holds per-state measurements, request paths and screenshots.

Screenshot names: `<state>-<width>x900-<motion>.png` (full-page), plus `-viewport.png`.
States: loader, landing, account-me-held, account-anonymous. Widths:375,1280,320. Motion:reduce,no-preference.

Representative files:
- loader-375x900-reduce-viewport.png — user-facing deployed loader preview
- loader-1280x900-no-preference.png
- loader-320x900-reduce.png
- landing-1280x900-reduce.png
- account-me-held-320x900-reduce-viewport.png
- account-me-held-1280x900-no-preference.png
- account-anonymous-375x900-reduce.png

Visually reviewed deployed loader375 viewport and account pending320 viewport. Evidence is separate from baseline and source candidate. Tall1200 viewport was qualified in source candidate, not repeated for deployed acceptance.
