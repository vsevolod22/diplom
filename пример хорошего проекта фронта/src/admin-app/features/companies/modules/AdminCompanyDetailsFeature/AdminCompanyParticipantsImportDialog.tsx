import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  FormError,
  InfoAlert,
} from '@/shared/ui';
import { useAdminAppCompanyParticipantsAdapter } from '../../model/api/use-admin-app-company-participants-adapter';
import {
  parseAdminCompanyParticipantsFileText,
  type AdminCompanyParticipantImportEntry,
} from '../../model/utils/company-participants-file';

interface AdminCompanyParticipantsImportDialogProps {
  companyId: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

const ADMIN_COMPANY_PARTICIPANTS_IMPORT_ACCEPTED_TYPES = '.csv,.txt';
const ADMIN_COMPANY_PARTICIPANTS_IMPORT_PREVIEW_LIMIT = 6;
const ADMIN_COMPANY_PARTICIPANTS_TEMPLATE_FILE_PATH = '/company-participants-import-template.csv';

export const AdminCompanyParticipantsImportDialog = ({
  companyId,
  onOpenChange,
  open,
}: AdminCompanyParticipantsImportDialogProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<AdminCompanyParticipantImportEntry[]>([]);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const { errorMessage, importParticipants, isImporting } = useAdminAppCompanyParticipantsAdapter(companyId);
  const hasPreview = entries.length > 0;
  const hasWarnings = parseWarnings.length > 0;

  useEffect(() => {
    if (open) {
      return;
    }

    setEntries([]);
    setSelectedFileName(null);
    setParseWarnings([]);
    setValidationError(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [open]);

  const handleFileSelect = async (file: File | null) => {
    if (!file) {
      return;
    }

    const isSupportedFile = /\.(csv|txt)$/i.test(file.name);

    if (!isSupportedFile) {
      setEntries([]);
      setSelectedFileName(file.name);
      setParseWarnings([]);
      setValidationError('Загрузите CSV или TXT файл со списком участников.');
      return;
    }

    const fileText = await file.text();
    const parseResult = parseAdminCompanyParticipantsFileText(fileText);

    setEntries(parseResult.entries);
    setSelectedFileName(file.name);
    setParseWarnings(parseResult.warnings);
    setValidationError(
      parseResult.entries.length > 0 ? null : 'Не удалось распознать участников. Проверьте формат файла.',
    );
  };

  const handleImport = async () => {
    const importResult = await importParticipants(entries);

    if (importResult.importedCount === 0) {
      setValidationError('В файле не осталось новых участников для импорта.');
      return;
    }

    toast.success(
      importResult.skippedCount > 0
        ? `Импортировано ${importResult.importedCount} участников, пропущено ${importResult.skippedCount}.`
        : `Импортировано ${importResult.importedCount} участников.`,
    );
    onOpenChange(false);
  };

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isImporting) {
      return;
    }

    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-h-[calc(100vh-3rem)] max-w-3xl overflow-y-auto overflow-x-hidden p-0">
        <div className="border-b border-fill-quaternary/70 px-6 py-6 sm:px-8">
          <div className="space-y-2 pr-10">
            <DialogTitle className="text-3xl leading-8">Импорт участников</DialogTitle>
            <DialogDescription className="leading-6">
              Загрузите CSV или TXT файл. Поддерживаем колонки `email`, `spec`, `role`, `is_admin` или
              `admin`.
            </DialogDescription>
          </div>
        </div>

        <div className="space-y-5 px-6 py-5 sm:px-8 sm:py-6">
          <div className="flex flex-col gap-3 rounded-2xl border border-fill-quaternary/70 bg-fill-secondary/20 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm leading-6 text-text-secondary">
              Если нужен готовый пример, скачайте шаблон и замените строки на своих участников.
            </div>
            <Button asChild type="button" variant="secondary" className="w-full sm:w-auto">
              <a href={ADMIN_COMPANY_PARTICIPANTS_TEMPLATE_FILE_PATH} download>
                Скачать шаблон
              </a>
            </Button>
          </div>

          <InfoAlert text="Если в файле нет заголовков, используем порядок: email; spec; role; is_admin." />

          <input
            ref={fileInputRef}
            type="file"
            accept={ADMIN_COMPANY_PARTICIPANTS_IMPORT_ACCEPTED_TYPES}
            className="hidden"
            onChange={(event) => {
              void handleFileSelect(event.target.files?.[0] ?? null);
            }}
          />

          <div className="rounded-2xl border border-fill-quaternary/70 bg-fill-secondary/20 p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="font-semibold text-base text-text-quaternary">
                  {selectedFileName ?? 'Файл для импорта ещё не выбран'}
                </p>
                <p className="text-sm leading-6 text-text-secondary">
                  Пример строки: `person@company.com; Аналитик; user; false`
                </p>
              </div>

              <Button
                type="button"
                variant="secondary"
                className="w-full sm:w-auto"
                disabled={isImporting}
                onClick={() => {
                  fileInputRef.current?.click();
                }}
              >
                Выбрать файл
              </Button>
            </div>
          </div>

          {hasPreview ? (
            <section className="space-y-3 rounded-2xl border border-fill-quaternary/70 bg-fill-secondary/20 p-5">
              <div>
                <h3 className="font-semibold text-base text-text-quaternary">Предпросмотр</h3>
                <p className="text-sm text-text-secondary">Готово к импорту: {entries.length} строк.</p>
              </div>

              <div className="space-y-2">
                {entries.slice(0, ADMIN_COMPANY_PARTICIPANTS_IMPORT_PREVIEW_LIMIT).map((entry) => (
                  <div
                    key={`${entry.email}-${entry.line}`}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-fill-quaternary/70 bg-fill-primary px-3 py-2 text-sm"
                  >
                    <span className="font-semibold text-text-quaternary">{entry.email}</span>
                    <span className="text-text-secondary">{entry.spec ?? 'Без должности'}</span>
                    <span className="rounded-full bg-button-secondary px-2 py-0.5 text-xs text-text-tertiary">
                      {entry.role ?? (entry.is_admin || entry.admin ? 'admin' : 'user')}
                    </span>
                  </div>
                ))}
              </div>

              {entries.length > ADMIN_COMPANY_PARTICIPANTS_IMPORT_PREVIEW_LIMIT ? (
                <p className="text-xs text-text-secondary">
                  Ещё {entries.length - ADMIN_COMPANY_PARTICIPANTS_IMPORT_PREVIEW_LIMIT} строк будет
                  импортировано без отдельного предпросмотра.
                </p>
              ) : null}
            </section>
          ) : null}

          {hasWarnings ? (
            <section className="space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/8 p-4">
              <h3 className="font-semibold text-sm text-text-quaternary">Что пропущено</h3>
              <ul className="space-y-1 text-sm leading-6 text-text-secondary">
                {parseWarnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <FormError message={validationError ?? errorMessage} />
        </div>

        <DialogFooter className="border-t border-fill-quaternary/70 px-6 py-5 sm:px-8 sm:py-5">
          <Button
            type="button"
            variant="secondary"
            className="w-full sm:w-auto"
            disabled={isImporting}
            onClick={() => onOpenChange(false)}
          >
            Отмена
          </Button>
          <Button
            type="button"
            className="w-full sm:w-auto"
            disabled={isImporting || entries.length === 0}
            onClick={() => void handleImport()}
          >
            {isImporting ? 'Импортируем…' : 'Импортировать участников'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
