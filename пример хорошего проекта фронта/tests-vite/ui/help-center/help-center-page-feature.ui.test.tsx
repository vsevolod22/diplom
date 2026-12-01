import { screen } from '@testing-library/react';

import { renderHelpCenterPage } from './test-env/help-center-router';

describe('HelpCenterPageFeature', () => {
  it('показывает faq, фильтрует вопросы и отображает пустое состояние поиска', async () => {
    const { user } = renderHelpCenterPage();

    expect(await screen.findByRole('heading', { name: 'Поддержка' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Написать нам' })).toBeInTheDocument();

    const faqQuestion = screen.getByRole('button', {
      name: 'Как найти нужную фразу или момент в записи встречи?',
    });

    await user.click(faqQuestion);
    const faqAnswer = await screen.findByText(
      /Откройте нужную встречу и воспользуйтесь поиском внутри встречи\./,
    );
    expect(faqAnswer).toBeVisible();

    await user.click(faqQuestion);
    expect(faqAnswer).not.toBeVisible();

    await user.type(screen.getByPlaceholderText('Найти'), 'редактировать результат расшифровки');

    expect(await screen.findByText('Расшифровка и AI')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Можно ли отредактировать результат расшифровки?' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Как добавить коллегу в проект и открыть доступ к встречам?' }),
    ).not.toBeInTheDocument();

    await user.clear(screen.getByPlaceholderText('Найти'));
    await user.type(screen.getByPlaceholderText('Найти'), 'несуществующий запрос');

    expect(await screen.findByText('Вопросы не найдены')).toBeInTheDocument();
  });

  it('по кнопке назад уходит на запасной маршрут, если в истории нет предыдущей страницы', async () => {
    const { user } = renderHelpCenterPage();

    expect(await screen.findByRole('heading', { name: 'Поддержка' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Назад' }));

    expect(await screen.findByText('Главная страница')).toBeInTheDocument();
  });

  it('открывает модальное окно обращения в поддержку из шапки', async () => {
    const { user } = renderHelpCenterPage();

    await user.click(await screen.findByRole('button', { name: 'Написать нам' }));

    expect(await screen.findByText('Если нужна помощь напишите нам')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Добавить файл' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отправить' })).toBeInTheDocument();
  });
});
