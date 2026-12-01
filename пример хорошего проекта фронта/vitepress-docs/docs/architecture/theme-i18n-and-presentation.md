# Тема, i18n и слой представления

Эта страница про общий слой интерфейса, который поднимается ещё до конкретной страницы: тему, переводы и глобальные стили. Здесь не описываются отдельные компоненты. Смысл проще: показать, где искать причину, если проблема видна сразу во всём приложении.

## Короткая схема

```mermaid
flowchart TD
  Main["src/main.tsx<br/>запуск приложения"] --> Theme["ThemeProvider<br/>тема и класс на document"]
  Main --> I18n["src/shared/config/i18n/i18n.ts<br/>подготовка переводов"]
  Main --> Styles["src/app/styles/index.css<br/>глобальные стили"]
  Theme --> Settings["/settings<br/>настройка темы"]
  I18n --> Language["useLanguage()<br/>переключение языка"]
  Language --> Settings
  I18n --> Locales["public/locales/{ru,en}/*.json"]
  Styles --> Globals["src/app/styles/globals.css<br/>переменные и базовые правила"]
```

## Где слой начинается

`src/main.tsx` делает три вещи ещё до входа в конкретный экран:

1. подключает глобальные стили;
2. запускает конфигурацию `i18n`;
3. оборачивает приложение в `ThemeProvider`.

Если ошибка видна во всём приложении, начинать проверку почти всегда стоит именно отсюда.

## Как устроена тема

Тема собрана вокруг `src/app/providers/Theme/**`.

Главные точки:

- `src/app/providers/Theme/ThemeProvider.tsx` хранит текущую тему;
- `src/app/providers/Theme/model/modules/theme-storage.ts` читает и сохраняет выбор пользователя;
- `src/app/providers/Theme/model/modules/theme-dom.ts` синхронизирует тему с DOM;
- `src/shared/hooks/useTheme/useTheme.ts` даёт доступ к теме из страниц и фич.

Пользователь меняет тему на `src/pages/dashboard/settings/SettingsPage.tsx`. Эта страница не дублирует логику провайдера, а только использует готовый `useTheme()`.

## Как устроены переводы

Подготовка переводов живёт в `src/shared/config/i18n/i18n.ts`.

Здесь задаются:

- поддерживаемые языки;
- порядок определения языка;
- путь к JSON-файлам переводов;
- подключение `i18next` к React.

Сами переводы лежат в `public/locales/**`, а выбор языка идёт через `src/shared/hooks/useLanguage/useLanguage.ts`.

Пользовательский переключатель снова находится на странице настроек: `src/pages/dashboard/settings/SettingsPage.tsx`.

## Где живут глобальные стили

Нижний слой оформления начинается с:

- `src/app/styles/index.css`
- `src/app/styles/globals.css`

Здесь находятся:

- подключение Tailwind;
- глобальные переменные;
- базовые правила для светлой и тёмной темы;
- общие правки, которые действуют на всё приложение.

Если проблема видна на многих экранах сразу, сначала проверь именно эти файлы, а не отдельный компонент.

## Как читать этот слой при правке

| Если меняется                                 | Смотри сначала                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------- |
| переключение темы                             | `src/app/providers/Theme/**`                                                    |
| выбор языка и загрузка переводов              | `src/shared/config/i18n/i18n.ts`, `src/shared/hooks/useLanguage/useLanguage.ts` |
| текст перевода                                | `public/locales/<lng>/<namespace>.json`                                         |
| глобальные цвета, переменные, базовые правила | `src/app/styles/index.css`, `src/app/styles/globals.css`                        |
| экранные контролы настроек                    | `src/pages/dashboard/settings/SettingsPage.tsx`                                 |

## Куда идти дальше

- [`Обзор проекта`](/architecture/overview) — чтобы снова увидеть этот слой в общей карте приложения.
- [`Маршрутизация и каркас интерфейса`](/architecture/routing-and-layout) — если проблема связана не с оформлением, а с маршрутом или общим каркасом.
- [`Формы, диалоги и shared UI`](/cookbook/forms-dialogs-and-shared-ui) — если вопрос уже про конкретный интерфейсный блок.
