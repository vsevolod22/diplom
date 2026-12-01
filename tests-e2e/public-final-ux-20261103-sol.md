# Actual8081 anonymous final UX smoke — 2026-11-03

Target supplied READY deploy0f42562d399d1dd15da267279e30b786. Browser uses actual127.0.0.1:8081, fresh anonymous contexts, no cookie/account seeding or API response mocks. Four page groups at375/1280x900: real-chunk loader, login, account, demo report. No native verified-profile claim.

## Commands
`node tests-e2e/public-final-ux-readonly.mjs`

Initial loader/account/demo groups PASS both widths. Login stopped only at stale runner copy assertion expecting `С возвращением.`; actual deployed heading `Рады вас видеть. Демо открыто каждому.` matches updated source. Initial results kept unchanged.

`node tests-e2e/public-final-ux-readonly.mjs --login-only`

After precise test-only copy update: login PASS both widths; only login revisited, no other group repeated. Two missing login screenshots captured. No production changes.

## Actual acceptance
- Demo partial counts:375 top541,bottom724;1280 top660,bottom782, height900. Whole group above fold; `1 находка`; visible partial/unknown/not-requested distinctions. No real scanner result implied.
- Login: new OCI/VISION brand, `Рады вас видеть.` copy, labelled Email/password and submit present; no orphan old `С` heading.375 screenshot shows submit below first900px viewport (not a failed agreed login-fold criterion).
- Account: anonymous heading `Войдите в свой аккаунт`, login/register actions, no private security form/logout. No screenshot/private data collection.
- Loader: real `/assets/DemoAuthPage-Bb0wUM8e.js` delivery held then continued unchanged; actual Suspense loading visible, polite status, no made-up percent/ETA. No substitute markup/auth.
- All6 public screenshots visually reviewed. Horizontal overflow0, JS page errors0, blocked attempts0.

## Requests and asset delivery
Across initial run + login-only correction: documents200 x8 (`/login`4, `/account`2, `/demo/scans/partial-demo`2); GET `/api/v1/auth/me`401 x6. All POST0, paid/provider/scans0. API allowlist auth/me GET only; other APIs, mutations and external hosts denied before dispatch. Browser sessions closed.

Actual served auth chunk HTTP200,32335bytes, SHA256 `12d2a9445e600ee82991a81f8d774e8b004ea4f2c357265c4f993d0e508de1a9`, consistent both widths. This is delivery evidence, not source-to-bundle cryptographic provenance or native verified-auth acceptance. Verified profile/context/focus remains previously mocked-PASS only.

## Safe screenshot paths
Initial folder `tests-e2e/test-results/public-final-ux-ff790eb9-bc10-4356-9473-aada108eef4c/`:
- public-loader-375.png
- public-loader-1280.png
- public-demo-report-375.png
- public-demo-report-1280.png

Login-only folder `tests-e2e/test-results/public-final-ux-e5f9f733-8888-4cb6-9747-9f5473e0fff8/`:
- public-login-375.png
- public-login-1280.png

Both folders retain results.json. Initial literal-mismatch FAIL is historical runner evidence, not a production bug or rewritten PASS. No fullsuite, account creation, credentials, private profile/report, Docker/lifecycle/deploy,8080 or provider calls.
