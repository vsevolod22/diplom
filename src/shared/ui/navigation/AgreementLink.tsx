import { useContext } from 'react';
import { createPath, Link, useInRouterContext, useLocation } from 'react-router-dom';
import {
  AgreementNavigationContext,
  agreementHref,
  isSameTabLinkClick,
  type AgreementSection,
} from './agreementNavigation';

const LOCAL_PATH = /^\/(?![/\\]|%2f|%5c)[^\\\s]*$/i;
const AGREEMENT_PATH = /^\/agreement\/*$/i;
const className = 'inline-flex min-h-11 items-center underline underline-offset-4';

export function AgreementLink({
  label = 'Полные правила сервиса',
  hash,
  onNavigate,
}: {
  label?: string;
  hash?: AgreementSection;
  onNavigate?: () => void;
}) {
  const inRouter = useInRouterContext();
  const href = agreementHref(hash);

  return inRouter ? (
    <RoutedAgreementLink label={label} hash={hash} onNavigate={onNavigate} />
  ) : (
    <a href={href} className={className} onClick={onNavigate}>
      {label}
    </a>
  );
}

function RoutedAgreementLink({
  label,
  hash,
  onNavigate,
}: {
  label: string;
  hash?: AgreementSection;
  onNavigate?: () => void;
}) {
  const location = useLocation();
  const beforeAgreement = useContext(AgreementNavigationContext);
  const href = agreementHref(hash);
  const onAgreement = AGREEMENT_PATH.test(location.pathname);
  const targetHash = hash ? `#${hash}` : '';
  const alreadyHere = onAgreement && location.pathname === href.split('#')[0] && location.hash === targetHash;
  const state = onAgreement
    ? location.state
    : LOCAL_PATH.test(location.pathname)
      ? { returnTo: createPath(location), returnState: location.state, fromLink: true }
      : undefined;

  return (
    <Link
      to={href}
      replace={onAgreement}
      state={state}
      className={className}
      aria-current={alreadyHere ? 'page' : undefined}
      onClick={(event) => {
        if (!isSameTabLinkClick(event)) {
          return;
        }

        if (alreadyHere) {
          event.preventDefault();

          return;
        }

        (onNavigate ?? beforeAgreement?.current)?.();
      }}
    >
      {label}
    </Link>
  );
}
