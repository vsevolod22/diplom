# RPD: Отдельное admin-приложение AutoBrief

## 1. Цель

Админка больше не рассматривается как встроенный раздел внутри основного пользовательского приложения. Целевая модель: отдельное admin-приложение в рамках того же репозитория, со своей структурой, своим entrypoint и своим workflow.

## 2. Базовое решение

- admin должен жить как отдельное приложение;
- структура должна повторять базовую структуру основного приложения;
- admin не должен опираться на основной dashboard shell как runtime-зависимость;
- существующий `src/features/admin/**` и `src/pages/admin/**` рассматриваются как legacy reference-зона, а не как целевая архитектура.

Целевая директория:

```text
src/admin-app/
  app/
  pages/
  features/
  shared/
  main.tsx
```

## 3. Что нужно убрать из текущего UI-подхода

В новом admin-приложении не должно быть следующих встроенных promo/summary-блоков и сопровождающего текста:

- `Операционный контур`
- `Граница реестра компаний изолирована`
- `Каркас маршрута готов для запросов компаний и локальной сборки экранов админки без зависимости от клиентского раздела компаний.`
- `Компаний в выборке`
- `Активных фильтров`
- `Реестр + карточка`
- `Контур работы`
- `Смежные переходы`
- поясняющих quick-link блоков вроде `01 Обзор`, `02 Обращения` и похожих вспомогательных карточек

Причина:

- они перегружают интерфейс служебным объяснительным текстом;
- они создают ощущение демо-экрана, а не рабочего инструмента;
- они не являются основной операционной ценностью.

## 4. Целевая навигация

- navigation должна быть лаконичной;
- основной верхний уровень: `Обзор`, `Компании`, `Обращения`, `Ссылки`;
- переключение между разделами должно быть собрано как простая app-level navigation внутри отдельного admin-приложения;
- переход в карточку компании идет из реестра и по прямой ссылке;
- не должно быть вспомогательных promo-объяснений про "контур работы" и "смежные переходы".

## 5. Целевой дизайн-контракт

- использовать только уже существующие UI-подходы проекта как reference;
- не придумывать отдельную admin-дизайн-систему;
- не строить дополнительные "маркетинговые" summary-карточки;
- делать упор на полезные контейнеры, фильтры, таблицы, табы, карточки данных и рабочие формы;
- дизайн должен быть лаконичным, плотным и удобным для ежедневной операционной работы.

## 6. Архитектурные правила

- `src/admin-app/**` — отдельная runtime-зона;
- прямые runtime imports из `src/app/**`, `src/pages/**`, `src/features/**` и текущего `src/features/admin/**` в новое приложение запрещены;
- существующее основное приложение используется только как reference для структуры и паттернов;
- если реально нужен reuse, он должен оформляться осознанно и явно, а не через случайное подтягивание старого shell.

## 7. Bootstrap и загрузка

Текущее ожидаемое поведение:

- основное приложение грузится через `index.html` и `/src/main.tsx`;
- admin-app грузится отдельно через `admin.html` и `/src/admin-app/main.tsx`;
- для admin-app используется отдельный `vite.admin.config.ts` и отдельные команды `dev:admin-app`, `build:admin-app`, `preview:admin-app`;
- admin-app не должен грузиться вместе с основным приложением как runtime-entry по умолчанию.

Следствие:

- любые изменения в admin-app должны сохранять отдельный bootstrap;
- нельзя обратно превращать admin-app в встроенный route-кусок основного приложения.

## 8. Shared-слой admin-app

Внутри нового приложения должен быть полноценный `src/admin-app/shared/**`, а не набор случайных локальных утилит по фичам.

Этот слой должен содержать все bounded shared units, которые повторно используются несколькими admin-app фичами:

- app-level query client / providers;
- admin-app shell/frame/layout primitives;
- navigation primitives;
- date/format helpers;
- table/form/filter shared building blocks, если они реально повторяются внутри admin-app;
- общие constants/types/helpers, если они принадлежат именно admin-app.

Правило:

- если один и тот же helper, frame, formatter, state contract или UI-block используется более чем одной admin-app feature, он должен жить в `src/admin-app/shared/**`;
- нельзя оставлять такие вещи размазанными по `features/support`, `features/links`, `features/overview`, `features/companies`.

