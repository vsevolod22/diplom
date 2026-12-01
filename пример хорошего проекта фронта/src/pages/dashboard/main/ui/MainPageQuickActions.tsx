import Upload from '@/assets/icons/Upload.svg?react';
import { Button } from '@/shared/ui';
import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface MainPageQuickActionsProps {
  onStartRecording: () => void;
  onUploadMeeting: () => void;
}

export const MainPageQuickActions = ({
  onStartRecording,
  onUploadMeeting,
}: MainPageQuickActionsProps) => {
  const { t } = useTranslation('main');

  return (
    <div className="flex items-center justify-center gap-1 max-sm:w-full md:flex-wrap">
      <Button onClick={onStartRecording} className="max-sm:rounded-xl max-sm:px-3 max-sm:text-xs">
        <span className="uppercase max-md:font-medium">{t('actions.start_recording')}</span>
        <ArrowRight className="size-3.5 md:size-4" strokeWidth={2.5} />
      </Button>
      <Button
        onClick={onUploadMeeting}
        variant="secondary"
        className="max-sm:rounded-xl max-sm:px-3 max-sm:text-xs"
      >
        <span className="uppercase max-md:font-medium">{t('actions.upload_meeting')}</span>
        <Upload className="ml-1 size-3.5 fill-foreground md:size-4" />
      </Button>
    </div>
  );
};
