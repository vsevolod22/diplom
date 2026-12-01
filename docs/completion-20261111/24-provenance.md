# 24 — DIP-TASK-27 BlurFade immutable-source reconciliation

## Baseline preserved before any notices edit — 2026-11-11

Read complete DIP-TASK-27 and all comments. A1 selection is already satisfied; manual UI/SR/touch/visual gates were accepted by owner without testing per comment `c3506fa4-3f19-4679-aa1b-14d2a308b87e`. Remaining substantive gate is immutable BlurFade provenance, not another design choice. Parent alone handles strict disposition/closure. No MCP write or prototype-code change is authorized here.

Read-only Git history identifies first retained local prototype commit `e106454a8d9e975bb5e2dbe1fe54e69513a62c52` (2026-09-29T13:48:33+03:00). This is a LOCAL adaptation commit, not an upstream revision. Current prototype directory has no tracked diff at baseline.

Baseline SHA-256:
- `docs/ui-concepts/task-27-react/THIRD_PARTY_NOTICES.md`: `75c03e1868cdb41cdfed5f7fd7464dad448f002f401b2942818aefa97e2364cb`
- `docs/ui-concepts/task-27-react/blur-fade.tsx`: `b057797cb4b635f8ccbb1091b02d7491a265651ce3c79de4a960ef78c5041087`
- `docs/ui-concepts/task-27-react/main.tsx`: `a06f184dbcace2f7bb53ac09a29c3665333c056d89e09ff33b30244b15e071b1`

### Original THIRD_PARTY_NOTICES.md — complete unmodified text

```markdown
# Prototype component provenance

`blur-fade.tsx` is adapted from Magic UI's Blur Fade registry source: https://magicui.design/r/blur-fade.json (retrieved 2026-09-29). Adaptations: simplified props, `initial=false` so essential text is never initially hidden, reduced-motion branch and lower-cost scroll reveal. Upstream registry JSON was not immutable/pinned; do not treat this copy as a production-approved component. Dependency: `motion` (already declared in this repository). The prototype also imports `@radix-ui/react-tabs` and `@radix-ui/react-accordion` directly; these are upstream Radix primitives (not copies of shadcn/ui registry wrapper source). No Magic UI component is imported into production pages.

## Magic UI license

MIT License

Copyright (c) Magic UI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

License source: https://raw.githubusercontent.com/magicuidesign/magicui/main/LICENSE.md (retrieved 2026-09-29). Verify exact upstream registry commit/hash and dependency notices before production reuse.
```

### Retained local BlurFade — complete source, unchanged

```tsx
// Adapted from Magic UI Blur Fade (https://magicui.design/r/blur-fade.json).
// MIT License © Magic UI; full permission notice: ./THIRD_PARTY_NOTICES.md.
// Adaptation: reduced-motion renders immediately; no hidden essential content on intersection.
import { useRef, type ReactNode } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';

export function BlurFade({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { once: true, margin: '-40px' });
  const reduced = useReducedMotion();
  return (
    <motion.div
      ref={ref}
      className={className}
      initial={false}
      animate={
        reduced || visible
          ? { opacity: 1, y: 0, filter: 'blur(0px)' }
          : { opacity: 0.65, y: 14, filter: 'blur(3px)' }
      }
      transition={{ duration: reduced ? 0 : 0.65, delay: reduced ? 0 : delay }}
    >
      {children}
    </motion.div>
  );
}
```

## Verified immutable comparison source

**Established:** a license-compatible immutable upstream source + registry + complete reference-to-retained-local adaptation mapping. **Not established:** the exact commit/response originally downloaded from the mutable registry on2026-09-29. These are separate claims; no historical acquisition commit is inferred.

Public repository: https://github.com/magicuidesign/magicui. API source-history query:

https://api.github.com/repos/magicuidesign/magicui/commits?path=apps%2Fwww%2Fregistry%2Fmagicui%2Fblur-fade.tsx&until=2026-09-29T10%3A48%3A33Z&per_page=1

