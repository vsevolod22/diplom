# Lane 10 — browser/a11y acceptance, 2026-11-11

## Verdict / ownership

**Final-source automated DOM/keyboard/zoom checks PASS; visual zoom-capture gap remains. Not a whole-task or complete visual PASS.** Exactly two browser executions: the initial run and one explicitly authorized final-source rerun. Initial **42 groups / 8 failed groups / exit1** is preserved separately; final **42 groups / 0 failed groups / exit0** is not a retrospective rewrite. No production/testing source or existing test file was edited. Owned deliverables:

- `tests-e2e/completion-ui-acceptance.mjs`
- this report
- ignored evidence under `test-results/completion20261111-browser/`

The accepted product UI and refined landing are retained; native report select is not replaced with the historical Sheet. No build, deployment, actual runtime, private account, credentials, provider, paid call, tracker mutation or task closure was performed. Build/deployment and final integration belong to parent.

Read `flownix-basics`, `review-work`, `.flownix` and live project policy. Project `520a0059-d0f2-4f86-8d93-fc15035a5715`: full/strict, approval=false, spec_first=false, parallel/direct. Exact authorities read:

- **DIP-TASK-23**, ID `a6402b2e-1d83-4209-ae0e-ebde12977792`: independent keyboard/SR/mobile/contrast/zoom/reduced-motion/performance/review matrix; fixtures must not close functional tasks. Outgoing references: **DIP-TASK-10**, **DIP-TASK-9**, **DIP-DOC-2**.
- **DIP-TASK-10**, ID `4ff57cfa-239b-4f68-a695-c4cf5f5592d0`: responsive keyboard UI, focus, restrained announcements and semantic text; current status in_progress/80%, not accepted by this lane. Its reference response contains incoming TASK22, PLAN6, TASK21 and TASK23; no outgoing reference was returned.
- **DIP-DOC-2 v16**, ID `dc029ab5-1a3a-4c6f-8604-6e08d14521e6`: fixture/live separation, HTML/motion/keyboard/route-focus and scoped evidence requirements.
- `docs/product-experience-v2.md`, lane06 UI audit, lane07 acceptance matrix, prior `test-results/product-experience-v2-20261111/visual.mjs` and **`test-results/landing-refinement-20261111/visual.mjs`**. The initially supplied landing directory without the hyphen before `20261111` does not exist. Prior runners were read, not run; their `dist`/live paths were not reused.

## Final-source GO — separate rerun receipt

Parent explicitly reported all production authors finished and supplied the `SiteLayout.tsx` fix: selector priority, plus hidden/inert/aria-hidden and ancestor computed-style checks. Before the single rerun, the owned assertion was aligned with the new explicit page-h1 priority. The original legacy DOM-order candidate is still recorded diagnostically; the narrow/zoom regression is not suppressed.

**One final-source browser invocation only:** `node tests-e2e/completion-ui-acceptance.mjs`, terminal bound250000ms, internal watchdog210s. **Exit0**, `passed:true` in raw result; actual interval **2026-11-10T23:09:13.680Z–23:10:00.322Z**. This raw boolean covers implemented automated observations, not raster-artifact quality or complete task acceptance.

Final evidence directory:
`test-results/completion20261111-browser/2026-11-10T23-09-13-680Z/`

| Receipt                              | Exact value                                                                                                                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Final `result.json` SHA-256          | `520db5d0110aa886823d2e21dc62354f86ba3e6dc015c54e01c4c8ef88d928d5`                                                                                                                                                  |
| Source manifest before **and** after | `267464b7f082c069f7d3ffc045cc80b667af2bc74107963e31c05e879ef39e64`                                                                                                                                                  |
| Manifest coverage                    | 122 files: all `src` plus index/package/lockfile/Vite config; full per-file hashes in `result.json`. Unit tests outside `src`, public assets and deployment are not attested.                                       |
| Source drift                         | `changedDuringRun:[]`; no modified/added/deleted manifest files                                                                                                                                                     |
| Tested `SiteLayout.tsx` SHA-256      | `fae4746c99c4529050dab95f6c83cb7c6c2152b6a4e2fd6a82a44cc9bb13dc75`                                                                                                                                                  |
| Executed runner SHA-256              | `81c787bc2970319d354cca26ee74e6dd45d0e069d6fc4c354cc593d22ac9a45b`                                                                                                                                                  |
| Isolated server                      | `http://127.0.0.1:64892`, OS-ephemeral allocation and strict Vite bind; configFile=false, envDir=false, envPrefix=[], proxy=false, build=false                                                                      |
| Scenario groups                      | 42 total / 42 ready / 0 failed; same 33 width-route +3 ordinary-motion landing +6 zoom groups, **not an independent test/assertion count**                                                                          |
| Safety / lifecycle                   | pageErrors0; unexpected application requests0; escaped API requests0; synthetic auth401×11; local Vite WebSocket probes84 blocked separately; no timeout/fatal/cleanup error; own Chromium/Vite closed in `finally` |

