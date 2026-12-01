import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';

import { SUPPORT_REQUEST_ATTACHMENT_SIZE_BYTES } from '../../../src/features/help-center/model/form/support-request-form';
import { server } from '../msw/server';
import { renderHelpCenterPage } from './test-env/help-center-router';

const TEST_API_BASE_URL = 'http://localhost';
const ticketCreateUrl = `${TEST_API_BASE_URL}/api/v1/ticket/`;

const openSupportModal = async (user: ReturnType<typeof renderHelpCenterPage>['user']) => {
  await user.click(await screen.findByRole('button', { name: 'Написать нам' }));
  expect(await screen.findByText('Если нужна помощь напишите нам')).toBeInTheDocument();
};

const selectSupportTopic = async (
  user: ReturnType<typeof renderHelpCenterPage>['user'],
  optionName = 'Другое',
) => {
  await user.click(screen.getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: optionName }));
};

const getSupportFileInput = () => {
  const fileInput = document.querySelector('input[type="file"]');

  if (!(fileInput instanceof HTMLInputElement)) {
    throw new Error('Не найден input[type="file"] формы поддержки');
  }

  return fileInput;
};

const createTestFile = (name: string, size = 256, type = 'image/png') => {
  const file = new File(['x'], name, { type });

  if (size !== file.size) {
    Object.defineProperty(file, 'size', {
      value: size,
      configurable: true,
    });
  }

  return file;
};

describe('SupportModal', () => {
  it('показывает ошибки обязательных полей', async () => {
    const { user } = renderHelpCenterPage();

    await openSupportModal(user);
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByText('Выберите тему обращения')).toBeInTheDocument();
    expect(screen.getByText('Опишите запрос')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByText('Если нужна помощь напишите нам')).not.toBeInTheDocument();
    });
  });

  it('позволяет прикрепить файл, удалить его, добавить повторно и показывает ошибку для слишком большого файла', async () => {
    const { user } = renderHelpCenterPage();
    const validFile = createTestFile('support-screenshot.png');
    const oversizedFile = createTestFile(
      'support-archive.mov',
      SUPPORT_REQUEST_ATTACHMENT_SIZE_BYTES + 1,
      'video/quicktime',
    );

    await openSupportModal(user);

    await user.upload(getSupportFileInput(), validFile);
    expect(await screen.findByText('support-screenshot.png')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Удалить файл' }));
    await waitFor(() => {
      expect(screen.queryByText('support-screenshot.png')).not.toBeInTheDocument();
    });

    await user.upload(getSupportFileInput(), validFile);
    expect(await screen.findByText('support-screenshot.png')).toBeInTheDocument();

    await user.upload(getSupportFileInput(), oversizedFile);

    expect(await screen.findByText('Файл не должен превышать 50 Мб')).toBeInTheDocument();
    expect(screen.queryByText('support-archive.mov')).not.toBeInTheDocument();
  });

  it('отправляет обращение, закрывает форму и сбрасывает поля после успешного ответа', async () => {
    let requestReceived = false;

    server.use(
      http.post(ticketCreateUrl, async () => {
        requestReceived = true;
        return HttpResponse.json({
          id: '11111111-1111-4111-8111-111111111111',
          tema: 'other',
          work_email: 'admin@autobrief.test',
          company: '22222222-2222-4222-8222-222222222222',
          position: 'Руководитель',
          content: 'Не удаётся открыть запись встречи после обработки.',
        });
      }),
    );

    const { user } = renderHelpCenterPage();
    const attachment = createTestFile('support-note.png');

    await openSupportModal(user);
    await selectSupportTopic(user, 'Другое');
    await user.type(
      screen.getByPlaceholderText(
        'Опишите, что произошло или какой вопрос нужно решить. Если это ошибка — укажите, на каком шаге она возникает. При необходимости приложите файл или скриншот.',
      ),
      'Не удаётся открыть запись встречи после обработки.',
    );
    await user.upload(getSupportFileInput(), attachment);

    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    await waitFor(() => {
      expect(requestReceived).toBe(true);
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Написать нам' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Написать нам' }));

    expect(await screen.findByText('Если нужна помощь напишите нам')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveTextContent('Выберите тему');
    expect(
      screen.getByPlaceholderText(
        'Опишите, что произошло или какой вопрос нужно решить. Если это ошибка — укажите, на каком шаге она возникает. При необходимости приложите файл или скриншот.',
      ),
    ).toHaveValue('');
    expect(screen.queryByText('support-note.png')).not.toBeInTheDocument();
  });

  it('показывает серверную ошибку и не закрывает форму', async () => {
    server.use(
      http.post(ticketCreateUrl, () =>
        HttpResponse.json({ detail: 'Временная ошибка отправки' }, { status: 500 }),
      ),
    );

    const { user } = renderHelpCenterPage();

    await openSupportModal(user);
    await selectSupportTopic(user, 'Техническая проблема');
    await user.type(
      screen.getByPlaceholderText(
        'Опишите, что произошло или какой вопрос нужно решить. Если это ошибка — укажите, на каком шаге она возникает. При необходимости приложите файл или скриншот.',
      ),
      'После нажатия на кнопку ничего не происходит.',
    );

    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findAllByText('Не удалось отправить обращение. Попробуйте позже.')).toHaveLength(2);
    expect(screen.getByText('Если нужна помощь напишите нам')).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(
        'Опишите, что произошло или какой вопрос нужно решить. Если это ошибка — укажите, на каком шаге она возникает. При необходимости приложите файл или скриншот.',
      ),
    ).toHaveValue('После нажатия на кнопку ничего не происходит.');
  });
});