It returned commit **`a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8`**, author/committer date **2026-03-02T08:42:37Z**, message `refactor: prefer-nullish-coalescing (#901)`. GitHub API reports signature verification valid; no independent cryptographic signature verification was performed here. A dated source-history result does not prove deployment of that commit by magicui.design or the original download selection.

Pinned commit tree: `5e2ca14c98d398fd04b7cc2d645c0caa54fa8e8c`. Public tree lookup was non-truncated and independently matched all three Git blob identities recomputed from raw bytes:

| Artifact | Bytes | SHA-256 | Git blob SHA-1 |
|---|---:|---|---|
| `apps/www/registry/magicui/blur-fade.tsx` | 2220 | `99a8e83aa8817f48e26d921e959ff9abefb5c2f1f0b72b166ed95e88e015949f` | `fe7ca1e575afd280907cca70b55186870c368f13` |
| `apps/www/public/r/blur-fade.json` | 2765 | `5161e38f05b5898ee42892daa9c133688f528b20817bb4c62ae79f68967a88ba` | `0151ccbd6924425a5fbc56396c3966f09ddc906b` |
| `LICENSE.md` | 1060 | `0147b84235ed916b8b4e89c1f80655351c5afe7d211b629be61f553a227b34ba` | `30efc351ba9c469535dc012930ba6ee30c23f957` |

Immutable raw URL prefix for all three paths:
`https://raw.githubusercontent.com/magicuidesign/magicui/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/`

Registry metadata: `name=blur-fade`, `type=registry:ui`, `dependencies=["motion"]`, no `registryDependencies`; single embedded file path `registry/magicui/blur-fade.tsx`. Its UTF-8 content equals the pinned standalone source **byte-for-byte**. MIT license copyright is Magic UI. The complete retained notice above equals the pinned license after trailing-newline normalization; no replacement license file is needed.

For comparison only, current main resolved to `1ac985adca3cdfab9b1739253fd14209687c4e9c`; its component blob equals the selected earlier component blob. **That match is not used to infer historical acquisition.** The chosen older revision and explicit diff provide a reproducible reconciliation reference, not a claim to reconstruct the original HTTP transaction.

## Adaptation analysis and compatibility boundary

The exact patch below covers all94 upstream lines versus34 retained lines (1040bytes). It is an adaptation, not an unchanged component or behavior-preserving refactor:

1. Remove Next/client directive, generic MotionProps forwarding, configurable variant/duration/offset/direction/inView/margin/blur, filter-transition helper and related types. Keep only children/className/delay0, typed ReactNode/div ref, local attribution/formatting.
2. Retain the once-only observer but change margin-50→-40px. Remove `!inView`'s default immediate bypass. Add `useReducedMotion`; reduced motion or intersection chooses the visible state.
3. Remove AnimatePresence/exit/variant machinery; set `initial={false}` and direct animate objects. Offscreen state changes opacity0/y-6/blur6 to opacity0.65/y14/blur3; visible remains opacity1/y0/blur0.
4. Replace duration0.4/delay0.04+delay/easeOut/conditional-filter timing with duration0-or0.65 and delay0-orprovided according to reduced motion; no other changes are hidden by the summary.

No additional registry utility, shadcn wrapper or Tailwind import is needed by this source. Motion's installed peer range includes React/ReactDOM19, but declared compatibility is not a new runtime/a11y/performance/bundle test. This audit did not render or execute the prototype. Prior owner-accepted manual gates and A1 choice are not reopened; no new SR/touch/FPS PASS is claimed. Production reuse remains a separate review.

## Dependency/license evidence — current local installation only

Read package manifests and full licenses as data, without importing/executing package code. These versions are **not asserted to be the historical September install**. Registry declares only `motion`; local mandatory dependency traversal and React renderer peers produced:

