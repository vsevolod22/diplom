import { Bookmark } from 'lucide-react';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import type { ScanCreateViewProps } from '../../../model/viewTypes';
import { checkSetLabel, sameChecks, type CheckSet } from '../checkSets';

const templates = [
  { id: 'all', label: 'Всё', description: 'Полный набор: все проверки', checks: scanChecks },
  {
    id: 'sbom-vuln',
    label: 'Состав+CVE',
    description: 'Состав образа и уязвимости',
    checks: ['sbom', 'vuln'],
  },
  {
    id: 'secret-config',
    label: 'Секреты+USER',
    description: 'Возможные секреты и настройки образа',
    checks: ['secret', 'config'],
  },
] as const;

type Props = Pick<
  ScanCreateViewProps,
  'localSelected' | 'localCheckSets' | 'canonicalSelected' | 'savedCheckTemplate' | 'onCheckSetChange'
> & { demo?: boolean; savedActive: boolean };

export function CheckPresets({
  demo,
  localSelected,
  localCheckSets,
  canonicalSelected,
  savedCheckTemplate,
  savedActive,
  onCheckSetChange,
}: Props) {
  function allowed(checks: CheckSet) {
    return !localSelected || localCheckSets.some((set) => sameChecks(set, checks));
  }

  function apply(checks: CheckSet) {
    // Reapplying the current preset must not invalidate consent.
    if (!sameChecks(canonicalSelected, checks)) {
      onCheckSetChange([...checks]);
    }
  }

  const available = templates.filter(({ checks }) => allowed(checks));
  const saved = savedCheckTemplate && allowed(savedCheckTemplate) ? savedCheckTemplate : null;
  const savedLabel = saved && checkSetLabel(saved);

  return (
    <div className="scan-checks__presets-group" role="group" aria-label="Готовые наборы проверок">
      {available.map(({ id, checks, label, description }) => (
        <button
          key={id}
          type="button"
          className="scan-checks__preset"
          title={description}
          aria-pressed={sameChecks(canonicalSelected, checks)}
          onClick={() => apply(checks)}
        >
          {label}
        </button>
      ))}
      {saved ? (
        <button
          type="button"
          className="scan-checks__preset scan-checks__preset--saved"
          title={`Мой набор: ${savedLabel}`}
          aria-pressed={savedActive}
          onClick={() => apply(saved)}
        >
          <Bookmark size={12} strokeWidth={2} aria-hidden="true" />
          {demo ? 'Мой в демо' : 'Мой'}
          <span className="sr-only">: {savedLabel}</span>
        </button>
      ) : null}
    </div>
  );
}
