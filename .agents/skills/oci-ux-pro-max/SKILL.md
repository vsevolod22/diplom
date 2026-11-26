---
name: oci-ux-pro-max
description: Review or fix OCI / VISION web UI interactions, accessibility, and responsive layout using pinned, static UI/UX Pro Max guidance and the existing React design system.
---

# OCI / VISION UX review

Use for focused UX reviews and fixes in the OCI / VISION web app. Start with the audited interaction, its actual UI owner, and the user's edit and validation boundaries. Do not turn a targeted fix into a redesign or a contract change.

## Workflow

1. Read [Quick Reference](references/quick-reference.md) for the relevant outcomes: visible focus and logical tab order (§1), non-operable loading actions (§2), small-screen reflow (§5), and clear feedback and retry (§8). [Pro Rules](references/pro-rules.md) is reference material for native/mobile apps, not the web acceptance checklist.
2. Reuse the app's labels, components, styles, and responsive layout where they already work. Name each link for what the destination actually shows; retain its identity and state description. Keep one native link per scan row without nested controls.
3. Keep focus on the same control across an async state change where possible. If retaining a pending button, announce its unavailable state and guard activation. If the control must disappear, hand off only when it still owns focus; never pull focus back after the user tabs or clicks away. Leave background updates to the existing status announcements.
4. Keep unconfirmed history distinct from confirmed empty history. Preserve request timing, retry/cursor semantics, access-denied behavior, and state announcements. Verify with targeted keyboard and state-transition tests using synthetic data. For responsive changes, check 320 CSS px and desktop in a local browser when available; a DOM unit test does not establish layout.

## Provenance and exclusions

Adapted from [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/b73ee96f8d4ff7bbc279c52dadcd907ffe23629c/.claude/skills/ui-ux-pro-max) at `b73ee96f8d4ff7bbc279c52dadcd907ffe23629c`. The upstream `SKILL.md` was reviewed, not installed. Both bundled references and the root [MIT license](LICENSE) are verbatim from that revision and were checked against its Git blob IDs:

| File                            | Git blob ID                                |
| ------------------------------- | ------------------------------------------ |
| `LICENSE`                       | `1e71cbf26660f31903807d099fe902c098fc7e4c` |
| `references/quick-reference.md` | `1f275503013b8ff829506c7de2dcea033667d83a` |
| `references/pro-rules.md`       | `b2ce233287e37ec9ca13476c4014b922e9d5a0e9` |

This is a documentation-only adaptation. Omitted all of upstream `scripts/`: `search.py`, `core.py`, `design_system.py`, `preview.py`, `reasoning_contract.py`, `validate_data.py`, and `scripts/tests/`. Also omitted `data/`, the installer/CLI, and plugin scaffolding. References to upstream commands, datasets, or generated artifacts in the bundled Markdown are informational only. Do not run or install them, generate design-system files, or send project data to any external service.
