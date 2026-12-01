# Фидбэк по админке AutoBrief

## Цель документа

Этот документ фиксирует финальный verification verdict после design/localization pass для internal admin workspace. Он подтверждает, какие проблемы второго прохода закрыты, какие ограничения остаются обязательными и какие риски еще нельзя считать снятыми до появления полноценных backend contracts.

## Итоговый verdict

В текущем состоянии admin-panel проходит финальную UX/copy verification для wave `ADMIN-G`.

- `overview`, `companies`, `support` и `links` читаются как части одного внутреннего рабочего пространства, а не как набор несвязанных заглушек.
- Русская версия admin-panel больше не показывает пользовательский английский copy в локалях и временных mock boundary owners.
- Вход в админку остается только по прямой ссылке и через `AdminRoute`; отдельного пункта в основном dashboard sidebar не появилось.
- Визуальный слой остается собранным из существующих shared/dashboard-shell primitives проекта, без отдельной admin-only дизайн-системы.

Итог: design/copy pass можно считать завершенным, а оставшиеся вопросы относятся уже не к polish-слою, а к незакрытым backend contracts и будущим runtime-regression сценариям.

## Что подтверждено как закрытое

### 1. Shell больше не выглядит как технический черновик

Текущий shell подтверждает единый visual contract для всех admin flows:

- `src/features/admin/shell/ui/AdminWorkspaceScreen.tsx` собирает общую hero/navigation/stats структуру для `overview`, `companies`, `support` и `links`.
- `src/features/admin/shell/ui/AdminSurface.tsx` и admin-local sections дают более плотную рабочую компоновку без layout fork.
- summary, filters, registry/detail blocks, notices и service states визуально сведены к одному операционному шаблону.

### 2. UI-контракт не нарушен

Верификация подтверждает, что финальный runtime не уехал в отдельную admin-only UI-систему:

- admin screens продолжают собираться из `src/shared/ui/**`, `src/shared/ui/DashboardShell/**` и `src/app/**`;
- admin-local компоненты остаются feature-level composition-слоем, а не новой библиотекой базовых контролов;
- новых выдуманных кнопок, bespoke surface-patterns или параллельного layout stack не появилось.

### 3. Русский copy очищен

Пользовательский copy в admin-panel теперь синхронизирован:

- `public/locales/ru/admin.json` не содержит пользовательских английских строк;
- временные данные и fallback copy в `src/features/admin/support/api.ts`, `src/features/admin/links/api.ts` и `src/features/admin/companies/detail/api.ts` переведены на русский язык;
- в runtime остались только допустимые технические идентификаторы: HTTP verbs, route paths, status keys, brand names, URLs и contract labels.

### 4. Правило входа в админку сохранено

Админка остается отдельным operational workspace, а не расширением пользовательского меню:

- маршруты по-прежнему живут в `src/app/providers/router/routes/routes.tsx` под `ADMIN_ROUTE_PATHS`;
- доступ ограничен `src/app/providers/router/guards/AdminRoute.tsx`;
- `src/app/providers/layout/LayoutSidebar/sidebarConfig.ts` не добавляет admin entry в dashboard sidebar и переключает навигацию только внутри `/admin` runtime.

## Остаточные риски

### 1. Backend gaps остаются главным открытым блоком

UX/copy polish закрыт, но часть admin-panel все еще опирается на временных boundary owners до расширения OpenAPI/Kubb contracts:

- overview aggregates;
- support inbox/detail/status server flows;
- links CRUD server boundary;
- company detail adjunct data: tags, comments, Grafana bridge и часть onboarding/import semantics.

Пока эти контракты не подтверждены upstream, повторная verification against real backend остается обязательной.

### 2. Нужен еще один ручной проход на живых данных

Текущий verdict подтверждает согласованность shell, copy и boundaries, но не отменяет будущую regression-проверку после backend integration:

- длинные названия компаний, тем обращений и link descriptions могут изменить плотность таблиц и detail cards;
- реальные server errors и слабые payloads могут потребовать точечной copy/empty/error-state корректировки;
- bulk и status flows нужно еще раз проверить на живых response echoes и cache invalidation semantics.

### 3. Technical contract labels остаются намеренно нетранслируемыми

В admin runtime есть технические обозначения вроде `GET /admin/links` и route/contract identifiers. Это не считается остаточным localization дефектом: такие строки отражают transport contract и intentionally остаются техническими метками для operational users.

## Что проверено в финальном проходе

- `pnpm exec tsc --noEmit --pretty false` проходит без ошибок.
- `pnpm run build` проходит; в build-логе остаются только уже существующие не-admin Rollup warnings по циклическим re-export chains.
- `pnpm run check:admin-boundaries` подтверждает, что admin runtime остается на sanctioned surfaces `@/features/admin` и `@/pages/admin`.
- Shell-проверка `public/locales/ru/admin.json` не находит pure-English locale values.
- Route/sidebar audit подтверждает, что dashboard branch не получает admin entry, а переключение admin navigation происходит только внутри `/admin` runtime.

## Финальный вывод по wave ADMIN-G

В рамках текущего admin backlog можно считать закрытыми задачи design polish, russian copy cleanup и финальную UX/copy verification. Дальнейшие изменения должны идти уже как отдельные contract/integration waves, а не как продолжение polish-фазы.

Перед следующей wave сохраняются обязательные guardrails:

- не добавлять admin runtime imports из других `src/features/**` зон;
- не превращать временные boundary owners в постоянный faux API layer;
- не ослаблять правило входа только по прямой ссылке без отдельного dashboard sidebar item;
- не заменять shared UI composition новой admin-only библиотекой компонентов.
