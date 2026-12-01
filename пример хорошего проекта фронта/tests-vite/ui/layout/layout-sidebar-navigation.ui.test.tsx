import './test-env/mock-layout-deps';

import { screen, within } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';

import { renderLayoutRouter, setViewportWidth } from './test-env/layout-router';

describe('HomeLayout: навигация и каркас', () => {
  it('переходит по логотипу и пунктам боковой панели между разделами', async () => {
    setViewportWidth(1280);
    const { user } = renderLayoutRouter(['/projects']);

    expect(await screen.findByRole('heading', { name: 'Страница проектов' })).toBeInTheDocument();

    await user.click(screen.getAllByRole('link', { name: 'Главная' })[0]);
    expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();
    expect(screen.getByTestId('route-location')).toHaveTextContent('/');

    await user.click(screen.getByRole('link', { name: 'Мои проекты' }));
    expect(await screen.findByRole('heading', { name: 'Страница проектов' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'История' }));
    expect(await screen.findByRole('heading', { name: 'Страница встреч' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Компания' }));
    expect(await screen.findByRole('heading', { name: 'Страница компании' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Настройки' }));
    expect(await screen.findByRole('heading', { name: 'Страница настроек' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Поддержка' }));
    expect(await screen.findByRole('heading', { name: 'Центр помощи' })).toBeInTheDocument();

    await user.click(screen.getAllByRole('link', { name: 'Главная' })[0]);
    expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();
  });

  it('на настольном экране сворачивает и разворачивает боковую панель', async () => {
    setViewportWidth(1280);
    const { user } = renderLayoutRouter(['/']);

    expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();

    const collapseButton = screen.getByRole('button', { name: 'Свернуть' });
    await user.click(collapseButton);
    expect(await screen.findByRole('button', { name: 'Развернуть' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Развернуть' }));
    expect(await screen.findByRole('button', { name: 'Свернуть' })).toBeInTheDocument();
  });

  it('на мобильном экране открывает и закрывает боковое меню кнопкой в шапке', async () => {
    setViewportWidth(375);
    const { user } = renderLayoutRouter(['/']);

    expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Выход' })).not.toBeInTheDocument();

    const burgerButton = screen.getByRole('button', { name: 'Открыть меню' });
    await user.click(burgerButton);

    expect(await screen.findByRole('button', { name: 'Выход' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Открыть меню', hidden: true }));
    expect(screen.queryByRole('button', { name: 'Выход' })).not.toBeInTheDocument();
  });

  it('переводит в настройки по клику на аватар в шапке', async () => {
    setViewportWidth(1280);
    const { user } = renderLayoutRouter(['/']);

    expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();

    const header = screen.getByRole('banner');
    await user.click(within(header).getByRole('link', { name: 'Профиль' }));

    expect(await screen.findByRole('heading', { name: 'Страница настроек' })).toBeInTheDocument();
    expect(screen.getByTestId('route-location')).toHaveTextContent('/settings');
  });
});
