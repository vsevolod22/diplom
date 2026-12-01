import { Button } from '@/shared/ui';
import { LoaderCircle } from 'lucide-react';

interface ProjectSettingsDialogFooterProps {
  onSave: () => void;
  saveLabel: string;
  disabled?: boolean;
  isLoading?: boolean;
  loadingLabel: string;
}

/**
 * Рендерит футер настроек с действиями отмены и сохранения.
 */
export const ProjectSettingsDialogFooter = ({
  onSave,
  saveLabel,
  disabled = false,
  isLoading = false,
  loadingLabel,
}: ProjectSettingsDialogFooterProps) => {
  return (
    <div className="flex items-center justify-end gap-3 p-4 md:p-6">
      <Button
        type="button"
        onClick={onSave}
        disabled={disabled || isLoading}
        className="w-full bg-primary hover:bg-primary-hover sm:w-auto"
      >
        {isLoading ? <LoaderCircle className="size-4 animate-spin" /> : null}
        {isLoading ? loadingLabel : saveLabel}
      </Button>
    </div>
  );
};
