import { defineConfig } from 'vitepress';

export default defineConfig({
  title: 'Autobrief Docs',
  description: 'Архитектурная документация проекта на VitePress.',
  lang: 'ru-RU',
  markdown: {
    config(md) {
      const defaultFence = md.renderer.rules.fence;

      md.renderer.rules.fence = (tokens, index, options, env, self) => {
        const token = tokens[index];

        if (token.info.trim() === 'mermaid') {
          const encodedCode = encodeURIComponent(token.content.trim());

          return `<MermaidDiagram encoded-code="${encodedCode}" />`;
        }

        return defaultFence
          ? defaultFence(tokens, index, options, env, self)
          : self.renderToken(tokens, index, options);
      };
    },
  },
  themeConfig: {
    nav: [
      { text: 'Главная', link: '/' },
      { text: 'Гайд', link: '/guide/' },
      { text: 'Архитектура', link: '/architecture/overview' },
      { text: 'Модули', link: '/features/meetings' },
      { text: 'Рецепты', link: '/cookbook/' },
      { text: 'Справочник', link: '/reference/' },
    ],
    sidebar: [
      {
        text: 'Гайд',
        items: [
          { text: 'С чего начать', link: '/guide/' },
          { text: 'Начало работы', link: '/guide/getting-started' },
          { text: 'Первый час в проекте', link: '/guide/first-hour' },
          { text: 'Как читать проект', link: '/guide/how-to-read-the-project' },
          { text: 'Сценарии пользователя по страницам', link: '/guide/user-scenarios-by-page' },
          { text: 'Разработка с ИИ', link: '/guide/development-with-ai' },
        ],
      },
      {
        text: 'Архитектура',
        items: [
          { text: 'Обзор проекта', link: '/architecture/overview' },
          { text: 'Слои и границы', link: '/architecture/layers-and-boundaries' },
          { text: 'Из чего состоит модуль', link: '/architecture/module-structure' },
          { text: 'Владение состоянием', link: '/architecture/state-ownership-rhf-query-zod-zustand' },
          { text: 'Общий API и Kubb', link: '/architecture/data-flow-and-api' },
          { text: 'Авторизация и сессия', link: '/architecture/auth-and-session' },
          { text: 'Маршрутизация и каркас интерфейса', link: '/architecture/routing-and-layout' },
          { text: 'Тема, переводы и слой представления', link: '/architecture/theme-i18n-and-presentation' },
          { text: 'Архитектура тестирования', link: '/architecture/testing-strategy' },
        ],
      },
      {
        text: 'Модули',
        items: [
          { text: 'Meetings', link: '/features/meetings' },
          { text: 'Projects', link: '/features/projects' },
          { text: 'Company', link: '/features/company' },
          { text: 'Auth', link: '/features/auth' },
          { text: 'Help Center', link: '/features/help-center' },
          { text: 'AI Chat', link: '/features/ai-chat' },
          { text: 'Integrations', link: '/features/integrations' },
          { text: 'Notifications', link: '/features/notifications' },
          { text: 'Participants', link: '/features/participants' },
          { text: 'Share', link: '/features/share' },
        ],
      },
      {
        text: 'Рецепты',
        items: [
          { text: 'Когда открывать раздел', link: '/cookbook/' },
          { text: 'Добавить новый экран и маршрут', link: '/cookbook/add-new-page-and-route' },
          { text: 'Добавить новый предметный модуль', link: '/cookbook/add-new-feature' },
          { text: 'Подключить запрос или изменение данных', link: '/cookbook/integrate-api-query' },
          { text: 'Формы, диалоги и общий интерфейс', link: '/cookbook/forms-dialogs-and-shared-ui' },
          { text: 'Как выбрать слой теста', link: '/cookbook/testing-choose-layer' },
          { text: 'Интерфейсные проверки: Vitest и MSW', link: '/cookbook/testing-ui-with-vitest-msw' },
          { text: 'Браузерные проверки: Playwright', link: '/cookbook/testing-browser-with-playwright' },
        ],
      },
      {
        text: 'Справочник',
        items: [
          { text: 'Как пользоваться справочником', link: '/reference/' },
          { text: 'Карта репозитория', link: '/reference/folder-map' },
          {
            text: 'Границы, исключения и типичные ошибки',
            link: '/reference/boundary-exceptions-and-anti-patterns',
          },
          { text: 'Ручной и сгенерированный код', link: '/reference/manual-vs-generated' },
          { text: 'Частые вопросы', link: '/reference/faq' },
          { text: 'CI и выпуск сборки', link: '/reference/ci-and-release-pipeline' },
          { text: 'Словарь терминов', link: '/reference/glossary' },
        ],
      },
    ],
    search: {
      provider: 'local',
    },
  },
});
