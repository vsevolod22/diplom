export const SITE_AGREEMENT_STORAGE_KEY = 'oci-vision:site-agreement';
export const SITE_AGREEMENT_VERSION = '1';

export function hasAcceptedSiteAgreement(): boolean {
  try {
    if (window.localStorage.getItem(SITE_AGREEMENT_STORAGE_KEY) === SITE_AGREEMENT_VERSION) {
      return true;
    }
  } catch {
    // The browser may block persistent storage.
  }
  try {
    return window.sessionStorage.getItem(SITE_AGREEMENT_STORAGE_KEY) === SITE_AGREEMENT_VERSION;
  } catch {
    return false;
  }
}

export function rememberSiteAgreementAcceptance() {
  try {
    window.localStorage.setItem(SITE_AGREEMENT_STORAGE_KEY, SITE_AGREEMENT_VERSION);

    return;
  } catch {
    // Keep acceptance across reloads in this tab when only session storage is available.
  }
  try {
    window.sessionStorage.setItem(SITE_AGREEMENT_STORAGE_KEY, SITE_AGREEMENT_VERSION);
  } catch {
    // The gate still remembers acceptance in memory until the page is reloaded.
  }
}
