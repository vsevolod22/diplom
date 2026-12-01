# Help-center execution matrix (`TASK-241`)

- Дата: 2026-03-26
- Scope: `src/pages/dashboard/help-center/**`, `src/features/help-center/**`, `docs/help-center/**`, `tests/features/help-center/**`
- Agent loop: subagent tooling недоступен в текущем CLI, поэтому роли `implementer -> validator -> tester -> debugger` выполнены последовательно одним агентом; `debugger` не понадобился.

## TASK-249 sync status

- `docs/help-center/help-center-integration-checklist.md` и `docs/help-center/help-center-stack-integration-checklist.md` синхронизированы с post-refactor ownership map: store = coarse flow only, RHF + Zod = form boundary, generated Kubb = submit boundary, root barrel = narrow public API.
- `tests/features/help-center/task-101-help-center-integration-contract.test.ts` и `tests/features/help-center/task-167-help-center-stack-integration-contract.test.ts` остаются source-level guardrails для runtime/public contract после cleanup волн.
- `tests/docs/help-center/task-101-help-center-integration-checklist.test.ts` и `tests/docs/help-center/task-167-help-center-stack-integration-checklist.test.ts` фиксируют, что checklist-артефакты больше не обещают legacy faux API или размазанный shell ownership.

## Target ownership map

- `Zustand`: только coarse-grained flow/orchestration state вокруг support surface — минимум `isSupportOpen`, `supportEntryPoint`, optional responsive/support-surface intent. Не хранить FAQ data, RHF values/errors, uploaded file, `isSubmitting` и mutation echoes.
- `RHF + Zod`: `tema`, `position`, `content`, `file`, full `defaultValues`, validation, submit lifecycle и server-error mapping.
- Local UI state: `FAQAccordion` `openIds`, controlled FAQ search `searchValue`, если search не нужен cross-tree и не становится committed query intent.
- `Kubb mutation boundary`: generated `/api/v1/ticket/` contract и thin mutation wrapper; feature boundary один раз нормализует single-file UI в transport `files[]` и закрывает gap по `work_email` / `company` из current-user snapshot.

## Keep zones

- `FAQAccordion` local UI state в `src/features/help-center/ui/FAQAccordion/FAQAccordion.tsx` — корректный local UI owner, не кандидат в Zustand.
- Pure FAQ helpers в `src/features/help-center/model/modules/help-center-faq-topics.ts` — корректный feature-local data/helper слой, без faux query semantics.
- FAQ constants в `src/features/help-center/model/constants/faq.ts` — локальный product data source; не тащить в faux API и не превращать в TanStack Query.
- `format-file-size-label.ts`, `support-request-file-state.ts`, `support-request-helpers.ts` — keep как pure helpers, если их ownership не размывается следующими волнами.

## Risk zones

- Generated ticket contract gap: `src/shared/api/kubb/zod/bodyTicketRoutingRouterTicketSchema.ts` требует `work_email`, `company`, `files[]`; после `TASK-247` этот gap закрыт в `src/features/help-center/model/submit.ts`, а UI по-прежнему оперирует `ticket_id`, `tema`, `position`, `content`, `file`.
- `src/features/help-center/model/form/support-form.control.ts` после `TASK-246` уже сведен к RHF boundary (`useSupportForm`, schema-driven `defaultValues`, intentional `reset(..., { keepDirtyValues: true })`); не расширять обратно до singleton/god-hook surface.
- `src/features/help-center/model/hooks/use-support-request.ts` после `TASK-246`/`TASK-247` остается только thin composition hook поверх `use-support-request-form` и `use-support-request-submit`; не возвращать в него transport mapping или store/server ownership.
- `src/features/help-center/modules/SupportModal/SupportModal.tsx` после `TASK-243` владеет responsive shell decision и support open/close flow; не размывать этот owner обратно между view/page/modal слоями.
- `TASK-244` удалил faux API слой `src/features/help-center/model/api/use-help-center-faq.ts`; локальный FAQ теперь читается напрямую из `src/features/help-center/model/constants/faq.ts`.
- `TASK-244` удалил dead surface `src/features/help-center/ui/HelpCenterHeader/HelpCenterHeader.tsx` и `src/features/help-center/ui/HelpCenterHeader/types.ts` после подтверждения отсутствия runtime consumers.
- `src/features/help-center/model/types/help-center.ts` после `TASK-247` содержит только FAQ/current-user contracts; dead payload clone удален и не должен возвращаться.

## Runtime matrix

