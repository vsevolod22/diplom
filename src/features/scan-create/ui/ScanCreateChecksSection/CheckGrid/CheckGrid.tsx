import { Bug, KeyRound, Layers, Package, SlidersHorizontal } from 'lucide-react';
import type { ScanCreateViewProps } from '../../../model/viewTypes';
import { CheckCard } from '../CheckCard/CheckCard';
import { checkSetLabel, sameChecks } from '../checkSets';

const checkCards = [
  { check: 'secret', title: 'Возможные секреты', description: 'Поиск ключей и паролей', icon: KeyRound },
  { check: 'sbom', title: 'Состав образа', description: 'Список пакетов и версий', icon: Package },
  { check: 'vuln', title: 'Уязвимости', description: 'Проверка по базе CVE', icon: Bug },
  { check: 'config', title: 'Настройки', description: 'Пользователь образа (USER)', icon: SlidersHorizontal },
] as const;

type Props = Pick<
  ScanCreateViewProps,
  'localSelected' | 'localCheckSets' | 'canonicalSelected' | 'checkRegistrations' | 'onCheckSetChange'
>;

export function CheckGrid({
  localSelected,
  localCheckSets,
  canonicalSelected,
  checkRegistrations,
  onCheckSetChange,
}: Props) {
  if (localSelected) {
    return (
      <div key="qualified" role="group" aria-label="Доступные наборы проверок" className="scan-checks__grid">
        {localCheckSets.map((set) => (
          <CheckCard key={set.join(',')} icon={Layers} title={checkSetLabel(set)}>
            <input
              className="scan-checks__input"
              type="radio"
              name="local-check-set"
              checked={sameChecks(canonicalSelected, set)}
              onChange={() => onCheckSetChange([...set])}
            />
          </CheckCard>
        ))}
      </div>
    );
  }

  // The form registers these inputs only for the individual-check profile.
  return (
    <div className="scan-checks__grid">
      {checkCards.map(({ check, ...card }) => (
        <CheckCard key={check} {...card}>
          <input
            className="scan-checks__input"
            type="checkbox"
            value={check}
            {...checkRegistrations![check]}
          />
        </CheckCard>
      ))}
    </div>
  );
}
