import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DEMO_REPORT_PATH } from '../../homePaths';

export function HomeActionLinks({ placement }: { placement: 'hero' | 'outro' }) {
  const githubEnabled = import.meta.env.VITE_GITHUB_SCAN_ENABLED === 'true';

  return (
    <div className={placement === 'outro' ? 'home__actions home__actions--outro' : 'home__actions'}>
      <Link className="home__button home__button--primary" to="/scans/new">
        Проверить образ <ArrowUpRight size={19} aria-hidden="true" />
      </Link>
      {githubEnabled ? (
        <Link className="home__button home__button--outline" to="/scans/github">
          Проверить коммит GitHub <ArrowUpRight size={19} aria-hidden="true" />
        </Link>
      ) : null}
      <Link className="home__button home__button--outline" to={DEMO_REPORT_PATH}>
        Пример отчёта <ArrowRight size={19} aria-hidden="true" />
      </Link>
    </div>
  );
}
