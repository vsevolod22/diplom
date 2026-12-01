import { Button } from '@/shared/ui';

// Описывает действия строки интеграции без знания деталей формы.
export interface IntegrationRowActionsProps {
  readOnly: boolean;
  isConnected: boolean;
  isDeleteDisabled: boolean;
  onDelete: () => void;
  isButtonDisabled: boolean;
  primaryLabel: string;
  disconnectLabel: string;
}

// Показывает save/disconnect action в зависимости от текущего состояния строки.
export const IntegrationRowActions = ({
  readOnly,
  isConnected,
  isDeleteDisabled,
  onDelete,
  isButtonDisabled,
  primaryLabel,
  disconnectLabel,
}: IntegrationRowActionsProps) => {
  if (readOnly) {
    return null;
  }

  return (
    <div className="flex justify-end gap-3 pt-2">
      {isConnected ? (
        <Button type="button" variant="destructive" size="md" disabled={isDeleteDisabled} onClick={onDelete}>
          {disconnectLabel}
        </Button>
      ) : (
        <Button type="submit" size="md" disabled={isButtonDisabled}>
          {primaryLabel}
        </Button>
      )}
    </div>
  );
};
