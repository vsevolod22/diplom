# Account/create test maintenance — 2026-11-11

## Scope and baseline

Test-only maintenance; production Refactor56 remains frozen. Existing writes limited to:

- `tests-vite/ui/DemoAuthPage.test.tsx`
- `tests-vite/ui/scans/websiteBCreateFailures.test.tsx`

Before editing, copied both current dirty files byte-for-byte into ignored `test-results/completion20261111-account-tests/baseline/` and hashed 227 public source/test/config files in `before-manifest.json`. No Git baseline or private/environment files were read.

| File | Before SHA-256 | After SHA-256 |
|---|---|---|
| DemoAuthPage | `8b2f68b6e465a603792acf1948110431b7766b723ae81baa03644bb9fff6babf` | `461bc181eb77299a2eb3e3b60c0ee295483e8594f5ff4b376ed1ba5602be23db` |
| websiteBCreateFailures | `38dc413f8a92d50fa6988906fc07f244afa8a85d549fcd343bada1fc7d9dc8d1` | `49a1b311419e667408ef62a6441ea7eb758bd7d6d84a15d510b68d6c1ca26617` |

## Reproduction and diagnosis

Baseline reproduced exactly **3 auth + 1 create failures**, with 12 other cases passing:

1. Account mode uses the branded home link `OCI / VISION — на главную`; its secondary navigation is `Мои проверки`, not `На главную`. Late logout had stopped at this obsolete selector before reaching its unmount guards.
2. Register/login guest links are now `Посмотреть пример без входа`, not `Смотреть демо без регистрации`.
3. Eligibility-ready copy is `Выбранные проверки доступны. Перед запуском проверим ещё раз.`; fresh-negative still denies the scan after the second eligibility read.

Confirmed against current `DemoAuthPage.tsx` and extracted `ScanCreateView.tsx`; neither production file was edited.

## Changes and retained predicates

- Query current links by exact accessible name and assert visibility plus exact href, not generic presence/truthiness.
- Assert form/account **h1**, visible confirmed email, hidden internal owner ID, email disappearance after logout/owner change, anonymous logout session and existing private-cache invalidation.
- Preserve exact login-error copy and request/cookie/body/cache/redirect predicates. Assert password input/current-password versus registration new-password autocomplete and no localStorage persistence on invalid login.
- Keep late login/register/logout response fences, fresh GET revalidation, owner/generation checks, private sentinel retention and exact duplicate-POST counts. No auth mock routing, response timing or production behavior changed.
- Recovery still requires manual GET after network/503, hides identity/security/preferences beforehand, confirms the recovered owner, and opens the initially closed preferences disclosure explicitly. Existing GET-only/count assertions remain.
- Open the test-image disclosure before selecting a now-visible preset. Use exact current native checkbox names; assert default secret selection and initially unchecked consent.
- Keep all four strict failure-detail scenarios, raw-marker rejection, disabled launch and zero create requests. Fresh-negative asserts exactly two eligibility reads, consent reset and disabled launch after rejection. Negative ready-text assertion now checks the **current** sentence, avoiding a vacuous obsolete-text check.

No cases removed, skipped, marked todo or focused with `.only`; **12 + 4 cases remain**. No auth/returnTo implementation changes. Dedicated returnTo suites were outside this two-file run.

## Validation — exactly three focused attempts

```sh
./node_modules/.bin/vitest run --configLoader runner --no-cache \
  --maxWorkers=1 --no-file-parallelism --reporter=verbose \
  tests-vite/ui/DemoAuthPage.test.tsx \
  tests-vite/ui/scans/websiteBCreateFailures.test.tsx
```

| Attempt | Result | Vitest duration |
|---|---|---:|
| 1, before edits | 12 pass / 4 fail, reproduced 3+1 | 4.32s |
| 2 | Auth12/12; create4 failed at newly over-spaced exact preset name | 3.34s |
| 3, final | **16/16 PASS; 2/2 files PASS** | 3.85s |

Attempt2 diagnostic proved adjacent strong/span accessible names contain no inserted space (`Node 18-alpineВыбрать…`, `Возможные секретыПоиск…`). Corrected those two selectors only; no fourth attempt.

Exact-file ESLint for the same two paths: **exit0, no diagnostics**, including final bytes. Logs/command receipts: `attempt{1-before,2-after,3-final}.{log,json}`, `scoped-lint-final.log`. Diff: `owned-test-changes.diff`.

## Preservation / limits

`after-verification.json`: **zero production files changed**, including frozen page/schema/view/controller. Concurrent test edits observed in `reportSourceNavigationChat`, `liveScans`, `reportViewControls`, `ScanChatWidget`; this lane neither wrote nor reverted them. No other test was executed by this lane.

No full suite, production edits, dependencies, Flownix, Git, Docker, live/network/provider calls or credentials. Browser/deployment/integration acceptance remains solely with the parent; this result certifies only the two focused files.
