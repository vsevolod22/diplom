import { useContext, useLayoutEffect } from 'react';
import { Button } from '../actions/Button';
import { UnsavedPreference } from './unsavedPreference';

type Props = {
  message: string;
  onRetry: () => void;
};

export function PreferenceSaveWarning({ message, onRetry }: Props) {
  const register = useContext(UnsavedPreference);
  useLayoutEffect(() => register?.(), [register]);

  return (
    <div className="preference-save flex min-w-0 flex-wrap items-center gap-2 text-sm">
      <span role="alert">{message}</span>
      <Button type="button" variant="ghost" onClick={onRetry}>
        Повторить сохранение
      </Button>
    </div>
  );
}
