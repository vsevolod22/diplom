import { z } from 'zod';

const receipt = z.object({ scanId: z.uuid() });
const rejection = z.object({ errorCode: z.string() });
export const unconfirmed = 'Не удалось подтвердить запуск. Проверьте историю перед повторной отправкой.';

function failureMessage(status: number, response: unknown) {
  if (status === 401) {
    return 'Сессия истекла. Войдите снова.';
  }

  if (status === 403) {
    return 'У этого аккаунта нет доступа к загрузке образов.';
  }

  switch (rejection.safeParse(response).data?.errorCode) {
    case 'INVALID_ARCHIVE':
      return 'Не удалось прочитать архив. Сохраните образ через docker image save.';
    case 'INVALID_IMAGE_REFERENCE':
      return 'Проверьте имя и тег образа.';
    case 'ARCHIVE_TOO_LARGE':
      return 'Архив слишком большой. Выберите файл до 256 МиБ.';
    case 'ARCHIVE_BUSY':
      return 'Сервер занят. Повторите попытку позже.';
    case 'ARCHIVE_UNAVAILABLE':
      return 'Проверка архивов временно недоступна. Попробуйте позже.';
    default:
      return status === 413 ? 'Файл слишком большой. Проверьте размеры файлов.' : unconfirmed;
  }
}

export type UploadResult = { scanId: string } | { error: string };

export function archiveResponse(status: number, response: unknown): UploadResult {
  const accepted = status === 202 ? receipt.safeParse(response).data : null;

  return accepted ?? { error: failureMessage(status, response) };
}