| Path | Current role | Verdict | Target owner / next wave |
| --- | --- | --- | --- |
| `src/pages/dashboard/help-center/HelpCenterPage.tsx` | Page-level adapter from auth public API to feature prop `currentUser` | keep | Оставить thin page composition; повторно проверить public contract в `TASK-250` |
| `src/features/help-center/index.ts` | Narrow root barrel exporting only `HelpCenterView` | keep | Сохранить как stable public boundary; подтвердить после cleanup в `TASK-248` / `TASK-250` |
| `src/features/help-center/model/api/use-help-center-faq.ts` | Faux API hook around local FAQ constant | remove | Удален в `TASK-244`; `HelpCenterView` читает `HELP_CENTER_FAQ_TOPICS` напрямую из feature-local constants |
| `src/features/help-center/model/constants/faq.ts` | Local FAQ/product constants and topic options | keep | Оставить feature-local source of truth; читать напрямую после `TASK-244` |
| `src/features/help-center/model/form/support-form.control.ts` | RHF boundary with `useSupportForm`, full `defaultValues` and controlled re-seed | keep | После `TASK-246` держать только RHF owner; не возвращать singleton exports или submit/file/store responsibilities |
| `src/features/help-center/model/hooks/use-support-request.ts` | Thin composition hook over form owner + submit owner | keep | После `TASK-246`/`TASK-247` держать только composition и close/reset wiring |
| `src/features/help-center/model/mutations.ts` | Thin feature-local wrapper around generated Kubb ticket mutation | keep | Введен в `TASK-247`; держать только generated mutation/options + auth config boundary |
| `src/features/help-center/model/modules/help-center-faq-topics.ts` | Pure localize/filter/result helpers for FAQ | keep | Keep как feature-local pure module; использовать напрямую в `TASK-244` |
| `src/features/help-center/model/modules/support-request-file-state.ts` | Pure file-change/file-reject resolver around helper functions | keep | Keep как RHF-adjacent helper; проверить после form split в `TASK-246` |
| `src/features/help-center/model/modules/support-request-helpers.ts` | Pure helper module for position/file messages | keep | Keep; переиспользовать в form/submit split без выноса в store |
| `src/features/help-center/model/submit.ts` | Explicit submit boundary for payload preparation and submit orchestration | keep | Введен в `TASK-247`; single owner for `files[]` mapping и `work_email` / `company` normalization |
| `src/features/help-center/model/types/help-center.ts` | FAQ/current-user types for feature public contract | keep | После `TASK-247` не расширять transport/form clones обратно |
| `src/features/help-center/model/utils/format-file-size-label.ts` | Pure formatter for upload UI | keep | Keep |
| `src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx` | Feature shell with local `searchValue`, FAQ projection and store-driven support entrypoint | keep | После `TASK-243`/`TASK-244` держать FAQ/search orchestration и `openSupport('page-header')`, не возвращая responsive/open-state ownership в view |
| `src/features/help-center/modules/HelpCenterView/types.ts` | Thin prop contract for page -> feature current user | keep | Keep |
| `src/features/help-center/modules/SupportModal/SupportModal.tsx` | Single responsive support shell that reads visibility from the flow store and mounts shared form composition | keep | После `TASK-243`/`TASK-246` держать desktop/mobile shell decision и close/open orchestration только здесь |
| `src/features/help-center/modules/SupportModal/SupportModalForm.tsx` | RHF-driven form UI with controlled `Select`, native `Textarea` via `register` and single-file upload surface | keep | После `TASK-246` держать только form UI boundary; не тащить transport/store ownership обратно в компонент |
| `src/features/help-center/modules/SupportModal/types.ts` | Extracted UI prop contracts for modal/form components | keep | После `TASK-196` keep colocated types; `ReturnType<typeof useSupportRequest>` coupling оставлен осознанно как feature-local UI contract |
| `src/features/help-center/ui/FAQAccordion/FAQAccordion.tsx` | Pure FAQ accordion with local `openIds` UI state | keep | Явная keep-zone: local UI state remains local |
| `src/features/help-center/ui/FAQAccordion/types.ts` | FAQ accordion prop contract | keep | Keep |
| `src/features/help-center/ui/HelpCenterHeader/HelpCenterHeader.tsx` | Unused standalone header component | remove | Удален в `TASK-244` как dead surface без runtime consumers |
| `src/features/help-center/ui/HelpCenterHeader/types.ts` | Props for unused header component | remove | Удален в `TASK-244` вместе с мертвым component surface |
| `src/features/help-center/ui/HelpCenterSearch/HelpCenterSearch.tsx` | Controlled search input UI | keep | Keep as presentational component; `searchValue` stays outside store |
| `src/features/help-center/ui/HelpCenterSearch/types.ts` | Search prop contract | keep | Keep |
| `src/features/help-center/ui/SupportFileUpload/SupportFileUpload.tsx` | Selected-file UI item using local file-size formatter | keep | Keep |
| `src/features/help-center/ui/SupportFileUpload/types.ts` | Upload item prop contract | keep | Keep |

## Docs and test matrix

