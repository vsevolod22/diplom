# H7 v3 native account — partial, runner failure

Run: 69bb419f-63f4-4cdc-a47b-81c2cea5212c; work: 3fab1d38-bcdd-43df-b8d3-670106c31fd5; agent: nov03-h7v3-account-sol.

Executed once: `node --check tests-e2e/account-h7v3-native.mjs && node tests-e2e/account-h7v3-native.mjs` against normal UI http://127.0.0.1:8081. Syntax passed; journey exited 1 on unhandled Playwright `route.continue: Route is already handled!` at runner line 46. Not a demonstrated production bug. No rerun/new account after failure.

Sequentially reached: anonymous account gate; one freshly generated account registration accepted (helper allowed HTTP 200 or 201, exact status was not persisted), identity assertion; compact account 375 and 1280 checks with no overflow >1px and security disclosures initially closed; background real /auth/me request observed and masked screenshot saved. Background private-hide boolean, returned draft/focus/confirmation and final response are NOT proven because the runner failed. No mocked success responses. The hold/release handler and unroute lifecycle are the runner failure locus; exact competing route handling cause not isolated.

Action counts from reached sequence: registration submissions 1; login submissions 0; password-change submissions 0; logout submissions 0; revoke-all submissions 0; reset-mail submissions 0; scan submissions 0; AI submissions 0. Exact total HTTP GET/response counts UNKNOWN: in-memory telemetry was lost before finally wrote summary.json. Never treat these UI action counts as a complete network ledger.

Screenshots preserved under ignored `test-results/account-h7v3-native-29681ae9-b8b7-4876-84fe-44b48a234d19/`: anonymous-gate.png, account-375.png, account-1280.png, background-private-gate.png. Every screenshot call masks `.demo-auth__email`, email inputs and password inputs. No HAR, storageState, credentials, cookies, raw response bodies or conversation exported. Own generated credentials existed only in runner memory and were lost at process exit; account remains, no deletion attempted.

Browser cleanup finally was NOT confirmed because of the unhandled exception. Subsequent pgrep checks found no account runner, playwright_chromium, chrome-headless-shell, Chromium or Google Chrome for Testing processes (exit1). No shared processes killed. No Docker/deploy/8080/production edits/other-account interaction/Git writes/tracker closure.

Remaining unverified: password change, old-password rejection, new-password login, independent second session, revoke-all, both private gates/reloads, reset availability, complete draft/focus preservation. Coordinator should address runner route handling and durable sanitized telemetry before authorizing continuation; fresh account would be required because credentials were intentionally not persisted.