## 9. Feature-shape: эталон — company

Эталоном для структуры admin-app feature считается текущий модуль [company](src/features/company).

Это не означает runtime reuse из `src/features/company/**`. Это означает reuse архитектурного паттерна:

- feature entry;
- `model/api/**`;
- `model/form/**`;
- `model/store/**`;
- `model/mappers/**`, если реально нужны;
- `modules/**`;
- `ui/**`;
- публичный `index.ts`.

В admin-app не должно оставаться фич, сведённых к схеме:

- `SomeFeatureScreen.tsx`
- `form.tsx`
- `store.ts`
- `queries.ts`
- несколько случайных `ui/*.tsx`

без явной feature-композиции и ownership-структуры.

Правило:

- каждая admin-app feature должна быть полноценной bounded feature-zone;
- `pages/**` должны оставаться thin wrappers;
- внутри feature не должно быть ситуации "просто какой-то ui";
- screen assembly должна жить в feature entry/module, а не быть россыпью top-level файлов.

## 10. Целевые волны следующего рефакторинга

Следующий проход по admin-app должен включать:

- inventory всех shared units, которые должны быть подняты в `src/admin-app/shared/**`;
- refactor всех admin-app features к company-like structure;
- отдельную верификацию того, что admin-app остается отдельным bootstrap и не грузится вместе с основным runtime;
- запрет на screen-only и ui-only feature-структуру.

## 11. Что должно появиться в новом треке

- отдельный task backlog;
- отдельный progress-файл;
- отдельный `ralph` workflow mode;
- отдельные волны для scaffold, navigation/layout, shared extraction, companies, support, links, overview, copy cleanup и final verification.

## 12. Следующий target-state: standalone admin workspace

Текущий `src/admin-app/**` больше не считается финальной точкой.

Следующий целевой этап:

- вынести admin из основного `src/**`;
- собрать его как отдельный workspace-проект внутри репозитория;
- завести ему собственный `package.json`, `tsconfig.json`, `vite.config.ts`, entry html и локальные scripts;
- перенести внутрь него собственный `src/app`, `src/pages`, `src/features`, `src/shared`;
- сохранить только документированную migration-связь с основным репозиторием, но не runtime-зависимость.

Рекомендуемая целевая директория:

```text
apps/admin-app/
  package.json
  tsconfig.json
  vite.config.ts
  index.html
  src/
    app/
    pages/
    features/
    shared/
    main.tsx
```

## 13. UI-дублирование как часть изоляции

Для standalone admin workspace недостаточно использовать текущий проектный `src/shared/ui/**` как runtime source.

Новый контракт:

- весь реально нужный UI для admin-app должен быть продублирован внутрь standalone admin-проекта;
- целевой UI-слой должен жить в `apps/admin-app/src/shared/ui/**`;
- вместе с UI должны быть перенесены нужные `utils`, `assets`, `styles`, `providers` и прочие зависимости, без которых локальный UI-слой не собирается сам по себе;
- admin-приложение не должно импортировать runtime-компоненты из основного `src/shared/ui/**`.

Важно:

- это не отдельная новая дизайн-система;
- это локальная копия текущего UI-слоя проекта, нужная для полной проектной изоляции admin workspace;
- после переноса admin должен собираться и развиваться как самостоятельный frontend-проект внутри монорепозитория.

## 14. Граница зависимостей для standalone admin

В целевом состоянии standalone admin workspace не должен иметь direct runtime imports из:

- `src/app/**`
- `src/pages/**`
- `src/features/**`
- `src/shared/**`
- `src/admin-app/**`

Допустимы только:

- локальные импорты внутри `apps/admin-app/**`;
- осознанно оформленные shared package dependencies, если они выделены в отдельный package boundary, а не подтянуты как deep-import из root `src`.

Следствие:

- `src/admin-app/**` после завершения миграции должен стать legacy migration-layer и кандидатом на удаление;
- все новые задачи должны вести к полному переключению на standalone workspace, а не к дальнейшему развитию embedded admin внутри root `src`.
