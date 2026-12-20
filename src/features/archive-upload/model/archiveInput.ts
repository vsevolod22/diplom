// Only generate a command for a single Docker reference. In particular, the
// first character cannot introduce a flag, and no shell syntax is allowed.
const component = '[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*';
const reference = new RegExp(
  `^(?:${component}:[0-9]{1,5}/)?${component}(?:/${component})*` +
    '(?::[A-Za-z0-9_][A-Za-z0-9_.-]{0,127})?(?:@sha256:[a-f0-9]{64})?$',
);

export function saveImageCommand(name: string) {
  return name.length <= 512 && reference.test(name) ? `docker image save -o image.tar ${name}` : null;
}

export const attachments = {
  archive: { label: 'Архив образа', extension: '.tar', limit: '256 МиБ', bytes: 256 * 1024 * 1024 },
  dockerfile: { label: 'Dockerfile', extension: '', limit: '128 КиБ', bytes: 128 * 1024 },
  signature: { label: 'Подпись', extension: '.sig', limit: '16 КиБ', bytes: 16 * 1024 },
};

export type Attachment = keyof typeof attachments;
export type Selection = { file?: File; error?: string };

export function selectFile(kind: Attachment, files: FileList): Selection {
  const { label, extension, limit, bytes } = attachments[kind];
  const file = files[0];

  if (files.length !== 1 || !file.name.toLowerCase().endsWith(extension)) {
    return { error: `Выберите один файл ${extension || label}.` };
  }

  if (!file.size) {
    return { error: 'Файл пуст. Выберите другой файл.' };
  }

  if (file.size > bytes) {
    return { error: `${label}: выберите файл до ${limit}.` };
  }

  return { file };
}
