---
name: oci-shadcn
description: Compose and style existing shadcn-style UI in diplom. Use these static references for accessible controls, forms, layout, and inline feedback without a CLI or registry.
---

# OCI shadcn — local reference

Source: [shadcn-ui/ui at `0e5b2e621a9ee4cf6a604bbe6c5c0d5b70561eb4`](https://github.com/shadcn-ui/ui/blob/0e5b2e621a9ee4cf6a604bbe6c5c0d5b70561eb4/skills/shadcn/SKILL.md). The pinned link is attribution, not an instruction to load the upstream skill.

**CHANGE:** This adapter omits upstream tool permissions, shell execution, and CLI/preset/registry workflows. Do not install or invoke the shadcn CLI, fetch registry components, or change dependencies through this skill. The bundled rules and [MIT license](LICENSE.md) are unmodified reference material; example imports and links to unbundled docs are not project instructions.

- Inspect `components.json`, `package.json`, `src/shared/ui/`, and neighboring markup and styles for local context. Prefer existing controls, variants, and tokens when they fit; keep native controls when they better match local behavior and design.
- Keep pending actions non-activatable without dropping focus. Announce outcomes inline; only hand off focus if the current control is about to disappear and still has focus. In consent flows, a check after failure is read-only; another write requires a new explicit action with the current revision.
- Read the relevant local rule: [forms](rules/forms.md), [styling](rules/styling.md), or [composition](rules/composition.md). Validate with scoped local checks.