### Final criterion observations — scope and limits

- **320/375/1280 / ready content — PASS scoped:** all route-specific readiness checks passed; route/session loaders absent at capture. Accepted landing CTA/tab/disclosure and reduced-motion checks passed; ordinary-motion landing also settled.
- **DOM geometry — PASS scoped:** all42 groups had page overflow0 and no semantic-text clipping detected by the existing `#site-content` Range probe. Long synthetic reference normalization/layout also passed. This is DOM/layout evidence, **not proof that all raster exports are sound** or that every footer/control/hidden state was audited.
- **Keyboard/modal DOM — PASS scoped:** eleven info-modal observations passed Enter opening, Tab/Shift+Tab containment, Escape and keyboard-close focus restore, viewport bounds and horizontal-body-overflow checks. At genuine zoom200, create/partial modal bounds were `x16,y16,w608,h418` in CSS640×450; bodies scrolled27px/132px to expose final content. Their raster captures are invalid, as detailed below; do not call their visual screenshots passed.
- **Report filter — PASS only for actual method:** Tab reached the labelled native select; explicit **Playwright `selectOption`**, not a native popup keyboard sequence, changed/restored the value while retaining focus. All four partial-report groups passed. Native-popup keyboard operation remains unverified. Coverage-disclosure Enter/focus/HTML checks now ran and passed separately, rather than remaining behind the initial failed selection assertion.
- **True browser zoom200 — VERIFIED on six routes:** home/list/create/partial/account/login each recorded Chromium `getZoom=2`, `innerWidth=640`, `innerHeight=450`, DPR2, root CSS zoom1 and `visualViewport.scale=1` after a1280×900/DPR1 baseline. No CSS zoom, pinch or viewport-only substitute. This establishes real automated tab zoom and the recorded DOM/key behavior, not complete visual/OS-shortcut acceptance.
- **Skip-link fix — PASS at320/375/1280 and zoom200:** login recorded `activeId=auth-title` and `activeVisible=true` in all four groups. The legacy first candidate remains `auth-intro-title`, with `legacyCandidateVisible=false` at320/375/zoom200 and true at1280. Parent's explicit priority therefore reaches the visible form h1 even where the old DOM-order candidate is hidden. No source fix was made by this lane.
- **Other scoped observations — PASS as exercised:** semantic fixture links/pathname focus, unknown indeterminate progress, settled anonymous account/no private controls and login Email→Password→submit order. Limited flat-color contrast samples passed; login gradient/opacity contrast remains unverified. No frequent-live-event/SR or authenticated-account/chat acceptance is inferred.

### Final raster-evidence gap — reported immediately to parent

The automated runner returned green, but offline artifact review found a real **evidence-quality limitation** that its assertions do not detect:

- `create-1280-reduce-zoom2-dialog.png` and `partial-1280-reduce-zoom2-dialog.png` are1280×900 **uniform RGB(244,246,250)**. Built-in Node/zlib PNG decoding found zero pixels differing from the first pixel in either file. They are **not usable visual modal evidence**.
- Zoom200 full-page PNGs are640px wide, unlike1280px ordinary viewport PNGs; the inspected create full-page export visibly cuts off text/right-side content. These exports are not accepted as proof of no visual clipping. The source DOM measurement remained overflow0. This review cannot distinguish a headless capture/compositor issue from actual painted behavior solely from these artifacts; it does **not** declare a new production source bug or dismiss the gap as harmless.
- Ordinary zoom viewport PNGs contain UI, and the zoom receipts/DOM/focus evidence remain valid. No screenshot was regenerated, raster output edited or third browser invocation made. The initial and final raw `result.json` files remain unchanged.
- Final visually inspected files: login320 viewport; partial375 interacted full-page; create zoom200 viewport, full-page and modal; partial zoom200 modal. The21 zoom PNGs received offline uniform-pixel/dimension inspection, **not21 additional browser tests or21 manual visual approvals**. An initial optional Pillow availability probe failed (`ModuleNotFoundError`); no package was installed, and offline checking used built-in Node/zlib instead.

