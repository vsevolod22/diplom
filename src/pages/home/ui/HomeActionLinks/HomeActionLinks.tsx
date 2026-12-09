import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DEMO_REPORT_PATH } from '../../homePaths';

export function HomeActionLinks({ placement }: { placement: 'hero' | 'outro' }) {
  return (
    <div className={placement === 'outro' ? 'home__actions home__actions--outro' : 'home__actions'}>
      <Link className="home__button home__button--primary" to="/scans/new">
        Проверить образ <ArrowUpRight size={19} aria-hidden="true" />
      </Link>
      <Link className="home__button home__button--outline" to={DEMO_REPORT_PATH}>
        Пример отчёта <ArrowRight size={19} aria-hidden="true" />
      </Link>
    </div>
  );
}
