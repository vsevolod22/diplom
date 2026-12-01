# План Рефакторинга Модуля Projects

## Главная Цель

Довести `features/projects` и связанные страницы до эталонной архитектуры модулей уровня `auth / company / help-center`:

- `pages` становятся тонкими route entry;
- крупные сценарии живут в `features/projects/modules`;
- бизнес-логика живёт в `features/projects/model`;
- атомарные и переиспользуемые элементы живут в `features/projects/ui`;
- API и типы строятся по Kubb-first подходу;
- public API модуля минимален и осознан.

## Целевая Структура

```txt
src/features/projects/
  index.ts

  model/
    api/
    constants/
      project-tabs.ts
    form/
    hooks/
      use-projects-page-model.ts
      use-project-details-data.ts
      use-project-recording-options.ts
      use-project-meeting-actions-access.ts
      use-project-settings-access.ts
      use-project-access-permissions.ts
    types/
    utils/

  modules/
    ProjectsPageFeature/
      ProjectsPageFeature.tsx
      ProjectsView.tsx

    ProjectDetailsFeature/
      ProjectDetailsFeature.tsx
      ProjectDetailsPageContent.tsx
      ProjectDetailsSkeleton.tsx

    create-project/
    settings/
    delete-project/

  ui/
    ProjectCard.tsx
    ProjectCardSkeleton.tsx
    ProjectsHeader.tsx
    ProjectsTabs.tsx
    ...
```

## Фаза 1: `/projects` В Feature

1. Создать `features/projects/modules/ProjectsPageFeature/ProjectsPageFeature.tsx`.
2. Перенести orchestration из `pages/dashboard/projects/ProjectsPage.tsx` в feature.
3. Перенести `ProjectsView.tsx` из `pages/dashboard/projects/modules` в `features/projects/modules/ProjectsPageFeature`.
4. Перенести `useProjectsPageModel.ts` в `features/projects/model/hooks/use-projects-page-model.ts`.
5. Перенести `statusFilterByTab.ts` в `features/projects/model/constants/project-tabs.ts`.
6. Оставить `pages/dashboard/projects/ProjectsPage.tsx` тонким route-entry.
7. Экспортировать `ProjectsPageFeature` из `features/projects/index.ts`.
8. Удалить старые пустые папки page-level model/modules, если они освободятся.

### Проверка Фазы 1

1. `/projects` открывается.
2. Поиск работает.
3. Desktop tabs работают.
4. Mobile select tabs работает.
5. Создание проекта открывает диалог.
6. Настройки проекта открываются.
7. Удаление проекта из карточки сохраняет прежнее поведение.

## Фаза 2: `/projects/:projectId` В Feature

1. Создать `features/projects/modules/ProjectDetailsFeature/ProjectDetailsFeature.tsx`.
2. Перенести orchestration из `pages/dashboard/project-details/ProjectDetailsPage.tsx`.
3. Перенести `ProjectDetailsPageContent.tsx` в `features/projects/modules/ProjectDetailsFeature`.
4. Перенести `ProjectDetailsSkeleton.tsx` в `features/projects/modules/ProjectDetailsFeature`.
5. Перенести project details hooks в `features/projects/model/hooks`.
6. Оставить `pages/dashboard/project-details/ProjectDetailsPage.tsx` тонким route-entry.
7. Экспортировать `ProjectDetailsFeature` из `features/projects/index.ts`.

### Проверка Фазы 2

1. `/projects/:projectId` открывается из списка.
2. Название, дата, описание отображаются.
3. Кнопка назад работает.
4. Настройки открываются на вкладке `О проекте`.
5. Участники открываются на вкладке `Доступ`.
6. Добавление встречи через dropdown работает.
7. Сортировка встреч работает.
8. Infinite scroll встреч работает.
9. AI widget открывается и закрывается.
10. После удаления проекта редирект на `/projects` сохраняется.

## Фаза 3: Граница Projects / Meetings

1. Проверить зависимости `features/projects -> features/meetings`.
2. Не переносить recording domain внутрь `projects`.
3. В `ProjectDetailsFeature` оставить только orchestration project-page сценария.
4. Логику записи оставить в `meetings` и `useRecordingFlow`.
5. `projects` должен предоставлять project context, но не владеть recording lifecycle.

### Риск Фазы 3

Главный риск: превратить `features/projects` в владельца сценария записи встречи. Это нежелательно. Проекты должны давать project context, но не владеть recording domain.

## Фаза 4: Settings Cleanup

1. Переименовать `modules/settings/project-members.ts` в `modules/settings/model/hooks/use-project-settings-dialog-state.ts`.
2. Вынести `ProjectSettingsDialogContent` из `ProjectAboutTab.tsx` в отдельный файл.
3. Оставить `ProjectAboutTab.tsx` только вкладкой `О проекте`.
4. Оставить `ProjectAccessTab.tsx` только вкладкой доступа.
5. При необходимости вынести desktop/mobile shell из `ProjectSettingsDialog.tsx`.
6. Проверить, что `ProjectSettingsDialog.tsx` больше не выглядит как god-component.