**Final disposition:** scoped final-source DOM/keyboard/real-zoom regression is accepted by this lane, including the skip-link fix. **Complete visual zoom/modal evidence is still unverified** and must not be claimed from the blank/cropped captures. Build/deployment parity, manual SR/native phone keyboard, full contrast, performance/bundle and three independent review criteria remain outside this execution. Parent owns any separately authorized follow-up; this lane performed only the one final-source rerun requested.

## Initial execution / immutable historical evidence

Command: `node tests-e2e/completion-ui-acceptance.mjs` — **exit 1**, not a green run.

Actual machine-clock interval: **2026-11-10T22:53:51.970Z–22:56:00.270Z**. The report directory/date follows the 11-Nov editor assignment; the UTC receipt above is not rewritten.

Evidence directory:
`test-results/completion20261111-browser/2026-11-10T22-53-51-970Z/`

`result.json` SHA-256:
`f6e4c01fa444163d29bd6bc1c6d4451916c426347881f89999b29c06b57e1ca3`.

- **42 route/motion/zoom scenario groups**, not 42 independent tests or 42 passes: eleven routes × three widths = 33; landing ordinary-motion × three widths = 3; six main routes at genuine browser zoom 200% = 6.
- All 42 reached route-specific ready content, not a route/session loader. Account explicitly waited for `#account-signin-title`; home waited for hero/visual opacity 1 and fonts/two animation frames.
- **Eight failed scenario groups:** four partial-report native-select keyboard expectations; four login skip-heading expectations. Triage below distinguishes harness error from source defect. Checks after a failed assertion within that observation were **not reached**, not implicitly passed.
- Zero `pageerror`; eleven synthetic `/api/v1/auth/me` → 401 fulfillments; zero requests reaching the Vite API guard. No HTTP mutation or external application request was recorded. **84 blocked local Vite dev-client WebSocket probes** were recorded as denied in this initial version; none was connected. They are tooling noise, not 84 product defects.
- In-process Vite used `configFile:false`, `envDir:false`, `envPrefix:[]`, empty proxy, isolated cache; no project Vite config or `.env` was loaded. Chromium had a fresh isolated synthetic profile, not an existing account profile. Browser and Vite closed in `finally`, without reported cleanup error or timeout.
- **Initial harness deviation:** Vite interpreted `port:0` as its default **5173**, rather than OS-ephemeral. It did not use 8080/8081 or an API proxy. At the end of the initial stage the new runner had been corrected to allocate an OS-ephemeral loopback port first and require strict Vite binding, but had **not yet** been browser-rerun. The later final receipt above verifies that correction. Do not describe the initial execution as having used an ephemeral port.

### Source was not frozen

Manifest covers 122 files: all `src` files plus `index.html`, `package.json`, lockfile and `vite.config.ts`; not a whole-repository/deployment attestation.

- Before manifest SHA-256: `e0f70226b38205403230188726c940ed377d375a7dc05fb8cc7507a43b580494`
- After manifest SHA-256: `75c64e99daab9aa0e035f46157ab8a596693a50f81be7e0f0f86615c2f2e77ad`
- Concurrently changed: `src/features/scans/ScanStatusAnnouncement.tsx`, `src/features/scans/ScanSummaryPanel.tsx`, `src/pages/scans/ScanCreatePage.tsx`, `src/pages/scans/ScanListPage.tsx`. Exact per-file before/after hashes are preserved in `result.json`.

Therefore these observations cannot sign off the final announcement/copy fixes or identify one frozen product candidate. They do not mean this lane changed those source files.

## Initial criterion-level observations (historical)

All PASS labels below are **initial synthetic/browser scope only**, subject to source drift above.

