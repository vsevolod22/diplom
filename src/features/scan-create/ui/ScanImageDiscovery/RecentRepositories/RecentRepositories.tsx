import { X } from 'lucide-react';
import type { useRecentControls } from '../useRecentRepositories';

type RecentRepositoriesProps = ReturnType<typeof useRecentControls> & {
  repeatRecent: (name: string) => void;
};

export function RecentRepositories({
  recentBox,
  recent,
  clearRecent,
  repeatRecent,
  removeRecent,
}: RecentRepositoriesProps) {
  return (
    <div ref={recentBox} className="sid__recent" role="group" aria-label="Недавние запросы">
      <div className="sid__recent-head">
        <span className="sid__recent-title">Недавние</span>
        <button type="button" className="sid__recent-clear" onClick={clearRecent}>
          Очистить
        </button>
      </div>
      <ul className="sid__recent-list">
        {recent.map((name) => (
          <li key={name} className="sid__recent-item">
            <button
              type="button"
              className="sid__recent-query"
              title={name}
              onClick={() => repeatRecent(name)}
            >
              {name}
            </button>
            <button
              type="button"
              className="sid__recent-remove"
              aria-label={`Удалить ${name} из недавних`}
              onClick={() => removeRecent(name)}
            >
              <X size={13} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