| Path | Current role | Verdict | Target owner / next wave |
| --- | --- | --- | --- |
| `docs/help-center/help-center-integration-checklist.md` | Post-refactor integration checklist for page/view/modal/form/mutation/public API contracts | keep | Синхронизирован в `TASK-249`; использовать как runtime contract artifact до финального аудита `TASK-250` |
| `docs/help-center/help-center-stack-integration-checklist.md` | Post-refactor stack checklist for page adapter, store, RHF and Kubb submit boundaries | keep | Синхронизирован в `TASK-249`; использовать как stack contract artifact до `TASK-250` |
| `tests/features/help-center/model/api/use-submit-support-request.test.ts` | Targeted regression suite for thin mutation wrapper under legacy filename | keep | Обновлен в `TASK-247` под `model/mutations.ts`; legacy test path оставлен ради task-runner stability |
| `tests/features/help-center/model/modules/help-center-faq-topics.test.ts` | Pure FAQ helper coverage | keep | Keep; update only if import path changes in `TASK-244` |
| `tests/features/help-center/model/modules/support-request-file-state.test.ts` | Pure file guard helper coverage | keep | Keep; adjust only if module path changes after `TASK-246` |
| `tests/features/help-center/model/modules/support-request-helpers.test.ts` | Pure helper coverage for position/file-message logic | keep | Keep |
| `tests/features/help-center/model/modules/support-request-submit-state.test.ts` | Targeted submit-boundary suite under legacy filename | keep | Обновлен в `TASK-247` под `model/submit.ts`; legacy test path оставлен ради task-runner stability |
| `tests/features/help-center/model/utils/format-file-size-label.test.ts` | Pure formatter coverage | keep | Keep |
| `tests/features/help-center/task-099-help-center-boundary.test.ts` | Wave A boundary regression suite | keep | Подтверждает route/public-boundary invariants и остается валидным после `TASK-249` |
| `tests/features/help-center/task-100-help-center-internal-decomposition.test.ts` | Wave A decomposition contract suite | keep | Подтверждает bounded module graph и остается synced после `TASK-249` |
| `tests/features/help-center/task-101-help-center-integration-contract.test.ts` | Post-refactor help-center integration contract | keep | Guard для page/view/modal/schema/mutation/public API contract после `TASK-249` |
| `tests/features/help-center/task-165-help-center-stack-boundary.test.ts` | Stack-level boundary suite | keep | Подтверждает page/auth boundary после `TASK-249` |
| `tests/features/help-center/task-166-help-center-stack-internal-decomposition.test.ts` | Stack-level decomposition suite | keep | Подтверждает post-refactor module graph после `TASK-249` |
| `tests/features/help-center/task-167-help-center-stack-integration-contract.test.ts` | Post-refactor stack integration contract suite | keep | Guard для store/form/submit/public API ownership после `TASK-249` |
| `tests/features/help-center/task-196-help-center-ui-types-extraction.test.ts` | UI type extraction suite with dead-surface regression for removed `HelpCenterHeader` | keep | Keep; now guards that removed dead surface does not silently come back |
| `tests/features/help-center/task-241-help-center-execution-matrix.test.ts` | Guard-test for this execution matrix artifact | keep | Keep as planning/coverage regression around `TASK-241` |
| `tests/docs/help-center/task-101-help-center-integration-checklist.test.ts` | Doc guardrail for the integration checklist artifact | keep | Синхронизирован в `TASK-249` с новым runtime contract wording |
| `tests/docs/help-center/task-167-help-center-stack-integration-checklist.test.ts` | Doc guardrail for the stack checklist artifact | keep | Синхронизирован в `TASK-249` с новым stack contract wording |

## Suspect boundary to wave mapping

- `src/features/help-center/model/api/use-help-center-faq.ts` -> removed in `TASK-244`; owner simplified to direct `HELP_CENTER_FAQ_TOPICS` access from `HelpCenterView`.
- `src/features/help-center/model/hooks/use-support-request.ts` -> target owner: bounded RHF/form hooks + submit orchestration -> next waves `TASK-246` and `TASK-247`.
- `src/features/help-center/model/form/support-form.control.ts` -> target owner: `schema.ts` + bounded RHF form module -> next waves `TASK-245` and `TASK-246`.
- `src/features/help-center/modules/SupportModal/SupportModal.tsx` -> target owner: single responsive support-shell owner with store-driven open state -> next wave `TASK-243`.
- `src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx` -> target owner: FAQ shell + store-driven support entrypoint without duplicated responsive branching -> next waves `TASK-242`, `TASK-243`, `TASK-244`.

## Spot checks completed

Validator/tester spot-checked these files against real repo code while preparing the matrix:

1. `src/pages/dashboard/help-center/HelpCenterPage.tsx`
2. `src/features/help-center/index.ts`
3. `src/features/help-center/model/constants/faq.ts`
4. `src/features/help-center/model/mutations.ts`
5. `src/features/help-center/model/form/support-form.control.ts`
6. `src/features/help-center/model/hooks/use-support-request.ts`
7. `src/features/help-center/model/submit.ts`
8. `src/features/help-center/model/modules/help-center-faq-topics.ts`
9. `src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx`
10. `src/features/help-center/modules/SupportModal/SupportModal.tsx`
11. `src/features/help-center/modules/SupportModal/SupportModalForm.tsx`
12. `src/features/help-center/ui/FAQAccordion/FAQAccordion.tsx`
13. `src/features/help-center/ui/HelpCenterSearch/HelpCenterSearch.tsx`

Each spot check was used to confirm that the matrix reflects current runtime/docs/tests behavior rather than a hypothetical target architecture.