| Criterion                                                             | Observed result and boundary                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 320/375/1280, ready home/list/create/partial/account/login            | **PASS scoped:** explicit readiness and screenshots. Additional running/checked-empty/unsupported/404/anonymous-live-gate routes also reached ready content. Extra state routes primarily received layout checks, not complete semantic acceptance.                                                                                                                                                                                     |
| Page overflow / clipping                                              | **PASS scoped:** all 42 ready captures had page horizontal overflow 0; the DOM Range probe found no semantic-text clipping in `#site-content` (2px tolerance, excluding aria-hidden/sr-only/intentional ellipsis). It does not prove every hidden/disclosed state or footer/internal control clipping. Long synthetic manual reference normalized locally and had no detected overflow/clipping at all three widths and zoom200.        |
| Landing / reduced motion                                              | **PASS scoped:** accepted CTA destinations, keyboard ArrowRight tabs and truthful panels; optional-limits disclosure opened by Enter. Reduced-motion preview/ticker/sun animation-name `none`; ordinary-motion landing also reached opacity1. Main CTA height was 52px at320/375 and 57px at1280/zoom200. Not a universal 44px target audit or performance/FPS test.                                                                    |
| Informational modals                                                  | **PASS scoped:** create limits and partial/running report data, three widths, plus create/partial at zoom200: eleven modal observations. Keyboard Enter opened, Tab/Shift+Tab stayed inside, Escape and keyboard close restored trigger focus; named dialogs stayed within viewport and horizontal body overflow was 0. Info dialogs have a single close control; this is not a multi-control cancellation/consent-modal qualification. |
| Modal at zoom200                                                      | Create/partial bounds `x16,y16,w608,h418` in CSS viewport640×450. Their bodies actually scrolled (27px / 132px) to reveal the final content, with close still reachable.                                                                                                                                                                                                                                                                |
| List links / pathname focus                                           | **PASS scoped:** four built-in fixture cards, no nested controls; keyboard Enter opened the matching partial report and focus landed on the persistent content region. No live history polling was exercised.                                                                                                                                                                                                                           |
| Unknown progress                                                      | **PASS scoped:** running fixture had one indeterminate progress with no `value`/`aria-valuenow`; DOM live-region text was captured. No frequent-event mutation/audio claim.                                                                                                                                                                                                                                                             |
| Account / login                                                       | **PASS scoped:** anonymous account settled, private controls absent; labelled Email → Password → submit keyboard order passed without entering credentials/submission. Skip-link defect is separate below.                                                                                                                                                                                                                              |
| Flat-color contrast samples                                           | **PASS sampled only:** list/create description ≈10.16:1, demo note ≈9.47:1, home lead ≈10.82:1. Heading base computed colors passed large-text threshold. Login gradient/opacity samples explicitly **UNVERIFIED**. Not a whole-page, all-states, outline-text, focus-contrast, pseudo-background or light/dark WCAG audit.                                                                                                             |
| Unsafe rendering / notices / bundle / three reviews                   | **UNVERIFIED by this runner.** No hostile-content injection, independent provenance qualification, bundle comparison or substitute for three separate security/correctness-a11y/spec reviews. Historical evidence is not re-counted.                                                                                                                                                                                                    |
| Screen reader / phone keyboard / authenticated report-chat / live SSE | **NOT RUN.** Playwright keyboard/DOM and viewport sizes do not establish VoiceOver/NVDA audio, real phone keyboard/touch behavior, private-account acceptance or production E2E.                                                                                                                                                                                                                                                        |

### Initial genuine browser zoom, not CSS zoom or viewport-only reflow

Chromium's own `chrome.tabs.setZoom(2)` was invoked through a local test-only extension; `chrome.tabs.getZoom` returned **2** for home/list/create/partial/account/login. All six recorded:

- pre-zoom browser viewport1280×900, DPR1 baseline;
- after zoom `innerWidth=640`, `innerHeight=450`, `devicePixelRatio=2`;
- root computed CSS `zoom="1"`, `visualViewport.scale=1`;
- page overflow0 and no probe-detected semantic text clipping.

This is actual automated **browser tab zoom**, not CSS zoom, pinch/pageScaleFactor or simply resizing the viewport to640px. It is not manual OS/browser-shortcut operation. At this initial stage, other widths at zoom200, zoom400, native Safari/Firefox and final-source zoom were unverified. Login skip-link failed at zoom200. The later final-source zoom/skip receipt above supersedes only those final-source gaps, without changing this initial outcome.

## Initial source finding — P2 skip-link (subsequently fixed by parent)