| Package/version | License / copyright | Installed license SHA-256 |
|---|---|---|
| motion12.23.24 | MIT;2024 Motion B.V. | `1bf0dc3f7727723e5a032ed12164a47cf92c05204cb1a3485f123c24e2833ed1` |
| framer-motion12.23.24 | MIT;2018 Framer B.V. | `5ff46083b88563822b0560dd6221ab89d2f74bc97a52d4c97a75020fd62c6f32` |
| motion-dom12.23.23 | MIT;2024 Motion B.V. | `1bf0dc3f7727723e5a032ed12164a47cf92c05204cb1a3485f123c24e2833ed1` |
| motion-utils12.23.6 | MIT;2024 Motion B.V. | `1bf0dc3f7727723e5a032ed12164a47cf92c05204cb1a3485f123c24e2833ed1` |
| tslib2.8.1 | 0BSD;Microsoft Corporation | `210b19e543130388c68654b7497e967119ce17145f66ab7d85688fbd70f08751` |
| react19.2.0 / react-dom19.2.0 / scheduler0.27.0 | MIT;Meta Platforms, Inc. and affiliates | `da6d3703ed11cbe42bd212c725957c98da23cbff1998c05fa4b3d976d1a58e93` |

Dependency edges: motion→framer-motion+tslib; framer-motion→motion-dom+motion-utils+tslib; motion-dom→motion-utils; react-dom→scheduler. Keep these package licenses with redistributed packages; their copyright/permission notices are separate from Magic UI's source notice. This is not a legal opinion or a claim that a deployed distribution already carries them. Optional peers/other prototype artifacts are not blanket-qualified by this table.

Retained tslib0BSD text:

```text
Copyright (c) Microsoft Corporation.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.
```

## Honest disposition for parent

- **VERIFIED documentary deliverable:** immutable compatible source/registry/license identified, hashes/tree identities checked, embedded-source equality and exact full adaptation diff established; original local code/notices baseline preserved. Only notices and this report change.
- **UNRECOVERED historical fact:** exact original2026-09-29 registry JSON/HTTP response or independently recorded acquisition revision. If the parent requires that specific historical fact rather than accepting this explicitly labelled immutable-reference reconciliation, AC2 remains blocked on that precise missing artifact. Today's component match, local commit and unrelated MagicCard do not supply it.
- No task acceptance/status/progress/spec declaration or delta is performed here. Parent decides whether the requested compatible-reference/adaptation reconciliation satisfies the provenance gate and handles strict disposition. A1 is already chosen; do not ask again.
- Checks are source/hash/license/diff checks only; no browser, prototype build, production code, application/provider network, packages installation, Git mutation, Docker, live/private/paid operation. Public GitHub/API requests alone were made. No tiny extra license was necessary because the retained MIT notice already matches.

## Final read-only verification

- Reapplied the report's exact zero-context patch in memory against re-fetched hash-verified immutable upstream: **PATCH_ROUNDTRIP_PASS**,4 hunks, output1040bytes, SHA-256 `b057797cb4b635f8ccbb1091b02d7491a265651ce3c79de4a960ef78c5041087`, byte-identical to retained local source.
- Patch UTF-8 SHA-256: `7960a0bdce751ba91ae7a67d6ec4936675577cb3bdad278d0dde9a55c9140a4c`.
- Final notices SHA-256: `04a267209a42bbb5a8e3be7dae5a22cfbeffc8af9ffb968bba211391559cfd79`; `git diff --check` for that file PASS.
- BlurFade and main.tsx hashes still equal baseline; prototype directory diff contains **only THIRD_PARTY_NOTICES.md**. New report is the sole other write. No prototype source/UI/README/CSS/check-script change.

## Exact upstream-to-retained-local unified diff

The following is generated from the pinned raw source and unchanged local bytes, not a hand-waved similarity claim.

Zero-context unified diff; all additions/removals included.

