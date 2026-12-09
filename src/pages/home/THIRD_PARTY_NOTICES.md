# Home page third-party notices

## Magic UI — Marquee

- [Official component docs](https://magicui.design/docs/components/marquee) and [public registry](https://magicui.design/r/marquee.json).
- [Pinned source](https://github.com/magicuidesign/magicui/blob/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/apps/www/registry/magicui/marquee.tsx) (SHA-256 `a09a9f7c5e51d1cec3c3347ef761c13c5e189b1560086b7bd0dacca8b40f3c64`).
- [Pinned registry](https://github.com/magicuidesign/magicui/blob/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/apps/www/public/r/marquee.json) (SHA-256 `511d632a2c7dfd90989d6139da4cbc652751371457e43a3f4ef87f1afef128f6`).
- [Pinned MIT license](https://github.com/magicuidesign/magicui/blob/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/LICENSE.md) (SHA-256 `0147b84235ed916b8b4e89c1f80655351c5afe7d211b629be61f553a227b34ba`).

The pinned registry's embedded TSX matches the pinned source byte for byte and declares no dependencies or registry dependencies. [`Marquee.tsx`](ui/Marquee/Marquee.tsx) retains the upstream repeat-and-render logic. [`HomeTicker.css`](ui/HomeTicker/HomeTicker.css) ports the horizontal `translateX(calc(-100% - var(--gap)))` keyframe as a single 4.9-second pass on viewport entry, not an endless loop; reduced motion disables the pass. The adaptation uses home-scoped CSS and existing `clsx` rather than Tailwind utilities and upstream `cn`. No packages were added or registry installer run.

The [canonical MIT notice](../../../public/notices/magic-ui-marquee-LICENSE.txt) is a byte-for-byte copy of the pinned license. Vite copies it to `notices/magic-ui-marquee-LICENSE.txt` in the web build.

## Magic UI — Blur Fade

[Official docs](https://magicui.design/docs/components/blur-fade) and [pinned source](https://github.com/magicuidesign/magicui/blob/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/apps/www/registry/magicui/blur-fade.tsx) (MIT, same notice above). [`HomeReveal.tsx`](ui/HomeReveal/HomeReveal.tsx) adapts the opacity/translation/blur variants and one-shot viewport reveal for the landing card illustrations. Text and controls remain outside; with reduced motion, the illustrations are shown statically.

## Magic UI — Magic Card and Border Beam

- [Magic Card docs](https://magicui.design/docs/components/magic-card) and [pinned source](https://github.com/magicuidesign/magicui/blob/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/apps/www/registry/magicui/magic-card.tsx). `HomeMagicCard` ports the pointer-relative Motion values and radial-gradient overlay, using one light layer in the existing semantic card.
- [Border Beam docs](https://magicui.design/docs/components/border-beam) and [pinned source](https://github.com/magicuidesign/magicui/blob/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/apps/www/registry/magicui/border-beam.tsx). `HomeLensBeam` keeps the masked border with an offset-path gradient segment; the path is circular and CSS transitions a short arc on hover rather than running an infinite loop.

Both adaptations are in [`HomeHoverEffects.tsx`](ui/HomeHoverEffects/HomeHoverEffects.tsx) / [`HomeHoverEffects.css`](ui/HomeHoverEffects/HomeHoverEffects.css), use the same [Magic UI MIT notice](../../../public/notices/magic-ui-marquee-LICENSE.txt), and add no dependencies. Touch and reduced-motion modes do not use the hover effects.

## Fancy Components — visual reference only

[Scroll and Swap Text](https://fancycomponents.dev/docs/components/text/scroll-and-swap) illustrates vertical text replacement tied to scroll progress. The landing implements that idea independently with existing `motion/react` scroll tracking: two whole slogan rows move in a one-line clip as the untransformed ribbon band enters the viewport. It does not require native scroll timelines. With reduced motion, only the original row is rendered and scroll tracking is not mounted. This is not Fancy's per-letter component or spring behavior; no Fancy source or package was copied or installed.

## Product landing references

[Linear](https://linear.app/) and [Stripe Radar](https://stripe.com/radar) are visual references for showing a workflow through the illustration rather than adding unrelated motion. The OCI layer diagram, lenses, and report trace are original local SVG/CSS scenes. They use the existing Motion scroll and viewport APIs and do not load assets, footage, or code from those sites.
