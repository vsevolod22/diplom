import { PACKAGE_LOOKUP_LIMIT } from '@/features/saved-package-lookup';
import { parsePackageQuery, type PackageQuery } from '@/features/saved-package-lookup/query';
import { resolveReleaseTargets } from './releaseImpactTargets';
import { impactTargetKey, type ImpactTarget } from './scanPackageImpactModel';

export type Area = 'release' | 'history';
export type ImpactDraft = {
  expanded: boolean;
  area: Area | null;
  images: string;
  ecosystem: string;
  name: string;
  version: string;
};
export type ImpactRequest = {
  area: Area;
  query: PackageQuery;
  targets: ImpactTarget[];
  historySize: number;
  complete: boolean;
};
export type ImpactError = {
  kind: 'invalid';
  field: 'area' | 'package' | 'images';
  message: string;
};
type History = ReadonlyMap<string, ImpactTarget>;

export function prepareImpactRequest(
  element: HTMLFormElement,
  area: Area | null,
  history: History,
  complete: boolean,
): { request: ImpactRequest } | ImpactError {
  if (!area) {
    return {
      kind: 'invalid',
      field: 'area',
      message: 'Выберите область поиска: отметьте один из двух вариантов.',
    };
  }

  const form = new FormData(element);
  const value = (name: string) => String(form.get(name) ?? '');
  const query = parsePackageQuery(value('ecosystem'), value('name'), value('version'));

  if (!query) {
    return {
      kind: 'invalid',
      field: 'package',
      message:
        'Выберите экосистему и укажите имя (до 128 символов) и точную версию (до 80) без внутренних пробелов.',
    };
  }

  const selection =
    area === 'release'
      ? resolveReleaseTargets(value('images'), history)
      : { targets: Array.from(history.values()).slice(0, PACKAGE_LOOKUP_LIMIT) };

  if ('message' in selection) {
    return { kind: 'invalid', field: 'images', message: selection.message };
  }

  return { request: { area, query, targets: selection.targets, historySize: history.size, complete } };
}

export function isImpactStale(
  request: ImpactRequest,
  area: Area | null,
  history: History,
  complete: boolean,
) {
  if (request.complete !== complete || request.historySize !== history.size) {
    return true;
  }

  const currentKeys = area === 'history' ? Array.from(history.keys()).slice(0, PACKAGE_LOOKUP_LIMIT) : null;

  return request.targets.some((target, index) => {
    const key = impactTargetKey(target);
    const current = history.get(key);

    return (
      (currentKeys !== null && currentKeys[index] !== key) ||
      current?.scanId !== target.scanId ||
      Boolean(current) !== target.hasHistory
    );
  });
}
