import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { useLayoutEffect, type MouseEvent } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { isSameTabLinkClick } from '@/shared/ui/navigation/agreementNavigation';
import { DEMO_REPORT_PATH } from '../../homePaths';

// On Back, a fragment can override the browser's saved scroll position.
let lastFragmentExit: { key: string; top: number } | undefined;

export function HomeActionLinks({ placement }: { placement: 'hero' | 'outro' }) {
  const githubEnabled = import.meta.env.VITE_GITHUB_SCAN_ENABLED === 'true';
  const { key, hash } = useLocation();
  const navigation = useNavigationType();

  function rememberExit(event: MouseEvent<HTMLAnchorElement>) {
    if (hash && placement === 'outro' && isSameTabLinkClick(event)) {
      lastFragmentExit = { key, top: window.scrollY };
    }
  }

  useLayoutEffect(() => {
    if (!hash || placement !== 'outro' || navigation !== 'POP' || lastFragmentExit?.key !== key) {
      return;
    }

    const { top } = lastFragmentExit;
    const frame = window.requestAnimationFrame(() => {
      lastFragmentExit = undefined;
      window.scrollTo({ top, behavior: 'instant' });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [hash, key, navigation, placement]);

  return (
    <div className={placement === 'outro' ? 'home__actions home__actions--outro' : 'home__actions'}>
      <Link
        className="home__button home__button--primary"
        to="/scans/new"
        state={{ fromHome: true }}
        onClick={rememberExit}
      >
        Проверить образ <ArrowUpRight size={19} aria-hidden="true" />
      </Link>
      {githubEnabled ? (
        <Link className="home__button home__button--outline" to="/scans/github">
          Проверить код на GitHub <ArrowUpRight size={19} aria-hidden="true" />
        </Link>
      ) : null}
      <Link
        className="home__button home__button--outline"
        to={DEMO_REPORT_PATH}
        state={{ fromHome: true }}
        onClick={rememberExit}
      >
        Пример отчёта <ArrowRight size={19} aria-hidden="true" />
      </Link>
    </div>
  );
}
