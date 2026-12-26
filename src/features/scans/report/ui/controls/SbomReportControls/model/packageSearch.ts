import type { KeyboardEvent } from 'react';
import type { SbomReportQuery } from '@/shared/api/scans/reportView';
import type { ScanSbom } from '@/shared/api/scans/scanTransport';

export type SbomComponent = ScanSbom['components'][number];

export type SbomControlsProps = {
  query: SbomReportQuery;
  onChange: (query: SbomReportQuery) => void;
  disabled: boolean;
  currentPage?: readonly SbomComponent[] | null;
};

export const REPORT_NAME_PATTERN = /^[A-Za-z0-9@._+:/-]{1,128}$/;

// report-v1 already bounds the confirmed page to at most 50 rows.
export function matchingPackages(page: readonly SbomComponent[], name: string) {
  const words = name.toLowerCase().trim().split(/\s+/);

  return page.filter((item) => {
    const text = `${item.name} ${item.version}`.toLowerCase();

    return words.every((word) => text.includes(word));
  });
}

export function suggestionAction(event: KeyboardEvent<HTMLInputElement>, open: boolean, activeIndex: number) {
  if (event.nativeEvent.isComposing || event.keyCode === 229) {
    return;
  }

  if (event.key === 'Escape' && open) {
    return 'dismiss';
  }

  if (event.key === 'Enter' && activeIndex >= 0) {
    return 'choose';
  }

  if (
    (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return;
  }

  return event.key;
}