```diff
--- upstream/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/apps/www/registry/magicui/blur-fade.tsx
+++ retained-local/blur-fade.tsx
@@ -1,32 +1,5 @@
-"use client"
-
-import { useRef } from "react"
-import {
-  AnimatePresence,
-  motion,
-  useInView,
-  type MotionProps,
-  type UseInViewOptions,
-  type Variants,
-} from "motion/react"
-
-type MarginType = UseInViewOptions["margin"]
-
-interface BlurFadeProps extends MotionProps {
-  children: React.ReactNode
-  className?: string
-  variant?: {
-    hidden: { y: number }
-    visible: { y: number }
-  }
-  duration?: number
-  delay?: number
-  offset?: number
-  direction?: "up" | "down" | "left" | "right"
-  inView?: boolean
-  inViewMargin?: MarginType
-  blur?: string
-}
-
-const getFilter = (v: Variants[string]) =>
-  typeof v === "function" ? undefined : v.filter
+// Adapted from Magic UI Blur Fade (https://magicui.design/r/blur-fade.json).
+// MIT License © Magic UI; full permission notice: ./THIRD_PARTY_NOTICES.md.
+// Adaptation: reduced-motion renders immediately; no hidden essential content on intersection.
+import { useRef, type ReactNode } from 'react';
+import { motion, useInView, useReducedMotion } from 'motion/react';
@@ -37,2 +9,0 @@
-  variant,
-  duration = 0.4,
@@ -40,33 +11,8 @@
-  offset = 6,
-  direction = "down",
-  inView = false,
-  inViewMargin = "-50px",
-  blur = "6px",
-  ...props
-}: BlurFadeProps) {
-  const ref = useRef(null)
-  const inViewResult = useInView(ref, { once: true, margin: inViewMargin })
-  const isInView = !inView || inViewResult
-  const defaultVariants: Variants = {
-    hidden: {
-      [direction === "left" || direction === "right" ? "x" : "y"]:
-        direction === "right" || direction === "down" ? -offset : offset,
-      opacity: 0,
-      filter: `blur(${blur})`,
-    },
-    visible: {
-      [direction === "left" || direction === "right" ? "x" : "y"]: 0,
-      opacity: 1,
-      filter: `blur(0px)`,
-    },
-  }
-  const combinedVariants = variant ?? defaultVariants
-
-  const hiddenFilter = getFilter(combinedVariants.hidden)
-  const visibleFilter = getFilter(combinedVariants.visible)
-
-  const shouldTransitionFilter =
-    hiddenFilter != null &&
-    visibleFilter != null &&
-    hiddenFilter !== visibleFilter
-
+}: {
+  children: ReactNode;
+  className?: string;
+  delay?: number;
+}) {
+  const ref = useRef<HTMLDivElement>(null);
+  const visible = useInView(ref, { once: true, margin: '-40px' });
+  const reduced = useReducedMotion();
@@ -74,20 +20,14 @@
-    <AnimatePresence>
-      <motion.div
-        ref={ref}
-        initial="hidden"
-        animate={isInView ? "visible" : "hidden"}
-        exit="hidden"
-        variants={combinedVariants}
-        transition={{
-          delay: 0.04 + delay,
-          duration,
-          ease: "easeOut",
-          ...(shouldTransitionFilter ? { filter: { duration } } : {}),
-        }}
-        className={className}
-        {...props}
-      >
-        {children}
-      </motion.div>
-    </AnimatePresence>
-  )
+    <motion.div
+      ref={ref}
+      className={className}
+      initial={false}
+      animate={
+        reduced || visible
+          ? { opacity: 1, y: 0, filter: 'blur(0px)' }
+          : { opacity: 0.65, y: 14, filter: 'blur(3px)' }
+      }
+      transition={{ duration: reduced ? 0 : 0.65, delay: reduced ? 0 : delay }}
+    >
+      {children}
+    </motion.div>
+  );
```
