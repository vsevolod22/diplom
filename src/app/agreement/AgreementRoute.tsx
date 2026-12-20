import { useLocation } from 'react-router-dom';
import { SiteAgreementPage } from './SiteAgreementPage';
import { safeAgreementReturnTo } from './agreementReturnTo';

export function AgreementRoute() {
  const location = useLocation();
  const requested = location.state?.returnTo;
  const returnTo = safeAgreementReturnTo(requested);
  // Do not forward state to a destination the raw value did not actually authorize.
  const returnState: unknown = returnTo === requested ? location.state?.returnState : undefined;

  return (
    <SiteAgreementPage
      returnTo={returnTo}
      returnState={returnState}
      returnToPreviousEntry={returnTo === requested && location.state?.fromLink === true}
    />
  );
}
