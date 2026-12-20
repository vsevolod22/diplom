import { createContext, type MouseEvent, type RefObject } from 'react';

export const agreementSectionIds = ['scans', 'summary', 'translation', 'chat'] as const;
export type AgreementSection = (typeof agreementSectionIds)[number];

export function isAgreementSection(value: string): value is AgreementSection {
  return (agreementSectionIds as readonly string[]).includes(value);
}

export function agreementHref(hash?: AgreementSection) {
  return hash ? `/agreement#${hash}` : '/agreement';
}

export const AgreementNavigationContext = createContext<RefObject<(() => void) | null> | null>(null);

export function isSameTabLinkClick(event: MouseEvent<HTMLAnchorElement>) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.shiftKey
  );
}