**Source-confirmed with initial browser failure at mobile/zoom; no outside-scope fix applied by this lane. Parent's later fix and final regression evidence are recorded above.**

- `src/widgets/layout/SiteLayout.tsx:47–49` calls `querySelector('[data-page-focus], main h1:not(.sr-only), main h2')`. A selector list does not prioritize h1 over h2; it returns the first match in document order.
- `src/pages/auth/DemoAuthPage.tsx:575–581` puts intro `h2#auth-intro-title` before the form's `h1#auth-title` at610.
- `src/pages/auth/demo-auth.css:781–790` hides `.demo-auth__intro` at widths≤750px.
- The initial run focused the skip-link successfully, pressed Enter, then failed to focus the visible form heading at **320,375 and zoom200 (CSS width640)**. Source shows the selected intro heading is hidden in exactly these cases. At desktop1280, the test's demand for h1 specifically was too strict: the visible intro h2 is a legitimate semantic destination, not a separate proven product failure.

**Minimal parent fix proposal:** choose a visible meaningful content target, preferably the visible page/form h1, with visible h2/content-region fallback. Do not focus a hidden responsive intro. Keep pathname-only route focus and no background/query/session focus takeover. Re-test skip-link → visible destination at320/375/1280 and actual zoom200. The revised runner records the first candidate's visibility and active-element identity and accepts the first _visible_ semantic heading rather than demanding h1 at desktop.

## Initial harness triage / pre-rerun corrections (historical)

The raw initial result is preserved as exit1; corrections below do not retrospectively turn it green.

1. Native select `Home → ArrowDown → Enter` remained `all` in headless macOS Chromium at all three widths and zoom200. This does **not** establish a React filter bug. Native-popup keyboard operation remains **UNVERIFIED**. Revised test separates actual Tab reach from explicitly programmatic Playwright `selectOption` and checks focus/value retention; it never labels that selection as native-keyboard proof. Coverage-disclosure checks that were behind the initial failing assertion were not executed; now they are a separate observation.
2. Desktop login skip expectation now allows its visible intro h2; narrow/zoom hidden-target bug is not suppressed.
3. Vite port allocation now uses a short-lived OS-assigned loopback listener, closes it in `finally`, then strict-binds Vite to that port. A bind race fails, never falls through to8080/8081/default fallback.
4. Expected local Vite WebSocket attempts remain blocked but are counted separately from unexpected application requests. Unexpected sockets/API/mutations/external application requests still fail.
5. Source-drift detection now includes added/deleted files as well as modified files.

At the end of this initial stage, after these test-only corrections: `node --check tests-e2e/completion-ui-acceptance.mjs` and targeted ESLint **PASS**; Prettier applied only to the owned runner. The corrected runner had **not yet** had a second browser execution. The separately authorized final rerun is recorded above; it also tightened the skip assertion to match parent's explicit h1-priority fix. No full suite/typecheck/build was run by this lane.

## Initial evidence inspection / final handoff

Directly visually inspected five ready images: `home-320-reduce-zoom1.png`, `list-320-reduce-zoom1.png`, `login-320-reduce-zoom1.png`, `create-320-reduce-zoom1-dialog.png`, `partial-1280-reduce-zoom2.png` in the evidence directory above. No loader frame or obvious page-level clipping in that sample; this is not a claim that every saved image was manually inspected or an additional aesthetic review.

The initial handoff awaited final-source GO. Parent subsequently supplied that GO and the skip fix; exactly one bounded final rerun has now completed, as separately recorded above. No further browser run was performed after discovering the raster gap. **Parent handoff:** stable manifest and final automated result are available; do not use the two blank zoom modal PNGs or clipped zoom full-page exports as visual acceptance. Parent will provide build/deploy evidence separately. Remaining manual SR/native/performance/review and spec/strict-close decisions belong to their actual criteria/owners; this report does not close TASK10, TASK23 or their parents.

---

## Refactor56/57/58 source freeze — new browser increment, 2026-11-11

**Latest increment; all preceding sections retain their historical scope and results.** Read reports `14-create-refactor.md`, `15-chat-refactor.md`, `16-discovery-refactor.md` and current composition/runners/renderers. This increment executed exactly **two bounded browser commands**: one isolated UI runner, then one existing BlockNote qualification. No retry, full suite, build/deploy, backend/live runtime, private account/credentials, external/provider/paid call, Docker, Flownix or Git operation. Parent alone owns build/deployment and task acceptance. Author unit/parity counts in14/15/16 were read, not rerun or added to this lane's counts.

