import { ArrowUpRight, ScanLine } from 'lucide-react';
import { useLayoutEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';
import { HomeHero } from './ui/HomeHero/HomeHero';
import { useHomeReducedMotion } from './homeMotion';

// Keep the landing stylesheet order as sections acquire their own imports.
import { HomeGitHub } from './ui/HomeGitHub/HomeGitHub';
import { HomePrimer } from './ui/HomePrimer/HomePrimer';
import { HomeCases } from './ui/HomeCases/HomeCases';
import { HomeNextSteps } from './ui/HomeNextSteps/HomeNextSteps';
import './ui/HomeTextReveal/HomeTextReveal.css';
import { HomeTicker } from './ui/HomeTicker/HomeTicker';
import { HomeScanQuestions } from './ui/HomeScanQuestions/HomeScanQuestions';
import { HomeOutro } from './ui/HomeOutro/HomeOutro';
import './HomePage.css';
import './HomeScanMotion.css';

export function HomePage() {
  const reducedMotion = useHomeReducedMotion();
  const githubEnabled = import.meta.env.VITE_GITHUB_SCAN_ENABLED === 'true';
  const { hash } = useLocation();

  useLayoutEffect(() => {
    if (hash === '#approach' || hash === '#faq') {
      document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    }
  }, [hash]);

  return (
    <main className="home" id="home-top" tabIndex={-1}>
      <div className="home__noise" aria-hidden="true" />
      <div className="home__orb home__orb--one" aria-hidden="true" />
      <div className="home__orb home__orb--two" aria-hidden="true" />

      <div className="home__container">
        <header className="home__header">
          <Link to="/" className="home__brand" aria-label="OCI / VISION — на главную">
            <span className="home__brand-mark" aria-hidden="true">
              <ScanLine size={23} strokeWidth={2.5} />
            </span>
            <span>
              OCI<span className="home__brand-slash">/</span>VISION
            </span>
          </Link>
          <nav className="home__nav" aria-label="Основная навигация">
            <a href="#approach" className="home__nav-about">
              Что проверяем
            </a>
            <Link to="/scans">
              Мои проверки <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
            <Link to="/account">Аккаунт</Link>
            <ThemeToggle />
          </nav>
        </header>

        <HomeHero reducedMotion={reducedMotion} />
      </div>

      <HomeTicker reducedMotion={reducedMotion} />

      <HomePrimer reducedMotion={reducedMotion} />

      <HomeCases reducedMotion={reducedMotion} />

      {githubEnabled && <HomeGitHub reducedMotion={reducedMotion} />}

      <HomeNextSteps reducedMotion={reducedMotion} />

      <div className="home__faq home__container" id="faq">
        <p className="home__section-kicker">/ {githubEnabled ? '04' : '03'} — ВОПРОСЫ</p>
        <HomeScanQuestions />
      </div>

      <HomeOutro reducedMotion={reducedMotion} />
    </main>
  );
}
