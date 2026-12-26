export type ArchiveOmissionReason =
  | 'nonRegular'
  | 'excludedDirectory'
  | 'unsupportedText'
  | 'perFileLimit'
  | 'totalTextLimit';

export type StageSkipReason =
  | 'invalidName'
  | 'tooLarge'
  | 'totalBytesLimit'
  | 'fileLimit'
  | 'unsupportedFormat';

export type OmittedFile = { path: string; reason: ArchiveOmissionReason };
export type SkippedFile = { path: string; reason: StageSkipReason };

export type StageInspection = {
  inspectedFiles: number;
  coverage: {
    inScope: number;
    outOfScope: number;
    invalidName: number;
    tooLarge: number;
    fileLimit: number;
    totalBytesLimit: number;
    unsupportedFormat: number;
  };
  inspected: string[];
  skipped: SkippedFile[];
  outOfScopePaths: string[];
  archiveOmitted: OmittedFile[];
};

export type ArchiveInspection = {
  sha256: string;
  archive: {
    trackedFiles: number;
    inspectedFiles: number;
    omittedFiles: number;
    omissions: Record<ArchiveOmissionReason, number>;
    omitted: OmittedFile[];
    missedCounts: { dependencies: number; secrets: number; configuration: number };
  };
  secrets: StageInspection;
  configuration: StageInspection;
};

export const ARCHIVE_REASON_LABELS: Record<ArchiveOmissionReason, string> = {
  nonRegular: 'Ссылки и другие нестандартные записи',
  excludedDirectory: 'Файлы в исключённых каталогах',
  unsupportedText: 'Двоичные или неподдерживаемый текст',
  perFileLimit: 'Превышен размер файла',
  totalTextLimit: 'Превышен общий объём текста',
};

export const STAGE_REASON_LABELS: Record<StageSkipReason, string> = {
  invalidName: 'Недопустимый путь',
  tooLarge: 'Файл больше лимита этапа',
  totalBytesLimit: 'Превышен общий объём этапа',
  fileLimit: 'Превышен лимит числа файлов этапа',
  unsupportedFormat: 'Неподдерживаемый формат или кодировка',
};