### Проверка Фазы 4

1. Открытие настроек с карточки.
2. Открытие настроек со страницы проекта.
3. Вкладки `О проекте`, `Доступ`, `Интеграции`.
4. Unsaved changes dialog при закрытии.
5. Unsaved changes dialog при смене вкладки.
6. Save через dialog.
7. Discard через dialog.
8. Удаление проекта из настроек.
9. Mobile full-screen settings.

## Фаза 5: Create Project Cleanup

1. Переименовать `project-participants.ts` в `model/hooks/use-create-project-dialog-lifecycle.ts`.
2. Вынести participant orchestration из `CreateProjectDialog.tsx` в `model/hooks/use-create-project-participants.ts`.
3. Вынести submit orchestration в `model/hooks/use-create-project-submit.ts`, если компонент останется крупным.
4. Оставить `CreateProjectDialog.tsx` container-компонентом.
5. `ProjectInfoForm.tsx` оставить только формой первого шага.
6. Не вводить Zustand, пока состояние локальное и не шарится между независимыми деревьями.

### Проверка Фазы 5

1. Создание проекта из `/projects`.
2. Создание проекта из `/`.
3. Создание проекта из meeting flows.
4. Возврат со второго шага на первый сохраняет введённые данные.
5. Добавление и удаление участников работает.
6. Создание проекта не дублирует submit.
7. После создания project id попадает в нужный внешний сценарий.

## Фаза 6: Типы И Mappers

1. Разделить UI-типы и Kubb DTO.
2. Оставить `Project` как UI-модель карточки или переименовать в `ProjectCardView`, если дифф допустим.
3. Постепенно убрать `ProjectMemberDTO`, если helpers можно перевести на `ProjectUserBaseDTO | ProjectUserDataDTO`.
4. Если backend реально отдаёт смешанные формы participants, оставить `ProjectMemberLike`, но без `[key: string]: unknown`.
5. Проверить `project-members.ts`, `project-access-participants.ts`, `project-settings-access.ts`.

### Риск Фазы 6

Полное удаление compatibility-типа может быть рискованным, если backend реально отдаёт разные формы участников. Лучше делать маленькими шагами и не ломать адаптеры, пока нет уверенности.

## Фаза 7: UI Каталог

1. Проверить `features/projects/ui/README.md`.
2. Обновить README под реальную структуру или удалить, если локальные README не поддерживаются.
3. В `ui` оставить только переиспользуемые атомарные элементы.
4. Scenario-specific элементы перенести в `modules`.

## Фаза 8: Public API

1. Повторно просканировать consumers `@/features/projects`.
2. В `index.ts` оставить только осознанный public surface.
3. Не экспортировать внутренние wrappers, form-field, footer, settings internals.
4. Внутри модуля использовать relative imports.

## Фаза 9: Pages Cleanup

1. `pages/dashboard/projects/ProjectsPage.tsx` должен стать тонким.
2. `pages/dashboard/project-details/ProjectDetailsPage.tsx` должен стать тонким.
3. `pages/dashboard/main` не рефакторить глубоко, но проверить, что он импортирует только public API `features/projects`.
4. Убрать прямые page imports из `features/projects/model/**`, кроме временно оправданных случаев.

## Фаза 10: Проверка Регрессий

1. Линтинг не запускать.
2. Форматирование не запускать.
3. Тесты не писать и не менять.
4. Если допустимо, запускать только `pnpm run typecheck`.
5. Поиском проверить старые пути и имена.
6. Сверить сценарии из `manual-site-checklist.md`: `/`, `/projects`, `/projects/:projectId`, create dialog, settings dialog.

## Порядок Реализации

1. Итерация 1: `ProjectsPageFeature`.
2. Итерация 2: `ProjectDetailsFeature`.
3. Итерация 3: settings cleanup.
4. Итерация 4: create-project cleanup.
5. Итерация 5: types/mappers/public API final pass.
6. Итерация 6: regression pass.

## Почему Не Одним Патчем

1. Перенос `ProjectsPageFeature` и `ProjectDetailsFeature` затрагивает imports и ownership.
2. Settings и create-project имеют отдельные сценарные риски.
3. Типы и public API лучше чистить после переносов, когда видно реальное использование.
4. Малые итерации проще проверить по чеклисту и меньше риск сломать mobile dialogs.

## Рекомендованный Первый Шаг

Начать с итерации 1:

- создать `ProjectsPageFeature`;
- перенести `ProjectsView`, `useProjectsPageModel`, `statusFilterByTab`;
- оставить route page тонким;
- проверить `/projects` сценарии статически и через typecheck.
