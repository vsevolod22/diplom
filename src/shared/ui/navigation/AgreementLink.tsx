import { createPath, Link, useInRouterContext, useLocation } from 'react-router-dom';

const LOCAL_PATH = /^\/(?![/\\]|%2f|%5c)[^\\\s]*$/i;
const className = 'inline-flex min-h-11 items-center underline underline-offset-4';

export function AgreementLink({ label = 'Полные правила сервиса' }: { label?: string }) {
  const inRouter = useInRouterContext();
  return inRouter
    ? <RoutedAgreementLink label={label} />
    : <a href="/agreement" className={className}>{label}</a>;
}

function RoutedAgreementLink({ label }: { label: string }) {
  const location = useLocation();
  const state = LOCAL_PATH.test(location.pathname)
    ? { returnTo: createPath(location), returnState: location.state }
    : undefined;

  return (
    <Link to="/agreement" state={state} className={className}>
      {label}
    </Link>
  );
}
