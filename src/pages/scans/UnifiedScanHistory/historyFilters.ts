import {
  isValidScanHistorySearch,
  MAX_SCAN_HISTORY_SEARCH_BYTES,
  scanHistorySources,
  scanHistoryStates,
  type ScanHistoryFilters,
} from '@/shared/api/scans/scanHistoryTransport';
import { utf8Bytes } from '@/shared/api/scans/vulnAdvisory';

export function filterSource(value: string) {
  return scanHistorySources.find((source) => source === value) ?? 'all';
}

export function filterState(value: string) {
  return scanHistoryStates.find((state) => state === value) ?? '';
}

function readFilterParam(params: URLSearchParams, name: keyof ScanHistoryFilters) {
  const values = params.getAll(name);

  return values.length === 1 ? values[0] : '';
}

export function readFilters(params: URLSearchParams): ScanHistoryFilters {
  const search = readFilterParam(params, 'q');

  return {
    source: filterSource(readFilterParam(params, 'source')),
    state: filterState(readFilterParam(params, 'state')),
    q: isValidScanHistorySearch(search) ? search.trim() : '',
  };
}

export function filtersToParams({ source, state, q }: ScanHistoryFilters) {
  const params = new URLSearchParams();

  if (source !== 'all') {
    params.set('source', source);
  }

  if (state) {
    params.set('state', state);
  }

  if (q) {
    params.set('q', q);
  }

  return params;
}

export function searchError(value: string) {
  const query = value.trim();

  if (isValidScanHistorySearch(query)) {
    return null;
  }

  let excess = utf8Bytes(query) - MAX_SCAN_HISTORY_SEARCH_BYTES;

  if (excess <= 0) {
    return 'Уберите табуляцию и другие управляющие символы.';
  }

  const segments = new Intl.Segmenter('ru').segment(query);
  let count = 0;
  for (let end = query.length; excess > 0; ) {
    const last = segments.containing(end - 1)!;
    end = last.index;
    excess -= utf8Bytes(last.segment);
    count++;
  }
  const form = new Intl.PluralRules('ru').select(count);
  const unit = form === 'one' ? 'символ' : form === 'few' ? 'символа' : 'символов';

  return `Уберите ${count} ${unit} с конца.`;
}