Only this report was appended outside the new ignored directory `test-results/refactor-browser/`. Existing production/CSS/tests/renderers, including this lane's owned `tests-e2e/completion-ui-acceptance.mjs`, were **not edited**. Existing runner sources were copied under that ignored directory with asserted, explicit relocation/isolation changes; the copies and their hashes are preserved for inspection.

### Before/current evidence — separate receipts

| Phase | Raw automated result | Source binding / evidence |
| --- | --- | --- |
| Initial, concurrent-source history | 42 groups /8 failed /exit1 | Retained unchanged above; not used as the pixel baseline |
| Frozen pre-refactor baseline, after SiteLayout fix | 42 groups /0 failed /exit0 | `test-results/completion20261111-browser/2026-11-10T23-09-13-680Z/result.json`, SHA256 `520db5d0110aa886823d2e21dc62354f86ba3e6dc015c54e01c4c8ef88d928d5`; source manifest `267464b7f082c069f7d3ffc045cc80b667af2bc74107963e31c05e879ef39e64` |
| Current refactored composed UI | 42 ready groups /0 failed, raw `passed:true` | `test-results/refactor-browser/ui/2026-11-11T00-11-28-307Z/result.json`, SHA256 `f03052b68e548c0685ccff7b36ee6e2eb513de3b76f9ecf4c33995fd963b2397` |
| Current strict raster comparison | 103/111 nonblank pairs identical;8 nonidentical; wrapper **exit1** | `test-results/refactor-browser/pixel-parity.json`, compact `pixel-summary.json`; raw UI green is not the wrapper's result |
| Current existing BlockNote qualification | 38 passed check records /0 failed, **exit0** | `test-results/refactor-browser/blocknote-result.json`, `blocknote-receipt.json`, `blocknote-stdout.log` |

**Do not combine42 scenario groups,38 check records and111 raster pairs into a single independent test count.** Existing BlockNote records include nested widget-focus checks, and raster comparison is offline analysis, not additional browser execution.

### Source manifest covers extraction additions and deletion detection

Both browser commands sampled the same before/after frontend manifest:

`170c660f3ce9f6ffaf65bd8bb7a9a858eede4632f9e6e0a9a65a368d0092c4c5`

It covers **128 files**, versus122 in the frozen baseline: recursive `src` including placeholders/assets, plus index/package/lockfile/Vite config. Before/after comparison uses the **union of path keys**, detecting additions, removals and modifications; it is not a pre-refactor fixed path list. Both runs recorded `sourceDrift:[]`, `protectedDrift:[]`. No file was silently omitted because it was extracted into a new directory.

The exact baseline→current manifest delta is **two modified files** (`ScanCreatePage.tsx`, `ScanChatPanel.tsx`) plus these **six added production files**, with no deletions:

- `src/features/scans/create/ScanCreateView.tsx`
- `src/features/scans/create/scanCreateSchema.ts`
- `src/features/scans/create/useScanCreate.ts`
- `src/features/scans/chat/ChatView.tsx`
- `src/features/scans/chat/chatPresentation.ts`
- `src/features/scans/chat/useScanChat.ts`

No CSS, landing, `ScanChatWidget`, `ChatMarkdownComposer` or other manifested frontend file differs from that frozen baseline. Baseline Create SHA `c757b582…` and Chat SHA `367ff383…` also match the originals pinned by author reports14/15. This is source evidence that accepted CSS/widget/editor bytes were preserved, not a general performance/deployment claim.

Full per-file hashes and the delta are in `ui-receipt.json`; both command receipts contain the unchanged six-file protected manifest SHA:

`1ed475d5ba23e206e2f007d662f3447f31424eb5de63b18079771ccca2837f95`

This separately covers original UI/BlockNote runners, the three fixture renderer files and `server/api/src/scans/image-search.ts`. The latter retained SHA `6b7bd6780b514e0bb4bdda2e6c8ad1494e1ac1b4f70421a268394f9c4c3c224d`, matching report16. **Anonymous demo/browser tests do not exercise the TASK58 backend metadata helper**, so that hash is a stable source pin, not backend/API qualification. Public assets outside `src`, unit-test trees and deployment artifacts are not part of this frontend manifest.

