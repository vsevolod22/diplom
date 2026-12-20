import { z } from 'zod';

export type ArchiveInput = {
  imageReference: string;
  archive: File;
  dockerfile?: File;
  signature?: File;
};

const receipt = z.object({ scanId: z.uuid() });
const rejection = z.object({ errorCode: z.string() });
const unconfirmed = 'Не удалось подтвердить запуск. Проверьте историю перед повторной отправкой.';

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

type UploadResult = { scanId: string } | { error: string };

export function uploadArchive(
  request: XMLHttpRequest,
  subject: string,
  input: ArchiveInput,
  onProgress: (percent: number) => void,
): Promise<UploadResult> {
  const body = new FormData();
  body.set('imageReference', input.imageReference);
  body.set('archive', input.archive);

  if (input.dockerfile) {
    body.set('dockerfile', input.dockerfile);
  }

  if (input.signature) {
    body.set('signature', input.signature);
  }

  return new Promise((resolve) => {
    // XHR sends same-origin cookies by default and exposes real upload progress.
    request.upload.onprogress = ({ lengthComputable, loaded, total }) => {
      if (lengthComputable && total > 0) {
        onProgress(Math.floor((loaded / total) * 100));
      }
    };
    request.upload.onload = () => onProgress(100);
    request.onload = () => {
      const { status, response } = request;
      const accepted = status === 202 ? receipt.safeParse(response).data : null;
      resolve(accepted ?? { error: failureMessage(status, response) });
    };
    request.onabort = request.onerror = request.ontimeout = () => resolve({ error: unconfirmed });
    request.open('POST', '/api/v1/browser/archive-scans');
    request.setRequestHeader('X-Archive-Subject', subject);
    request.responseType = 'json';
    request.timeout = 10 * 60 * 1000;
    request.send(body);
  });
}
