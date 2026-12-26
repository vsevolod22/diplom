import { createContext, type MouseEvent, type RefObject } from 'react';
import { isSameTabLinkClick as sameTabClick } from '@/shared/utils/linkClick';

export const isSameTabLinkClick: (event: MouseEvent<HTMLAnchorElement>) => boolean = sameTabClick;

export const agreementSectionIds = ['scans', 'summary', 'translation', 'chat'] as const;
export type AgreementSection = (typeof agreementSectionIds)[number];

export function isAgreementSection(value: string): value is AgreementSection {
  return (agreementSectionIds as readonly string[]).includes(value);
}

export function agreementHref(hash?: AgreementSection) {
  return hash ? `/agreement#${hash}` : '/agreement';
}

export const AgreementNavigationContext = createContext<RefObject<(() => void) | null> | null>(null);