### Command1 — current composed UI, one invocation

Executed once, terminal bound250000ms:

`node --check test-results/refactor-browser/review-tools.mjs && node --check test-results/refactor-browser/ui-acceptance.mjs && node test-results/refactor-browser/ui-acceptance.mjs`

The adapter only replaces the repository-root literal and output location in a copied original runner. Original SHA remains `81c787bc2970319d354cca26ee74e6dd45d0e069d6fc4c354cc593d22ac9a45b`; executed copy SHA is `749a9a8d1a04ad9c61b12c705a9212836b5dc224fc9a9a0377aa15f4b88bf5d6`. No scenario or assertion was removed.

Browser interval: **2026-11-11T00:11:28.307Z–00:12:16.128Z**; offline comparison/receipt completed00:12:21.608Z. New OS-ephemeral isolated origin `http://127.0.0.1:57357`; configFile=false, envDir=false, envPrefix=[], empty proxy, isolated cache/profile, no build. Own browser/server closed in `finally`; no source drift or recorded fatal/timeout.

- **42/42 groups ready,0 failed:** same eleven routes×320/375/1280, plus three ordinary-motion landing groups and six actual zoom200 groups. Current `/demo/scans/new` imports the extracted controller/view and was actually rendered, not checked only by source inspection or a route-loader screenshot.
- All ready page overflow measurements0; no semantic-text clipping detected by the existing bounded Range probe. Same limitations as above: not every footer/control/hidden state, native phone keyboard or every live state.
- Keyboard reach/focus, accepted landing tabs/disclosure/reduced-motion, list activation/pathname focus, long synthetic reference, labelled credentials and anonymous private-data gate passed as exercised. Login skip-link still reaches visible `auth-title`, including actual zoom200. No new production source defect was demonstrated by these checks.
- Eleven informational-modal observations passed viewport bounds, Tab/Shift+Tab containment, Escape and keyboard close/restore. Native report filter changes use explicit `selectOption`, not a native-popup keyboard claim.
- Six real Chromium tab-zoom receipts again confirm `getZoom=2`, CSS viewport640×450, DPR2, root CSS zoom1 and `visualViewport.scale=1`; no CSS/pinch/viewport-only substitution. This UI pass does **not** cover chat, which is absent from anonymous report fixtures.
- pageErrors0, unexpected application requests0, escaped API0, synthetic auth401×11;84 own local Vite WebSocket probes blocked separately. No provider/backend endpoint was used.

The **command's exit1 is intentional evidence honesty**: after the raw UI PASS, the offline exact-pixel gate found eight nonidentical pairs. It is not42 failed UI groups or a lost readiness check.

### Exact raster comparison against frozen pre-refactor bytes

Compared only same-named **reduced-motion, zoom1** PNGs at320/375/1280, using decoded RGBA byte equality. Same built-in fixtures/locally served font setup and unmodified CSS; no masking, cropping, tolerance, re-capture or baseline regeneration. Source/result/file/pixel hashes, dimensions and difference bounds are preserved in `pixel-parity.json`.

- **111 paired, all nonblank, no missing baseline;103 pixel-identical.**
- **All33 initial ready viewport images are pixel-identical**, including composed Create at320/375/1280. `readyViewportDifferences:[]` is stored in `pixel-summary.json`.
- Eight full-page/interacted pairs have identical dimensions but are not exactly equal:

| Filename | Differing pixels |
| --- | ---: |
| `create-1280-reduce-zoom1-interacted.png` | 3 |
| `create-375-reduce-zoom1-interacted.png` | 174 |
| `home-1280-reduce-zoom1-full.png` | 83 |
| `home-1280-reduce-zoom1-interacted.png` | 152 |
| `home-375-reduce-zoom1-full.png` | 1 |
| `partial-320-reduce-zoom1-interacted.png` | 153 |
| `running-320-reduce-zoom1-interacted.png` | 32 |
| `running-375-reduce-zoom1-interacted.png` | 93 |

These sparse differences also occur on unchanged landing/report source. Rasterization/timing noise is plausible, but **not established**; no assertion was loosened to dismiss them. Strict universal pixel parity is therefore **not PASS**, even though all ready viewports and103 total pairs are identical. There is no measured dimension/layout drift in those eight pairs and no demonstrated source bug to fix within this lane.

