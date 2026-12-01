# Native account follow-up — real8081, scoped acceptance

## Correction — 2026-11-03, run208f6495-2614-4367-9ef5-c042f3d75312
User explicitly requires confirmations NOT automatically restored after remount. The historical checked-checkbox expectation below was WRONG: observed unchecked confirmation is desired behavior, not a product defect or remaining UX blocker. Both own runners now assert `.not.toBeChecked()` and require a fresh explicit check before password mutation; draft/focus/private-gate assertions remain unchanged. No live rerun in this correction: historical raw10PASS/1FAIL and exit-code defect remain as recorded, not rewritten to11PASS. Core password/login/revoke-all/two-session reload results remain actual live PASS. Initial route crash and first corrected-attempt restoration timeout remain historical runner/request failures. No new account/auth/scan/AI/mail requests; browser lane idle for deploy. See account-h7v3-correction-evidence.md for correction validation.

Run b09ae482-f90b-41e2-9596-49595bc7ec7a; work a136e1d1-0f21-4222-baf7-8c2502bba99f; agent h7v3-follow-account.
Prior failure/evidence DIP-ARTF-554 and account-h7v3-native-evidence.md preserved unchanged.

## Runner correction and attempts
Single context route owns the held real GET; finally releases the latch and waits for that handler to settle. No page-route/unroute race, no mocked responses. Sanitized counters persist synchronously; own credentials written exclusively0600 in ignored0700 output directory, never printed/exported. Prior account credentials lost, so exactly ONE new registration was authorized and made.

First corrected attempt: ignored test-results/account-h7v3-native-39a52bed-aa51-482b-84f5-78fe374e3912. Registration201, anonymous gate and375/1280 compact/overflow assertions PASS. Background private identity hidden; restoration timed out and subsequent change step failed before any change POST. Clean browser finally. GETme5 dispatched (responses401x2/200x2; one no recorded response), register1. No double-route exception. No production bug established from this interrupted request.

Continuation: tests-e2e/account-h7v3-follow.mjs read SAME owned credentials, no further registration. Output test-results/account-h7v3-native-a6a7f5ac-1b16-4e79-82e8-decddc739871/summary.json. Ten top-level checks PASS, one FAIL (confirmation checkbox, below). Actual command returned0 due inherited caught-check exit-code bug, NOT a clean full test PASS; fixed future exit-code accounting afterwards, syntax PASS, no extra live rerun.

## Native observed results
- Anonymous account gate; same-account continuation login200; account375/1280 no horizontal overflow>1px, sensitive disclosures initially closed.
- Held real background GET hides identity. After release, real verified identity restored; all3 password values retained, disclosure open, new-password input focus restored. These assertions sequentially PASSED before confirmation checkbox assertion.
- Confirmation checkbox was unchecked after private form remount: strict retained-checkbox assertion FAIL. AccountSecurityForm.tsx34 local confirmedAction state;47–56 resets on edits/submit and explicitly describes one-attempt confirmation. This is observed UX state reset, not proven auth/security bug or a requirement to preserve consent. No assertion silently removed; full combined draft/focus/confirmation case remains FAIL.
- Password change via confirmed UI204; private account gate after redirect.
- Exactly one old-password login401 and visible alert; new-password login200.
- Explicit logout204 and private gate, new-password relogin200.
- Independent second browser context login200 with same own account.
- Revoke-all204; both contexts gated including second-session automatic check and both browser reloads, identity/password controls absent.
- Reset availability GET200: unavailable text, email/request controls disabled. No mail submission.

## Counts and evidence
Continuation dispatch: GETme24; login5 (200x4/401x1); change-password1/204; logout1/204; revoke-all1/204; reset-statusGET1/200. GETme responses200x6/401x14;4 requests without recorded HTTP response (do not invent their outcomes). Total continuation API dispatch33.
Combined THIS follow-up run: register1, login5, change1, logout1, revoke1, GETme29, reset-statusGET1 =39 API dispatch. Recorded HTTP responses34, remaining5 no recorded response. Blocked0. Scan0/AI0/reset-mail0. Earlier run totals remain separate/unknown.
Eight continuation screenshots and four first-attempt screenshots; email element/email inputs/password inputs masked in every screenshot. No HAR/rawcookies/storageState/private response payload exported. Credential files verified mode600 and ignored; their contents never read into chat/artifacts. Browser cleanup true in both summaries; subsequent pgrep found no matching runner/Chromium processes.

Only own account-h7v3 runner/evidence and ignored output writes. No production changes, scans, provider requests,8080,Docker/deploy,shared-process kills,Git or task closure. No blanket whole-product PASS. Remaining issue is confirmation-reset UX expectation and historical first-attempt restoration timeout, not failed password/revocation acceptance.
