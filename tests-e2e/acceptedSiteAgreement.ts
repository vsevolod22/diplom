import { SITE_AGREEMENT_STORAGE_KEY, SITE_AGREEMENT_VERSION } from '../src/app/agreement/acceptance';

export function acceptedSiteAgreement(origin: string) {
  return {
    cookies: [],
    origins: [
      {
        origin,
        localStorage: [{ name: SITE_AGREEMENT_STORAGE_KEY, value: SITE_AGREEMENT_VERSION }],
      },
    ],
  };
}