**All zoom2 rasters were excluded from pixel-pass claims**, even if equal. Current create/partial zoom modal captures are again uniform/blank (same PNG SHA `e4dae46b99345ddfb2fcecb070fdc7d31f09f42951b3191a06aa519d13b98bff`); they cannot establish parity or close the prior zoom-capture gap. Ordinary-motion frames were also excluded. Real zoom DOM/key evidence and raster evidence remain distinct.

### Command2 — real BlockNote plus current composed widget, one invocation

Executed once after UI acceptance, terminal bound250000ms:

`node --check test-results/refactor-browser/blocknote-acceptance.mjs && node test-results/refactor-browser/blocknote-acceptance.mjs`

Interval **2026-11-11T00:34:25.691Z–00:34:36.506Z**, ephemeral origin `http://127.0.0.1:57615`, timedOut=false, **exit0**. Original existing runner SHA `192f563fad0fa09535132c02d02d317177b8eb4563759d568b3177cc4feaf1e9` and renderers remain unchanged; executed isolated copy SHA `906b7d099c1a13f6f65d247e239d31d05ccc1cd2a20b7cb4e9b714cb9a273e85`.

The existing runner otherwise defaults to env loading/cache outside this evidence folder. Its read-only copied execution therefore adds envDir=false/envPrefix=[], new cache, empty proxy, explicit GET-only local assets with API/external/mutation denial, blocked WebSockets, relocated root/alias and construction inside the existing cleanup boundary/watchdog. It also captures ready widget/long-fixture PNGs. Original cases/expected values and the temporary old-flex negative control remain unchanged; no production CSS was edited.

**38 existing check records PASS /0 FAIL, not38 independent full-product journeys**, at375/1280:

- Real BlockNote: controlled Markdown/heading/bold/list, UTF-8 limit preservation, inert malicious paste/no external request, selected-block H2 behavior, exact substring selection/replacement, blank-area focus, external reset and retry caret placement.
- Default fixture **does mount the current composed `ScanChatWidget → ScanChatPanel → useScanChat/ChatView`**, with an injected synthetic in-memory client and report transport. It checks lazy editor mount, first-open focus, draft preservation through minimize/reopen, bounds/overflow and Escape→launcher focus. `context/history/usage` are fixture function reads, **not actual authenticated HTTP GET/history persistence**. Generation/decision methods are forbidden; no provider request is made. Thus this is more than an editor-only renderer, but not a production account/chat acceptance.
- The separate **long-transcript branch is synthetic panel hierarchy**, not full `ChatView`/controller. It uses actual production CSS, ChatBubble and real BlockNote with24 article groups. At375/1280×900/600 it checks transcript/form separation, editor/send≥44px containment, utility hit testing and scroll-reachable policy. Its old-flex negative control is applied only temporarily inside the browser and removed before rechecking. Memory-only send/utility counters are not API mutations.
- That long fixture intentionally contains a legacy refresh-counter control; it is **not** evidence that accepted production refresh/stop controls were restored or should be restored. The composed-widget fixture uses current production rendering. No chat pixel-parity claim is possible against the anonymous UI baseline, which contains no chat.
- `no browser exceptions or API/external requests` checks passed at both widths; all data remained synthetic. No real mobile keyboard, SR, actual provider/history store or backend/runtime was qualified.

### Current visual inspection and final refactor handoff

Directly inspected seven current ready PNGs: Create viewport320/375/1280 under the current UI result directory; `widget-composed-375.png`, `widget-composed-1280.png`, `long-transcript-375x600.png`, `long-transcript-1280x900.png` under `test-results/refactor-browser/`. They show actual content/editor, not a route loader; no claim that every artifact was manually inspected. Long-fixture PNGs are current-only, not a before/after comparison.

**Disposition:** current composed Create and injected-client widget/real editor have scoped browser-ready/focus/layout proof;33 ready viewports also have exact frozen-baseline pixel proof. Full raster parity remains partial (103/111), zoom visual artifacts remain unqualified, and synthetic fixtures do not establish live/auth/provider/metadata-helper acceptance. No further command/browser run was performed after these two. No new production/CSS/old-test write, build/deploy or source repair was made. Parent owns the eight sparse raster mismatches' disposition, independent review and separate build/deployment parity; manual SR/native and other prior unverified criteria remain unclaimed.
