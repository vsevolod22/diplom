import { EcosystemSelect } from '@/features/saved-package-lookup/ecosystem-select';
import type { ImpactDraft } from '../../impactRequest';

type Props = {
  id: string;
  demo: boolean;
  draft: ImpactDraft;
  editDraft: (changes: Partial<ImpactDraft>) => void;
  error: string | undefined;
};

export function ImpactPackageFields({ id, demo, draft, editDraft, error }: Props) {
  const errorId = `${id}-error`;

  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend>Пакет</legend>
      <div className="scan-package-impact__fields">
        <label className="scan-package-impact__field">
          Экосистема
          <EcosystemSelect
            placeholder="Выберите"
            value={draft.ecosystem}
            onChange={(ecosystem) => editDraft({ ecosystem })}
          />
        </label>
        <label className="scan-package-impact__field">
          Имя пакета
          <input
            name="name"
            value={draft.name}
            onChange={(event) => editDraft({ name: event.currentTarget.value })}
            required
            spellCheck={false}
            autoCapitalize="none"
          />
        </label>
        <label className="scan-package-impact__field">
          Точная версия
          <input
            name="version"
            value={draft.version}
            onChange={(event) => editDraft({ version: event.currentTarget.value })}
            required
            spellCheck={false}
            autoCapitalize="none"
          />
        </label>
      </div>
      {error ? (
        <p id={errorId} className="scan-package-impact__error" role="alert">
          {error}
        </p>
      ) : null}
      <p className="scan-package-impact__hint">
        {demo ? (
          <>
            Пример: <code>npm</code> · <code>example-web</code> · <code>1.0.0</code>
          </>
        ) : (
          <>
            Пример для Alpine: <code>apk</code> · <code>busybox</code> · <code>1.36.1-r29</code>
          </>
        )}
      </p>
    </fieldset>
  );
}
