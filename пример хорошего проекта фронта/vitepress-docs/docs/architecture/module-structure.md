# Из чего состоит модуль

Эта страница фиксирует типовой разрез feature-модуля в проекте. Она нужна для быстрого ответа на вопрос: куда класть код, чтобы не смешивать интерфейс, сценарии и данные.

Базовая схема для `src/features/<domain>/**`:

- `modules` — крупные сценарные блоки и точки сборки внутри домена;
- `ui` — переиспользуемые интерфейсные части домена;
- `model` — данные, правила, состояние, запросы и преобразования.

## Короткая схема

```mermaid
flowchart LR
  Modules["modules<br/>сценарные блоки"] --> UI["ui<br/>интерфейсные части"]
  Modules --> Model["model<br/>данные и поведение"]
  UI --> Model
```

## `modules`: сценарии и сборка

`modules` — это слой доменных сценариев. Обычно здесь лежат:

- крупные блоки экрана;
- диалоги и составные формы;
- связывание интерфейса с `model`.

Примеры:

- `src/features/company/modules/CompanyPageFeature/CompanyPageFeature.tsx`
- `src/features/company/modules/MemberEditDialog/CompanyMemberEditDialog.tsx`
- `src/features/help-center/modules/HelpCenterPageFeature/HelpCenterPageFeature.tsx`
- `src/features/help-center/modules/SupportModal/SupportModal.tsx`
- `src/features/auth/modules/login/LoginForm.tsx`

Практическое правило: если файл описывает цельный пользовательский шаг или доменный сценарий, это обычно `modules`.

## `ui`: интерфейсные части домена

`ui` содержит более мелкие и переиспользуемые части интерфейса внутри одной доменной зоны:

- поля формы и оболочки формы;
- карточки, элементы выбора, локальные визуальные блоки;
- интерфейсные части без владения серверным состоянием.

Примеры:

- `src/features/company/ui/CompanyMemberFormShell.tsx`
- `src/features/company/ui/CompanyMemberFormFields.tsx`
- `src/features/help-center/ui/SupportRequestFormShell/SupportRequestFormShell.tsx`
- `src/features/help-center/ui/SupportRequestFormFields/SupportRequestFormFields.tsx`
- `src/features/auth/ui/AuthFormShell/AuthFormShell.tsx`

Практическое правило: если компонент нужен в нескольких `modules` этого же домена, но не является общим для всего проекта, его место в `ui`, а не в `shared/ui`.

## `model`: данные и поведение домена

`model` — это слой владения состоянием и правилами. Здесь хранятся:

- запросы и мутации (`api`);
- схемы форм и проверка данных (`form`);
- клиентское состояние сценария (`store`, `selectors`);
- преобразование данных (`mappers`, `utils`);
- доменные константы и типы (`constants`, `types`);
- служебные сценарии уровня домена (`session` для `auth`).

### Что обычно внутри `model`

| Раздел | Что хранит | Примеры |
| --- | --- | --- |
| `api` | запросы, мутации, обновление кэша | `src/features/company/model/api/use-company-details.ts`, `src/features/help-center/model/api/mutations.ts`, `src/features/auth/model/api/users/use-current-user.ts` |
| `form` | схема формы, начальные значения, приведение значений | `src/features/company/model/form/company-member-form.ts`, `src/features/help-center/model/form/support-request-form.ts`, `src/features/auth/model/form/login-form.control.ts` |
| `store` | локальное состояние сценария, не серверный кэш | `src/features/company/model/store/use-company-page-flow-store.ts`, `src/features/help-center/model/store/store.ts`, `src/features/auth/model/store/passwordRecoveryStore.ts` |
| `selectors` | именованные выборки из хранилища | `src/features/help-center/model/store/selectors.ts` |
| `utils` | точечные преобразования и вычисления | `src/features/company/model/utils/resolve-user-lookup.ts`, `src/features/help-center/model/utils/filter-help-center-faq-topics.ts`, `src/features/auth/model/utils/recovery-code.ts` |
| `mappers` | явное преобразование транспортных данных в доменный вид | `src/features/company/model/mappers/company-member.mappers.ts` |
| `constants` | доменные константы и правила | `src/features/company/model/constants/company-roles.ts`, `src/features/help-center/model/constants/faq.ts`, `src/features/auth/model/constants/auth-routes.ts` |
| `types` | доменные типы, если они не выводятся напрямую из схемы | `src/features/company/model/types/company.ts`, `src/features/help-center/model/types/help-center.ts` |
| `session` | жизненный цикл сессии в домене авторизации | `src/features/auth/model/session/use-auth-initialization.ts` |

## Как быстро выбрать папку

1. Если это цельный пользовательский сценарий или шаг, начинай с `modules`.
2. Если это переиспользуемая интерфейсная часть внутри одного домена, используй `ui`.
3. Если это данные, правила, запросы, проверка или локальное состояние сценария, это `model`.

Если сомневаешься между `ui` и `model`, проверь простой признак: файл владеет данными и правилами или только отображает их.

## Связанные страницы

- [`Слои и границы`](/architecture/layers-and-boundaries)
- [`Кто владеет состоянием: RHF, Query, Zod и Zustand`](/architecture/state-ownership-rhf-query-zod-zustand)
- [`Общий API и Kubb`](/architecture/data-flow-and-api)
