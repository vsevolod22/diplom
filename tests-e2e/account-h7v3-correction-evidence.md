# Confirmation expectation correction

Run208f6495-2614-4367-9ef5-c042f3d75312; exact work0ff645e7-e57f-4cb4-9df9-072bd1c699f5; agent h7v3-account-correction.

User explicitly requires confirmations NOT automatically restored after remount. Corrected both owned account-h7v3-native.mjs and account-h7v3-follow.mjs from toBeChecked to not.toBeChecked after background private-gate remount. Draft values/disclosure/focus/private-hide assertions retained. Native runner now explicitly rechecks confirmation before mutation; follow runner already does so. No production changes.

Evidence correction: prior live continuation observed unchecked checkbox after all three draft and focus assertions passed. This is desired behavior, not product failure or outstanding UX blocker. Historical raw summary remains10PASS/1FAIL due erroneous positive checkbox expectation; no rewrite to11PASS or new live PASS claimed. Added correction at top of follow-evidence, preserving historical body, screenshots, summaries and artifacts554/557. Prior route doublehandling failure, interrupted restoration timeout and historical caught-check exitcode defect remain recorded; no retrospective cleanup of failures.

Actual core native PASS from prior run remains: passwordchange204, oldlogin401 once/newlogin200, logout204, independent second session login200, revokeall204, both private account gates/reloads,375/1280 layout, real background privatehide and restored drafts/disclosure/focus, reset availability without mail.

Validation now: node --check both owned runners PASS (shell reached subsequent pgrep); pgrep account-h7v3/chrome-headless-shell/Chromium/Google Chrome for Testing exit1/no matches. No browser launched; no process killed; account lane IDLE for coordinator deploy. New native/auth/account/scan/AI/mail actioncounts all0. Credentials not read or exported. No Docker/8080/Git/tracker closure. This is static assertion/evidence correction using prior observations, not fresh deployment acceptance.
