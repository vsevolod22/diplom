import './test-env/mock-layout-deps';

import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';

import { server } from '../msw/server';
import { renderLayoutRouter, setViewportWidth } from './test-env/layout-router';

const TEST_API_BASE_URL = 'http://localhost';

const getNotificationTrigger = () => screen.getByRole('button', { name: 'Уведомления' });

const getNotificationCard = (title: string) => {
  const titleNode = screen.getByText(title);
  const card = titleNode.closest('[role="button"]');

  if (!(card instanceof HTMLElement)) {
    throw new Error(`Не найдена карточка уведомления "${title}"`);
  }

  return card;
};

const getNotificationGroup = (badgeLabel: string) => {
  const badge = screen.getByText(badgeLabel);
  const group = badge.closest('.flex.flex-col.gap-2');

  if (!(group instanceof HTMLElement)) {
    throw new Error(`Не найдена группа уведомлений "${badgeLabel}"`);
  }

  return group;
};

describe('HomeLayout: панель уведомлений', () => {
  it('открывает панель уведомлений и переводит в настройки уведомлений', async () => {
    setViewportWidth(1280);
    const { user } = renderLayoutRouter(['/']);

    expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();

    await user.click(getNotificationTrigger());
    expect(await screen.findByText('Уведомления')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Открыть настройки уведомлений' }));

    expect(await screen.findByRole('heading', { name: 'Страница настроек' })).toBeInTheDocument();
    expect(screen.getByTestId('route-location')).toHaveTextContent('/settings#notifications');
  });

  it('разворачивает и сворачивает длинную группу, очищает одну группу и скрывает одно уведомление', async () => {
    setViewportWidth(1280);
    const { user } = renderLayoutRouter(['/']);

    expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();

    await user.click(getNotificationTrigger());
    expect(await screen.findByText('Уведомления')).toBeInTheDocument();

    expect(screen.queryByText('notif-009')).not.toBeInTheDocument();

    const expandButton = screen
      .getAllByRole('button', { name: /Показать ещё/i })
      .find((button) => !button.hasAttribute('disabled'));

    if (!(expandButton instanceof HTMLButtonElement)) {
      throw new Error('Не найдена активная кнопка раскрытия группы уведомлений');
    }

    await user.click(expandButton);
    expect(await screen.findByText('Product Team')).toBeInTheDocument();
    expect((await screen.findAllByText('Elena Kuznetsova')).length).toBeGreaterThan(1);
    const infoGroup = getNotificationGroup('Инфо');
    expect(await within(infoGroup).findByRole('button', { name: 'Свернуть' })).toBeInTheDocument();

    await user.click(within(infoGroup).getByRole('button', { name: 'Свернуть' }));
    const collapsedInfoGroup = getNotificationGroup('Инфо');
    expect(await within(collapsedInfoGroup).findByRole('button', { name: /Показать ещё/i })).toBeInTheDocument();

    const systemGroup = getNotificationGroup('Системные');
    const systemGroupButtons = within(systemGroup).getAllByRole('button');
    await user.click(systemGroupButtons[1]);

    await waitFor(() => {
      expect(within(systemGroup).getByText('В группе нет уведомлений')).toBeInTheDocument();
    });

    const card = getNotificationCard('Maxim Gobb');
    await user.click(within(card).getByRole('button'));

    await waitFor(() => {
      expect(screen.queryByText('Maxim Gobb')).not.toBeInTheDocument();
    });
  });

  it('открывает отдельное уведомление и очищает все уведомления', async () => {
    setViewportWidth(1280);
    const { user } = renderLayoutRouter(['/']);

    expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();

    await user.click(getNotificationTrigger());
    expect(await screen.findByText('Уведомления')).toBeInTheDocument();

    await user.click(getNotificationCard('Maxim Gobb'));
    expect(await screen.findByRole('heading', { name: 'Страница встреч' })).toBeInTheDocument();
    expect(screen.getByTestId('route-location')).toHaveTextContent('/meetings');

    await user.click(getNotificationTrigger());
    await user.click(await screen.findByRole('button', { name: /Очистить все/i }));

    await waitFor(() => {
      expect(screen.getByText('Уведомлений нет')).toBeInTheDocument();
    });
  });

  it('повторно загружает список при ошибке', async () => {
    setViewportWidth(1280);
    server.use(
      http.get(`${TEST_API_BASE_URL}/api/v1/notifications/`, () =>
        HttpResponse.json({ detail: 'Temporary failure' }, { status: 500 }),
      ),
      http.get(`${TEST_API_BASE_URL}/api/v1/notifications/counters/`, () =>
        HttpResponse.json({ detail: 'Temporary failure' }, { status: 500 }),
      ),
    );

    const { user } = renderLayoutRouter(['/']);

    expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();

    await user.click(getNotificationTrigger());
    expect(await screen.findByText('Не удалось загрузить настройки уведомлений')).toBeInTheDocument();

    server.use(
      http.get(`${TEST_API_BASE_URL}/api/v1/notifications/`, () =>
        HttpResponse.json({
          items: [
            {
              id: 'retry-notification',
              type: 'action',
              status: 'unread',
              priority: 1,
              title: 'Повторная загрузка',
              body: 'Список восстановлен',
              aggregateCount: 1,
              createdAt: new Date().toISOString(),
              updatedAt: null,
              contextUrl: '/projects',
              eventKey: null,
              targetCommentId: null,
              targetReplyToId: null,
              actorName: 'Система',
              actorInitials: 'С',
              actorAvatarUrl: null,
            },
          ],
          nextCursor: null,
        }),
      ),
      http.get(`${TEST_API_BASE_URL}/api/v1/notifications/counters/`, () =>
        HttpResponse.json({
          unread: 1,
          action: 1,
          system: 0,
          info: 0,
        }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Повторная загрузка')).toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить настройки уведомлений')).not.toBeInTheDocument();
  });
});
