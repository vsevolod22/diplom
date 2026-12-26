import { Search } from 'lucide-react';

type DiscoveryPlaceholderProps = { loading: boolean; repository: string | null };

export function DiscoveryPlaceholder({ loading, repository }: DiscoveryPlaceholderProps) {
  if (loading) {
    return (
      <div className="sid__state" data-state="loading" aria-hidden="true">
        <span className="sid__skeleton" />
        <span className="sid__skeleton" />
        <span className="sid__skeleton" />
      </div>
    );
  }

  return (
    <div className="sid__state">
      <span className="sid__state-icon">
        <Search size={17} aria-hidden="true" />
      </span>
      <span className="sid__state-copy">
        <span className="sid__state-title">{repository ? 'Ищите тег' : 'Ищите репозиторий'}</span>
        <span className="sid__state-hint">
          {repository ? 'Например, 1.24 или alpine.' : 'Например, nginx или owner/name.'}
        </span>
      </span>
    </div>
  );
}
