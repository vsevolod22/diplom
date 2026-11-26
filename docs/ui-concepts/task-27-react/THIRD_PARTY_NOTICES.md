# Prototype component provenance

`blur-fade.tsx` is a retained local adaptation attributed to Magic UI's Blur Fade registry source: https://magicui.design/r/blur-fade.json (historical notice records retrieval on 2026-09-29). That historical response was not archived/pinned; its exact acquisition commit is **not recovered**. A separately verified immutable comparison source and complete adaptation diff are now recorded below and in [24-provenance.md](../../completion-20261111/24-provenance.md). This documents the retained adaptation against a compatible upstream revision; it does **not** assert that revision was the historical download or approve production reuse. Dependency: `motion` (already declared in this repository). The prototype also imports `@radix-ui/react-tabs` and `@radix-ui/react-accordion` directly; these are upstream Radix primitives (not copies of shadcn/ui registry wrapper source). No Magic UI component is imported into production pages.

## Immutable comparison source — verified 2026-11-11

Repository: https://github.com/magicuidesign/magicui. Pinned revision **`a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8`**, GitHub commit date2026-03-02T08:42:37Z; it predates the local prototype. The path-filtered GitHub history query before the first local commit returned this revision. This is evidence of an available earlier reference, **not proof of what magicui.design served in September**.

| Artifact at this exact revision | Immutable URL | Bytes / SHA-256 |
|---|---|---|
| Component source | https://raw.githubusercontent.com/magicuidesign/magicui/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/apps/www/registry/magicui/blur-fade.tsx | 2220 / `99a8e83aa8817f48e26d921e959ff9abefb5c2f1f0b72b166ed95e88e015949f` |
| Registry JSON | https://raw.githubusercontent.com/magicuidesign/magicui/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/apps/www/public/r/blur-fade.json | 2765 / `5161e38f05b5898ee42892daa9c133688f528b20817bb4c62ae79f68967a88ba` |
| MIT license | https://raw.githubusercontent.com/magicuidesign/magicui/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/LICENSE.md | 1060 / `0147b84235ed916b8b4e89c1f80655351c5afe7d211b629be61f553a227b34ba` |

The registry's embedded component content equals the standalone source **byte-for-byte** after UTF-8 encoding. Its only declared dependency is `motion`; no `registryDependencies` are declared. All three recomputed Git blob identities match the pinned commit tree (full evidence in report24). MIT permits modification and redistribution with copyright and permission notice retained; the full Magic UI notice below matches the pinned license after trailing-newline normalization.

Retained local `blur-fade.tsx`: **1040bytes**, SHA-256 **`b057797cb4b635f8ccbb1091b02d7491a265651ce3c79de4a960ef78c5041087`**. Its bytes equal the first local commit `e106454a8d9e975bb5e2dbe1fe54e69513a62c52`; no prototype code was changed for this reconciliation. Report24 preserves the original notices/source and the exact reference-to-local unified diff.

### Precise adaptation, not an unchanged upstream copy

- Removes `"use client"`, `AnimatePresence`, exit animation, custom/default variants, `getFilter`, all `MotionProps` forwarding and configurable duration/offset/direction/inView/margin/blur. Public props become only `children`, optional `className`, and optional `delay=0`; adds explicit `ReactNode` and typed div ref.
- Retains `useInView(...,{once:true})`, changes margin `-50px`→`-40px`, removes upstream's default immediate `!inView` bypass, and adds `useReducedMotion`.
- Replaces upstream `initial="hidden"` with `initial={false}`. Local `animate` is exactly `{opacity:1,y:0,filter:'blur(0px)'}` when reduced or visible, otherwise `{opacity:0.65,y:14,filter:'blur(3px)'}`. Upstream default hidden values were opacity0/y-6/blur6px; these are deliberate prototype adaptations, **not behavior equivalence**.
- Replaces upstream duration0.4, delay`0.04+delay`, explicit easeOut and conditional filter transition with duration`reduced?0:0.65`, delay`reduced?0:delay`; removes the remaining ease/filter overrides. Adds attribution comments and local formatting. No further code differences are omitted from the report24 patch.

### Dependency/license boundary

Current local package metadata/lockfile inspection, **not a reconstructed September install**: `motion@12.23.24` (MIT, Copyright2024 Motion B.V.) → `framer-motion@12.23.24` (MIT, Copyright2018 Framer B.V.), `motion-dom@12.23.23` and `motion-utils@12.23.6` (MIT, Copyright2024 Motion B.V.), plus `tslib@2.8.1` (0BSD, Microsoft Corporation). React/ReactDOM19.2.0 and scheduler0.27.0 carry Meta Platforms MIT notices. Package license hashes and the 0BSD text are recorded in report24; retain the original package notices with any distribution that includes those packages. Magic UI's MIT notice does not replace dependency notices.

Motion's declared React/ReactDOM peer ranges include19; that is declared compatibility, **not a new runtime/a11y/bundle/performance qualification**. The component contains no additional registry utility or Tailwind import. Historical prototype smoke remains attributed, not rerun. No packages were added and no application/provider network was used. Separate third-party artifacts elsewhere in the prototype remain subject to their existing notices; this record does not blanket-approve the whole product.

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

Historical license URL recorded on2026-09-29: https://raw.githubusercontent.com/magicuidesign/magicui/main/LICENSE.md (mutable; original response not retained). Verified immutable comparison license: https://raw.githubusercontent.com/magicuidesign/magicui/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/LICENSE.md. The notice above is retained unchanged. Immutable reference/adaptation evidence does not recover the original HTTP response, prove a historical acquisition commit, constitute legal advice or authorize production reuse. Parent owns acceptance of this reconciliation and final strict task disposition.
