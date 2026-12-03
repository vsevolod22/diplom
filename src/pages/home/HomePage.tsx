import { ArrowUpRight, ScanLine } from 'lucide-react';
import { Link } from 'react-router-dom';
import { HomeHero } from './HomeHero';
import { useHomeReducedMotion } from './homeMotion';

// Keep the landing stylesheet order as sections acquire their own imports.
import { HomeReportGuide } from './HomeReportGuide';
import { HomePrimer } from './HomePrimer';
import { HomeCases } from './HomeCases';
import { HomeNextSteps } from './HomeNextSteps';
import { HomeTagSwipe } from './HomeTagSwipe';
import './HomeTextReveal.css';
import { HomeTicker } from './HomeTicker';
import { HomeOutro } from './HomeOutro';
import './HomePage.css';
import './HomeScanMotion.css';

export function HomePage() {
  const reducedMotion = useHomeReducedMotion();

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
          </nav>
        </header>

        <HomeHero reducedMotion={reducedMotion} />
      </div>

      <HomeTicker reducedMotion={reducedMotion} />

      <HomePrimer reducedMotion={reducedMotion} />

      <HomeTagSwipe reducedMotion={reducedMotion} />

      <HomeCases reducedMotion={reducedMotion} />

      <HomeReportGuide reducedMotion={reducedMotion} />

      <HomeNextSteps reducedMotion={reducedMotion} />

      <HomeOutro reducedMotion={reducedMotion} />
    </main>
  );
}
